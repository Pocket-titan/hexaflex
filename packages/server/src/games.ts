import {
  applyMove,
  type ClientMessage,
  createHexGame,
  GAME_ID_PATTERN,
  type GameState,
  MAX_NAME_LENGTH,
  type Role,
  type Seat,
  type ServerMessage,
} from '@hexaflex/engine';

/** Anything we can send a string to. Bun's ServerWebSocket satisfies this, and so does a test fake. */
export type Conn = { send(data: string): unknown; data: ConnData };
export type ConnData = { player_id?: string; game_id?: string };

type Room = {
  state: GameState;
  /** player_id -> seat. Spectators are recorded too, so their names survive reconnects. */
  members: Map<string, { role: Role; name: string }>;
  conns: Set<Conn>;
  touched: number;
};

const GAME_TTL_MS = 24 * 60 * 60 * 1000;

const cleanName = (name: unknown): string => (typeof name === 'string' ? name.trim().slice(0, MAX_NAME_LENGTH) : '');

/** In-memory game registry. All state is lost on restart. */
export class Games {
  private rooms = new Map<string, Room>();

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
      default:
        return send(conn, { type: 'error', message: 'Unknown message type' });
    }
  }

  disconnect(conn: Conn): void {
    const room = conn.data.game_id ? this.rooms.get(conn.data.game_id) : undefined;
    if (!room) return;
    room.conns.delete(conn);
    room.touched = Date.now();
    this.broadcast(room);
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
      let state: GameState;
      try {
        state = createHexGame({ id: game_id, size: msg.create.size });
      } catch (e) {
        return send(conn, { type: 'error', message: (e as Error).message });
      }
      room = { state, members: new Map(), conns: new Set(), touched: Date.now() };
      this.rooms.set(game_id, room);
    }

    // A connection is in at most one game.
    if (conn.data.game_id && conn.data.game_id !== game_id) this.disconnect(conn);

    let member = room.members.get(player_id);
    if (!member) {
      const taken = new Set([...room.members.values()].map(m => m.role));
      const role: Role = !taken.has('player_1') ? 'player_1' : !taken.has('player_2') ? 'player_2' : 'spectator';
      member = { role, name: '' };
      room.members.set(player_id, member);
    }
    const name = cleanName(msg.name);
    if (name) member.name = name;

    conn.data = { player_id, game_id };
    room.conns.add(conn);
    room.touched = Date.now();
    this.broadcast(room);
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
    this.broadcast(room);
  }

  private rematch(conn: Conn, msg: Extract<ClientMessage, { type: 'rematch' }>): void {
    const ctx = this.context(conn, msg.game_id);
    if (!ctx) return;
    const { room, role } = ctx;
    if (role === 'spectator') return send(conn, { type: 'error', message: 'Spectators cannot start a rematch' });
    if (!room.state.winner) return send(conn, { type: 'error', message: 'The game is still going' });

    room.state = createHexGame({ id: room.state.id, size: room.state.board.size[0] });
    // Swap colours so the other player gets to move first.
    for (const member of room.members.values()) {
      if (member.role === 'player_1') member.role = 'player_2';
      else if (member.role === 'player_2') member.role = 'player_1';
    }
    room.touched = Date.now();
    this.broadcast(room);
  }

  private rename(conn: Conn, msg: Extract<ClientMessage, { type: 'rename' }>): void {
    const ctx = this.context(conn, msg.game_id);
    if (!ctx) return;
    ctx.member.name = cleanName(msg.name);
    this.broadcast(ctx.room);
  }

  private context(conn: Conn, game_id: string) {
    const room = this.rooms.get(game_id);
    const member = conn.data.player_id ? room?.members.get(conn.data.player_id) : undefined;
    if (!room || !member || conn.data.game_id !== game_id) {
      send(conn, { type: 'error', message: 'Join the game first' });
      return null;
    }
    return { room, member, role: member.role };
  }

  private broadcast(room: Room): void {
    const online = new Set([...room.conns].map(c => c.data.player_id));
    const seats: Seat[] = [...room.members.entries()].map(([id, m]) => ({
      role: m.role,
      name: m.name,
      online: online.has(id),
    }));
    for (const conn of room.conns) {
      const you = room.members.get(conn.data.player_id ?? '')?.role ?? 'spectator';
      send(conn, { type: 'state', game: room.state, seats, you });
    }
  }
}

function send(conn: Conn, msg: ServerMessage): void {
  conn.send(JSON.stringify(msg));
}
