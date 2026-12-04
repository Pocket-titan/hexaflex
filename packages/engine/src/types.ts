/** Axial hex coordinate. The cube coordinate s is always -q - r. */
export type Coord = { q: number; r: number };

export type Player = 'player_1' | 'player_2';

export type Role = Player | 'spectator';

export type BoardShape = 'rhombus' | 'hexagon' | 'triangle' | 'rectangle';

export type Top = 'flat' | 'pointy';

export type BoardSpec = {
  shape: BoardShape;
  /** [width, height] in hexes. For 'hexagon', width is the diameter; for 'triangle', the side length. */
  size: [width: number, height: number];
  top: Top;
};

export type Ruleset = 'hex' | 'havannah' | 'yavalath' | 'Y' | 'cross';

export type Move = { kind: 'place'; q: number; r: number } | { kind: 'swap' } | { kind: 'resign' };

export type PlayedMove = Move & { by: Player };

/** Why a game ended. */
export type OutcomeReason =
  | 'connection' // Hex: connected your two sides
  | 'y' // Y: connected all three sides
  | 'ring' // Havannah
  | 'bridge' // Havannah
  | 'fork' // Havannah
  | 'four' // Yavalath: four in a row
  | 'three' // Yavalath: the loser made three in a row
  | 'cross' // Cross: connected three non-adjacent sides
  | 'opposite' // Cross: the loser connected two opposite sides
  | 'resign'
  | 'full'; // the board filled up without a result: a draw

export type Outcome = {
  winner: Player | 'draw';
  reason: OutcomeReason;
  /** Cells to highlight: the winning (or losing) chain, line or ring. */
  highlight: Coord[];
};

export type GameState = {
  id: string;
  ruleset: Ruleset;
  /** The ruleset's size parameter (Hex: n for n×n; hexagonal boards: cells per side; Y: side length). */
  size: number;
  board: BoardSpec;
  /** Occupied cells, keyed by `coordKey`. */
  stones: Record<string, Player>;
  /** Full move log. Replaying it from an empty board reproduces the state. */
  moves: PlayedMove[];
  /** Who moved first. Alternates between rematches; players keep their colours (and Hex sides). */
  first: Player;
  turn: Player;
  outcome: Outcome | null;
};
