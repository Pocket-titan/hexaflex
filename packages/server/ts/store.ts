import { atom } from 'jotai';
import { Board, BoardShape, BoardSize, Player } from 'types';
import { createMachine, interpret } from 'xstate';
import { createBoard } from './logic';

const makeStates = (players: Player[]) => {
  type State = {
    on: {
      Move: {
        target: Player;
        cond: { type: string };
      };
    };
  };

  let states: { [key: Player]: State } = {};

  for (let player of players) {
    let next_player = players[(players.indexOf(player) + 1) % players.length];

    states[player] = {
      on: {
        Move: {
          target: next_player,
          cond: { type: 'noWinner' },
        },
      },
    };
  }

  return states;
};

const createGame = ({
  id,
  num_players,
  board_params,
}: {
  id: string;
  num_players: number;
  board_params: { size: BoardSize; shape: BoardShape; top: 'flat' | 'pointy' };
}) => {
  const players = Array.from({ length: num_players }, (_, i) => `player_${i + 1}`) as Player[];
  const starting_player = players[Math.floor(Math.random() * num_players)];

  const machine = createMachine<{ board: Board; winner: null | 'draw' | Player }>(
    {
      id,
      context: {
        board: createBoard(board_params),
        winner: null,
      },
      initial: starting_player,
      states: makeStates(players),
    },
    {
      guards: {
        noWinner: ({ winner }) => winner === null,
      },
    }
  );

  const service = interpret(machine)
    .onTransition(state => {
      console.log(`state`, state);
    })
    .start();

  return service;
};

const gamesAtom = atom<{ [id: string]: ReturnType<typeof createGame> }>({});

export { gamesAtom, createGame };
