import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { applyWireMove, type ClientMessage, fromRecord, type GameState, type ServerMessage } from '@hexaflex/engine';
import { startServer } from '../src/index.ts';

let app: ReturnType<typeof startServer>;
let url: string;

beforeAll(() => {
  app = startServer({ port: 0 });
  url = `ws://localhost:${app.server.port}/ws`;
});
afterAll(() => app.stop());

/** A tiny test client: queues incoming messages and tracks the game like the real store does. */
async function client() {
  const ws = new WebSocket(url);
  const inbox: ServerMessage[] = [];
  const waiters: ((m: ServerMessage) => void)[] = [];
  let game: GameState | undefined;
  ws.onmessage = e => {
    const msg = JSON.parse(String(e.data)) as ServerMessage;
    if (msg.type === 'state') {
      const r = fromRecord(msg.game);
      if (r.ok) game = r.state;
    } else if (msg.type === 'move' && game && msg.n === game.moves.length) {
      const r = applyWireMove(game, msg.move);
      if (r.ok) game = r.state;
    }
    const waiter = waiters.shift();
    waiter ? waiter(msg) : inbox.push(msg);
  };
  await new Promise(r => {
    ws.onopen = r;
  });
  return {
    send: (m: ClientMessage) => ws.send(JSON.stringify(m)),
    game: () => game,
    next: () =>
      new Promise<ServerMessage>((resolve, reject) => {
        const queued = inbox.shift();
        if (queued) return resolve(queued);
        const t = setTimeout(() => reject(new Error('timeout')), 1000);
        waiters.push(m => {
          clearTimeout(t);
          resolve(m);
        });
      }),
    /** Skips messages until one matches. */
    async until<T extends ServerMessage['type']>(
      type: T,
      pred: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true
    ) {
      for (;;) {
        const m = await this.next();
        if (m.type === type && pred(m as Extract<ServerMessage, { type: T }>))
          return m as Extract<ServerMessage, { type: T }>;
      }
    },
    close: () => ws.close(),
  };
}

describe('game server', () => {
  test('full game flow: create, join, move, swap, errors, resign, rematch', async () => {
    const a = await client();
    const b = await client();
    const c = await client();
    const game_id = 'test-game-1';

    a.send({ type: 'join', game_id, player_id: 'alice-000001', name: 'Alice' });
    expect(await a.next()).toEqual({ type: 'not_found', game_id });

    a.send({ type: 'join', game_id, player_id: 'alice-000001', name: 'Alice', create: { ruleset: 'hex', size: 5 } });
    expect((await a.until('state')).you).toBe('player_1');

    b.send({ type: 'join', game_id, player_id: 'bob-00000001', name: 'Bob' });
    expect((await b.until('state')).you).toBe('player_2');
    c.send({ type: 'join', game_id, player_id: 'carol-000001', name: 'Carol' });
    const sc = await c.until('state');
    expect(sc.you).toBe('spectator');
    expect(sc.seats.map(s => [s.role, s.name, s.online])).toEqual([
      ['player_1', 'Alice', true],
      ['player_2', 'Bob', true],
      ['spectator', 'Carol', true],
    ]);

    // Out of turn and spectator moves are rejected.
    b.send({ type: 'move', game_id, move: { kind: 'place', q: 0, r: 0 } });
    expect(await b.until('error')).toEqual({ type: 'error', message: 'It is not your turn' });
    c.send({ type: 'move', game_id, move: { kind: 'place', q: 0, r: 0 } });
    expect((await c.until('error')).message).toBe('Spectators cannot move');

    a.send({ type: 'move', game_id, move: { kind: 'place', q: 1, r: 2 } });
    expect(await c.until('move')).toEqual({ type: 'move', n: 0, move: '1,2' });
    expect(c.game()?.stones).toEqual({ '1,2': 'player_1' });

    b.send({ type: 'move', game_id, move: { kind: 'swap' } });
    await a.until('move', m => m.n === 1);
    expect(a.game()?.stones).toEqual({ '2,1': 'player_2' });

    a.send({ type: 'move', game_id, move: { kind: 'resign' } });
    await b.until('move', m => m.move === 'r1');
    expect(b.game()?.outcome?.winner).toBe('player_2');

    // Rematch keeps colours, lets the other player start, and resends the full state.
    b.send({ type: 'rematch', game_id });
    const fresh = await a.until('state', m => m.game.moves.length === 0);
    expect(fresh.you).toBe('player_1');
    expect(fresh.game.first).toBe('player_2');

    a.close();
    b.close();
    c.close();
  });

  test('every ruleset can be created and played over the wire', async () => {
    for (const ruleset of ['havannah', 'Y', 'yavalath', 'cross'] as const) {
      const a = await client();
      const game_id = `wire-${ruleset.toLowerCase()}`;
      a.send({ type: 'join', game_id, player_id: 'alice-000009', name: 'A', create: { ruleset, size: 5 } });
      await a.until('state');
      expect(a.game()?.ruleset).toBe(ruleset);
      a.send({ type: 'move', game_id, move: { kind: 'place', q: 0, r: 0 } });
      await a.until('move');
      expect(a.game()?.stones).toEqual({ '0,0': 'player_1' });
      a.close();
    }
  });

  test('a reconnecting player gets their seat back', async () => {
    const game_id = 'test-game-2';
    const a = await client();
    a.send({ type: 'join', game_id, player_id: 'alice-000002', name: 'Alice', create: { ruleset: 'hex', size: 7 } });
    await a.until('state');
    const b = await client();
    b.send({ type: 'join', game_id, player_id: 'bob-00000002', name: 'Bob' });
    await b.until('state');

    b.close();
    const offline = await a.until('seats', m => m.seats.some(s => s.role === 'player_2' && !s.online));
    expect(offline).toBeTruthy();

    const b2 = await client();
    b2.send({ type: 'join', game_id, player_id: 'bob-00000002', name: '' });
    const back = await b2.until('state');
    expect(back.you).toBe('player_2');
    expect(back.seats.find(s => s.role === 'player_2')?.name).toBe('Bob');
    a.close();
    b2.close();
  });

  test('rejects garbage', async () => {
    const a = await client();
    a.send('nonsense' as never);
    expect((await a.until('error')).message).toBe('Malformed message');
    a.send({ type: 'join', game_id: '../../etc', player_id: 'x'.repeat(10), name: '' });
    expect((await a.until('error')).message).toBe('Invalid game id');
    a.send({
      type: 'join',
      game_id: 'abc-def',
      player_id: 'abcdefgh',
      name: '',
      create: { ruleset: 'hex', size: 999 },
    });
    expect((await a.until('error')).message).toContain('Invalid board size');
    a.close();
  });

  test('health endpoint', async () => {
    const res = await fetch(`http://localhost:${app.server.port}/health`);
    expect(res.status).toBe(200);
  });
});
