import { describe, expect, test } from 'bun:test';
import type { ClientMessage, RoomSnapshot, ServerMessage } from '@hexaflex/engine';
import { createP2PTransport, type HostStore, type JoinRoomFn, type MiniRoom } from '../src/net/p2p.ts';
import type { Status } from '../src/net/transport.ts';

/** An in-memory stand-in for Trystero: rooms of peers that can message each other asynchronously. */
function fakeNetwork() {
  type Peer = {
    id: string;
    handlers: Map<string, ((data: string, ctx: { peerId: string }) => void)[]>;
    onJoin: ((c: { peerId: string }) => void)[];
    onLeave: ((c: { peerId: string }) => void)[];
  };
  const rooms = new Map<string, Set<Peer>>();
  let nextId = 0;
  const later = (f: () => void) => setTimeout(f, 1);

  const joinRoom: JoinRoomFn = (_config, roomId) => {
    const peers = rooms.get(roomId) ?? new Set<Peer>();
    rooms.set(roomId, peers);
    const me: Peer = { id: `peer-${nextId++}`, handlers: new Map(), onJoin: [], onLeave: [] };
    for (const other of peers) {
      later(() => {
        for (const h of other.onJoin) h({ peerId: me.id });
        for (const h of me.onJoin) h({ peerId: other.id });
      });
    }
    peers.add(me);

    const room: MiniRoom = {
      makeAction: ns => ({
        send: async (data, options) => {
          for (const other of peers) {
            if (other === me || (options?.target && options.target !== other.id)) continue;
            later(() => {
              for (const h of other.handlers.get(ns) ?? []) h(data, { peerId: me.id });
            });
          }
        },
        onMessage: handler => {
          me.handlers.set(ns, [...(me.handlers.get(ns) ?? []), handler]);
          return () => {};
        },
      }),
      onPeerJoin: h => {
        me.onJoin.push(h);
        return () => {};
      },
      onPeerLeave: h => {
        me.onLeave.push(h);
        return () => {};
      },
      leave: async () => {
        peers.delete(me);
        for (const other of peers) {
          later(() => {
            for (const h of other.onLeave) h({ peerId: me.id });
          });
        }
      },
    };
    return room;
  };

  /** Sends raw data to everyone in a room, as if from `peerId` (for forging messages). */
  const inject = (roomId: string, ns: string, peerId: string, data: string) => {
    for (const p of rooms.get(roomId) ?? [])
      if (p.id !== peerId) for (const h of p.handlers.get(ns) ?? []) h(data, { peerId });
  };
  const peerIds = (roomId: string) => [...(rooms.get(roomId) ?? [])].map(p => p.id);

  return { joinRoom, inject, peerIds };
}

function memoryStore(): HostStore & { data: Map<string, RoomSnapshot> } {
  const data = new Map<string, RoomSnapshot>();
  return { data, load: id => data.get(id), save: s => void data.set(s.state.id, JSON.parse(JSON.stringify(s))) };
}

/** One browser tab playing a game. */
function player(
  net: ReturnType<typeof fakeNetwork>,
  opts: { game_id: string; player_id: string; create?: { size: number }; store?: HostStore }
) {
  const inbox: ServerMessage[] = [];
  const statuses: Status[] = [];
  const t = createP2PTransport({
    game_id: opts.game_id,
    create: opts.create,
    joinRoom: net.joinRoom,
    store: opts.store ?? memoryStore(),
    noHostTimeoutMs: 50,
    handlers: { onMessage: m => inbox.push(m), onStatus: s => statuses.push(s) },
  });
  const send = (m: ClientMessage) => t.send(m);
  send({ type: 'join', game_id: opts.game_id, player_id: opts.player_id, name: opts.player_id, create: opts.create });
  const state = () =>
    inbox.filter(m => m.type === 'state').at(-1) as Extract<ServerMessage, { type: 'state' }> | undefined;
  return { t, inbox, statuses, send, state };
}

const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

describe('p2p transport', () => {
  test('host and guest play over the network; the host referees', async () => {
    const net = fakeNetwork();
    const host = player(net, { game_id: 'g-1', player_id: 'alice-001', create: { size: 5 } });
    await tick();
    expect(host.t.isHost).toBe(true);
    expect(host.state()?.you).toBe('player_1');

    const guest = player(net, { game_id: 'g-1', player_id: 'bob-00001' });
    await tick();
    expect(guest.t.isHost).toBe(false);
    expect(guest.statuses.at(-1)).toBe('open');
    expect(guest.state()?.you).toBe('player_2');

    host.send({ type: 'move', game_id: 'g-1', move: { kind: 'place', q: 2, r: 2 } });
    await tick();
    expect(guest.state()?.game.stones).toEqual({ '2,2': 'player_1' });

    // Out-of-turn moves are rejected by the host's referee.
    host.send({ type: 'move', game_id: 'g-1', move: { kind: 'place', q: 0, r: 0 } });
    await tick();
    expect(host.inbox.at(-1)).toEqual({ type: 'error', message: 'It is not your turn' });

    guest.send({ type: 'move', game_id: 'g-1', move: { kind: 'swap' } });
    await tick();
    expect(host.state()?.game.stones).toEqual({ '2,2': 'player_2' });
  });

  test('a guest that arrives first reports no_host, then connects when the host shows up', async () => {
    const net = fakeNetwork();
    const store = memoryStore();
    // The host made the game earlier and closed the tab; it's in their storage.
    const first = player(net, { game_id: 'g-2', player_id: 'alice-001', create: { size: 5 }, store });
    await tick();
    first.t.close();
    await tick();

    const guest = player(net, { game_id: 'g-2', player_id: 'bob-00001' });
    await tick(80);
    expect(guest.statuses.at(-1)).toBe('no_host');
    expect(guest.state()).toBeUndefined();

    const host = player(net, { game_id: 'g-2', player_id: 'alice-001', store });
    await tick();
    expect(host.t.isHost).toBe(true);
    expect(guest.statuses.at(-1)).toBe('open');
    expect(guest.state()?.you).toBe('player_2');
  });

  test('the host can reload: the game resumes from storage and guests reconnect', async () => {
    const net = fakeNetwork();
    const store = memoryStore();
    const host = player(net, { game_id: 'g-3', player_id: 'alice-001', create: { size: 5 }, store });
    const guest = player(net, { game_id: 'g-3', player_id: 'bob-00001' });
    await tick();
    host.send({ type: 'move', game_id: 'g-3', move: { kind: 'place', q: 1, r: 1 } });
    await tick();

    host.t.close();
    await tick();
    expect(guest.statuses.at(-1)).toBe('connecting');

    const reloaded = player(net, { game_id: 'g-3', player_id: 'alice-001', store });
    await tick();
    expect(reloaded.state()?.you).toBe('player_1');
    expect(reloaded.state()?.game.moves).toHaveLength(1);
    expect(guest.statuses.at(-1)).toBe('open');

    guest.send({ type: 'move', game_id: 'g-3', move: { kind: 'place', q: 0, r: 0 } });
    await tick();
    expect(reloaded.state()?.game.moves).toHaveLength(2);
  });

  test('guests reject doctored states from the host', async () => {
    const net = fakeNetwork();
    const host = player(net, { game_id: 'g-4', player_id: 'alice-001', create: { size: 5 } });
    const guest = player(net, { game_id: 'g-4', player_id: 'bob-00001' });
    await tick();
    const honest = guest.state();
    expect(honest).toBeDefined();

    const hostPeer = net.peerIds('g-4')[0]!;
    const forged: ServerMessage = {
      ...honest!,
      game: { ...honest!.game, stones: { '0,0': 'player_1', '0,1': 'player_1' } },
    };
    net.inject('g-4', 's2c', hostPeer, JSON.stringify(forged));
    await tick();
    expect(guest.state()).toEqual(honest!);
    expect(guest.inbox.at(-1)).toEqual({
      type: 'error',
      message: 'The host sent an invalid game state. It was ignored.',
    });
    host.t.close();
  });

  test('messages from peers that are not the host are ignored', async () => {
    const net = fakeNetwork();
    player(net, { game_id: 'g-5', player_id: 'alice-001', create: { size: 5 } });
    const guest = player(net, { game_id: 'g-5', player_id: 'bob-00001' });
    player(net, { game_id: 'g-5', player_id: 'carol-001' });
    await tick();
    const before = guest.inbox.length;
    const carolPeer = net.peerIds('g-5')[2]!;
    net.inject('g-5', 's2c', carolPeer, JSON.stringify({ type: 'error', message: 'spoofed' }));
    await tick();
    expect(guest.inbox.slice(before).some(m => m.type === 'error' && m.message === 'spoofed')).toBe(false);
  });
});
