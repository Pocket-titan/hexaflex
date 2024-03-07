type Id = string;

type Player = `player_${number}`;

type Role = Player | 'spectator';

type User = {
  id: Id;
  name: string;
  role: Role;
};

type Hex = {
  qrs: [q: number, r: number, s: number]; // q: col, r: row, s: -q - r
  occupied_by: Player | 'nobody';
};

type BoardSize = [q: number, r: number];

type BoardShape = 'rhombus' | 'hexagon' | 'rectangle';

type Board = {
  tiles: Hex[][];
  size: BoardSize;
  shape: BoardShape;
  top: 'flat' | 'pointy';
};

type Ruleset = 'hex' | 'havannah' | 'yavalath' | 'Y' | 'cross';

type Game = {
  id: string;
  board: Board;
  turn: Player;
  num_players: number;
  winner: null | 'draw' | Player;
  ruleset: Ruleset;
};

// Client -> Server (ex: Client sends "move" to Server)
namespace Client {
  // Events that can be emitted by the client
  export type Events = {
    dev: {
      [key: string]: any;
    };
    ask_if_game_id_is_available: {
      game_id: Id;
    };
    create_game: {
      game_id: Id;
    };
    join_game: {
      game_id: Id;
      user: Pick<User, 'id' | 'name'>;
    };
    move: {
      game_id: Id;
      user: Pick<User, 'id' | 'name'>;
      hex: Hex;
    };
    leave_game: {
      game_id: Id;
      user: Pick<User, 'id' | 'name'>;
    };
  };

  export type EventType = keyof Events;

  export type Event<T extends EventType = EventType> = Events[T];

  // Socket.io event handlers for the client
  export type EventHandlers = {
    [key in EventType]: (arg: Event<key>) => void;
  };

  export type EventHandler<T extends EventType> = EventHandlers[T];
}

// Server -> Client (ex: Server sends "user_joined" to Client)
namespace Server {
  // Events that can be emitted by the server
  export type Events = {
    dev: {
      [key: string]: any;
    };
    is_game_id_available: {
      game_id: Id;
      is_available: boolean;
    };
    game_not_found: {
      game_id: Id;
    };
    game: {
      game: Game;
    };
    users: {
      users: Partial<User>[];
    };
  };

  export type EventType = keyof Events;

  export type Event<T extends EventType = EventType> = Events[T];

  // Socket.io event handlers for the server
  export type EventHandlers = {
    [key in EventType]: (arg: Event<key>) => void;
  };

  export type EventHandler<T extends EventType> = EventHandlers[T];
}

export type {
  Board,
  BoardShape,
  BoardSize,
  Client,
  Game,
  Hex,
  Player,
  Ruleset,
  Server,
  User,
  Role,
};
