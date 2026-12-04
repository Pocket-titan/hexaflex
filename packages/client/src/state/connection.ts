import type { ClientMessage, GameState, Move, Role, Seat, ServerMessage } from '@hexaflex/engine';
import { create } from 'zustand';
import { getName, getPlayerId } from '../lib/identity.ts';

type Status = 'connecting' | 'open' | 'closed';

type Current = { game_id: string; create?: { size: number } };

type ConnectionState = {
  status: Status;
  current?: Current;
  game?: GameState;
  seats: Seat[];
  you: Role;
  notFound: boolean;
  error?: string;
  join: (current: Current) => void;
  leave: () => void;
  move: (move: Move) => void;
  rematch: () => void;
  rename: (name: string) => void;
};

let ws: WebSocket | undefined;
let retries = 0;
let errorTimer: ReturnType<typeof setTimeout> | undefined;

const wsUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

function send(msg: ClientMessage) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function sendJoin() {
  const { current } = useConnection.getState();
  if (!current) return;
  send({ type: 'join', game_id: current.game_id, player_id: getPlayerId(), name: getName(), create: current.create });
}

function connect() {
  if (ws && ws.readyState <= WebSocket.OPEN) return;
  useConnection.setState({ status: 'connecting' });
  const socket = new WebSocket(wsUrl());
  ws = socket;

  socket.onopen = () => {
    retries = 0;
    useConnection.setState({ status: 'open' });
    sendJoin();
  };

  socket.onmessage = event => {
    if (ws !== socket) return; // a stale socket we already replaced
    const msg = JSON.parse(String(event.data)) as ServerMessage;
    switch (msg.type) {
      case 'state':
        useConnection.setState({ game: msg.game, seats: msg.seats, you: msg.you, notFound: false });
        break;
      case 'not_found':
        useConnection.setState({ notFound: true, game: undefined });
        break;
      case 'error':
        clearTimeout(errorTimer);
        useConnection.setState({ error: msg.message });
        errorTimer = setTimeout(() => useConnection.setState({ error: undefined }), 3000);
        break;
    }
  };

  socket.onclose = () => {
    // Ignore late close events from a socket that leave() already replaced.
    if (ws !== socket) return;
    ws = undefined;
    useConnection.setState({ status: 'closed' });
    // Reconnect with capped exponential backoff while a game page is open.
    if (useConnection.getState().current) {
      setTimeout(connect, Math.min(10_000, 500 * 2 ** retries++));
    }
  };
}

export const useConnection = create<ConnectionState>(set => ({
  status: 'closed',
  seats: [],
  you: 'spectator',
  notFound: false,
  join: current => {
    set({ current, notFound: false, game: undefined, seats: [], you: 'spectator' });
    if (ws?.readyState === WebSocket.OPEN) sendJoin();
    else connect();
  },
  leave: () => {
    set({ current: undefined, game: undefined, seats: [], notFound: false });
    ws?.close();
  },
  move: move => {
    const game_id = useConnection.getState().current?.game_id;
    if (game_id) send({ type: 'move', game_id, move });
  },
  rematch: () => {
    const game_id = useConnection.getState().current?.game_id;
    if (game_id) send({ type: 'rematch', game_id });
  },
  rename: name => {
    const game_id = useConnection.getState().current?.game_id;
    if (game_id) send({ type: 'rename', game_id, name });
  },
}));
