import type { BoardSpec, Coord } from './types.ts';

export const coordKey = ({ q, r }: Coord): string => `${q},${r}`;

export const parseKey = (key: string): Coord => {
  const [q, r] = key.split(',').map(Number);
  return { q: q ?? 0, r: r ?? 0 };
};

/** The six axial neighbour directions. */
export const DIRECTIONS: readonly Coord[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export const neighbors = ({ q, r }: Coord): Coord[] => DIRECTIONS.map(d => ({ q: q + d.q, r: r + d.r }));

export const hexDistance = (a: Coord, b: Coord): number =>
  (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;

/** All cells of a board, in row order. */
export function boardCells({ shape, size, top }: BoardSpec): Coord[] {
  const [width, height] = size;
  const cells: Coord[] = [];

  switch (shape) {
    case 'rectangle': {
      const rows = top === 'pointy' ? height : width;
      const cols = top === 'pointy' ? width : height;
      for (let a = 0; a < rows; a++) {
        const offset = Math.floor(a / 2);
        for (let b = -offset; b < cols - offset; b++) {
          cells.push(top === 'pointy' ? { q: b, r: a } : { q: a, r: b });
        }
      }
      break;
    }

    case 'rhombus': {
      for (let r = 0; r < height; r++) {
        for (let q = 0; q < width; q++) {
          cells.push({ q, r });
        }
      }
      break;
    }

    case 'triangle': {
      // Apex at the top: row r has r + 1 cells, q from -r to 0. Sides: q = 0, s = 0 (q + r = 0), r = n - 1.
      for (let r = 0; r < width; r++) {
        for (let q = -r; q <= 0; q++) {
          cells.push({ q, r });
        }
      }
      break;
    }

    case 'hexagon': {
      const radius = Math.floor(width / 2);
      for (let q = -radius; q <= radius; q++) {
        const r1 = Math.max(-radius, -q - radius);
        const r2 = Math.min(radius, -q + radius);
        for (let r = r1; r <= r2; r++) {
          cells.push({ q, r });
        }
      }
      break;
    }
  }

  return cells;
}

export function isOnBoard(spec: BoardSpec, { q, r }: Coord): boolean {
  const [width, height] = spec.size;
  switch (spec.shape) {
    case 'rhombus':
      return q >= 0 && q < width && r >= 0 && r < height;
    case 'hexagon': {
      const radius = Math.floor(width / 2);
      return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= radius;
    }
    case 'triangle':
      return r >= 0 && r < width && q <= 0 && q >= -r;
    case 'rectangle':
      return boardCells(spec).some(c => c.q === q && c.r === r);
  }
}
