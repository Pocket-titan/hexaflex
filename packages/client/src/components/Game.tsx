import useGame from '../state/useGame';
import Board from './Board';

const Game = ({ id }: { id: string }) => {
  const { game } = useGame();

  if (!game) {
    return null;
  }

  return (
    <div
      style={{
        display: 'flex',
        backgroundColor: '#3d4245',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
        width: '100vw',
      }}
    >
      <Board board={game.board} width={1000} height={1000} />
    </div>
  );
};

export default Game;
