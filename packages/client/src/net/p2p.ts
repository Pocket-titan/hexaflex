import { type Conn, Games, isValidSuccessor, type RoomSnapshot, type ServerMessage } from '@hexaflex/engine';
import type { Status, Transport, TransportHandlers } from './transport.ts';

/**
 * Peer-to-peer mode, no game server.
 *
 * Peers find each other through Trystero (WebRTC, with signalling over public Nostr relays). The
 * browser that created the game is the **host**: it runs the same `Games` referee as the Bun server,
 * saves it to localStorage after every change (so a reload resumes the game), and answers the other
 * peers' protocol messages. Everyone else is a **guest** and talks only to the host. Guests check every
 * state with `isValidSuccessor`, so a doctored host is detected rather than trusted.
 *
 * Messages on the wire are the same JSON strings the WebSocket server uses:
 * - 'hello' (host -> guest): "I am the host"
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

/** Hosted games live in localStorage for two weeks after their last change. */
export const localHostStore: HostStore = {
  load: game_id => {
    try {
      const raw = localStorage.getItem(`hexaflex:host:${game_id}`);
      return raw ? (JSON.parse(raw) as RoomSnapshot) : undefined;
    } catch {
      return undefined;
    }
  },
  save: snapshot => {
    try {
      localStorage.setItem(`hexaflex:host:${snapshot.state.id}`, JSON.stringify(snapshot));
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

export function createP2PTransport({
  game_id,
  create,
  handlers,
  joinRoom,
  store = localHostStore,
  turnConfig,
  noHostTimeoutMs = NO_HOST_TIMEOUT_MS,
}: {
  game_id: string;
  create?: { size: number };
  handlers: TransportHandlers;
  joinRoom: JoinRoomFn;
  store?: HostStore;
  turnConfig?: TurnServer[];
  noHostTimeoutMs?: number;
}): Transport {
  let closed = false;
  let isHost = false;
  let status: Status = 'connecting';
  const setStatus = (s: Status) => {
    if (closed && s !== 'closed') return;
    status = s;
    handlers.onStatus(s);
  };

  // The game id is in the shared URL anyway; using it as the password keeps the relays from
  // reading the WebRTC handshakes of games they don't know the id of.
  const room = joinRoom({ appId: APP_ID, password: game_id, maxReceiveBytes: 256 * 1024, turnConfig }, game_id);
  room.onError?.(e => console.warn(`[p2p] ${e.code}: ${e.message}`));
  const hello = room.makeAction('hello');
  const c2s = room.makeAction('c2s');
  const s2c = room.makeAction('s2c');

  // Until we know our role, outgoing messages queue up here.
  const queue: string[] = [];
  let deliver: (raw: string) => void = raw => queue.push(raw);
  let releaseLock: (() => void) | undefined;

  const becomeHost = (snapshot: RoomSnapshot | undefined) => {
    isHost = true;
    const games = new Games({
      onChange: id => {
        const snap = games.snapshot(id);
        if (snap) store.save(snap);
      },
    });
    if (snapshot) games.restore(snapshot);

    // Our own browser is just another connection, looped back without the network.
    const local: Conn = {
      data: {},
      send: raw => queueMicrotask(() => !closed && handlers.onMessage(JSON.parse(raw) as ServerMessage)),
    };
    const peers = new Map<string, Conn>();
    const connFor = (peerId: string) => {
      let conn = peers.get(peerId);
      if (!conn) {
        conn = { data: {}, send: raw => void s2c.send(raw, { target: peerId }).catch(() => {}) };
        peers.set(peerId, conn);
      }
      return conn;
    };

    room.onPeerJoin(({ peerId }) => void hello.send('host', { target: peerId }).catch(() => {}));
    room.onPeerLeave(({ peerId }) => {
      const conn = peers.get(peerId);
      if (conn) games.disconnect(conn);
      peers.delete(peerId);
    });
    c2s.onMessage((raw, { peerId }) => games.handle(connFor(peerId), String(raw)));
    void hello.send('host').catch(() => {}); // peers that were already waiting

    deliver = raw => games.handle(local, raw);
    setStatus('open');
  };

  const becomeGuest = () => {
    isHost = false;
    let hostId: string | undefined;
    let lastJoin: string | undefined;
    let lastState: ServerMessage | undefined;
    let noHostTimer: ReturnType<typeof setTimeout> | undefined;

    const armNoHostTimer = () => {
      clearTimeout(noHostTimer);
      noHostTimer = setTimeout(() => !hostId && setStatus('no_host'), noHostTimeoutMs);
    };

    hello.onMessage((_, { peerId }) => {
      if (hostId) return; // keep the host we have
      hostId = peerId;
      clearTimeout(noHostTimer);
      setStatus('open');
      if (lastJoin) void c2s.send(lastJoin, { target: hostId }).catch(() => {});
    });
    room.onPeerLeave(({ peerId }) => {
      if (peerId !== hostId) return;
      hostId = undefined;
      setStatus('connecting');
      armNoHostTimer();
    });
    s2c.onMessage((raw, { peerId }) => {
      if (peerId !== hostId) return;
      const msg = JSON.parse(String(raw)) as ServerMessage;
      if (msg.type === 'state') {
        const prev = lastState?.type === 'state' ? lastState.game : undefined;
        if (!isValidSuccessor(prev, msg.game)) {
          handlers.onMessage({ type: 'error', message: 'The host sent an invalid game state. It was ignored.' });
          return;
        }
        lastState = msg;
      }
      handlers.onMessage(msg);
    });

    deliver = raw => {
      if (JSON.parse(raw).type === 'join') lastJoin = raw;
      if (hostId) void c2s.send(raw, { target: hostId }).catch(() => {});
    };
    armNoHostTimer();
  };

  // Decide the role: we host if we created this game or hosted it before, and no other tab is.
  void (async () => {
    const snapshot = store.load(game_id);
    if (create || snapshot) {
      const release = await acquireHostLock(game_id);
      if (closed) return release?.();
      if (release) {
        releaseLock = release;
        becomeHost(snapshot);
      } else {
        becomeGuest();
      }
    } else {
      becomeGuest();
    }
    for (const raw of queue.splice(0)) deliver(raw);
  })();

  return {
    get isHost() {
      return isHost;
    },
    send: msg => deliver(JSON.stringify(msg)),
    close: () => {
      if (closed) return;
      closed = true;
      releaseLock?.();
      void room.leave().catch(() => {});
      if (status !== 'closed') handlers.onStatus('closed');
    },
  };
}
