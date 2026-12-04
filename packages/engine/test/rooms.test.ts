import { describe, expect, test } from 'bun:test';
import { type Conn, fromRecord, Games, type ServerMessage } from '../src/index.ts';

function fakeConn() {
  const inbox: ServerMessage[] = [];
  let bytes = 0;
  const conn: Conn = {
    data: {},
    send: s => {
      bytes += s.length;
      inbox.push(JSON.parse(s));
    },
  };
  const lastOf = <T extends ServerMessage['type']>(type: T) =>
    inbox.filter(m => m.type === type).at(-1) as Extract<ServerMessage, { type: T }> | undefined;
  return { conn, inbox, lastOf, bytes: () => bytes };
}

const msg = (games: Games, c: ReturnType<typeof fakeConn>, m: object) => games.handle(c.conn, JSON.stringify(m));
const join = (games: Games, c: ReturnType<typeof fakeConn>, game_id: string, player_id: string, extra = {}) =>
  msg(games, c, { type: 'join', game_id, player_id, name: player_id.split('-')[0], ...extra });

describe('Games message flow', () => {
  test('join sends the joiner a full state and everyone else a seats update; moves are deltas', () => {
    const games = new Games();
    const [a, b] = [fakeConn(), fakeConn()];
    join(games, a, 'flow-1', 'alice-0001', { create: { ruleset: 'havannah', size: 4 } });
    expect(a.lastOf('state')?.game).toEqual({ id: 'flow-1', ruleset: 'havannah', size: 4, moves: [] });
    expect(a.lastOf('state')?.you).toBe('player_1');

    join(games, b, 'flow-1', 'bob-000001');
    expect(b.lastOf('state')?.you).toBe('player_2');
    expect(a.lastOf('seats')?.seats.map(s => [s.role, s.online])).toEqual([
      ['player_1', true],
      ['player_2', true],
    ]);

    msg(games, a, { type: 'move', game_id: 'flow-1', move: { kind: 'place', q: 1, r: -1 } });
    expect(a.inbox.at(-1)).toEqual({ type: 'move', n: 0, move: '1,-1' });
    expect(b.inbox.at(-1)).toEqual({ type: 'move', n: 0, move: '1,-1' });
    msg(games, b, { type: 'move', game_id: 'flow-1', move: { kind: 'swap' } });
    expect(a.inbox.at(-1)).toEqual({ type: 'move', n: 1, move: 's' });
  });

  test('unknown rulesets and bad sizes are rejected on create', () => {
    const games = new Games();
    const a = fakeConn();
    join(games, a, 'bad-1', 'alice-0001', { create: { ruleset: 'chess', size: 5 } });
    expect(a.lastOf('error')?.message).toBe('Unknown ruleset');
    join(games, a, 'bad-1', 'alice-0001', { create: { ruleset: 'yavalath', size: 99 } });
    expect(a.lastOf('error')?.message).toContain('Invalid board size');
  });

  test('rematch keeps the ruleset and size, swaps colours, and resends full state', () => {
    const games = new Games();
    const [a, b] = [fakeConn(), fakeConn()];
    join(games, a, 'rm-1', 'alice-0001', { create: { ruleset: 'Y', size: 5 } });
    join(games, b, 'rm-1', 'bob-000001');
    msg(games, a, { type: 'move', game_id: 'rm-1', move: { kind: 'resign' } });
    msg(games, b, { type: 'rematch', game_id: 'rm-1' });
    expect(a.lastOf('state')).toMatchObject({ game: { ruleset: 'Y', size: 5, moves: [] }, you: 'player_2' });
    expect(b.lastOf('state')?.you).toBe('player_1');
  });

  test('a 60-move game costs a guest only a few KB', () => {
    const games = new Games();
    const [host, guest] = [fakeConn(), fakeConn()];
    join(games, host, 'bw-1', 'host-00001', { create: { ruleset: 'hex', size: 11 } });
    join(games, guest, 'bw-1', 'guest-0001');
    const before = guest.bytes();
    let moves = 0;
    for (let i = 0; moves < 60; i++) {
      const [q, r] = [(i * 7) % 11, Math.floor((i * 7) / 11) % 11];
      const sender = moves % 2 === 0 ? host : guest;
      const n = guest.inbox.length;
      msg(games, sender, { type: 'move', game_id: 'bw-1', move: { kind: 'place', q, r } });
      if (guest.inbox.length > n && guest.inbox.at(-1)?.type === 'move') moves++;
      if (i > 500) break;
    }
    expect(moves).toBe(60);
    expect(guest.bytes() - before).toBeLessThan(4 * 1024); // was ~130 KB when every move resent the full state
  });
});

describe('Games snapshot/restore', () => {
  test('a restored room keeps the game and seats; invalid snapshots are refused', () => {
    let changes = 0;
    const games = new Games({ onChange: () => changes++ });
    const a = fakeConn();
    join(games, a, 'snap-1', 'alice-0001', { create: { ruleset: 'cross', size: 5 } });
    msg(games, a, { type: 'move', game_id: 'snap-1', move: { kind: 'place', q: 2, r: -2 } });
    expect(changes).toBeGreaterThanOrEqual(2);

    const snap = JSON.parse(JSON.stringify(games.snapshot('snap-1')));
    const revived = new Games();
    expect(revived.restore(snap)).toBe(true);
    const a2 = fakeConn();
    join(revived, a2, 'snap-1', 'alice-0001');
    const state = a2.lastOf('state')!;
    expect(state.you).toBe('player_1');
    const rebuilt = fromRecord(state.game);
    expect(rebuilt.ok && rebuilt.state.stones).toEqual({ '2,-2': 'player_1' });
    expect(state.seats[0]?.name).toBe('alice');

    expect(revived.restore({ ...snap, record: { ...snap.record, moves: ['2,-2', '2,-2'] } })).toBe(false);
    expect(revived.restore({ state: {}, members: [], touched: 0 } as never)).toBe(false); // pre-record format
  });
});

describe('hover relay', () => {
  test('relays player hovers to everyone else, ignores spectators and junk', () => {
    const games = new Games();
    const [a, b, c] = [fakeConn(), fakeConn(), fakeConn()];
    join(games, a, 'hov-1', 'alice-0001', { create: { ruleset: 'hex', size: 5 } });
    join(games, b, 'hov-1', 'bob-000001');
    join(games, c, 'hov-1', 'carol-0001');
    const counts = () => [a.inbox.length, b.inbox.length, c.inbox.length];
    const before = counts();

    msg(games, a, { type: 'hover', game_id: 'hov-1', cell: { q: 1, r: 2 } });
    expect(a.inbox.length).toBe(before[0]!); // not echoed to the sender
    expect(b.inbox.at(-1)).toEqual({ type: 'hover', role: 'player_1', cell: { q: 1, r: 2 } });
    expect(c.inbox.at(-1)).toEqual({ type: 'hover', role: 'player_1', cell: { q: 1, r: 2 } });

    msg(games, b, { type: 'hover', game_id: 'hov-1', cell: null });
    expect(a.inbox.at(-1)).toEqual({ type: 'hover', role: 'player_2', cell: null });

    const mid = counts();
    msg(games, c, { type: 'hover', game_id: 'hov-1', cell: { q: 0, r: 0 } }); // spectator
    msg(games, a, { type: 'hover', game_id: 'hov-1', cell: { q: 9, r: 9 } }); // off board
    msg(games, a, { type: 'hover', game_id: 'hov-1', cell: 'x' }); // junk
    expect(counts()).toEqual(mid);
  });
});
