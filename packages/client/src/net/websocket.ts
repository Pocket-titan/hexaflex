import type { ClientMessage, ServerMessage } from '@hexaflex/engine';
import type { TransportFactory } from './transport.ts';

/** Client/server mode: one WebSocket to the Bun game server at /ws on the page's own host. */
export const createWebSocketTransport: TransportFactory = ({ handlers }) => {
  let ws: WebSocket | undefined;
  let closed = false;
  let retries = 0;
  let lastJoin: ClientMessage | undefined;

  const connect = () => {
    handlers.onStatus('connecting');
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws = socket;

    socket.onopen = () => {
      retries = 0;
      handlers.onStatus('open');
      if (lastJoin) socket.send(JSON.stringify(lastJoin));
    };
    socket.onmessage = event => handlers.onMessage(JSON.parse(String(event.data)) as ServerMessage);
    socket.onclose = () => {
      if (closed || ws !== socket) return;
      // Reconnect with capped exponential backoff; onopen re-sends the join.
      handlers.onStatus('connecting');
      setTimeout(connect, Math.min(10_000, 500 * 2 ** retries++));
    };
  };

  connect();

  return {
    isHost: false,
    send: msg => {
      if (msg.type === 'join') lastJoin = msg;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
    close: () => {
      closed = true;
      ws?.close();
      handlers.onStatus('closed');
    },
  };
};
