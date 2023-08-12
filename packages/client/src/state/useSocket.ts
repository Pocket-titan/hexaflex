import type { Socket } from 'socket.io-client';
import { Manager } from 'socket.io-client';
import type { Client, Server } from 'types';
import { create } from 'zustand';

type ClientSocket = Socket<Server.EventHandlers, Client.EventHandlers>;

const responseMap = {
  ask_if_game_name_is_available: 'is_game_name_available',
} as const;

type Response<T extends Client.EventType> = T extends keyof typeof responseMap
  ? Server.Event<(typeof responseMap)[T]>
  : never;

function createSocket(): ClientSocket {
  const { protocol, hostname } = window.location;
  const port = process.env.NODE_ENV === 'production' ? 3000 : 3004;
  const isNgrok = hostname.includes('ngrok.io');
  const url = `${protocol === 'https:' ? 'wss' : 'ws'}://${hostname}${isNgrok ? '/' : `:${port}/`}`;

  const manager = new Manager(url);
  const socket = manager.socket('/hex');

  if (process.env.NODE_ENV === 'development') {
    socket.onAny((eventType, ...args) => {
      console.log(`📩 Received event of type: ${eventType}`, ...args);
    });
  }

  socket.on('connect_error', err => {
    console.log(`⛔ connect_error due to ${err}`);
  });

  return socket;
}

const useSocket = create(() => ({
  socket: createSocket(),
}));

async function emit<T extends Client.EventType>(
  eventType: T,
  event: Client.Event<T>
): Promise<Response<T>> {
  const { socket } = useSocket.getState();

  if (process.env.NODE_ENV === 'development') {
    console.log(`📤 Emitting event of type: ${eventType}`, event);
  }

  if (eventType in responseMap) {
    return new Promise(resolve => {
      (socket.emit as any)(eventType, event, (response: Response<T>) => {
        resolve(response);
      });
    });
  } else {
    (socket.emit as any)(eventType, event);
    return Promise.resolve() as any;
  }
}

export { emit, useSocket };

export default useSocket;
