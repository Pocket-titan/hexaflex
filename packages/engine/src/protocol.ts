import type { GameState, Move, Role } from './types.ts';

/**
 * Wire protocol between the client and the game server: JSON over a single WebSocket at /ws.
 * The server is authoritative. It runs `applyMove` and broadcasts the resulting state.
 */

export type Seat = { role: Role; name: string; online: boolean };

export type ClientMessage =
  | {
      type: 'join';
      game_id: string;
      /** Secret, persistent per browser. It is how a reconnecting player gets their seat back. */
      player_id: string;
      name: string;
      /** If set and the game doesn't exist yet, the server creates it. */
      create?: { size: number };
    }
  | { type: 'move'; game_id: string; move: Move }
  | { type: 'rematch'; game_id: string }
  | { type: 'rename'; game_id: string; name: string };

export type ServerMessage =
  | { type: 'state'; game: GameState; seats: Seat[]; you: Role }
  | { type: 'not_found'; game_id: string }
  | { type: 'error'; message: string };

export const GAME_ID_PATTERN = /^[a-z0-9-]{3,40}$/;

export const MAX_NAME_LENGTH = 24;

/** Short, readable, URL-safe game ids, like "brave-otter-42". */
export function randomGameId(): string {
  const adjectives = ['brave', 'calm', 'clever', 'eager', 'fuzzy', 'happy', 'lucky', 'quick', 'shy', 'witty'];
  const animals = ['otter', 'panda', 'heron', 'lynx', 'koala', 'gecko', 'bison', 'raven', 'tapir', 'yak'];
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]!;
  return `${pick(adjectives)}-${pick(animals)}-${Math.floor(Math.random() * 90 + 10)}`;
}
