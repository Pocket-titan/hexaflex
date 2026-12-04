import { groupOf, type RulesetDef, triangleSides } from './shared.ts';

/** Y. Triangular board; connect all three sides with one group. Corner cells count for both of their sides. No draws. */
export const y: RulesetDef = {
  id: 'Y',
  sizes: [7, 9, 11, 13, 15],
  defaultSize: 11,
  range: [3, 25],
  board: n => ({ shape: 'triangle', size: [n, n], top: 'pointy' }),
  swap: 'recolor',
  evaluate: ({ size: n, stones, player, cell }) => {
    const group = groupOf(stones, cell, player);
    const sides = new Set(group.flatMap(c => triangleSides(c, n)));
    return sides.size === 3 ? { winner: player, reason: 'y', highlight: group } : null;
  },
};
