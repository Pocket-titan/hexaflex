import { useGameId, useListener, useLocalStorage } from '../ts/hooks';
import { useCallback, useEffect, useState } from 'react';
import useSocket, { emit } from '../state/useSocket';
import useGame from '../state/useGame';
import Game from '../components/Game';

type State = 'loading' | 'game' | 'create_game';

const Page = () => {
  const game_id = useGameId();
  const { socket } = useSocket();
  const [state, setState] = useState<State>('loading');
  const [id, setId] = useLocalStorage('id', socket.id);
  const { setGame } = useGame();

  useEffect(() => {
    if (!!socket.id && !id) {
      setId(socket.id);
    }
  }, [socket.id]);

  const joinGame = useCallback(
    () => emit('join_game', { game_id, user: { id, name: 'me' } }),
    [id]
  );

  const leaveGame = useCallback(
    () => emit('leave_game', { game_id, user: { id, name: 'me' } }),
    [id]
  );

  useEffect(() => {
    joinGame();

    return () => void leaveGame();
  }, []);

  useListener(
    'game',
    ({ game }) => {
      if (state !== 'game') {
        setState('game');
      }

      setGame(game);
    },
    [state]
  );

  useListener('game_not_found', () => {
    setState('create_game');
  });

  if (state === 'loading') {
    return <div>Loading...</div>;
  }

  if (state === 'create_game') {
    return (
      <div>
        <button
          onClick={() => {
            emit('create_game', { game_id });
          }}
        >
          Create game
        </button>
      </div>
    );
  }

  if (state === 'game') {
    return <Game id={game_id} />;
  }

  return null;
};

export default Page;
