import { describe, expect, test } from 'bun:test';
import {
  applyMove,
  type Conn,
  createHexGame,
  type GameState,
  Games,
  isValidSuccessor,
  type ServerMessage,
  verifyState,
} from '../src/index.ts';

function fakeConn() {
  const inbox: ServerMessage[] = [];
  const conn: Conn = { data: {}, send: s => inbox.push(JSON.parse(s)) };
  const last = () => inbox.at(-1) as Extract<ServerMessage, { type: 'state' }>;
  return { conn, inbox, last };
}

const ok = (s: GameState, ...args: Parameters<typeof applyMove> extends [unknown, ...infer R] ? R : never) => {
  const r = applyMove(s, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

describe('Games snapshot/restore', () => {
  test('a restored room keeps the game and seats', () => {
    let changes = 0;
    const games = new Games({ onChange: () => changes++ });
    const a = fakeConn();
    games.handle(
      a.conn,
      JSON.stringify({ type: 'join', game_id: 'snap-1', player_id: 'alice-0001', name: 'Alice', create: { size: 5 } })
    );
    games.handle(a.conn, JSON.stringify({ type: 'move', game_id: 'snap-1', move: { kind: 'place', q: 2, r: 2 } }));
    expect(changes).toBe(2);

    const snap = JSON.parse(JSON.stringify(games.snapshot('snap-1')));
    const revived = new Games();
    revived.restore(snap);
    const a2 = fakeConn();
    revived.handle(a2.conn, JSON.stringify({ type: 'join', game_id: 'snap-1', player_id: 'alice-0001', name: '' }));
    expect(a2.last().you).toBe('player_1');
    expect(a2.last().game.stones).toEqual({ '2,2': 'player_1' });
    expect(a2.last().seats[0]?.name).toBe('Alice');
  });
});

describe('state verification', () => {
  const base = createHexGame({ id: 'v', size: 5 });
  const s1 = ok(base, 'player_1', { kind: 'place', q: 1, r: 1 });
  const s2 = ok(s1, 'player_2', { kind: 'swap' });

  test('honest states verify', () => {
    expect(verifyState(base)).toBe(true);
    expect(verifyState(s2)).toBe(true);
    expect(verifyState(JSON.parse(JSON.stringify(s2)))).toBe(true);
  });

  test('doctored states are rejected', () => {
    expect(verifyState({ ...s1, stones: { ...s1.stones, '4,4': 'player_1' } })).toBe(false);
    expect(verifyState({ ...s1, winner: 'player_1' })).toBe(false);
    expect(verifyState({ ...s1, turn: 'player_1' })).toBe(false);
    expect(verifyState({ ...s1, board: { ...s1.board, size: [5, 6] } })).toBe(false);
    expect(verifyState({ ...s1, moves: [{ kind: 'place', q: 1, r: 1, by: 'player_2' }] })).toBe(false);
  });

  test('history cannot be rewritten, but a rematch after a win is fine', () => {
    expect(isValidSuccessor(s1, s2)).toBe(true);
    expect(isValidSuccessor(s2, s1)).toBe(false);
    const other = ok(base, 'player_1', { kind: 'place', q: 0, r: 0 });
    expect(isValidSuccessor(s1, other)).toBe(false);
    expect(isValidSuccessor(s2, base)).toBe(false); // reset mid-game
    const over = ok(s2, 'player_1', { kind: 'resign' });
    expect(isValidSuccessor(over, base)).toBe(true);
  });
});

describe('hover relay', () => {
  test('relays player hovers to everyone else, ignores spectators and junk', () => {
    const games = new Games();
    const [a, b, c] = [fakeConn(), fakeConn(), fakeConn()];
    const join = (x: ReturnType<typeof fakeConn>, id: string) =>
      games.handle(
        x.conn,
        JSON.stringify({ type: 'join', game_id: 'hov-1', player_id: id, name: '', create: { size: 5 } })
      );
    join(a, 'alice-0001');
    join(b, 'bob-000001');
    join(c, 'carol-0001');
    const counts = () => [a.inbox.length, b.inbox.length, c.inbox.length];
    const before = counts();

    games.handle(a.conn, JSON.stringify({ type: 'hover', game_id: 'hov-1', cell: { q: 1, r: 2 } }));
    expect(a.inbox.length).toBe(before[0]!); // not echoed to the sender
    expect(b.inbox.at(-1)).toEqual({ type: 'hover', role: 'player_1', cell: { q: 1, r: 2 } });
    expect(c.inbox.at(-1)).toEqual({ type: 'hover', role: 'player_1', cell: { q: 1, r: 2 } });

    games.handle(b.conn, JSON.stringify({ type: 'hover', game_id: 'hov-1', cell: null }));
    expect(a.inbox.at(-1)).toEqual({ type: 'hover', role: 'player_2', cell: null });

    const mid = counts();
    games.handle(c.conn, JSON.stringify({ type: 'hover', game_id: 'hov-1', cell: { q: 0, r: 0 } })); // spectator
    games.handle(a.conn, JSON.stringify({ type: 'hover', game_id: 'hov-1', cell: { q: 9, r: 9 } })); // off board
    games.handle(a.conn, JSON.stringify({ type: 'hover', game_id: 'hov-1', cell: 'x' })); // junk
    expect(counts()).toEqual(mid);
  });
});
