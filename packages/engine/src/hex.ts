import { coordKey, isOnBoard, neighbors, parseKey } from './board.ts';
import type { BoardSpec, Coord, GameState, Move, Player } from './types.ts';

/**
 * Hex rules.
 *
 * - The board is an n×n rhombus (pointy top). Cells have q in [0, n) and r in [0, n).
 * - player_1 (red) moves first and connects the top edge (r = 0) to the bottom edge (r = n - 1).
 * - player_2 (blue) connects the left edge (q = 0) to the right edge (q = n - 1).
 * - Swap rule: as their first move, player_2 may swap. The red stone is replaced by a blue stone
 *   mirrored across the long diagonal ((q, r) -> (r, q)), and it is red's turn again.
 * - Either player may resign at any time. Hex cannot end in a draw.
 */

export const HEX_SIZES = [7, 9, 11, 13, 19] as const;
export const DEFAULT_HEX_SIZE = 11;

export const opponent = (player: Player): Player => (player === 'player_1' ? 'player_2' : 'player_1');

export function createHexGame({ id, size = DEFAULT_HEX_SIZE }: { id: string; size?: number }): GameState {
  if (!Number.isInteger(size) || size < 3 || size > 25) {
    throw new Error(`Invalid board size: ${size}`);
  }

  return {
    id,
    ruleset: 'hex',
    board: { shape: 'rhombus', size: [size, size], top: 'pointy' },
    stones: {},
    moves: [],
    turn: 'player_1',
    winner: null,
    winning_chain: null,
  };
}

/** Which board edges a player must connect. */
export function edgesOf(board: BoardSpec, player: Player): [start: (c: Coord) => boolean, end: (c: Coord) => boolean] {
  const [width, height] = board.size;
  return player === 'player_1' ? [c => c.r === 0, c => c.r === height - 1] : [c => c.q === 0, c => c.q === width - 1];
}

/**
 * Returns the chain of `player`'s stones that connects their two edges, or null if there is none.
 * The chain is the whole connected group, which is what the UI highlights.
 */
export function findWinningChain(board: BoardSpec, stones: Record<string, Player>, player: Player): Coord[] | null {
  const [isStart, isEnd] = edgesOf(board, player);
  const seen = new Set<string>();

  for (const [key, owner] of Object.entries(stones)) {
    if (owner !== player || seen.has(key) || !isStart(parseKey(key))) continue;

    // Flood fill the group that touches the start edge.
    const group: Coord[] = [];
    const stack = [key];
    seen.add(key);
    let reachesEnd = false;

    while (stack.length > 0) {
      const current = parseKey(stack.pop()!);
      group.push(current);
      if (isEnd(current)) reachesEnd = true;

      for (const n of neighbors(current)) {
        const nk = coordKey(n);
        if (!seen.has(nk) && stones[nk] === player) {
          seen.add(nk);
          stack.push(nk);
        }
      }
    }

    if (reachesEnd) return group;
  }

  return null;
}

export type MoveResult = { ok: true; state: GameState } | { ok: false; error: string };

/** Pure reducer: validates `move` by `player` and returns the next state. Never mutates `state`. */
export function applyMove(state: GameState, player: Player, move: Move): MoveResult {
  if (state.winner) return { ok: false, error: 'The game is over' };

  if (move.kind === 'resign') {
    return {
      ok: true,
      state: { ...state, moves: [...state.moves, { ...move, by: player }], winner: opponent(player) },
    };
  }

  if (state.turn !== player) return { ok: false, error: 'It is not your turn' };

  if (move.kind === 'swap') {
    const first = state.moves[0];
    if (state.moves.length !== 1 || player !== 'player_2' || first?.kind !== 'place') {
      return { ok: false, error: 'Swapping is only allowed as the second move of the game' };
    }
    const mirrored = coordKey({ q: first.r, r: first.q });
    return {
      ok: true,
      state: {
        ...state,
        stones: { [mirrored]: 'player_2' },
        moves: [...state.moves, { ...move, by: player }],
        turn: 'player_1',
      },
    };
  }

  const cell = { q: move.q, r: move.r };
  if (!Number.isInteger(cell.q) || !Number.isInteger(cell.r) || !isOnBoard(state.board, cell)) {
    return { ok: false, error: 'That cell is not on the board' };
  }
  const key = coordKey(cell);
  if (state.stones[key]) return { ok: false, error: 'That cell is already taken' };

  const stones = { ...state.stones, [key]: player };
  const winning_chain = findWinningChain(state.board, stones, player);

  return {
    ok: true,
    state: {
      ...state,
      stones,
      moves: [...state.moves, { kind: 'place', q: cell.q, r: cell.r, by: player }],
      turn: opponent(player),
      winner: winning_chain ? player : null,
      winning_chain,
    },
  };
}

/** Rebuilds a game from its move log. Useful for replays, and for syncing peers. */
export function replay(initial: GameState, moves: GameState['moves']): MoveResult {
  let state = initial;
  for (const { by, ...move } of moves) {
    const result = applyMove(state, by, move as Move);
    if (!result.ok) return result;
    state = result.state;
  }
  return { ok: true, state };
}

export const canSwap = (state: GameState, player: Player | 'spectator'): boolean =>
  !state.winner && player === 'player_2' && state.turn === 'player_2' && state.moves.length === 1;

const sortedKeys = (cells: { q: number; r: number }[] | null) => (cells ? cells.map(coordKey).sort() : null);
const sortedStones = (stones: Record<string, Player>) => Object.entries(stones).sort(([a], [b]) => a.localeCompare(b));

/**
 * True if `state` is exactly what replaying its own move log produces. Peer-to-peer guests use this to
 * reject a host that sends a doctored state (stones out of nowhere, a fake winner, and so on).
 */
export function verifyState(state: GameState): boolean {
  let initial: GameState;
  try {
    initial = createHexGame({ id: state.id, size: state.board.size[0] });
  } catch {
    return false;
  }
  if (JSON.stringify(initial.board) !== JSON.stringify(state.board)) return false;

  const result = replay(initial, state.moves);
  if (!result.ok) return false;
  const r = result.state;
  return (
    r.turn === state.turn &&
    r.winner === state.winner &&
    JSON.stringify(sortedStones(r.stones)) === JSON.stringify(sortedStones(state.stones)) &&
    JSON.stringify(sortedKeys(r.winning_chain)) === JSON.stringify(sortedKeys(state.winning_chain))
  );
}

/**
 * True if `next` may follow `prev`: either it extends prev's move log (history can't be rewritten),
 * or it's a fresh rematch after a finished game.
 */
export function isValidSuccessor(prev: GameState | undefined, next: GameState): boolean {
  if (!verifyState(next)) return false;
  if (!prev || prev.id !== next.id) return true;
  if (next.moves.length === 0 && (prev.winner || prev.moves.length === 0)) return true;
  if (next.moves.length < prev.moves.length) return false;
  return prev.moves.every((m, i) => JSON.stringify(m) === JSON.stringify(next.moves[i]));
}
