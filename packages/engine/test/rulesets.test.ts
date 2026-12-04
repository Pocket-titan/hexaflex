import { describe, expect, test } from 'bun:test';
import {
  applyMove,
  boardCells,
  type Coord,
  coordKey,
  createGame,
  formsRing,
  type GameState,
  neighbors,
  type Player,
  RULESETS,
  type Ruleset,
} from '../src/index.ts';

/** Evaluates `player` placing the last of `cells` (all their stones), with optional opponent stones. */
function judge(ruleset: Ruleset, size: number, cells: [number, number][], opponentCells: [number, number][] = []) {
  const { board } = createGame({ id: 't', ruleset, size });
  const stones: Record<string, Player> = {};
  for (const [q, r] of opponentCells) stones[`${q},${r}`] = 'player_2';
  for (const [q, r] of cells) stones[`${q},${r}`] = 'player_1';
  const [q, r] = cells.at(-1)!;
  return RULESETS[ruleset].evaluate({ board, size, stones, player: 'player_1', cell: { q, r } });
}

describe('Y', () => {
  test('a group touching all three sides wins', () => {
    // Size 4: apex (0,0) touches sides 0 and 1; the column q = 0 reaches the bottom.
    expect(
      judge('Y', 4, [
        [0, 0],
        [0, 1],
        [0, 2],
        [0, 3],
      ])
    ).toMatchObject({ winner: 'player_1', reason: 'y' });
  });
  test('two sides are not enough, and a lone corner touches only two', () => {
    expect(
      judge('Y', 4, [
        [0, 1],
        [0, 2],
        [0, 3],
      ])
    ).toBeNull(); // sides 0 and 2
    expect(judge('Y', 4, [[0, 0]])).toBeNull();
  });
  test('a bottom corner counts for both of its sides', () => {
    // (-3,3) is the bottom-left corner (sides 1 and 2); the bottom row reaches (0,3) on side 0.
    expect(
      judge('Y', 4, [
        [-3, 3],
        [-2, 3],
        [-1, 3],
        [0, 3],
      ])?.reason
    ).toBe('y');
  });
});

describe('Havannah (base 4: corners at (3,-3), (3,0), (0,3), (-3,3), (-3,0), (0,-3))', () => {
  test('bridge: connecting two corners', () => {
    expect(
      judge('havannah', 4, [
        [0, -3],
        [1, -3],
        [2, -3],
        [3, -3],
      ])
    ).toMatchObject({ reason: 'bridge' });
  });

  const forkPath: [number, number][] = [
    [1, -3],
    [1, -2],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 0],
    [-1, 0],
    [-2, 1],
    [-3, 1],
    [2, 1],
  ];
  test('fork: connecting three sides', () => {
    expect(judge('havannah', 4, forkPath)).toMatchObject({ winner: 'player_1', reason: 'fork' });
  });
  test('corner cells do not count as sides for a fork', () => {
    // Corner (3,-3) + a path to side 3 at (-1,3): only one real side, one corner.
    expect(
      judge('havannah', 4, [
        [3, -3],
        [2, -2],
        [1, -1],
        [0, 0],
        [-1, 1],
        [-1, 2],
        [-1, 3],
      ])
    ).toBeNull();
  });

  const around = (c: Coord) => neighbors(c).map(n => [n.q, n.r] as [number, number]);
  test('ring around an empty cell, around an opponent stone, and a solid flower', () => {
    expect(judge('havannah', 4, around({ q: 0, r: 0 }))).toMatchObject({ reason: 'ring' });
    expect(judge('havannah', 4, around({ q: 0, r: 0 }), [[0, 0]])).toMatchObject({ reason: 'ring' });
    expect(judge('havannah', 4, [[0, 0], ...around({ q: 0, r: 0 })])).toMatchObject({ reason: 'ring' });
  });
  test('an open ring (5 of 6) or a solid blob against the edge is not a ring', () => {
    expect(judge('havannah', 4, around({ q: 0, r: 0 }).slice(0, 5))).toBeNull();
    const { board } = createGame({ id: 't', ruleset: 'havannah', size: 4 });
    // Three edge cells and their inner neighbours: no enclosed cell.
    const blob: Coord[] = [
      { q: 1, r: -3 },
      { q: 2, r: -3 },
      { q: 1, r: -2 },
      { q: 2, r: -2 },
    ];
    expect(formsRing(board, blob)).toBe(false);
  });
});

describe('Yavalath', () => {
  test('three in a row loses', () => {
    expect(
      judge('yavalath', 5, [
        [0, 0],
        [1, 0],
        [2, 0],
      ])
    ).toMatchObject({ winner: 'player_2', reason: 'three' });
  });
  test('four in a row wins, also when the same move makes a three', () => {
    expect(
      judge('yavalath', 5, [
        [0, 0],
        [1, 0],
        [3, 0],
        [2, 0],
      ])
    ).toMatchObject({ winner: 'player_1', reason: 'four' });
    expect(
      judge('yavalath', 5, [
        [0, 0],
        [1, 0],
        [3, 0],
        [2, 1],
        [2, 2],
        [2, 0],
      ])
    ).toMatchObject({ reason: 'four' });
  });
  test('gaps and two in a row are fine; diagonals use all three hex axes', () => {
    expect(
      judge('yavalath', 5, [
        [0, 0],
        [2, 0],
      ])
    ).toBeNull();
    expect(
      judge('yavalath', 5, [
        [0, 0],
        [1, -1],
        [2, -2],
      ])?.reason
    ).toBe('three');
    expect(
      judge('yavalath', 5, [
        [0, 0],
        [0, 1],
        [0, 2],
      ])?.reason
    ).toBe('three');
  });
  test('a full board without a result is a draw', () => {
    // Colour cells so no line has three in a row: (q + 2r) mod 4 in {0,1} vs {2,3}.
    const base = createGame({ id: 't', ruleset: 'yavalath', size: 5 });
    const colour = ({ q, r }: Coord): Player => ((((q + 2 * r) % 4) + 4) % 4 < 2 ? 'player_1' : 'player_2');
    const cells = boardCells(base.board);
    const last = cells.at(-1)!;
    const stones = Object.fromEntries(cells.slice(0, -1).map(c => [coordKey(c), colour(c)]));
    const state: GameState = { ...base, stones, turn: colour(last) };
    const result = applyMove(state, colour(last), { kind: 'place', ...last });
    expect(result.ok && result.state.outcome).toEqual({ winner: 'draw', reason: 'full', highlight: [] });
  });
});

describe('Cross (base 4)', () => {
  test('connecting three non-adjacent sides wins', () => {
    const path: [number, number][] = [
      [1, -3],
      [1, -2],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 0],
      [-1, 0],
      [-2, 1],
      [-3, 1],
      [2, 1],
    ];
    expect(judge('cross', 4, path)).toMatchObject({ winner: 'player_1', reason: 'cross' });
  });
  test('connecting two opposite sides loses', () => {
    const column: [number, number][] = [
      [0, -3],
      [0, -2],
      [0, -1],
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
    ];
    expect(judge('cross', 4, column)).toMatchObject({ winner: 'player_2', reason: 'opposite' });
  });
  test('two sides that are not opposite are fine', () => {
    expect(
      judge('cross', 4, [
        [1, -3],
        [1, -2],
        [1, -1],
        [1, 0],
        [1, 1],
        [1, 2],
      ])
    ).toBeNull(); // sides 0 and 2
  });
  test('corners count for both sides, and the win takes precedence over the opposite-sides loss', () => {
    // Three alternate corners joined through the centre: touches all six sides.
    const star: [number, number][] = [
      [3, -3],
      [2, -2],
      [1, -1],
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [-1, 0],
      [-2, 0],
      [-3, 0],
    ];
    expect(judge('cross', 4, star)).toMatchObject({ winner: 'player_1', reason: 'cross' });
  });
});
