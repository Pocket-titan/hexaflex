/** Axial hex coordinate. The cube coordinate s is always -q - r. */
export type Coord = { q: number; r: number };

export type Player = 'player_1' | 'player_2';

export type Role = Player | 'spectator';

export type BoardShape = 'rhombus' | 'hexagon' | 'rectangle';

export type Top = 'flat' | 'pointy';

export type BoardSpec = {
  shape: BoardShape;
  /** [width, height] in hexes. For 'hexagon', width is the diameter. */
  size: [width: number, height: number];
  top: Top;
};

/** Only Hex is implemented. Havannah, Yavalath, Y and Cross are candidates for later. */
export type Ruleset = 'hex';

export type Move = { kind: 'place'; q: number; r: number } | { kind: 'swap' } | { kind: 'resign' };

export type PlayedMove = Move & { by: Player };

export type GameState = {
  id: string;
  ruleset: Ruleset;
  board: BoardSpec;
  /** Occupied cells, keyed by `coordKey`. */
  stones: Record<string, Player>;
  /** Full move log. Replaying it from an empty board reproduces the state. */
  moves: PlayedMove[];
  turn: Player;
  winner: Player | null;
  /** The cells of the winning chain, when the game was won by connection. */
  winning_chain: Coord[] | null;
};
