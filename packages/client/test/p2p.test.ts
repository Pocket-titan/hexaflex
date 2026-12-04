import { describe, expect, test } from 'bun:test';
import {
  applyWireMove,
  type ClientMessage,
  fromRecord,
  type GameState,
  type RoomSnapshot,
  type Ruleset,
  type ServerMessage,
} from '@hexaflex/engine';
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
      getSelf: async () => ({ peerId: me.id }),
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
  return { data, load: id => data.get(id), save: s => void data.set(s.record.id, JSON.parse(JSON.stringify(s))) };
}

/** One browser tab playing a game. */
function player(
  net: ReturnType<typeof fakeNetwork>,
  opts: { game_id: string; player_id: string; create?: { ruleset: Ruleset; size: number }; store?: HostStore }
) {
  const inbox: ServerMessage[] = [];
  const statuses: Status[] = [];
  const t = createP2PTransport({
    game_id: opts.game_id,
    create: opts.create,
    joinRoom: net.joinRoom,
    store: opts.store ?? memoryStore(),
    noHostTimeoutMs: 50,
    claimWaitMs: 30,
    handlers: { onMessage: m => inbox.push(m), onStatus: s => statuses.push(s) },
  });
  const send = (m: ClientMessage) => t.send(m);
  send({ type: 'join', game_id: opts.game_id, player_id: opts.player_id, name: opts.player_id, create: opts.create });
  const state = () =>
    inbox.filter(m => m.type === 'state').at(-1) as Extract<ServerMessage, { type: 'state' }> | undefined;
  /** The current game, derived like the store does: last full state plus the move deltas after it. */
  const game = (): GameState | undefined => {
    const i = inbox.findLastIndex(m => m.type === 'state');
    if (i < 0) return undefined;
    const base = fromRecord((inbox[i] as Extract<ServerMessage, { type: 'state' }>).game);
    if (!base.ok) throw new Error(base.error);
    let g = base.state;
    for (const m of inbox.slice(i + 1)) {
      if (m.type !== 'move' || m.n !== g.moves.length) continue;
      const r = applyWireMove(g, m.move);
      if (!r.ok) throw new Error(r.error);
      g = r.state;
    }
    return g;
  };
  return { t, inbox, statuses, send, state, game };
}

const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

describe('p2p transport', () => {
  test('host and guest play over the network; the host referees', async () => {
    const net = fakeNetwork();
    const host = player(net, { game_id: 'g-1', player_id: 'alice-001', create: { ruleset: 'hex', size: 5 } });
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
    expect(guest.game()?.stones).toEqual({ '2,2': 'player_1' });

    // Out-of-turn moves are rejected by the host's referee.
    host.send({ type: 'move', game_id: 'g-1', move: { kind: 'place', q: 0, r: 0 } });
    await tick();
    expect(host.inbox.at(-1)).toEqual({ type: 'error', message: 'It is not your turn' });

    guest.send({ type: 'move', game_id: 'g-1', move: { kind: 'swap' } });
    await tick();
    expect(host.game()?.stones).toEqual({ '2,2': 'player_2' });
  });

  test('a guest that arrives first reports no_host, then connects when the host shows up', async () => {
    const net = fakeNetwork();
    const store = memoryStore();
    // The host made the game earlier and closed the tab; it's in their storage.
    const first = player(net, { game_id: 'g-2', player_id: 'alice-001', create: { ruleset: 'hex', size: 5 }, store });
    await tick();
    first.t.close();
    await tick();

    const guest = player(net, { game_id: 'g-2', player_id: 'bob-00001' });
    await tick(80);
    expect(guest.statuses.at(-1)).toBe('no_host');
    expect(guest.state()).toBeUndefined();

    const host = player(net, { game_id: 'g-2', player_id: 'alice-001', store });
    await tick(80); // listens briefly for an existing host first
    expect(host.t.isHost).toBe(true);
    expect(guest.statuses.at(-1)).toBe('open');
    expect(guest.state()?.you).toBe('player_2');
  });

  test('two players: if the host leaves, the guest takes over; the old host rejoins as a guest', async () => {
    const net = fakeNetwork();
    const store = memoryStore();
    const host = player(net, { game_id: 'g-3', player_id: 'alice-001', create: { ruleset: 'hex', size: 5 }, store });
    const guest = player(net, { game_id: 'g-3', player_id: 'bob-00001' });
    await tick();
    host.send({ type: 'move', game_id: 'g-3', move: { kind: 'place', q: 1, r: 1 } });
    host.send({ type: 'chat', game_id: 'g-3', text: 'brb' });
    await tick();

    host.t.close(); // tab closed
    await tick(40);
    expect(guest.t.isHost).toBe(true);
    expect(guest.statuses.at(-1)).toBe('open');
    expect(guest.state()?.you).toBe('player_2'); // same seat, now refereed locally

    // The old host comes back with its saved game, hears the new host, and joins as a guest.
    const back = player(net, { game_id: 'g-3', player_id: 'alice-001', store });
    await tick(80);
    expect(back.t.isHost).toBe(false);
    expect(back.state()?.you).toBe('player_1');
    expect(back.game()?.moves).toHaveLength(1);
    expect(back.state()?.chat.map(m => m.text)).toEqual(['brb']);

    guest.send({ type: 'move', game_id: 'g-3', move: { kind: 'place', q: 0, r: 0 } });
    await tick();
    expect(back.game()?.moves).toHaveLength(2);
  });

  test('three people: when the host leaves, the lowest peer id takes over and the other follows', async () => {
    const net = fakeNetwork();
    const host = player(net, { game_id: 'g-7', player_id: 'alice-001', create: { ruleset: 'havannah', size: 4 } });
    const b = player(net, { game_id: 'g-7', player_id: 'bob-00001' });
    const c = player(net, { game_id: 'g-7', player_id: 'carol-001' });
    await tick();
    host.send({ type: 'move', game_id: 'g-7', move: { kind: 'place', q: 0, r: 0 } });
    await tick();
    host.t.close();
    await tick(60);
    expect([b.t.isHost, c.t.isHost]).toEqual([true, false]); // b joined earlier, so it has the lower peer id
    expect(c.statuses.at(-1)).toBe('open');
    b.send({ type: 'move', game_id: 'g-7', move: { kind: 'place', q: 1, r: 0 } });
    await tick();
    expect(c.game()?.moves).toHaveLength(2);
    expect(c.state()?.you).toBe('spectator');
  });

  test('if two hosts meet, the one with more moves wins and everyone follows it', async () => {
    const net = fakeNetwork();
    const ahead = memoryStore();
    const behind = memoryStore();
    // Build two diverged saved copies of the same game: one at move 2, one at move 1.
    const a = player(net, {
      game_id: 'g-8',
      player_id: 'alice-001',
      create: { ruleset: 'hex', size: 5 },
      store: ahead,
    });
    const b = player(net, { game_id: 'g-8', player_id: 'bob-00001' });
    await tick();
    a.send({ type: 'move', game_id: 'g-8', move: { kind: 'place', q: 1, r: 1 } });
    await tick();
    behind.save(ahead.load('g-8')!);
    b.send({ type: 'move', game_id: 'g-8', move: { kind: 'place', q: 2, r: 2 } });
    await tick();
    a.t.close();
    b.t.close();
    await tick();

    // Both come back at the same moment with their own copy and each claim the game.
    const net2 = fakeNetwork();
    const x = player(net2, { game_id: 'g-8', player_id: 'alice-001', store: behind });
    const y = player(net2, { game_id: 'g-8', player_id: 'carol-001', store: ahead });
    await tick(120);
    expect([x.t.isHost, y.t.isHost].filter(Boolean)).toHaveLength(1);
    expect(y.t.isHost).toBe(true); // more moves
    expect(x.game()?.moves).toHaveLength(2);
  });

  test('anyone who saw the game can resume it, even if the original host never returns', async () => {
    const net = fakeNetwork();
    const bobStore = memoryStore();
    const host = player(net, { game_id: 'g-9', player_id: 'alice-001', create: { ruleset: 'Y', size: 5 } });
    const guest = player(net, { game_id: 'g-9', player_id: 'bob-00001', store: bobStore });
    await tick();
    host.send({ type: 'move', game_id: 'g-9', move: { kind: 'place', q: 0, r: 0 } });
    await tick();
    host.t.close();
    guest.t.close();
    await tick();
    const bobAgain = player(net, { game_id: 'g-9', player_id: 'bob-00001', store: bobStore });
    await tick(80);
    expect(bobAgain.t.isHost).toBe(true);
    expect(bobAgain.state()?.you).toBe('player_2');
    expect(bobAgain.game()?.stones).toEqual({ '0,0': 'player_1' });
  });

  test('the host relays moves as small deltas, not full states', async () => {
    const net = fakeNetwork();
    const host = player(net, { game_id: 'g-4', player_id: 'alice-001', create: { ruleset: 'hex', size: 5 } });
    const guest = player(net, { game_id: 'g-4', player_id: 'bob-00001' });
    await tick();
    host.send({ type: 'move', game_id: 'g-4', move: { kind: 'place', q: 1, r: 1 } });
    await tick();
    expect(guest.inbox.at(-1)).toEqual({ type: 'move', n: 0, move: '1,1' });
    host.t.close();
  });

  test('rejoining right after leaving survives Trystero\'s "already joined room" error', async () => {
    const net = fakeNetwork();
    let failures = 2;
    const flakyJoin: JoinRoomFn = (config, roomId) => {
      if (failures-- > 0) throw new Error(`already joined room "${roomId}"`);
      return net.joinRoom(config, roomId);
    };
    const host = player(net, { game_id: 'g-6', player_id: 'alice-001', create: { ruleset: 'hex', size: 5 } });
    await tick();
    const inbox: ServerMessage[] = [];
    const guest = createP2PTransport({
      game_id: 'g-6',
      joinRoom: flakyJoin,
      store: memoryStore(),
      handlers: { onMessage: m => inbox.push(m), onStatus: () => {} },
    });
    guest.send({ type: 'join', game_id: 'g-6', player_id: 'bob-00001', name: 'Bob' });
    await tick(500);
    expect(inbox.some(m => m.type === 'state')).toBe(true);
    guest.close();
    host.t.close();
  });

  test('messages from peers that are not the host are ignored', async () => {
    const net = fakeNetwork();
    player(net, { game_id: 'g-5', player_id: 'alice-001', create: { ruleset: 'hex', size: 5 } });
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
