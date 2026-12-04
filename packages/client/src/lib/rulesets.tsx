import {
  boardCells,
  type Coord,
  hexagonSides,
  type Outcome,
  type Player,
  type Role,
  RULESETS,
  type Ruleset,
} from '@hexaflex/engine';
import type { ReactNode } from 'react';
import { playerName } from './players.ts';

/**
 * UI metadata per ruleset: names, size labels, how to colour the board edges, outcome messages,
 * and the rules text. Game logic lives in @hexaflex/engine (rules/); this is presentation only.
 */

/** Edge styles map to CSS classes `.edge--<style>`. */
export type EdgeStyle = 'p1' | 'p2' | 'a' | 'b' | 'corner' | 'neutral';

export type RulesetUi = {
  name: string;
  tagline: string;
  /** Short label for a size option, e.g. "11×11" or "6". */
  sizeLabel: (n: number) => string;
  /** Longer description of a size, e.g. "Hexagon, 6 per side · 91 cells". */
  sizeCaption: (n: number) => string;
  /** Style for the board side between `cell` and its off-board neighbour. */
  edge: (cell: Coord, outside: Coord, size: number) => EdgeStyle;
  /** Cells to mark specially (Havannah's corners). */
  marked?: (cell: Coord, size: number) => boolean;
  /** Show a/b/c and 1/2/3 coordinate labels (Hex). */
  labels?: boolean;
  swapHint: string;
  credit: string;
  /**
   * One-line goal shown under the game name. `colour` is the player's colour word, tinted (e.g.
   * "purple"), or null for spectators, who get a neutral version.
   */
  objective: (colour: ReactNode | null) => ReactNode;
  rules: ReactNode;
};

const P1 = () => <b className="p1">{playerName('player_1')}</b>;
const P2 = () => <b className="p2">{playerName('player_2')}</b>;

const cellCount = (ruleset: Ruleset, n: number) => boardCells(RULESETS[ruleset].board(n)).length;

/** Which side(s) of a hexagonal board an off-board neighbour lies beyond: one side, or a corner tip. */
function hexagonOutside({ q, r }: Coord, base: number): number | 'corner' {
  const R = base - 1;
  const s = -q - r;
  const beyond = [r < -R, q > R, s < -R, r > R, q < -R, s > R].flatMap((b, i) => (b ? [i] : []));
  return beyond.length === 1 ? beyond[0]! : 'corner';
}

/** Alternate two shades around a hexagonal board so its six sides are easy to tell apart. */
const alternatingSides = (_cell: Coord, outside: Coord, size: number): EdgeStyle => {
  const side = hexagonOutside(outside, size);
  return side === 'corner' ? 'corner' : side % 2 === 0 ? 'a' : 'b';
};

const SwapRule = ({ mirror = false }: { mirror?: boolean }) => (
  <>
    <li>
      <b>Swap rule:</b> moving first is an advantage, so after the first stone, the other player may <i>swap</i>: take
      that stone over{mirror ? ' (mirrored to their own sides)' : ''} instead of placing one. Then the first player
      moves again.
    </li>
    <li>In a rematch you keep your colour{mirror ? ' and your sides' : ''}; who moves first alternates.</li>
  </>
);

export const RULESET_UI: Record<Ruleset, RulesetUi> = {
  hex: {
    name: 'Hex',
    tagline: 'Connect your two sides',
    sizeLabel: n => `${n}×${n}`,
    sizeCaption: n => `${n}×${n} rhombus · ${cellCount('hex', n)} cells`,
    edge: (_cell, outside, n) => (outside.r < 0 || outside.r >= n ? 'p1' : 'p2'),
    labels: true,
    objective: c => (c ? <>Connect the {c} sides</> : 'Each player connects their two coloured sides'),
    swapHint: 'Take over the first stone, mirrored to your sides',
    credit: 'Invented by Piet Hein (1942) and, independently, John Nash (1948).',
    rules: (
      <ul>
        <li>
          Each player owns the two opposite edges in their colour: <P1 /> the purple ones, <P2 /> the cyan ones.
        </li>
        <li>Take turns placing one stone on any empty cell.</li>
        <li>
          <b>Win</b> by connecting your two edges with an unbroken chain of your stones.
        </li>
        <li>Hex can never end in a draw: someone always connects.</li>
        <SwapRule mirror />
      </ul>
    ),
  },

  havannah: {
    name: 'Havannah',
    tagline: 'Ring, bridge or fork',
    sizeLabel: n => String(n),
    sizeCaption: n => `Hexagon, ${n} per side · ${cellCount('havannah', n)} cells`,
    edge: alternatingSides,
    marked: (cell, size) => hexagonSides(cell, size).length === 2,
    objective: c => (c ? <>Make a {c} ring, bridge or fork</> : 'Make a ring, a bridge or a fork'),
    swapHint: 'Take over the first stone',
    credit: 'Invented by Christian Freeling (1979).',
    rules: (
      <ul>
        <li>Take turns placing one stone on any empty cell.</li>
        <li>
          <b>Win</b> by making one of three shapes with a connected chain of your stones:
          <ul>
            <li>
              <b>Ring:</b> a closed loop around at least one cell. The cells inside may be empty or hold any stones.
            </li>
            <li>
              <b>Bridge:</b> connect any two of the six <i>corners</i> (the shaded cells).
            </li>
            <li>
              <b>Fork:</b> connect any three of the six <i>sides</i>. Corner cells don't count as part of a side.
            </li>
          </ul>
        </li>
        <li>If the board fills up without any of these, it's a draw (very rare).</li>
        <SwapRule />
      </ul>
    ),
  },

  Y: {
    name: 'Y',
    tagline: 'Connect all three sides',
    sizeLabel: n => String(n),
    sizeCaption: n => `Triangle, ${n} per side · ${cellCount('Y', n)} cells`,
    edge: () => 'neutral',
    objective: c => (c ? <>Touch all three sides with one {c} chain</> : 'Touch all three sides with one chain'),
    swapHint: 'Take over the first stone',
    credit: 'Invented by Claude Shannon (early 1950s) and, independently, Craige Schensted and Charles Titus (1953).',
    rules: (
      <ul>
        <li>Take turns placing one stone on any empty cell.</li>
        <li>
          <b>Win</b> by connecting <i>all three</i> sides of the triangle with one chain of your stones.
        </li>
        <li>A corner cell counts as part of both sides it touches.</li>
        <li>Y can never end in a draw.</li>
        <SwapRule />
      </ul>
    ),
  },

  yavalath: {
    name: 'Yavalath',
    tagline: 'Four wins, three loses',
    sizeLabel: n => String(n),
    sizeCaption: n => `Hexagon, ${n} per side · ${cellCount('yavalath', n)} cells${n === 5 ? ' (standard)' : ''}`,
    edge: () => 'neutral',
    objective: c => (c ? <>Get four {c} in a row, but never three</> : 'Four in a row wins, three in a row loses'),
    swapHint: 'Take over the first stone',
    credit: 'Designed by Cameron Browne (2007) with his game-designing program Ludi.',
    rules: (
      <ul>
        <li>Take turns placing one stone on any empty cell.</li>
        <li>
          <b>Win</b> by making a line of <b>four</b> (or more) of your stones in a row.
        </li>
        <li>
          <b>Lose</b> if you make a line of exactly <b>three</b>, unless the same move also makes four.
        </li>
        <li>Lines run in all three directions of the grid; a gap breaks a line.</li>
        <li>Tip: try to leave your opponent only moves that make three.</li>
        <li>If the board fills up, it's a draw.</li>
        <SwapRule />
      </ul>
    ),
  },

  cross: {
    name: 'Cross',
    tagline: 'Three sides, but never opposite',
    sizeLabel: n => String(n),
    sizeCaption: n => `Hexagon, ${n} per side · ${cellCount('cross', n)} cells`,
    edge: alternatingSides,
    objective: c =>
      c ? (
        <>Join three same-shade sides in {c}, never two opposite ones</>
      ) : (
        'Join three same-shade sides, never two opposite ones'
      ),
    swapHint: 'Take over the first stone',
    credit: 'Designed by Cameron Browne (2008).',
    rules: (
      <ul>
        <li>Take turns placing one stone on any empty cell.</li>
        <li>
          <b>Win</b> by connecting three <i>non-adjacent</i> sides (every other side, so three sides of the same shade)
          with one chain of your stones.
        </li>
        <li>
          <b>Lose</b> if one of your chains connects two <i>opposite</i> sides, unless it also connects three
          non-adjacent sides.
        </li>
        <li>A corner cell belongs to both sides that meet there.</li>
        <li>Cross can never end in a draw.</li>
        <SwapRule />
      </ul>
    ),
  },
};

const REASON_TEXT: Record<Outcome['reason'], (winner: string, loser: string) => string> = {
  connection: w => `${w} connected ${w === 'You' ? 'your' : 'their'} two sides.`,
  y: w => `${w} connected all three sides.`,
  ring: w => `${w} made a ring.`,
  bridge: w => `${w} built a bridge between two corners.`,
  fork: w => `${w} connected three sides with a fork.`,
  four: w => `${w} made four in a row.`,
  three: (_w, l) => `${l} made three in a row.`,
  cross: w => `${w} connected three non-adjacent sides.`,
  opposite: (_w, l) => `${l} connected two opposite sides.`,
  resign: (_w, l) => `${l} resigned.`,
  full: () => 'The board is full.',
};

/** Headline and explanation for a finished game, from `you`'s point of view. */
export function describeOutcome(outcome: Outcome, you: Role, nameOf: (p: Player) => string) {
  if (outcome.winner === 'draw') return { headline: "It's a draw.", detail: REASON_TEXT.full('', '') };
  const winner = outcome.winner;
  const loser: Player = winner === 'player_1' ? 'player_2' : 'player_1';
  const headline = winner === you ? 'You win! 🎉' : loser === you ? 'You lose.' : `${nameOf(winner)} wins!`;
  const label = (p: Player) => (p === you ? 'You' : nameOf(p));
  return { headline, detail: REASON_TEXT[outcome.reason](label(winner), label(loser)) };
}
