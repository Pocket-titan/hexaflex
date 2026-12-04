import { beforeEach, describe, expect, mock, test } from 'bun:test';
import type { ClientMessage, ServerMessage } from '@hexaflex/engine';
import type { TransportHandlers } from '../src/net/transport.ts';

// Replace the real transports with a fake we can push messages through.
let handlers: TransportHandlers | undefined;
const sent: ClientMessage[] = [];
mock.module('../src/net/index.ts', () => ({
  TRANSPORT: 'p2p',
  createTransport: (options: { handlers: TransportHandlers }) => {
    handlers = options.handlers;
    return { isHost: false, send: (m: ClientMessage) => sent.push(m), close: () => {} };
  },
}));
const { useConnection } = await import('../src/state/connection.ts');

const receive = (m: ServerMessage) => handlers?.onMessage(m);
const store = () => useConnection.getState();
const seats = [{ role: 'player_1' as const, name: 'A', online: true, key: 'k1' }];

beforeEach(() => {
  sent.length = 0;
  store().join({ game_id: 'store-test' });
  receive({
    type: 'state',
    game: { id: 'store-test', ruleset: 'havannah', size: 4, moves: ['0,0'] },
    seats,
    you: 'player_2',
    chat: [{ role: 'player_1', name: 'A', text: 'hi', at: 1 }],
  });
});

describe('connection store', () => {
  test('builds the game from a record and applies move deltas', () => {
    expect(store().game?.ruleset).toBe('havannah');
    expect(store().game?.stones).toEqual({ '0,0': 'player_1' });
    receive({ type: 'move', n: 1, move: '1,0' });
    expect(store().game?.stones).toEqual({ '0,0': 'player_1', '1,0': 'player_2' });
    receive({ type: 'move', n: 1, move: '1,0' }); // duplicate: ignored
    expect(store().game?.moves).toHaveLength(2);
  });

  test('a gap in move numbers triggers a resync (re-join)', () => {
    const joins = sent.filter(m => m.type === 'join').length;
    receive({ type: 'move', n: 5, move: '2,0' });
    expect(store().game?.moves).toHaveLength(1);
    expect(sent.filter(m => m.type === 'join').length).toBe(joins + 1);
  });

  test('illegal moves and doctored or rewritten states are rejected', () => {
    receive({ type: 'move', n: 1, move: '0,0' }); // occupied
    expect(store().game?.moves).toHaveLength(1);
    expect(store().error).toContain('invalid move');

    receive({
      type: 'state',
      game: { id: 'store-test', ruleset: 'havannah', size: 4, moves: ['0,0', '0,0'] },
      seats,
      you: 'player_2',
      chat: [],
    });
    expect(store().error).toContain('invalid game state');

    // A different first move: history rewritten.
    receive({
      type: 'state',
      game: { id: 'store-test', ruleset: 'havannah', size: 4, moves: ['1,1'] },
      seats,
      you: 'player_2',
      chat: [],
    });
    expect(store().game?.stones).toEqual({ '0,0': 'player_1' });
  });

  test('seats and hovers update without touching the game', () => {
    const game = store().game;
    receive({ type: 'seats', seats: [...seats, { role: 'player_2', name: 'B', online: false, key: 'k2' }] });
    receive({ type: 'hover', role: 'player_1', cell: { q: 1, r: 1 } });
    expect(store().seats).toHaveLength(2);
    expect(store().hovers.player_1).toEqual({ q: 1, r: 1 });
    expect(store().game).toBe(game);
  });
});

test('chat: history arrives with the state, new messages append, sending goes to the transport', () => {
  expect(store().chat.map(m => m.text)).toEqual(['hi']);
  receive({ type: 'chat', message: { role: 'player_2', name: '', text: 'hey', at: 2 } });
  expect(store().chat.map(m => m.text)).toEqual(['hi', 'hey']);
  store().sendChat('gg');
  store().sendChat('   ');
  expect(sent.filter(m => m.type === 'chat')).toEqual([{ type: 'chat', game_id: 'store-test', text: 'gg' }]);
});
