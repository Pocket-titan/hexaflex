import type { Coord, GameState, Move, Player, Role } from './types.ts';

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
  | { type: 'rename'; game_id: string; name: string }
  /** The cell this player's pointer is over (null when it leaves the board). Relayed, never stored. */
  | { type: 'hover'; game_id: string; cell: Coord | null };

export type ServerMessage =
  | { type: 'state'; game: GameState; seats: Seat[]; you: Role }
  | { type: 'hover'; role: Player; cell: Coord | null }
  | { type: 'not_found'; game_id: string }
  | { type: 'error'; message: string };

export const GAME_ID_PATTERN = /^[a-z0-9-]{3,40}$/;

export const MAX_NAME_LENGTH = 24;

const ADJECTIVES = [
  'agile',
  'amber',
  'bold',
  'brave',
  'breezy',
  'bright',
  'brisk',
  'bubbly',
  'calm',
  'cheeky',
  'chill',
  'clever',
  'cosmic',
  'cozy',
  'crafty',
  'curious',
  'daring',
  'dapper',
  'dizzy',
  'dreamy',
  'eager',
  'fancy',
  'fearless',
  'fluffy',
  'frosty',
  'fuzzy',
  'gentle',
  'giddy',
  'golden',
  'happy',
  'hasty',
  'humble',
  'jolly',
  'jumpy',
  'keen',
  'kind',
  'lively',
  'lucky',
  'mellow',
  'merry',
  'misty',
  'nimble',
  'noble',
  'peppy',
  'plucky',
  'polite',
  'proud',
  'quick',
  'quiet',
  'rapid',
  'rosy',
  'rusty',
  'shy',
  'silly',
  'sleepy',
  'snappy',
  'sneaky',
  'sparkly',
  'spicy',
  'sunny',
  'swift',
  'tidy',
  'witty',
  'zesty',
] as const;

const ANIMALS = [
  'alpaca',
  'badger',
  'beaver',
  'bison',
  'bobcat',
  'camel',
  'cobra',
  'condor',
  'cougar',
  'coyote',
  'crane',
  'dingo',
  'dolphin',
  'donkey',
  'eagle',
  'falcon',
  'ferret',
  'finch',
  'gazelle',
  'gecko',
  'gibbon',
  'goose',
  'gopher',
  'heron',
  'hippo',
  'husky',
  'ibex',
  'iguana',
  'jackal',
  'jaguar',
  'koala',
  'lemur',
  'leopard',
  'lizard',
  'llama',
  'lynx',
  'magpie',
  'marmot',
  'meerkat',
  'moose',
  'newt',
  'ocelot',
  'octopus',
  'okapi',
  'otter',
  'owl',
  'panda',
  'parrot',
  'pelican',
  'penguin',
  'puffin',
  'quokka',
  'rabbit',
  'raccoon',
  'raven',
  'salmon',
  'seal',
  'sloth',
  'tapir',
  'tiger',
  'toucan',
  'turtle',
  'walrus',
  'yak',
] as const;

/**
 * Short, readable, URL-safe game ids, like "brave-otter". 64 × 64 ≈ 4,000 combinations: plenty while
 * few games run at once, but a collision is possible (it would join the other game), so grow the
 * lists if Hexaflex gets busy.
 */
export function randomGameId(): string {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]!;
  return `${pick(ADJECTIVES)}-${pick(ANIMALS)}`;
}
