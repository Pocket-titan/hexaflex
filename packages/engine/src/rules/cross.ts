import { groupOf, hexagonBoard, hexagonSides, opponent, type RulesetDef } from './shared.ts';

/**
 * Cross (Cameron Browne, 2008). Hexagonal board. Win by connecting three non-adjacent sides (every
 * other side: 0-2-4 or 1-3-5) with one group; lose by connecting two opposite sides without also
 * connecting three non-adjacent ones. Corner cells belong to both sides that meet there. No draws.
 */
export const cross: RulesetDef = {
  id: 'cross',
  sizes: [5, 6, 7, 8],
  defaultSize: 6,
  range: [3, 12],
  board: hexagonBoard,
  swap: 'recolor',
  evaluate: ({ size: base, stones, player, cell }) => {
    const group = groupOf(stones, cell, player);
    const sides = new Set(group.flatMap(c => hexagonSides(c, base)));
    const has = (...xs: number[]) => xs.every(x => sides.has(x));
    if (has(0, 2, 4) || has(1, 3, 5)) return { winner: player, reason: 'cross', highlight: group };
    if (has(0, 3) || has(1, 4) || has(2, 5)) return { winner: opponent(player), reason: 'opposite', highlight: group };
    return null;
  },
};
