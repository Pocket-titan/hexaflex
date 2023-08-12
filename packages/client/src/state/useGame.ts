import type { Game, Role } from 'types';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';

const useGame = create(
  immer<{
    game?: Game;
    role?: Role;
    setGame: (game: Game) => void;
    setRole: (role: Role) => void;
  }>((set, get) => ({
    game: undefined,
    role: undefined,
    setGame: game => {
      set(draft => {
        draft.game = game;
      });
    },
    setRole: role => {
      set(draft => {
        draft.role = role;
      });
    },
  }))
);

export default useGame;

export { useGame };
