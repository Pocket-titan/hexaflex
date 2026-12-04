import type { Coord, GameState, Move, Player, Role, Seat } from '@hexaflex/engine';
import { create } from 'zustand';
import { getName, getPlayerId } from '../lib/identity.ts';
import { createTransport, type Status, type Transport } from '../net/index.ts';

type Current = { game_id: string; create?: { size: number } };

type ConnectionState = {
  status: Status;
  /** True if this browser is the P2P host (the referee) for the current game. */
  isHost: boolean;
  current?: Current;
  game?: GameState;
  seats: Seat[];
  you: Role;
  notFound: boolean;
  error?: string;
  /** Where the other players' pointers are (relayed live, not part of the game state). */
  hovers: Partial<Record<Player, Coord>>;
  join: (current: Current) => void;
  leave: () => void;
  move: (move: Move) => void;
  rematch: () => void;
  rename: (name: string) => void;
  /** Report our own pointer position; throttled, and only sent for players. */
  hover: (cell: Coord | null) => void;
};

let transport: Transport | undefined;
/** Bumped on every join/leave; handlers from an older session are ignored. */
let session = 0;
let errorTimer: ReturnType<typeof setTimeout> | undefined;

// Hover throttling: send at most every HOVER_MS, always ending with the latest position.
const HOVER_MS = 60;
let hoverSent: string | undefined;
let hoverPending: { cell: Coord | null } | undefined;
let hoverTimer: ReturnType<typeof setTimeout> | undefined;

const initial: Partial<ConnectionState> = {
  game: undefined,
  seats: [],
  you: 'spectator',
  notFound: false,
  error: undefined,
  hovers: {},
};

export const useConnection = create<ConnectionState>((set, get) => {
  const send: Transport['send'] = msg => transport?.send(msg);
  const gameId = () => get().current?.game_id;

  return {
    status: 'closed',
    isHost: false,
    seats: [],
    you: 'spectator',
    notFound: false,
    hovers: {},

    join: current => {
      hoverSent = undefined;
      transport?.close();
      set({ ...initial, current, status: 'connecting', isHost: false });

      // Handlers ignore events from a transport that has since been replaced (React StrictMode
      // mounts, unmounts and remounts, which creates and closes one right away).
      const mine = ++session;
      const t = createTransport({
        game_id: current.game_id,
        create: current.create,
        handlers: {
          onStatus: status => mine === session && set({ status, isHost: transport?.isHost ?? false }),
          onMessage: msg => {
            if (mine !== session) return;
            switch (msg.type) {
              case 'state':
                set({ game: msg.game, seats: msg.seats, you: msg.you, notFound: false });
                break;
              case 'hover':
                set(state => ({ hovers: { ...state.hovers, [msg.role]: msg.cell ?? undefined } }));
                break;
              case 'not_found':
                set({ notFound: true, game: undefined });
                break;
              case 'error':
                clearTimeout(errorTimer);
                set({ error: msg.message });
                errorTimer = setTimeout(() => set({ error: undefined }), 3000);
                break;
            }
          },
        },
      });
      transport = t;
      t.send({
        type: 'join',
        game_id: current.game_id,
        player_id: getPlayerId(),
        name: getName(),
        create: current.create,
      });
    },

    leave: () => {
      const t = transport;
      transport = undefined;
      session++;
      t?.close();
      set({ ...initial, current: undefined, status: 'closed', isHost: false });
    },

    move: move => {
      const game_id = gameId();
      if (game_id) send({ type: 'move', game_id, move });
    },
    rematch: () => {
      const game_id = gameId();
      if (game_id) send({ type: 'rematch', game_id });
    },
    rename: name => {
      const game_id = gameId();
      if (game_id) send({ type: 'rename', game_id, name });
    },
    hover: cell => {
      if (get().you === 'spectator') return;
      hoverPending = { cell };
      if (hoverTimer) return;
      const flush = () => {
        hoverTimer = undefined;
        const game_id = gameId();
        const pending = hoverPending;
        hoverPending = undefined;
        if (!game_id || !pending) return;
        const key = JSON.stringify(pending.cell);
        if (key === hoverSent) return;
        hoverSent = key;
        send({ type: 'hover', game_id, cell: pending.cell });
        hoverTimer = setTimeout(flush, HOVER_MS);
      };
      flush();
    },
  };
});
