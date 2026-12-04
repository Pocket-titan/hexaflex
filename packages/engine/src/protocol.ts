import type { GameRecord, WireMove } from './game.ts';
import type { Coord, Move, Player, Role, Ruleset } from './types.ts';

/**
 * Wire protocol between a client and the referee (the Bun server, or the P2P host's browser): JSON
 * strings. The referee is authoritative. To keep traffic small (it may go through a paid TURN relay),
 * the full game is sent once (`state`, as a compact GameRecord) when you join or a rematch starts;
 * after that each move is a tiny `move` delta that clients apply with the same rules engine, and
 * presence/name changes are `seats` messages.
 */

/**
 * `key` is a public one-way hash of the member's secret player_id (see `playerKey`). It lets whoever
 * referees next (P2P host handover) recognise returning players without ever seeing their secrets.
 */
export type Seat = { role: Role; name: string; online: boolean; key: string };

export type ChatMessage = { role: Role; name: string; text: string; at: number };

export type ClientMessage =
  | {
      type: 'join';
      game_id: string;
      /** Secret, persistent per browser. It is how a reconnecting player gets their seat back. */
      player_id: string;
      name: string;
      /** If set and the game doesn't exist yet, the server creates it. */
      create?: { ruleset: Ruleset; size: number };
    }
  | { type: 'move'; game_id: string; move: Move }
  | { type: 'rematch'; game_id: string }
  | { type: 'rename'; game_id: string; name: string }
  /** The cell this player's pointer is over (null when it leaves the board). Relayed, never stored. */
  | { type: 'hover'; game_id: string; cell: Coord | null }
  | { type: 'chat'; game_id: string; text: string };

export type ServerMessage =
  /** Full sync: on join, on rematch. Clients rebuild (and thereby validate) the game with `fromRecord`. */
  | { type: 'state'; game: GameRecord; seats: Seat[]; you: Role; chat: ChatMessage[] }
  /** One move; `n` is its index in the move log, so a client can detect a gap and resync. */
  | { type: 'move'; n: number; move: WireMove }
  | { type: 'seats'; seats: Seat[] }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'hover'; role: Player; cell: Coord | null }
  | { type: 'not_found'; game_id: string }
  | { type: 'error'; message: string };

export const GAME_ID_PATTERN = /^[a-z0-9-]{3,40}$/;

export const MAX_NAME_LENGTH = 24;
export const MAX_CHAT_LENGTH = 280;
/** Chat messages a room keeps (and sends to people who join). */
export const CHAT_HISTORY = 50;

/**
 * Public one-way key for a secret player_id (cyrb53, 53 bits, base36). Not cryptographic, but finding
 * another id with the same key takes ~2^53 tries, which is plenty for seats in a casual game.
 */
export function playerKey(player_id: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < player_id.length; i++) {
    const ch = player_id.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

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
