import { describe, expect, test } from 'bun:test';
import {
  applyMove,
  boardCells,
  canSwap,
  createGame,
  decodeMove,
  encodeMove,
  fromRecord,
  GAME_ID_PATTERN,
  type GameState,
  hexDistance,
  isOnBoard,
  isValidSuccessor,
  type Move,
  type Player,
  RULESET_IDS,
  RULESETS,
  randomGameId,
  replay,
  toRecord,
} from '../src/index.ts';

export function play(state: GameState, ...moves: [Player, Move][]): GameState {
  for (const [player, move] of moves) {
    const result = applyMove(state, player, move);
    if (!result.ok) throw new Error(result.error);
    state = result.state;
  }
  return state;
}

export const place = (q: number, r: number): Move => ({ kind: 'place', q, r });

describe('boards', () => {
  test('every ruleset builds a board with the expected number of cells', () => {
    const count = (ruleset: (typeof RULESET_IDS)[number], size: number) =>
      boardCells(createGame({ id: 't', ruleset, size }).board).length;
    expect(count('hex', 5)).toBe(25);
    expect(count('havannah', 8)).toBe(169); // hexhex base n: 3n(n-1)+1
    expect(count('yavalath', 5)).toBe(61);
    expect(count('cross', 6)).toBe(91);
    expect(count('Y', 4)).toBe(10); // triangle: n(n+1)/2
  });

  test('isOnBoard agrees with boardCells for every shape', () => {
    for (const ruleset of RULESET_IDS) {
      const { board } = createGame({ id: 't', ruleset });
      const cells = boardCells(board);
      expect(cells.every(c => isOnBoard(board, c))).toBe(true);
      const keys = new Set(cells.map(c => `${c.q},${c.r}`));
      for (let q = -15; q <= 15; q++)
        for (let r = -15; r <= 15; r++) expect(isOnBoard(board, { q, r })).toBe(keys.has(`${q},${r}`));
    }
  });

  test('hexDistance', () => {
    expect(hexDistance({ q: 0, r: 0 }, { q: 2, r: -1 })).toBe(2);
  });

  test('rejects unknown rulesets and silly sizes; defaults per ruleset', () => {
    expect(() => createGame({ id: 't', size: 1 })).toThrow();
    expect(() => createGame({ id: 't', size: 100 })).toThrow();
    expect(() => createGame({ id: 't', ruleset: 'chess' as never })).toThrow();
    for (const id of RULESET_IDS) expect(createGame({ id: 't', ruleset: id }).size).toBe(RULESETS[id].defaultSize);
    expect(createGame({ id: 't' }).ruleset).toBe('hex');
  });
});

describe('moves', () => {
  test('player 1 moves first and turns alternate; state is never mutated', () => {
    const g = createGame({ id: 't', size: 5 });
    expect(g.turn).toBe('player_1');
    expect(applyMove(g, 'player_2', place(0, 0)).ok).toBe(false);
    const next = play(g, ['player_1', place(0, 0)]);
    expect(next.turn).toBe('player_2');
    expect(next.stones['0,0']).toBe('player_1');
    expect(g.stones).toEqual({});
  });

  test('rejects occupied, off-board and fractional cells', () => {
    const g = play(createGame({ id: 't', size: 5 }), ['player_1', place(2, 2)]);
    expect(applyMove(g, 'player_2', place(2, 2))).toEqual({ ok: false, error: 'That cell is already taken' });
    expect(applyMove(g, 'player_2', place(9, 9)).ok).toBe(false);
    expect(applyMove(g, 'player_2', place(1.5, 2)).ok).toBe(false);
  });

  test('resign ends the game, even out of turn', () => {
    const g = play(createGame({ id: 't', size: 5 }), ['player_1', place(0, 0)], ['player_1', { kind: 'resign' }]);
    expect(g.outcome).toEqual({ winner: 'player_2', reason: 'resign', highlight: [] });
  });
});

describe('Hex', () => {
  test('player 1 wins top to bottom', () => {
    let g = createGame({ id: 't', size: 3 });
    g = play(
      g,
      ['player_1', place(1, 0)],
      ['player_2', place(0, 0)],
      ['player_1', place(1, 1)],
      ['player_2', place(0, 1)]
    );
    expect(g.outcome).toBeNull();
    g = play(g, ['player_1', place(1, 2)]);
    expect(g.outcome?.winner).toBe('player_1');
    expect(g.outcome?.reason).toBe('connection');
    expect(g.outcome?.highlight).toHaveLength(3);
    expect(applyMove(g, 'player_2', place(2, 2)).ok).toBe(false);
  });

  test('player 2 wins left to right along a bendy path; a non-adjacent diagonal does not connect', () => {
    const { board, size } = createGame({ id: 't', size: 3 });
    const evaluate = (stones: Record<string, Player>, q: number, r: number) =>
      RULESETS.hex.evaluate({ board, size, stones, player: 'player_2', cell: { q, r } });
    expect(evaluate({ '0,1': 'player_2', '1,0': 'player_2', '2,0': 'player_2' }, 2, 0)?.winner).toBe('player_2');
    expect(evaluate({ '0,0': 'player_2', '1,1': 'player_2', '2,1': 'player_2' }, 2, 1)).toBeNull();
  });

  test('swap mirrors the stone across the long diagonal', () => {
    let g = play(createGame({ id: 't', size: 5 }), ['player_1', place(3, 1)]);
    expect(canSwap(g, 'player_2')).toBe(true);
    expect(canSwap(g, 'player_1')).toBe(false);
    g = play(g, ['player_2', { kind: 'swap' }]);
    expect(g.stones).toEqual({ '1,3': 'player_2' });
    expect(g.turn).toBe('player_1');
    expect(canSwap(g, 'player_2')).toBe(false);
  });

  test('swap is rejected later in the game', () => {
    const g = play(
      createGame({ id: 't', size: 5 }),
      ['player_1', place(0, 0)],
      ['player_2', place(1, 1)],
      ['player_1', place(2, 2)]
    );
    expect(applyMove(g, 'player_2', { kind: 'swap' }).ok).toBe(false);
  });
});

test("when player 2 moves first, player 1 may swap (Hex mirrors into player 1's colour)", () => {
  let g = createGame({ id: 't', size: 5, first: 'player_2' });
  expect(g.turn).toBe('player_2');
  expect(applyMove(g, 'player_1', place(0, 0)).ok).toBe(false);
  g = play(g, ['player_2', place(3, 1)]);
  expect(canSwap(g, 'player_1')).toBe(true);
  expect(canSwap(g, 'player_2')).toBe(false);
  expect(applyMove(g, 'player_2', { kind: 'swap' }).ok).toBe(false);
  g = play(g, ['player_1', { kind: 'swap' }]);
  expect(g.stones).toEqual({ '1,3': 'player_1' });
  expect(g.turn).toBe('player_2');
  const round = fromRecord(JSON.parse(JSON.stringify(toRecord(g))));
  expect(round.ok && round.state).toEqual(g);
});

test('other rulesets swap by recolouring the stone in place', () => {
  for (const ruleset of ['havannah', 'Y', 'yavalath', 'cross'] as const) {
    const g = play(createGame({ id: 't', ruleset }), ['player_1', place(0, 0)], ['player_2', { kind: 'swap' }]);
    expect(g.stones).toEqual({ '0,0': 'player_2' });
  }
});

describe('replay and the wire format', () => {
  const initial = createGame({ id: 't', size: 5 });
  const g = play(
    initial,
    ['player_1', place(2, 2)],
    ['player_2', { kind: 'swap' }],
    ['player_1', place(0, 0)],
    ['player_2', { kind: 'resign' }]
  );

  test('replay reproduces the state', () => {
    const result = replay(initial, g.moves);
    expect(result.ok && result.state).toEqual(g);
  });

  test('moves encode compactly and round-trip through a record', () => {
    expect(toRecord(g).moves).toEqual(['2,2', 's', '0,0', 'r2']);
    const result = fromRecord(JSON.parse(JSON.stringify(toRecord(g))));
    expect(result.ok && result.state).toEqual(g);
    expect(decodeMove(initial, '-3,4')).toEqual({ kind: 'place', q: -3, r: 4, by: 'player_1' });
    expect(encodeMove({ kind: 'resign', by: 'player_1' })).toBe('r1');
  });

  test('records with illegal or malformed moves are rejected', () => {
    expect(fromRecord({ id: 't', ruleset: 'hex', size: 5, moves: ['1,1', '1,1'] }).ok).toBe(false);
    expect(fromRecord({ id: 't', ruleset: 'hex', size: 5, moves: ['nope'] }).ok).toBe(false);
    expect(fromRecord({ id: 't', ruleset: 'hex', size: 5, moves: ['1,1', '2,2', 's'] }).ok).toBe(false);
    expect(fromRecord({ id: 't', ruleset: 'chess' as never, size: 5, moves: [] }).ok).toBe(false);
  });

  test('history cannot be rewritten, but a rematch after the game ended is fine', () => {
    const s1 = play(initial, ['player_1', place(1, 1)]);
    const s2 = play(s1, ['player_2', { kind: 'swap' }]);
    expect(isValidSuccessor(s1, s2)).toBe(true);
    expect(isValidSuccessor(s2, s1)).toBe(false);
    expect(isValidSuccessor(s1, play(initial, ['player_1', place(0, 0)]))).toBe(false);
    expect(isValidSuccessor(s2, initial)).toBe(false); // reset mid-game
    expect(isValidSuccessor(play(s2, ['player_1', { kind: 'resign' }]), initial)).toBe(true);
  });
});

test('random game ids are two words and valid', () => {
  const ids = Array.from({ length: 200 }, randomGameId);
  for (const id of ids) {
    expect(id).toMatch(/^[a-z]+-[a-z]+$/);
    expect(GAME_ID_PATTERN.test(id)).toBe(true);
  }
  expect(new Set(ids).size).toBeGreaterThan(150);
});
