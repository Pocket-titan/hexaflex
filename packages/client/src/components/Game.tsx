import { useEffect, useRef, useState } from 'react';
import useGame from '../state/useGame';
import Board from './Board';

const Game = ({ id }: { id: string }) => {
  const [{ width, height }, setDimensions] = useState({ width: 0, height: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const { game } = useGame();

  useEffect(() => {
    if (ref.current) {
      const { width, height } = ref.current.getBoundingClientRect();
      setDimensions({ width, height });
    }
  }, []);

  if (!game) {
    return null;
  }

  return (
    <div
      ref={ref}
      style={{
        display: 'flex',
        backgroundColor: '#3d4245',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
        width: '100vw',
      }}
    >
      <Board board={game.board} width={width} height={height} />
    </div>
  );
};

export default Game;
