import { boardCells, coordKey, isOnBoard, neighbors } from '../board.ts';
import type { BoardSpec, Coord } from '../types.ts';
import { groupOf, hexagonBoard, hexagonSides, type RulesetDef } from './shared.ts';

/**
 * True if `group` forms a ring: a closed loop around at least one cell. The enclosed cells may be
 * empty or hold stones of either colour (Freeling's rules), so a solid "flower" of 7 counts.
 */
export function formsRing(board: BoardSpec, group: Coord[]): boolean {
  const walls = new Set(group.map(coordKey));
  const cells = boardCells(board);

  // Flood from the outside (board-edge cells that aren't walls) through everything that isn't a wall.
  const outside = new Set<string>();
  const stack: Coord[] = [];
  for (const c of cells) {
    const k = coordKey(c);
    if (!walls.has(k) && neighbors(c).some(n => !isOnBoard(board, n))) {
      outside.add(k);
      stack.push(c);
    }
  }
  while (stack.length > 0) {
    for (const n of neighbors(stack.pop()!)) {
      const nk = coordKey(n);
      if (isOnBoard(board, n) && !walls.has(nk) && !outside.has(nk)) {
        outside.add(nk);
        stack.push(n);
      }
    }
  }
  // Any non-wall cell the outside can't reach is enclosed.
  if (cells.some(c => !walls.has(coordKey(c)) && !outside.has(coordKey(c)))) return true;
  // A ring around cells that are all our own stones: some group cell is entirely surrounded by the group.
  return group.some(c => neighbors(c).every(n => walls.has(coordKey(n))));
}

/**
 * Havannah. Hexagonal board. Win with a ring (loop around ≥1 cell), a bridge (connect two of the six
 * corners) or a fork (connect three of the six sides; corner cells belong to no side). A full board
 * without any of those is a draw (very rare).
 */
export const havannah: RulesetDef = {
  id: 'havannah',
  sizes: [4, 5, 6, 8, 10],
  defaultSize: 6,
  range: [3, 12],
  board: hexagonBoard,
  swap: 'recolor',
  evaluate: ({ board, size: base, stones, player, cell }) => {
    const group = groupOf(stones, cell, player);
    let corners = 0;
    const sides = new Set<number>();
    for (const c of group) {
      const s = hexagonSides(c, base);
      if (s.length === 2) corners++;
      else if (s.length === 1) sides.add(s[0]!);
    }
    if (corners >= 2) return { winner: player, reason: 'bridge', highlight: group };
    if (sides.size >= 3) return { winner: player, reason: 'fork', highlight: group };
    if (group.length >= 6 && formsRing(board, group)) return { winner: player, reason: 'ring', highlight: group };
    return null;
  },
};
