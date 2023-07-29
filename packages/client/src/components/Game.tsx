import Board from './Board';

const Game = ({ id }: { id: string }) => {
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
      <Board width={1000} height={1000} />
    </div>
  );
};

export default Game;
