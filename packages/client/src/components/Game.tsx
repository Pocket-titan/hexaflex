import { type RefObject, useLayoutEffect, useRef, useState, useMemo, useCallback } from 'react';
import useGame from '../state/useGame';
import Board from './Board';
import { useListener } from '../ts/hooks';

function useMinimumSize(ref: RefObject<HTMLElement>) {
  const [size, setSize] = useState(0);

  const maybeSetSize = useCallback(
    (newsize: number) => {
      if (newsize !== size) {
        setSize(newsize);
      }
    },
    [size]
  );

  const handleResize = useCallback(() => {
    if (ref.current) {
      const { width, height } = ref.current.getBoundingClientRect();
      maybeSetSize(Math.min(width, height));
    }
  }, [maybeSetSize]);

  useLayoutEffect(() => {
    handleResize();

    window.addEventListener('resize', handleResize);

    return () => window.removeEventListener('resize', handleResize);
  }, [handleResize]);

  return [size];
}

const Game = ({ id }: { id: string }) => {
  const { game, role, isMyTurn } = useGame();
  const ref = useRef<HTMLDivElement>(null);
  const [size] = useMinimumSize(ref);

  useListener('users', users => {
    console.log(`users`, users);
  });

  if (!game) {
    return null;
  }

  return (
    <div
      style={{
        display: 'grid',
        height: '100vh',
        width: '100vw',
        gridTemplateColumns: '1fr 2fr 1fr',
        backgroundColor: '#1b1b1b',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          color: 'white',
        }}
      >
        {'Role: ' + role}, {'isMyTurn: ' + isMyTurn()}
      </div>
      <div
        ref={ref}
        className="board-container"
        style={{
          display: 'flex',
          flexShrink: 1,
          flexGrow: 1,
          backgroundColor: '#3d4245',
          justifyContent: 'center',
          alignItems: 'center',
          width: '100%',
          height: '100%',
          minWidth: 0,
          minHeight: 0,
        }}
      >
        <Board board={game.board} width={size} height={size} />
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          color: 'white',
        }}
      >
        Three
      </div>
    </div>
  );
};

export default Game;
