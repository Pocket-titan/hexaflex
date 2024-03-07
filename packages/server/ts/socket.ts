import { Server as ioServer } from 'socket.io';
import type { Socket, Namespace } from 'socket.io';
import type { Client, Server } from 'types';
import { createGame, useStore } from './store';

type ServerNamespace = Namespace<Client.EventHandlers, Server.EventHandlers>;
type ServerSocket = Socket<Client.EventHandlers, Server.EventHandlers>;

const bindSocket = (hex: ServerNamespace) => (socket: ServerSocket) => ({
  on: <T extends Client.EventType>(eventType: T, listener: Client.EventHandler<T>) => {
    socket.on(eventType, ((event: Client.Event<T>) => {
      if (process.env.NODE_ENV === 'development') {
        console.log(`📩 Received event of eventType: ${eventType}`, event);
      }

      listener(event);
    }) as any);
  },
  to: (destination: ServerSocket | ServerNamespace | string) => ({
    emit: <T extends Server.EventType>(eventType: T, event: Server.Event<T>) => {
      const namespace = typeof destination === 'string' ? hex.to(destination) : destination;

      if (process.env.NODE_ENV === 'development') {
        console.log(
          `📤 Sending ${
            typeof destination === 'string' ? `to everyone in room: ${destination}, ` : ''
          } event of eventType: ${eventType}`,
          event
        );
      }

      (namespace.emit as any)(eventType, event);
    },
  }),
  broadcast: (room: string) => ({
    emit: <T extends Server.EventType>(eventType: T, event: Server.Event<T>) => {
      if (process.env.NODE_ENV === 'development') {
        console.log(`🗣️ Broadcasting to room: ${room}, event of eventType: ${eventType}`, event);
      }

      ((socket || hex).to(room).emit as any)(eventType, event);
    },
  }),
});

function setupListeners(hex: ServerNamespace, socket: ServerSocket) {
  const { on, to, broadcast } = bindSocket(hex)(socket);

  if (process.env.NODE_ENV === 'development') {
    socket.onAny((eventType, ...args) => {
      console.log(`📩 Received event of eventType: ${eventType}`, ...args);
    });
  }

  console.log(`socket.id`, socket.id);

  on('create_game', async ({ game_id }) => {
    const game = useStore.getState().setGame(
      game_id,
      createGame({
        id: game_id,
        num_players: 2,
        ruleset: 'hex',
        board_params: {
          size: [7, 7],
          shape: 'rhombus',
          top: 'pointy',
        },
      })
    );

    to(socket).emit('game', { game });

    await socket.join(game_id);

    to(game_id).emit('users', {
      users: [
        {
          id: socket.id,
          role: 'player_1',
        },
      ],
    });

    console.log(`socket.rooms`, socket.rooms);

    hex.in('').fetchSockets;

    // console.log(`hex.sockets`, hex.sockets);
  });

  on('join_game', async ({ game_id, user }) => {
    let game = useStore.getState().getGame(game_id);

    if (!game) {
      to(socket).emit('game_not_found', { game_id });
      return;
    }

    to(socket).emit('game', { game });

    await socket.join(game_id);

    broadcast(game_id).emit('users', { users: [] });
  });

  on('leave_game', async ({ game_id, user }) => {
    await socket.leave(game_id);
  });
}

function createWebsocket({ port, server }: { server?: import('http').Server; port?: number }) {
  if (!server && !port) {
    throw new Error();
  }

  const hex = (
    server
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
    console.log(`🚀 Websocket server is listening on port: ${_port}`);
  }

  hex.on('connection', socket => setupListeners(hex, socket));

  return hex;
}

export { createWebsocket };
