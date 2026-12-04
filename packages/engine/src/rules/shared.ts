import { coordKey, neighbors, parseKey } from '../board.ts';
import type { BoardSpec, Coord, Outcome, Player, Ruleset } from '../types.ts';

/** What a ruleset needs to judge a position right after `player` placed a stone on `cell`. */
export type EvaluateContext = {
  board: BoardSpec;
  size: number;
  stones: Record<string, Player>;
  player: Player;
  cell: Coord;
};

export type RulesetDef = {
  id: Ruleset;
  /** Size options to offer in the UI, and the default. */
  sizes: readonly number[];
  defaultSize: number;
  /** Accepted size range (wider than `sizes`, e.g. for tests). */
  range: [min: number, max: number];
  board: (size: number) => BoardSpec;
  /**
   * How the swap (pie) rule works. 'mirror' (Hex): the stone moves to its mirror image, because the
   * board edges belong to the players. 'recolor': the stone simply changes colour.
   */
  swap: 'mirror' | 'recolor';
  /** Judge the position after a placement: an outcome, or null to play on. Only the new stone's group/lines can have changed. */
  evaluate: (ctx: EvaluateContext) => Outcome | null;
};

export const opponent = (player: Player): Player => (player === 'player_1' ? 'player_2' : 'player_1');

/** The connected group of `player`'s stones containing `start`. */
export function groupOf(stones: Record<string, Player>, start: Coord, player: Player): Coord[] {
  const startKey = coordKey(start);
  if (stones[startKey] !== player) return [];
  const seen = new Set([startKey]);
  const stack = [startKey];
  const group: Coord[] = [];
  while (stack.length > 0) {
    const current = parseKey(stack.pop()!);
    group.push(current);
    for (const n of neighbors(current)) {
      const nk = coordKey(n);
      if (!seen.has(nk) && stones[nk] === player) {
        seen.add(nk);
        stack.push(nk);
      }
    }
  }
  return group;
}

/**
 * The sides of a hexagonal board (cells per side = `base`) that `cell` lies on, as indices 0–5 in
 * order around the board, so side i is opposite side i + 3 and adjacent to i ± 1. Edge cells lie on
 * one side; the six corner cells lie on two; interior cells on none.
 */
export function hexagonSides({ q, r }: Coord, base: number): number[] {
  const R = base - 1;
  const s = -q - r;
  const sides: number[] = [];
  if (r === -R) sides.push(0);
  if (q === R) sides.push(1);
  if (s === -R) sides.push(2);
  if (r === R) sides.push(3);
  if (q === -R) sides.push(4);
  if (s === R) sides.push(5);
  return sides;
}

/** The sides of a triangular board (side length n) that `cell` lies on: 0 (q = 0), 1 (s = 0), 2 (bottom). */
export function triangleSides({ q, r }: Coord, n: number): number[] {
  const sides: number[] = [];
  if (q === 0) sides.push(0);
  if (q + r === 0) sides.push(1);
  if (r === n - 1) sides.push(2);
  return sides;
}

export const hexagonBoard = (base: number): BoardSpec => ({
  shape: 'hexagon',
  size: [2 * base - 1, 2 * base - 1],
  top: 'pointy',
});
