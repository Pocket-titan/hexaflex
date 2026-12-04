import { groupOf, type RulesetDef } from './shared.ts';

/**
 * Hex. n×n rhombus. player_1 connects top (r = 0) and bottom (r = n - 1); player_2 connects left
 * (q = 0) and right (q = n - 1). Cannot end in a draw.
 */
export const hex: RulesetDef = {
  id: 'hex',
  sizes: [7, 9, 11, 13, 19],
  defaultSize: 11,
  range: [3, 25],
  board: n => ({ shape: 'rhombus', size: [n, n], top: 'pointy' }),
  swap: 'mirror',
  evaluate: ({ size: n, stones, player, cell }) => {
    const group = groupOf(stones, cell, player);
    const [start, end] =
      player === 'player_1'
        ? [group.some(c => c.r === 0), group.some(c => c.r === n - 1)]
        : [group.some(c => c.q === 0), group.some(c => c.q === n - 1)];
    return start && end ? { winner: player, reason: 'connection', highlight: group } : null;
  },
};
