import {
  applyWireMove,
  CHAT_HISTORY,
  type ChatMessage,
  type ClientMessage,
  type Coord,
  fromRecord,
  type GameState,
  isValidSuccessor,
  type Move,
  type Player,
  type Role,
  type Ruleset,
  type Seat,
} from '@hexaflex/engine';
import { create } from 'zustand';
import { getName, getPlayerId } from '../lib/identity.ts';
import { playTile } from '../lib/sounds.ts';
import { createTransport, type Status, type Transport } from '../net/index.ts';

type Current = { game_id: string; create?: { ruleset: Ruleset; size: number } };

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
  /** Recent chat messages, oldest first. */
  chat: ChatMessage[];
  join: (current: Current) => void;
  leave: () => void;
  move: (move: Move) => void;
  rematch: () => void;
  rename: (name: string) => void;
  /** Report our own pointer position; throttled, and only sent for players. */
  hover: (cell: Coord | null) => void;
  sendChat: (text: string) => void;
};

let transport: Transport | undefined;
/** Bumped on every join/leave; handlers from an older session are ignored. */
let session = 0;
let errorTimer: ReturnType<typeof setTimeout> | undefined;

// Hover throttling: send at most every HOVER_MS, always ending with the latest position. Hovers are
// the chattiest message (they may go through the paid TURN relay), so keep this from getting too low.
const HOVER_MS = 120;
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
  chat: [],
};

export const useConnection = create<ConnectionState>((set, get) => {
  const send = (msg: ClientMessage) => transport?.send(msg);
  const gameId = () => get().current?.game_id;

  const showError = (message: string) => {
    clearTimeout(errorTimer);
    set({ error: message });
    errorTimer = setTimeout(() => set({ error: undefined }), 3000);
  };

  const sendJoin = () => {
    const current = get().current;
    if (!current) return;
    send({ type: 'join', game_id: current.game_id, player_id: getPlayerId(), name: getName(), create: current.create });
  };

  return {
    status: 'closed',
    isHost: false,
    seats: [],
    you: 'spectator',
    notFound: false,
    hovers: {},
    chat: [],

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
              case 'state': {
                // Rebuilding from the move log validates every move; then make sure history wasn't rewritten.
                const result = fromRecord(msg.game);
                if (!result.ok || !isValidSuccessor(get().game, result.state)) {
                  showError('Received an invalid game state. It was ignored.');
                  break;
                }
                set({ game: result.state, seats: msg.seats, you: msg.you, notFound: false, chat: msg.chat ?? [] });
                break;
              }
              case 'move': {
                const game = get().game;
                if (!game) break;
                if (msg.n !== game.moves.length) {
                  // We missed something: ask for a full state again. (A duplicate, n too low, is ignored.)
                  if (msg.n > game.moves.length) sendJoin();
                  break;
                }
                const result = applyWireMove(game, msg.move);
                if (!result.ok) {
                  showError('Received an invalid move. Resyncing…');
                  sendJoin();
                  break;
                }
                set({ game: result.state });
                // Your own placements already clicked on tap; this is for everyone else's.
                {
                  const last = result.state.moves.at(-1);
                  if (last && last.kind !== 'resign' && last.by !== get().you) playTile({ own: false });
                }
                break;
              }
              case 'seats':
                set({ seats: msg.seats });
                break;
              case 'chat':
                set(state => ({ chat: [...state.chat, msg.message].slice(-CHAT_HISTORY) }));
                break;
              case 'hover':
                set(state => ({ hovers: { ...state.hovers, [msg.role]: msg.cell ?? undefined } }));
                break;
              case 'not_found':
                set({ notFound: true, game: undefined });
                break;
              case 'error':
                showError(msg.message);
                break;
            }
          },
        },
      });
      transport = t;
      sendJoin();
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
    sendChat: text => {
      const game_id = gameId();
      if (game_id && text.trim()) send({ type: 'chat', game_id, text });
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
