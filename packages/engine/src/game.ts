import { boardCells, coordKey, isOnBoard } from './board.ts';
import { DEFAULT_RULESET, opponent, RULESETS } from './rules/index.ts';
import type { GameState, Move, PlayedMove, Player, Ruleset } from './types.ts';

/**
 * The generic game reducer. Ruleset-specific bits (board shape, swap style, win/lose conditions) come
 * from `RULESETS`; everything else (turns, swap timing, resigning, draws on a full board) is shared.
 */

export function createGame({
  id,
  ruleset = DEFAULT_RULESET,
  size,
  first = 'player_1',
}: {
  id: string;
  ruleset?: Ruleset;
  size?: number;
  first?: Player;
}): GameState {
  const def = RULESETS[ruleset];
  if (!def) throw new Error(`Unknown ruleset: ${ruleset}`);
  const n = size ?? def.defaultSize;
  if (!Number.isInteger(n) || n < def.range[0] || n > def.range[1]) {
    throw new Error(`Invalid board size: ${n}`);
  }
  if (first !== 'player_1' && first !== 'player_2') throw new Error(`Invalid first player: ${first}`);
  return {
    id,
    ruleset,
    size: n,
    board: def.board(n),
    stones: {},
    moves: [],
    first,
    turn: first,
    outcome: null,
  };
}

export type MoveResult = { ok: true; state: GameState } | { ok: false; error: string };

/** Pure reducer: validates `move` by `player` and returns the next state. Never mutates `state`. */
export function applyMove(state: GameState, player: Player, move: Move): MoveResult {
  if (state.outcome) return { ok: false, error: 'The game is over' };
  const def = RULESETS[state.ruleset];

  if (move.kind === 'resign') {
    return {
      ok: true,
      state: {
        ...state,
        moves: [...state.moves, { kind: 'resign', by: player }],
        outcome: { winner: opponent(player), reason: 'resign', highlight: [] },
      },
    };
  }

  if (state.turn !== player) return { ok: false, error: 'It is not your turn' };

  if (move.kind === 'swap') {
    // The swap (pie) rule: whoever moves second may take over the first stone instead of placing one.
    const first = state.moves[0];
    if (state.moves.length !== 1 || player === state.first || first?.kind !== 'place') {
      return { ok: false, error: 'Swapping is only allowed as the second move of the game' };
    }
    const cell = def.swap === 'mirror' ? { q: first.r, r: first.q } : { q: first.q, r: first.r };
    return {
      ok: true,
      state: {
        ...state,
        stones: { [coordKey(cell)]: player },
        moves: [...state.moves, { kind: 'swap', by: player }],
        turn: state.first,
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
  let outcome = def.evaluate({ board: state.board, size: state.size, stones, player, cell });
  if (!outcome && Object.keys(stones).length === boardCells(state.board).length) {
    outcome = { winner: 'draw', reason: 'full', highlight: [] };
  }

  return {
    ok: true,
    state: {
      ...state,
      stones,
      moves: [...state.moves, { kind: 'place', q: cell.q, r: cell.r, by: player }],
      turn: opponent(player),
      outcome,
    },
  };
}

/** Rebuilds a game from its move log. Useful for replays, and for syncing peers. */
export function replay(initial: GameState, moves: PlayedMove[]): MoveResult {
  let state = initial;
  for (const { by, ...move } of moves) {
    const result = applyMove(state, by, move as Move);
    if (!result.ok) return result;
    state = result.state;
  }
  return { ok: true, state };
}

export const canSwap = (state: GameState, player: Player | 'spectator'): boolean =>
  !state.outcome &&
  player !== 'spectator' &&
  player !== state.first &&
  state.turn === player &&
  state.moves.length === 1;

// ---------- compact wire format ----------

/**
 * A move on the wire: "q,r" (place, by whoever's turn it is), "s" (swap, by whoever's turn it is),
 * or "r1" / "r2" (resign by player 1 / 2, possibly out of turn). About 5 bytes instead of ~45.
 */
export type WireMove = string;

/** A whole game on the wire: its setup plus the move log. Everything else is derived by replaying. */
export type GameRecord = { id: string; ruleset: Ruleset; size: number; first?: Player; moves: WireMove[] };

export function encodeMove(move: PlayedMove): WireMove {
  if (move.kind === 'place') return `${move.q},${move.r}`;
  if (move.kind === 'swap') return 's';
  return move.by === 'player_1' ? 'r1' : 'r2';
}

/** Decodes a wire move in the context of `state` (whose turn it is decides who placed/swapped). */
export function decodeMove(state: GameState, wire: WireMove): PlayedMove | null {
  if (wire === 's') return { kind: 'swap', by: state.turn };
  if (wire === 'r1') return { kind: 'resign', by: 'player_1' };
  if (wire === 'r2') return { kind: 'resign', by: 'player_2' };
  const m = /^(-?\d+),(-?\d+)$/.exec(wire);
  return m ? { kind: 'place', q: Number(m[1]), r: Number(m[2]), by: state.turn } : null;
}

export const toRecord = (state: GameState): GameRecord => ({
  id: state.id,
  ruleset: state.ruleset,
  size: state.size,
  first: state.first,
  moves: state.moves.map(encodeMove),
});

/** Applies one wire move. */
export function applyWireMove(state: GameState, wire: WireMove): MoveResult {
  const move = decodeMove(state, wire);
  if (!move) return { ok: false, error: 'Malformed move' };
  const { by, ...rest } = move;
  return applyMove(state, by, rest as Move);
}

/** Rebuilds (and thereby validates) a full game from a record. */
export function fromRecord(record: GameRecord): MoveResult {
  let state: GameState;
  try {
    state = createGame({
      id: record.id,
      ruleset: record.ruleset,
      size: record.size,
      first: record.first ?? 'player_1',
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (!Array.isArray(record.moves)) return { ok: false, error: 'Malformed record' };
  for (const wire of record.moves) {
    const result = applyWireMove(state, String(wire));
    if (!result.ok) return result;
    state = result.state;
  }
  return { ok: true, state };
}

/**
 * True if `next` may follow `prev` (both already validated, e.g. via `fromRecord`): it extends prev's
 * move log, or it's a fresh rematch after a finished game. Guards against a host rewriting history.
 */
export function isValidSuccessor(prev: GameState | undefined, next: GameState): boolean {
  if (!prev || prev.id !== next.id) return true;
  if (next.moves.length === 0 && (prev.outcome || prev.moves.length === 0)) return true;
  if (next.ruleset !== prev.ruleset || next.size !== prev.size || next.first !== prev.first) return false;
  if (next.moves.length < prev.moves.length) return false;
  return prev.moves.every((m, i) => encodeMove(m) === encodeMove(next.moves[i]!));
}
