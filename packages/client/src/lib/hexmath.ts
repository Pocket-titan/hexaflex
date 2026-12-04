import { type BoardSpec, type Coord, DIRECTIONS, isOnBoard } from '@hexaflex/engine';

/** Pixel maths for hex grids, following https://www.redblobgames.com/grids/hexagons/ */

export type Point = [x: number, y: number];

const SQRT3 = Math.sqrt(3);

/** Centre of a hex of circumradius `size`. */
export function hexToPixel({ q, r }: Coord, top: BoardSpec['top'], size = 1): Point {
  return top === 'pointy' ? [size * SQRT3 * (q + r / 2), size * 1.5 * r] : [size * 1.5 * q, size * SQRT3 * (r + q / 2)];
}

/** Corner points of a hex centred on the origin, as an SVG `points` string. */
export function hexPoints(top: BoardSpec['top'], size: number): string {
  const start = top === 'pointy' ? 30 : 0;
  return Array.from({ length: 6 }, (_, i) => {
    const a = ((start + 60 * i) * Math.PI) / 180;
    return `${(size * Math.cos(a)).toFixed(4)},${(size * Math.sin(a)).toFixed(4)}`;
  }).join(' ');
}

export type Bounds = { minX: number; minY: number; width: number; height: number };

export function boardBounds(cells: Coord[], top: BoardSpec['top'], padding: number): Bounds {
  const pts = cells.map(c => hexToPixel(c, top));
  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  const minX = Math.min(...xs) - padding;
  const minY = Math.min(...ys) - padding;
  return { minX, minY, width: Math.max(...xs) + padding - minX, height: Math.max(...ys) + padding - minY };
}

export type EdgeSide = { from: Point; to: Point; edge: 'rows' | 'cols' };

/**
 * The outer sides of the board, as line segments. Each one is tagged with whether it closes
 * off the rows (top/bottom, r out of range) or the columns (left/right, q out of range).
 */
export function boardEdges(spec: BoardSpec, cells: Coord[], radius = 1): EdgeSide[] {
  const [, height] = spec.size;
  const sides: EdgeSide[] = [];

  for (const cell of cells) {
    const [cx, cy] = hexToPixel(cell, spec.top);
    for (const d of DIRECTIONS) {
      const n = { q: cell.q + d.q, r: cell.r + d.r };
      if (isOnBoard(spec, n)) continue;

      // The side facing neighbour direction d spans ±30° around the direction's angle.
      const [dx, dy] = hexToPixel(d, spec.top);
      const theta = Math.atan2(dy, dx);
      const corner = (offset: number): Point => [
        cx + radius * Math.cos(theta + offset),
        cy + radius * Math.sin(theta + offset),
      ];
      const edge = n.r < 0 || n.r >= height ? 'rows' : 'cols';
      sides.push({ from: corner(-Math.PI / 6), to: corner(Math.PI / 6), edge });
    }
  }

  return sides;
}
