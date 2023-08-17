import { createContext } from 'react';
import type { BoardShape, BoardSize, Board as _Board, Hex as _Hex } from 'types';
import { Dimensions, Layout, Point, gridDimensions, hexDimensions, pixelToHex } from '../ts/utils';
import Grid from './Grid';

const createHex = (qr: [q: number, r: number]): _Hex => ({
  qrs: [...qr, -qr[0] - qr[1]],
  occupied_by: 'nobody',
});

const createBoard = ({
  size,
  shape,
  top,
}: {
  size: BoardSize;
  shape: BoardShape;
  top: 'flat' | 'pointy';
}): _Board => {
  let [width, height] = size;
  let tiles: _Hex[][] = [];

  switch (shape) {
    case 'rectangle': {
      for (let a = 0; a < (top === 'pointy' ? height : width); a++) {
        let row: _Hex[] = [];
        let offset = Math.floor(a / 2);

        for (let b = -offset; b < (top === 'pointy' ? width : height) - offset; b++) {
          row.push(createHex(top === 'pointy' ? [b, a] : [a, b]));
        }

        tiles.push(row);
      }

      break;
    }

    case 'rhombus': {
      for (let a = 0; a < width; a++) {
        let row: _Hex[] = [];

        for (let b = 0; b < height; b++) {
          row.push(createHex(top === 'pointy' ? [a, b] : [-b - a, a]));
        }

        tiles.push(row);
      }

      break;
    }

    case 'hexagon': {
      const radius = Math.floor(width / 2);

      for (let q = -radius; q <= radius; q++) {
        let row: _Hex[] = [];

        let r1 = Math.max(-radius, -q - radius);
        let r2 = Math.min(radius, -q + radius);

        for (let r = r1; r <= r2; r++) {
          row.push(createHex([q, r]));
        }

        tiles.push(row);
      }

      break;
    }
  }

  return { tiles, size, shape, top };
};

const testBoard = createBoard({ size: [6, 6], shape: 'rhombus', top: 'pointy' });

const DEFAULT_SIZE = 35;
const DEFAULT_LAYOUT: Layout = {
  top: 'pointy',
  size: [DEFAULT_SIZE, DEFAULT_SIZE],
  origin: [0, 0],
};

const LayoutContext = createContext<{ layout: Layout; dimensions: Dimensions; shape: BoardShape }>({
  layout: DEFAULT_LAYOUT,
  dimensions: gridDimensions(testBoard, DEFAULT_LAYOUT),
  shape: 'rhombus',
});

const Board = ({
  board = testBoard,
  size = DEFAULT_SIZE,
  width,
  height,
  viewBox = '-50 -50 100 100',
  // viewBox = `${-width / 2} ${-height / 2} ${width} ${height}`
}: {
  board?: _Board;
  size?: number;
  width: number;
  height: number;
  viewBox?: string;
}) => {
  const { tiles, top, shape } = board;
  const layout = { top, size: [size, size] as Point, origin: [0, 0] as Point };
  const dimensions = gridDimensions(board, layout);

  console.log(hexDimensions({top, size: [5, 5]})[0]);

  console.log(width)

  // console.log(board.tiles.flat().map(hex => hex.qrs));

  return (
    <svg
      className="board"
      width={width}
      height={height}
      // viewBox={viewBox}
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio='xMinYMin slice'
      style={{ backgroundColor: '#c6c6c6' }}
    >
      <g>
        <line x1={0} y1={-100} x2={0} y2={100} stroke="white" strokeWidth={0.5} />
        <line x1={-100} y1={0} x2={100} y2={0} stroke="white" strokeWidth={0.5} />
      </g>
      <LayoutContext.Provider value={{ layout, dimensions, shape }}>
        <Grid tiles={tiles} />
      </LayoutContext.Provider>
    </svg>
  );
};

export default Board;

export { LayoutContext };
