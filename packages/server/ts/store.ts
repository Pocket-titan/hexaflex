import type { BoardShape, BoardSize, Player, Game, Ruleset, Hex, Role, User } from 'types';
import { createBoard } from './logic';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';

type PartialBy<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

type PartialUser = PartialBy<User, 'name'>;

const useStore = create<{
  games: {
    [game_id: string]: Game;
  };
  users: {
    [game_id: string]: {
      [user_id: string]: PartialUser & {
        hovering?: Hex;
      };
    };
  };
  setGame: (game_id: string, game: Game) => Game;
  getGame: (game_id: string) => Game | undefined;
  updateGame: (game_id: string, f: (game: Game) => void) => Game | void;
  addUser: (user_id: string, game_id: string, role: Role) => void;
  removeUser: (user_id: string, game_id: string) => void;
  getUsers: (game_id: string) => { id: string; role: Role }[];
  setHovering: (user_id: string, game_id: string, hovering?: Hex) => void;
}>()(
  immer((set, get) => ({
    games: {},
    users: {},
    setGame: (game_id, game) => {
      set(({ games }) => {
        games[game_id] = game;
      });

      return get().games[game_id]!;
    },
    updateGame: (game_id, f) => {
      if (!(game_id in get().games)) {
        console.error(`⛔ Game with id: ${game_id} not found!`);
        return;
      }

      set(({ games }) => {
        f(games[game_id]!);
      });

      return get().games[game_id]!;
    },
    getGame: game_id => get().games[game_id],
    addUser: (user_id, game_id, role) => {
      set(({ users }) => {
        if (!(user_id in users)) {
          users[user_id] = {};
        }

        users[user_id][game_id] = {
          id: user_id,
          role,
        };
      });
    },
    removeUser: (user_id, game_id) => {
      set(({ users }) => {
        if (!(game_id in users)) {
          return;
        }

        delete users[game_id][user_id];

        if (Object.keys(users[game_id]).length === 0) {
          delete users[game_id];
        }
      });
    },
    getUsers: game_id => {
      return [];
    },
    setHovering: (user_id, game_id, hovering) => {
      set(({ users }) => {
        if (!(game_id in users)) {
          return;
        }

        if (!(user_id in users[game_id])) {
          return;
        }

        users[game_id][user_id].hovering = hovering;
      });
    },
  }))
);

const playerNumber = (player: Player) => parseInt(player.split('_')[1]);

const createGame = ({
  id,
  num_players,
  board_params,
  ruleset,
}: {
  id: string;
  num_players: number;
  board_params: { size: BoardSize; shape: BoardShape; top: 'flat' | 'pointy' };
  ruleset: Ruleset;
}): Game => {
  const players = Array.from({ length: num_players }, (_, i) => `player_${i + 1}`) as Player[];
  const starting_player = players[Math.floor(Math.random() * num_players)];

  return {
    id,
    board: createBoard(board_params),
    turn: starting_player,
    num_players,
    winner: null,
    ruleset,
  };
};

export { useStore, createGame };
