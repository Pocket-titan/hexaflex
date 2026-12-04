import { coordKey } from '../board.ts';
import type { Coord } from '../types.ts';
import { hexagonBoard, opponent, type RulesetDef } from './shared.ts';

const AXES: readonly Coord[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: 1, r: -1 },
];

/**
 * Yavalath. Hexagonal board (standard: 5 per side). Make four (or more) in a row to win, but making
 * three in a row (without also making four) loses. A full board is a draw.
 */
export const yavalath: RulesetDef = {
  id: 'yavalath',
  sizes: [5, 6, 7],
  defaultSize: 5,
  range: [4, 10],
  board: hexagonBoard,
  swap: 'recolor',
  evaluate: ({ stones, player, cell }) => {
    const lines = AXES.map(axis => {
      const line: Coord[] = [cell];
      for (const sign of [1, -1]) {
        for (let i = 1; ; i++) {
          const c = { q: cell.q + sign * i * axis.q, r: cell.r + sign * i * axis.r };
          if (stones[coordKey(c)] !== player) break;
          line.push(c);
        }
      }
      return line;
    });
    const four = lines.find(l => l.length >= 4);
    if (four) return { winner: player, reason: 'four', highlight: four };
    const three = lines.find(l => l.length === 3);
    if (three) return { winner: opponent(player), reason: 'three', highlight: three };
    return null;
  },
};
