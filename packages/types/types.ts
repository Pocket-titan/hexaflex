type Player = `player_${number}`;

// q: col, r: row
type Hex = {
  qrs: [q: number, r: number, s: number];
  occupied_by: Player | 'nobody';
};

// type BoardSize = [q: 9, r: 9] | [q: 11, r: 11] | [q: 13, r: 13] | [q: 19, r: 19];
type BoardSize = [q: number, r: number];

type BoardShape = 'rhombus' | 'hexagon' | 'rectangle';

type Board = {
  tiles: Hex[][];
  size: BoardSize;
  shape: BoardShape;
  top: 'flat' | 'pointy';
};

// Client -> Server (ex: Client sends "move" to Server)
namespace Client {
  // Events that can be emitted by the client
  export type Events = {
    dev: { [key: string]: any };
  };

  export type EventType = keyof Events;

  export type Event<T extends EventType = EventType> = Events[T];
}

// Server -> Client (ex: Server sends "user_joined" to Client)
namespace Server {
  // Events that can be emitted by the server
  export type Events = {
    dev: { [key: string]: any };
  };

  export type EventType = keyof Events;

  export type Event<T extends EventType = EventType> = Events[T];
}

export type { Client, Server, Hex, Board, BoardSize, BoardShape, Player };
