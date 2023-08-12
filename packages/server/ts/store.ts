import type { BoardShape, BoardSize, Player, Game, Ruleset } from 'types';
import { createBoard } from './logic';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';

const useStore = create<
  {
    games: {
      [key: string]: Game;
    };
    setGame: (game_id: string, game: Game) => Game;
    getGame: (game_id: string) => Game | undefined;
    updateGame: (game_id: string, f: (game: Game) => void) => Game | void;
  },
  [['zustand/immer', never]]
>(
  immer((set, get) => ({
    games: {},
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
