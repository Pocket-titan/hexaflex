import { createContext, useMemo } from 'react';
import type { BoardShape, BoardSize, Board as _Board, Hex as _Hex } from 'types';
import {
  Dimensions,
  Layout,
  Point,
  divide,
  gridDimensions,
  hexDimensions,
  product,
} from '../ts/utils';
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

const DEFAULT_BOARD = createBoard({ size: [6, 6], shape: 'rhombus', top: 'pointy' });

const DEFAULT_SIZE = 35;
const DEFAULT_LAYOUT: Layout = {
  top: 'pointy',
  size: [DEFAULT_SIZE, DEFAULT_SIZE],
  origin: [0, 0],
};

const LayoutContext = createContext<{ layout: Layout; dimensions: Dimensions; shape: BoardShape }>({
  layout: DEFAULT_LAYOUT,
  dimensions: gridDimensions(DEFAULT_BOARD, DEFAULT_LAYOUT),
  shape: 'rhombus',
});

class ViewBox {
  constructor(
    public minx: number,
    public miny: number,
    public width: number,
    public height: number
  ) {}

  public toString() {
    return `${this.minx} ${this.miny} ${this.width} ${this.height}`;
  }
}

const DEFAULT_VIEWBOX = new ViewBox(-500, -500, 1000, 1000);

const Board = ({
  board,
  width,
  height,
  size = DEFAULT_SIZE,
  viewBox = DEFAULT_VIEWBOX,
}: {
  board: _Board;
  width: number;
  height: number;
  size?: number;
  viewBox?: ViewBox;
}) => {
  const { tiles, top, shape } = board;
  const test = gridDimensions(board, { top, size: [1, 1], origin: [0, 0] });
  const maxsize = Math.min(viewBox.width / test.width, viewBox.height / test.height);

  const layout = { top, size: [maxsize, maxsize] as Point, origin: [0, 0] as Point };
  const dimensions = gridDimensions(board, layout);

  return (
    <svg
      className="board"
      width={width}
      height={height}
      viewBox={viewBox.toString()}
      style={{ backgroundColor: '#313131', overflow: 'visible' }}
      xmlns="http://www.w3.org/2000/svg"
      version="1.1"
    >
      <g>
        <line x1={0} y1={-500} x2={0} y2={500} stroke="white" strokeWidth={5} />
        <line x1={-500} y1={0} x2={500} y2={0} stroke="white" strokeWidth={5} />
        <circle cx={0} cy={0} r={500} fill="white" />
      </g>
      <LayoutContext.Provider value={{ layout, dimensions, shape }}>
        <Grid width={width} height={height} tiles={tiles} />
      </LayoutContext.Provider>
    </svg>
  );
};

export default Board;

export { LayoutContext };
