import type { Board, BoardShape, BoardSize, Hex } from 'types';

const createHex = (qr: [q: number, r: number]): Hex => ({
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
}): Board => {
  let [width, height] = size;
  let tiles: Hex[][] = [];

  switch (shape) {
    case 'rectangle': {
      for (let a = 0; a < (top === 'pointy' ? height : width); a++) {
        let row: Hex[] = [];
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
        let row: Hex[] = [];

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
        let row: Hex[] = [];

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

export { createBoard };
