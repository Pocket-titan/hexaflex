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

/** One outer side of the board: a line segment, plus the cell it belongs to and the off-board cell it faces. */
export type EdgeSide = { from: Point; to: Point; cell: Coord; outside: Coord };

/** The outer sides of the board, as line segments. Callers decide how to style each one. */
export function boardEdges(spec: BoardSpec, cells: Coord[], radius = 1): EdgeSide[] {
  const sides: EdgeSide[] = [];

  for (const cell of cells) {
    const [cx, cy] = hexToPixel(cell, spec.top);
    for (const d of DIRECTIONS) {
      const outside = { q: cell.q + d.q, r: cell.r + d.r };
      if (isOnBoard(spec, outside)) continue;

      // The side facing neighbour direction d spans ±30° around the direction's angle.
      const [dx, dy] = hexToPixel(d, spec.top);
      const theta = Math.atan2(dy, dx);
      const corner = (offset: number): Point => [
        cx + radius * Math.cos(theta + offset),
        cy + radius * Math.sin(theta + offset),
      ];
      sides.push({ from: corner(-Math.PI / 6), to: corner(Math.PI / 6), cell, outside });
    }
  }

  return sides;
}

/**
 * Joins edge sides that share endpoints (and a style) into continuous polylines, so the board outline
 * is drawn as clean strokes with real joins instead of separate segments whose caps poke into the
 * gaps between tiles. Sides must be built with the cells' true corner radius (1) so neighbours share
 * corners exactly. Returns one SVG path string per run; a run that closes on itself gets a `Z`.
 */
export function joinEdges<S extends string>(sides: (EdgeSide & { style: S })[]): { style: S; d: string }[] {
  const key = ([x, y]: Point) => `${x.toFixed(4)},${y.toFixed(4)}`;
  const at = new Map<string, number[]>();
  sides.forEach((side, i) => {
    for (const p of [side.from, side.to]) at.set(key(p), [...(at.get(key(p)) ?? []), i]);
  });

  const used = new Set<number>();
  const runs: { style: S; d: string }[] = [];
  const nextFrom = (point: Point, style: S) =>
    (at.get(key(point)) ?? []).find(j => !used.has(j) && sides[j]!.style === style);

  sides.forEach((side, start) => {
    if (used.has(start)) return;
    used.add(start);
    const points: Point[] = [side.from, side.to];
    // Extend forwards from the end, then backwards from the start.
    for (const forward of [true, false]) {
      for (;;) {
        const tip = forward ? points.at(-1)! : points[0]!;
        const j = nextFrom(tip, side.style);
        if (j === undefined) break;
        used.add(j);
        const s = sides[j]!;
        const other = key(s.from) === key(tip) ? s.to : s.from;
        if (forward) points.push(other);
        else points.unshift(other);
      }
    }
    const closed = points.length > 2 && key(points[0]!) === key(points.at(-1)!);
    const coords = (closed ? points.slice(0, -1) : points).map(([x, y]) => `${x.toFixed(4)} ${y.toFixed(4)}`);
    runs.push({ style: side.style, d: `M${coords.join('L')}${closed ? 'Z' : ''}` });
  });
  return runs;
}
