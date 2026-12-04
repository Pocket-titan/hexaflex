import { isOnBoard } from './board.ts';
import { applyMove, createGame, encodeMove, fromRecord, type GameRecord, toRecord } from './game.ts';
import {
  CHAT_HISTORY,
  type ChatMessage,
  type ClientMessage,
  GAME_ID_PATTERN,
  MAX_CHAT_LENGTH,
  MAX_NAME_LENGTH,
  playerKey,
  type Seat,
  type ServerMessage,
} from './protocol.ts';
import { isRuleset, opponent } from './rules/index.ts';
import type { GameState, Role } from './types.ts';

/**
 * The game referee: an in-memory registry of rooms that turns ClientMessages into ServerMessages.
 * It runs on the Bun server, and in the host's browser for peer-to-peer games.
 */

/** Anything we can send a string to: a Bun ServerWebSocket, a WebRTC peer, a local loopback, a test fake. */
export type Conn = { send(data: string): unknown; data: ConnData };
export type ConnData = {
  /** `playerKey(player_id)`: members are keyed by it, so the secret itself is never stored or shared. */
  key?: string;
  game_id?: string;
  /** Timestamps of recent chat messages, for rate limiting. */
  chatTimes?: number[];
};

type Member = { role: Role; name: string };

type Room = {
  state: GameState;
  /** player key -> seat. Spectators are recorded too, so their names survive reconnects. */
  members: Map<string, Member>;
  conns: Set<Conn>;
  chat: ChatMessage[];
  touched: number;
};

/** A room minus its live connections, for persisting a hosted game or handing it over to a new P2P host. */
export type RoomSnapshot = {
  record: GameRecord;
  members: [key: string, member: Member][];
  chat?: ChatMessage[];
  touched: number;
};

const GAME_TTL_MS = 24 * 60 * 60 * 1000;
const CHAT_RATE = { count: 5, perMs: 10_000 };

const cleanName = (name: unknown): string => (typeof name === 'string' ? name.trim().slice(0, MAX_NAME_LENGTH) : '');
const cleanChat = (text: unknown): string =>
  typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT_LENGTH) : '';

/** In-memory game registry. State is lost when the process ends unless you persist snapshots. */
export class Games {
  private rooms = new Map<string, Room>();

  /** `onChange` fires after every state, seat or chat change, e.g. to persist a snapshot. */
  constructor(private readonly options: { onChange?: (game_id: string) => void } = {}) {}

  snapshot(game_id: string): RoomSnapshot | undefined {
    const room = this.rooms.get(game_id);
    if (!room) return undefined;
    return {
      record: toRecord(room.state),
      members: [...room.members.entries()].map(([key, m]) => [key, { ...m }]),
      chat: [...room.chat],
      touched: room.touched,
    };
  }

  /** Restores a snapshot; returns false (and does nothing) if it's invalid or from an older format. */
  restore(snapshot: RoomSnapshot): boolean {
    const result = snapshot?.record ? fromRecord(snapshot.record) : undefined;
    if (!result?.ok || !Array.isArray(snapshot.members)) return false;
    this.rooms.set(result.state.id, {
      state: result.state,
      members: new Map(snapshot.members.map(([key, m]) => [key, { role: m.role, name: m.name }])),
      conns: new Set(),
      chat: Array.isArray(snapshot.chat) ? snapshot.chat.slice(-CHAT_HISTORY) : [],
      touched: snapshot.touched,
    });
    return true;
  }

  handle(conn: Conn, raw: string): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return send(conn, { type: 'error', message: 'Malformed message' });
    }
    if (!msg || typeof msg !== 'object' || typeof msg.game_id !== 'string') {
      return send(conn, { type: 'error', message: 'Malformed message' });
    }

    switch (msg.type) {
      case 'join':
        return this.join(conn, msg);
      case 'move':
        return this.move(conn, msg);
      case 'rematch':
        return this.rematch(conn, msg);
      case 'rename':
        return this.rename(conn, msg);
      case 'hover':
        return this.hover(conn, msg);
      case 'chat':
        return this.chat(conn, msg);
      default:
        return send(conn, { type: 'error', message: 'Unknown message type' });
    }
  }

  disconnect(conn: Conn): void {
    const room = conn.data.game_id ? this.rooms.get(conn.data.game_id) : undefined;
    if (!room) return;
    room.conns.delete(conn);
    room.touched = Date.now();
    this.broadcastSeats(room);
  }

  /** Drops games nobody is connected to and that haven't been touched for a day. */
  sweep(now = Date.now()): void {
    for (const [id, room] of this.rooms) {
      if (room.conns.size === 0 && now - room.touched > GAME_TTL_MS) this.rooms.delete(id);
    }
  }

  get size(): number {
    return this.rooms.size;
  }

  private join(conn: Conn, msg: Extract<ClientMessage, { type: 'join' }>): void {
    const { game_id, player_id } = msg;
    if (!GAME_ID_PATTERN.test(game_id)) return send(conn, { type: 'error', message: 'Invalid game id' });
    if (typeof player_id !== 'string' || player_id.length < 8 || player_id.length > 64) {
      return send(conn, { type: 'error', message: 'Invalid player id' });
    }

    let room = this.rooms.get(game_id);
    if (!room) {
      if (!msg.create) return send(conn, { type: 'not_found', game_id });
      const { ruleset, size } = msg.create;
      if (!isRuleset(ruleset)) return send(conn, { type: 'error', message: 'Unknown ruleset' });
      let state: GameState;
      try {
        state = createGame({ id: game_id, ruleset, size });
      } catch (e) {
        return send(conn, { type: 'error', message: (e as Error).message });
      }
      room = { state, members: new Map(), conns: new Set(), chat: [], touched: Date.now() };
      this.rooms.set(game_id, room);
    }

    // A connection is in at most one game.
    if (conn.data.game_id && conn.data.game_id !== game_id) this.disconnect(conn);

    const key = playerKey(player_id);
    let member = room.members.get(key);
    if (!member) {
      const taken = new Set([...room.members.values()].map(m => m.role));
      const role: Role = !taken.has('player_1') ? 'player_1' : !taken.has('player_2') ? 'player_2' : 'spectator';
      member = { role, name: '' };
      room.members.set(key, member);
    }
    const name = cleanName(msg.name);
    if (name) member.name = name;

    conn.data = { key, game_id };
    room.conns.add(conn);
    room.touched = Date.now();
    this.sendState(room, conn);
    this.broadcastSeats(room, conn);
  }

  private move(conn: Conn, msg: Extract<ClientMessage, { type: 'move' }>): void {
    const ctx = this.context(conn, msg.game_id);
    if (!ctx) return;
    const { room, role } = ctx;
    if (role === 'spectator') return send(conn, { type: 'error', message: 'Spectators cannot move' });

    const move = msg.move;
    const valid =
      move &&
      (move.kind === 'swap' ||
        move.kind === 'resign' ||
        (move.kind === 'place' && typeof move.q === 'number' && typeof move.r === 'number'));
    if (!valid) return send(conn, { type: 'error', message: 'Malformed move' });

    // Rebuild the move from known fields so clients can't smuggle extra data into the log.
    const clean = move.kind === 'place' ? { kind: move.kind, q: move.q, r: move.r } : { kind: move.kind };
    const result = applyMove(room.state, role, clean);
    if (!result.ok) return send(conn, { type: 'error', message: result.error });

    room.state = result.state;
    room.touched = Date.now();
    this.changed(room);
    const n = room.state.moves.length - 1;
    const out = JSON.stringify({ type: 'move', n, move: encodeMove(room.state.moves[n]!) } satisfies ServerMessage);
    for (const c of room.conns) c.send(out);
  }

  private rematch(conn: Conn, msg: Extract<ClientMessage, { type: 'rematch' }>): void {
    const ctx = this.context(conn, msg.game_id);
    if (!ctx) return;
    const { room, role } = ctx;
    if (role === 'spectator') return send(conn, { type: 'error', message: 'Spectators cannot start a rematch' });
    if (!room.state.outcome) return send(conn, { type: 'error', message: 'The game is still going' });

    // Everyone keeps their colour (and, in Hex, their sides); the other player moves first this time.
    const { id, ruleset, size, first } = room.state;
    room.state = createGame({ id, ruleset, size, first: opponent(first) });
    room.touched = Date.now();
    for (const c of room.conns) this.sendState(room, c);
  }

  private rename(conn: Conn, msg: Extract<ClientMessage, { type: 'rename' }>): void {
    const ctx = this.context(conn, msg.game_id);
    if (!ctx) return;
    ctx.member.name = cleanName(msg.name);
    this.broadcastSeats(ctx.room);
  }

  /** Relays a player's hover to everyone else in the room. Ephemeral: not part of the game state. */
  private hover(conn: Conn, msg: Extract<ClientMessage, { type: 'hover' }>): void {
    const ctx = this.context(conn, msg.game_id);
    if (!ctx || ctx.role === 'spectator') return;
    const { cell } = msg;
    const valid =
      cell === null ||
      (typeof cell === 'object' &&
        Number.isInteger(cell?.q) &&
        Number.isInteger(cell?.r) &&
        isOnBoard(ctx.room.state.board, cell));
    if (!valid) return;
    const out = JSON.stringify({
      type: 'hover',
      role: ctx.role,
      cell: cell && { q: cell.q, r: cell.r },
    } satisfies ServerMessage);
    for (const other of ctx.room.conns) if (other !== conn) other.send(out);
  }

  /** Chat: anyone in the room (spectators too). Rate limited, kept in a short history for late joiners. */
  private chat(conn: Conn, msg: Extract<ClientMessage, { type: 'chat' }>): void {
    const ctx = this.context(conn, msg.game_id);
    if (!ctx) return;
    const text = cleanChat(msg.text);
    if (!text) return;
    const now = Date.now();
    const recent = (conn.data.chatTimes ?? []).filter(t => now - t < CHAT_RATE.perMs);
    if (recent.length >= CHAT_RATE.count) return send(conn, { type: 'error', message: 'Slow down a little' });
    conn.data.chatTimes = [...recent, now];

    const message: ChatMessage = { role: ctx.role, name: ctx.member.name, text, at: now };
    ctx.room.chat = [...ctx.room.chat, message].slice(-CHAT_HISTORY);
    this.changed(ctx.room);
    const out = JSON.stringify({ type: 'chat', message } satisfies ServerMessage);
    for (const c of ctx.room.conns) c.send(out);
  }

  private context(conn: Conn, game_id: string) {
    const room = this.rooms.get(game_id);
    const member = conn.data.key ? room?.members.get(conn.data.key) : undefined;
    if (!room || !member || conn.data.game_id !== game_id) {
      send(conn, { type: 'error', message: 'Join the game first' });
      return null;
    }
    return { room, member, role: member.role };
  }

  /** Something worth persisting changed. */
  private changed(room: Room): void {
    this.options.onChange?.(room.state.id);
  }

  private seats(room: Room): Seat[] {
    const online = new Set([...room.conns].map(c => c.data.key));
    return [...room.members.entries()].map(([key, m]) => ({
      role: m.role,
      name: m.name,
      online: online.has(key),
      key,
    }));
  }

  /** Full sync for one connection (its `you` differs per connection). */
  private sendState(room: Room, conn: Conn): void {
    this.changed(room);
    const you = room.members.get(conn.data.key ?? '')?.role ?? 'spectator';
    send(conn, { type: 'state', game: toRecord(room.state), seats: this.seats(room), you, chat: room.chat });
  }

  /** Presence/name update for everyone (except `skip`, who just got a full state). */
  private broadcastSeats(room: Room, skip?: Conn): void {
    this.changed(room);
    const out = JSON.stringify({ type: 'seats', seats: this.seats(room) } satisfies ServerMessage);
    for (const c of room.conns) if (c !== skip) c.send(out);
  }
}

function send(conn: Conn, msg: ServerMessage): void {
  conn.send(JSON.stringify(msg));
}
