import {
  CHAT_HISTORY,
  type ChatMessage,
  type Conn,
  type GameRecord,
  Games,
  type RoomSnapshot,
  type Ruleset,
  type Seat,
  type ServerMessage,
} from '@hexaflex/engine';
import type { Status, Transport, TransportHandlers } from './transport.ts';

/**
 * Peer-to-peer mode, no game server.
 *
 * Peers find each other through Trystero (WebRTC, with signalling over public Nostr relays). One
 * browser is the **host**: it runs the same `Games` referee as the Bun server and answers everyone's
 * protocol messages. Everyone else is a **guest** and talks only to the host. Guests check every state
 * and move (in the store, via `fromRecord` / `applyWireMove`), so a doctored host is detected.
 *
 * Host handover: guests mirror the public game (move log, seats with their public keys, chat) and save
 * it to localStorage. When the host leaves, the remaining peers elect the one with the lowest peer id,
 * which rebuilds a referee from its mirror; seats are matched by key, so everyone keeps their colour.
 * Anyone returning with a saved game first listens briefly for an existing host before hosting
 * themselves. If two hosts meet anyway, the one with more moves (then the lower peer id) wins; the
 * other steps down and guests follow the winner.
 *
 * Messages on the wire are JSON strings:
 * - 'hello' (host -> peers): {"moves": n}, "I am hosting this game, at move n"
 * - 'c2s'   (guest -> host): ClientMessage
 * - 's2c'   (host -> guest): ServerMessage
 */

// The subset of Trystero's Room that we use, so tests can supply an in-memory fake.
type Action = {
  send: (data: string, options?: { target?: string }) => Promise<void>;
  onMessage: (handler: (data: string, context: { peerId: string }) => void) => () => void;
};
export type MiniRoom = {
  makeAction: (namespace: string) => Action;
  onPeerJoin: (handler: (context: { peerId: string }) => void) => () => void;
  onPeerLeave: (handler: (context: { peerId: string }) => void) => () => void;
  getSelf: () => Promise<{ peerId: string }>;
  leave: () => Promise<void>;
  onError?: (handler: (error: { code: string; message: string }) => void) => () => void;
};
export type JoinRoomFn = (
  config: { appId: string; password?: string; maxReceiveBytes?: number; turnConfig?: TurnServer[] },
  roomId: string
) => MiniRoom;
type TurnServer = { urls: string | string[]; username?: string; credential?: string };

export type HostStore = {
  load: (game_id: string) => RoomSnapshot | undefined;
  save: (snapshot: RoomSnapshot) => void;
};

/** Snapshot format version; older snapshots (keyed by secret player ids) are ignored. */
const SNAPSHOT_VERSION = 2;

/** Saved games (hosted or mirrored) live in localStorage for two weeks after their last change. */
export const localHostStore: HostStore = {
  load: game_id => {
    try {
      const raw = localStorage.getItem(`hexaflex:host:${game_id}`);
      const snapshot = raw ? (JSON.parse(raw) as RoomSnapshot & { v?: number }) : undefined;
      return snapshot?.v === SNAPSHOT_VERSION && snapshot.record ? snapshot : undefined;
    } catch {
      return undefined;
    }
  },
  save: snapshot => {
    try {
      localStorage.setItem(`hexaflex:host:${snapshot.record.id}`, JSON.stringify({ ...snapshot, v: SNAPSHOT_VERSION }));
      const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith('hexaflex:host:')) continue;
        const touched = (JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<RoomSnapshot>).touched ?? 0;
        if (touched < cutoff) localStorage.removeItem(key);
      }
    } catch {
      // Storage full or blocked: the game still works, it just won't survive a reload.
    }
  },
};

/**
 * Ensures only one tab per browser hosts a given game (a second tab joins as a guest instead).
 * Resolves to a release function, or null if another tab still holds the lock after `waitMs`.
 * Waiting briefly (rather than `ifAvailable`) matters: React StrictMode mounts twice, and a tab that
 * was just closed or reloaded may not have released the lock yet.
 */
async function acquireHostLock(game_id: string, waitMs = 1500): Promise<(() => void) | null> {
  if (typeof navigator === 'undefined' || !navigator.locks) return () => {};
  return new Promise(resolve => {
    navigator.locks
      .request(`hexaflex-host:${game_id}`, { signal: AbortSignal.timeout(waitMs) }, () => {
        return new Promise<void>(release => resolve(release));
      })
      .catch((e: unknown) => {
        // Timed out: someone else is hosting. Any other failure: don't let locking block hosting.
        resolve((e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError' ? null : () => {});
      });
  });
}

export const APP_ID = 'hexaflex-game-v1';
export const NO_HOST_TIMEOUT_MS = 10_000;
/** How long someone returning with a saved game listens for an existing host before hosting themselves. */
export const CLAIM_WAIT_MS = 2500;

/** Rooms this tab is still leaving, per game id. */
const leaving = new Map<string, Promise<unknown>>();

type HostInfo = { id: string; moves: number };
/** Which of two hosts should win: more moves, then the lower peer id. */
const better = (a: HostInfo, b: HostInfo) => a.moves > b.moves || (a.moves === b.moves && a.id < b.id);

export function createP2PTransport({
  game_id,
  create,
  handlers,
  joinRoom,
  store = localHostStore,
  turnConfig,
  noHostTimeoutMs = NO_HOST_TIMEOUT_MS,
  claimWaitMs = CLAIM_WAIT_MS,
}: {
  game_id: string;
  create?: { ruleset: Ruleset; size: number };
  handlers: TransportHandlers;
  joinRoom: JoinRoomFn;
  store?: HostStore;
  turnConfig?: TurnServer[];
  noHostTimeoutMs?: number;
  claimWaitMs?: number;
}): Transport {
  let closed = false;
  let status: Status = 'connecting';
  const setStatus = (s: Status) => {
    if (closed && s !== 'closed') return;
    status = s;
    handlers.onStatus(s);
  };

  let role: 'pending' | 'host' | 'guest' = 'pending';
  let room: MiniRoom | undefined;
  let selfId = '';
  const peers = new Set<string>();
  /** Our own last 'join' (raw), re-sent whenever we (re)connect to a host. */
  let lastJoin: string | undefined;
  const queue: string[] = [];

  // Host-side state.
  let games: Games | undefined;
  let conns = new Map<string, Conn>();
  let releaseLock: (() => void) | undefined;
  // Guest-side state: the current host, and a mirror of the public game for a possible handover.
  let host: HostInfo | undefined;
  const mirror: { record?: GameRecord; seats: Seat[]; chat: ChatMessage[] } = { seats: [], chat: [] };
  let noHostTimer: ReturnType<typeof setTimeout> | undefined;

  let send: { hello: Action; c2s: Action; s2c: Action } | undefined;
  const helloPayload = () => JSON.stringify({ moves: games?.snapshot(game_id)?.record.moves.length ?? 0 });
  const parseHello = (raw: string, id: string): HostInfo => {
    try {
      const moves = Number(JSON.parse(raw)?.moves);
      return { id, moves: Number.isFinite(moves) ? moves : 0 };
    } catch {
      return { id, moves: 0 };
    }
  };

  // Our own browser is just another connection to our referee, looped back without the network.
  const local: Conn = {
    data: {},
    send: raw =>
      queueMicrotask(() => !closed && role === 'host' && handlers.onMessage(JSON.parse(raw) as ServerMessage)),
  };
  const connFor = (peerId: string) => {
    let conn = conns.get(peerId);
    if (!conn) {
      conn = { data: {}, send: raw => void send?.s2c.send(raw, { target: peerId }).catch(() => {}) };
      conns.set(peerId, conn);
    }
    return conn;
  };

  const snapshotFromMirror = (): RoomSnapshot | undefined =>
    mirror.record && {
      record: mirror.record,
      members: mirror.seats.map(s => [s.key, { role: s.role, name: s.name }]),
      chat: mirror.chat,
      touched: Date.now(),
    };

  /** Keeps the guest-side mirror in sync with what the host sends, and persists it. */
  const updateMirror = (msg: ServerMessage) => {
    if (msg.type === 'state') {
      mirror.record = msg.game;
      mirror.seats = msg.seats;
      mirror.chat = msg.chat ?? [];
    } else if (msg.type === 'move' && mirror.record && msg.n === mirror.record.moves.length) {
      mirror.record = { ...mirror.record, moves: [...mirror.record.moves, msg.move] };
    } else if (msg.type === 'seats') {
      mirror.seats = msg.seats;
    } else if (msg.type === 'chat') {
      mirror.chat = [...mirror.chat, msg.message].slice(-CHAT_HISTORY);
    } else {
      return;
    }
    const snapshot = snapshotFromMirror();
    if (snapshot) store.save(snapshot);
  };

  const deliver = (raw: string) => {
    if (JSON.parse(raw).type === 'join') lastJoin = raw;
    if (role === 'host') games?.handle(local, raw);
    else if (role === 'guest' && host) void send?.c2s.send(raw, { target: host.id }).catch(() => {});
    else if (role === 'pending') queue.push(raw);
  };

  /** Become the referee, from a saved or mirrored snapshot (or none, for a brand new game). */
  const becomeHost = async (snapshot: RoomSnapshot | undefined) => {
    const release = await acquireHostLock(game_id, 500);
    if (closed) return release?.();
    if (!release) return becomeGuest(); // another tab of this browser hosts
    releaseLock = release;
    role = 'host';
    host = undefined;
    clearTimeout(noHostTimer);
    games = new Games({
      onChange: id => {
        const snap = games?.snapshot(id);
        if (snap) store.save(snap);
      },
    });
    if (snapshot) games.restore(snapshot);
    conns = new Map();
    void send?.hello.send(helloPayload()).catch(() => {}); // tell everyone already here
    setStatus('open');
    for (const raw of queue.splice(0)) deliver(raw);
    if (lastJoin) games.handle(local, lastJoin);
  };

  /** Follow a host (or wait for one). */
  const becomeGuest = (to?: HostInfo) => {
    if (role === 'host') {
      // Stepping down: drop our referee; the winning host has the game.
      releaseLock?.();
      releaseLock = undefined;
      games = undefined;
      conns = new Map();
    }
    role = 'guest';
    if (to) followHost(to);
    else armNoHostTimer();
    queue.length = 0;
  };

  const followHost = (to: HostInfo) => {
    host = to;
    clearTimeout(noHostTimer);
    setStatus('open');
    if (lastJoin) void send?.c2s.send(lastJoin, { target: to.id }).catch(() => {});
  };

  const armNoHostTimer = (ms = noHostTimeoutMs) => {
    clearTimeout(noHostTimer);
    noHostTimer = setTimeout(() => {
      if (role !== 'guest' || host) return;
      // Nobody stepped up: if we know the game, take over ourselves; otherwise report it.
      const snapshot = snapshotFromMirror();
      if (snapshot) void becomeHost(snapshot);
      else setStatus('no_host');
    }, ms);
  };

  /** The host left: the lowest peer id among those remaining takes over. */
  const electNewHost = () => {
    host = undefined;
    setStatus('connecting');
    const lowest = [...peers, selfId].sort()[0];
    const snapshot = snapshotFromMirror();
    if (lowest === selfId && snapshot) void becomeHost(snapshot);
    else armNoHostTimer(Math.min(noHostTimeoutMs, 4000));
  };

  const wire = (r: MiniRoom) => {
    const hello = r.makeAction('hello');
    const c2s = r.makeAction('c2s');
    const s2c = r.makeAction('s2c');
    send = { hello, c2s, s2c };

    r.onPeerJoin(({ peerId }) => {
      peers.add(peerId);
      if (role === 'host') void hello.send(helloPayload(), { target: peerId }).catch(() => {});
    });
    r.onPeerLeave(({ peerId }) => {
      peers.delete(peerId);
      if (role === 'host') {
        const conn = conns.get(peerId);
        if (conn) games?.disconnect(conn);
        conns.delete(peerId);
      } else if (role === 'guest' && host?.id === peerId) {
        electNewHost();
      }
    });
    hello.onMessage((raw, { peerId }) => {
      const other = parseHello(String(raw), peerId);
      if (role === 'host') {
        const mine = { id: selfId, moves: games?.snapshot(game_id)?.record.moves.length ?? 0 };
        if (better(other, mine)) becomeGuest(other);
        else void hello.send(helloPayload()).catch(() => {}); // make sure the other host (and its guests) hear us
      } else if (!host || host.id === peerId || better(other, host)) {
        if (role === 'pending') role = 'guest';
        followHost(other);
      }
    });
    c2s.onMessage((raw, { peerId }) => {
      if (role === 'host') games?.handle(connFor(peerId), String(raw));
    });
    s2c.onMessage((raw, { peerId }) => {
      if (role !== 'guest' || host?.id !== peerId) return;
      const msg = JSON.parse(String(raw)) as ServerMessage;
      updateMirror(msg);
      // Validation of states and moves happens in the store, for every transport.
      handlers.onMessage(msg);
    });
  };

  /** Leaves the room, remembering the pending leave so a quick rejoin of the same game can wait for it. */
  const leave = (r: MiniRoom) => {
    const pending = r.leave().catch(() => {});
    leaving.set(game_id, pending);
    void pending.finally(() => leaving.get(game_id) === pending && leaving.delete(game_id));
  };

  void (async () => {
    // Rejoining a room this tab is still leaving makes Trystero throw "already joined room", so wait
    // for that leave to finish, and retry briefly as a backstop.
    await leaving.get(game_id);
    for (let attempt = 0; !room; attempt++) {
      if (closed) return;
      try {
        // The game id is in the shared URL anyway; using it as the password keeps the relays from
        // reading the WebRTC handshakes of games they don't know the id of.
        room = joinRoom({ appId: APP_ID, password: game_id, maxReceiveBytes: 256 * 1024, turnConfig }, game_id);
      } catch (e) {
        if (attempt >= 20) throw e;
        await new Promise(r => setTimeout(r, 150));
      }
    }
    if (closed) return leave(room);
    room.onError?.(e => console.warn(`[p2p] ${e.code}: ${e.message}`));
    wire(room);
    selfId = (await room.getSelf()).peerId;
    if (closed) return;

    // Decide the role. A brand new game: host it. A game we know (hosted or mirrored before): listen
    // briefly for a host, and take over if there is none. Otherwise: wait for a host.
    if (create) {
      await becomeHost(undefined);
    } else {
      const snapshot = store.load(game_id);
      if (snapshot) {
        setTimeout(() => {
          if (role === 'pending' && !closed) void becomeHost(snapshot);
        }, claimWaitMs);
      } else {
        becomeGuest();
      }
    }
  })();

  return {
    get isHost() {
      return role === 'host';
    },
    send: msg => deliver(JSON.stringify(msg)),
    close: () => {
      if (closed) return;
      closed = true;
      clearTimeout(noHostTimer);
      releaseLock?.();
      if (room) leave(room);
      if (status !== 'closed') handlers.onStatus('closed');
    },
  };
}
