import { describe, expect, test } from 'bun:test';
import {
  applyMove,
  boardCells,
  canSwap,
  createHexGame,
  findWinningChain,
  type GameState,
  hexDistance,
  isOnBoard,
  type Move,
  type Player,
  replay,
} from '../src/index.ts';

function play(state: GameState, ...moves: [Player, Move][]): GameState {
  for (const [player, move] of moves) {
    const result = applyMove(state, player, move);
    if (!result.ok) throw new Error(result.error);
    state = result.state;
  }
  return state;
}

const place = (q: number, r: number): Move => ({ kind: 'place', q, r });

describe('board', () => {
  test('rhombus has n*n cells, all on board', () => {
    const { board } = createHexGame({ id: 't', size: 5 });
    const cells = boardCells(board);
    expect(cells).toHaveLength(25);
    expect(cells.every(c => isOnBoard(board, c))).toBe(true);
    expect(isOnBoard(board, { q: 5, r: 0 })).toBe(false);
    expect(isOnBoard(board, { q: 0, r: -1 })).toBe(false);
  });

  test('hexagon of diameter 5 has 19 cells', () => {
    expect(boardCells({ shape: 'hexagon', size: [5, 5], top: 'pointy' })).toHaveLength(19);
  });

  test('rectangle has width*height cells', () => {
    expect(boardCells({ shape: 'rectangle', size: [4, 3], top: 'pointy' })).toHaveLength(12);
  });

  test('hexDistance', () => {
    expect(hexDistance({ q: 0, r: 0 }, { q: 2, r: -1 })).toBe(2);
  });

  test('rejects silly sizes', () => {
    expect(() => createHexGame({ id: 't', size: 1 })).toThrow();
    expect(() => createHexGame({ id: 't', size: 100 })).toThrow();
  });
});

describe('moves', () => {
  test('red moves first and turns alternate', () => {
    const g = createHexGame({ id: 't', size: 5 });
    expect(g.turn).toBe('player_1');
    expect(applyMove(g, 'player_2', place(0, 0)).ok).toBe(false);
    const next = play(g, ['player_1', place(0, 0)]);
    expect(next.turn).toBe('player_2');
    expect(next.stones['0,0']).toBe('player_1');
    expect(g.stones).toEqual({}); // not mutated
  });

  test('rejects occupied and off-board cells', () => {
    const g = play(createHexGame({ id: 't', size: 5 }), ['player_1', place(2, 2)]);
    expect(applyMove(g, 'player_2', place(2, 2))).toEqual({ ok: false, error: 'That cell is already taken' });
    expect(applyMove(g, 'player_2', place(9, 9)).ok).toBe(false);
    expect(applyMove(g, 'player_2', place(1.5, 2)).ok).toBe(false);
  });
});

describe('winning', () => {
  test('red wins top to bottom', () => {
    let g = createHexGame({ id: 't', size: 3 });
    g = play(
      g,
      ['player_1', place(1, 0)],
      ['player_2', place(0, 0)],
      ['player_1', place(1, 1)],
      ['player_2', place(0, 1)]
    );
    expect(g.winner).toBeNull();
    g = play(g, ['player_1', place(1, 2)]);
    expect(g.winner).toBe('player_1');
    expect(g.winning_chain).toHaveLength(3);
    expect(applyMove(g, 'player_2', place(2, 2)).ok).toBe(false);
  });

  test('blue wins left to right, including a bendy path', () => {
    const board = createHexGame({ id: 't', size: 3 }).board;
    // (0,1) -> (1,0) are neighbours via direction (1,-1); then (2,0).
    const stones: Record<string, Player> = { '0,1': 'player_2', '1,0': 'player_2', '2,0': 'player_2' };
    expect(findWinningChain(board, stones, 'player_2')).toHaveLength(3);
    expect(findWinningChain(board, stones, 'player_1')).toBeNull();
  });

  test('non-adjacent diagonal does not connect', () => {
    const board = createHexGame({ id: 't', size: 3 }).board;
    // (0,0) and (1,1) are not neighbours on a hex grid.
    const stones: Record<string, Player> = { '0,0': 'player_2', '1,1': 'player_2', '2,1': 'player_2' };
    expect(findWinningChain(board, stones, 'player_2')).toBeNull();
  });

  test('resign ends the game, even out of turn', () => {
    const g = play(createHexGame({ id: 't', size: 5 }), ['player_1', place(0, 0)], ['player_1', { kind: 'resign' }]);
    expect(g.winner).toBe('player_2');
    expect(g.winning_chain).toBeNull();
  });
});

describe('swap rule', () => {
  test('blue may swap on move two; the stone is mirrored and changes colour', () => {
    let g = play(createHexGame({ id: 't', size: 5 }), ['player_1', place(3, 1)]);
    expect(canSwap(g, 'player_2')).toBe(true);
    expect(canSwap(g, 'player_1')).toBe(false);
    g = play(g, ['player_2', { kind: 'swap' }]);
    expect(g.stones).toEqual({ '1,3': 'player_2' });
    expect(g.turn).toBe('player_1');
    expect(canSwap(g, 'player_2')).toBe(false);
  });

  test('swap is rejected later in the game', () => {
    const g = play(
      createHexGame({ id: 't', size: 5 }),
      ['player_1', place(0, 0)],
      ['player_2', place(1, 1)],
      ['player_1', place(2, 2)]
    );
    expect(applyMove(g, 'player_2', { kind: 'swap' }).ok).toBe(false);
  });
});

test('replay reproduces the state from the move log', () => {
  const initial = createHexGame({ id: 't', size: 5 });
  const g = play(initial, ['player_1', place(2, 2)], ['player_2', { kind: 'swap' }], ['player_1', place(0, 0)]);
  const result = replay(initial, g.moves);
  expect(result.ok && result.state).toEqual(g);
});

test('random game ids are two words and valid', async () => {
  const { randomGameId, GAME_ID_PATTERN } = await import('../src/index.ts');
  const ids = Array.from({ length: 200 }, randomGameId);
  for (const id of ids) {
    expect(id).toMatch(/^[a-z]+-[a-z]+$/);
    expect(GAME_ID_PATTERN.test(id)).toBe(true);
  }
  expect(new Set(ids).size).toBeGreaterThan(150);
});
