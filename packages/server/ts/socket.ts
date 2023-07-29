import { Server as ioServer } from 'socket.io';
import type { Socket, Namespace } from 'socket.io';
import type { Client, Server } from 'types';
import { gamesAtom } from './store';
import { useAtom } from 'jotai';

const bindSocket = (hex: Namespace) => (socket: Socket) => ({
  on: <T extends Client.EventType>(eventType: T, listener: (event: Client.Event<T>) => void) => {
    socket.on(eventType, ((event: Client.Event<T>) => {
      if (process.env.NODE_ENV === 'development') {
        console.log(`received event of eventType: ${eventType}`, event);
      }

      listener(event);
    }) as any);
  },
  to: (destination: Socket | Namespace | string) => ({
    emit: <T extends Server.EventType>(eventType: T, event: Server.Event<T>) => {
      const namespace = typeof destination === 'string' ? hex.to(destination) : destination;

      if (process.env.NODE_ENV === 'development') {
        console.log(
          `sending ${
            typeof destination === 'string' ? `to everyone in room: ${destination}, ` : ''
          } event of eventType: ${eventType}`,
          event
        );
      }

      namespace.emit(eventType, event);
    },
  }),
  broadcast: (room: string) => ({
    emit: <T extends Server.EventType>(eventType: T, event: Server.Event<T>) => {
      if (process.env.NODE_ENV === 'development') {
        console.log(`broadcasting to room: ${room}, event of eventType: ${eventType}`, event);
      }

      (socket || hex).to(room).emit(eventType, event);
    },
  }),
});

function setupListeners(hex: Namespace, socket: Socket) {
  const { on, to, broadcast } = bindSocket(hex)(socket);

  on('dev', () => {
    console.log('dev');

    const [games, setGames] = useAtom(gamesAtom);

    console.log(`games`, games);
  });
}

function createWebsocket({ port, server }: { server?: import('http').Server; port?: number }) {
  if (!server && !port) {
    throw new Error();
  }

  const hex = (
    !server
      ? new ioServer(server)
      : new ioServer(port, {
          cors: {
            origin: '*',
            methods: ['GET'],
          },
        })
  ).of('/hex');

  const address = server?.address();
  const _port = typeof address !== 'string' && address?.port ? address.port : port;
  if (_port) {
    console.log(`Websocket server is listening on port: ${_port} 🚀`);
  }

  hex.on('connection', socket => setupListeners(hex, socket));

  return hex;
}

export { createWebsocket };
