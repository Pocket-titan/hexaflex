import type { Board, Hex } from 'types';

type Point = [number, number];

const stringifyPoints = (points: Point[]) => points.map(([x, y]) => `${x},${y}`).join(' ');

const multiply = (a: number, b: Point[]): Point[] => b.map(([x, y]) => [a * x, a * y]);

const subtract = ([x1, y1]: Point, [x2, y2]: Point): Point => [x1 - x2, y1 - y2];

const product = ([x1, y1]: Point, [x2, y2]: Point): Point => [x1 * x2, y1 * y2];

const divide = ([x1, y1]: Point, [x2, y2]: Point): Point => [x1 / x2, y1 / y2];

type Orientation = {
  f0: number;
  f1: number;
  f2: number;
  f3: number;
  b0: number;
  b1: number;
  b2: number;
  b3: number;
  startAngle: number;
};

const ORIENTATION_POINTY: Orientation = {
  f0: Math.sqrt(3.0),
  f1: Math.sqrt(3.0) / 2.0,
  f2: 0.0,
  f3: 3.0 / 2.0,
  b0: Math.sqrt(3.0) / 3.0,
  b1: -1.0 / 3.0,
  b2: 0.0,
  b3: 2.0 / 3.0,
  startAngle: 0.5,
};

const ORIENTATION_FLAT: Orientation = {
  f0: 3.0 / 2.0,
  f1: 0.0,
  f2: Math.sqrt(3.0) / 2.0,
  f3: Math.sqrt(3.0),
  b0: 2.0 / 3.0,
  b1: 0.0,
  b2: -1.0 / 3.0,
  b3: Math.sqrt(3.0) / 3.0,
  startAngle: 0.0,
};

type Layout = {
  top: 'pointy' | 'flat';
  size: Point;
  origin: Point;
};

function hexToPixel(hex: Pick<Hex, 'qrs'>, layout: Layout): Point {
  const { top, size, origin } = layout;
  const M = top === 'pointy' ? ORIENTATION_POINTY : ORIENTATION_FLAT;
  const x = (M.f0 * hex.qrs[0] + M.f1 * hex.qrs[1]) * size[0];
  const y = (M.f2 * hex.qrs[0] + M.f3 * hex.qrs[1]) * size[1];
  return [x + origin[0], y + origin[1]];
}

function pixelToHex(point: Point, layout: Layout): Pick<Hex, 'qrs'> {
  const { top, size, origin } = layout;
  const M = top === 'pointy' ? ORIENTATION_POINTY : ORIENTATION_FLAT;
  const pt = [(point[0] - origin[0]) / size[0], (point[1] - origin[1]) / size[1]];
  const q = M.b0 * pt[0] + M.b1 * pt[1];
  const r = M.b2 * pt[0] + M.b3 * pt[1];
  return { qrs: [q, r, -q - r] };
}

function hexCornerOffset(layout: Layout, corner: number): Point {
  const { top, size } = layout;
  const M = top === 'pointy' ? ORIENTATION_POINTY : ORIENTATION_FLAT;
  const angle = (2.0 * Math.PI * (M.startAngle - corner)) / 6.0;
  return [size[0] * Math.cos(angle), size[1] * Math.sin(angle)];
}

function polygonCorners(layout: Layout, hex: Hex): Point[] {
  const corners: Point[] = [];
  const center = hexToPixel(hex, layout);
  for (let i = 0; i < 6; i++) {
    const offset = hexCornerOffset(layout, i);
    corners.push([center[0] + offset[0], center[1] + offset[1]]);
  }
  return corners;
}

function hexDimensions(layout: Pick<Layout, 'top' | 'size'>): Point {
  return layout.top === 'pointy'
    ? [Math.sqrt(3) * layout.size[0], 2 * layout.size[1]]
    : [2 * layout.size[0], Math.sqrt(3) * layout.size[1]];
}

type Dimensions = {
  hexWidth: number;
  hexHeight: number;
  width: number;
  height: number;
  bbox: {
    top_left: Point;
    top_right: Point;
    bottom_left: Point;
    bottom_right: Point;
  };
  xNum: number;
  yNum: number;
};

const hexLength = ({ qrs }: Pick<Hex, 'qrs'>): number =>
  Math.floor((Math.abs(qrs[0]) + Math.abs(qrs[1]) + Math.abs(qrs[2])) / 2);

const hexSubtract = (hex1: Pick<Hex, 'qrs'>, hex2: Pick<Hex, 'qrs'>): Pick<Hex, 'qrs'> => ({
  qrs: [hex1.qrs[0] - hex2.qrs[0], hex1.qrs[1] - hex2.qrs[1], hex1.qrs[2] - hex2.qrs[2]],
});

const hexDistance = (hex1: Pick<Hex, 'qrs'>, hex2: Pick<Hex, 'qrs'>): number =>
  hexLength(hexSubtract(hex1, hex2));

function gridDimensions(board: Board, layout: Layout): Dimensions {
  const pixels = board.tiles.flat().map(tile => hexToPixel(tile, layout));
  const xs = pixels.map(([x, _]) => x);
  const ys = pixels.map(([_, y]) => y);

  const [hexWidth, hexHeight] = hexDimensions(layout);
  const [gridWidth, gridHeight] = [
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  ];

  const [xNum, yNum] =
    layout.top === 'pointy'
      ? [Math.round(gridWidth / hexWidth + 1), board.tiles.length]
      : [Math.max(...board.tiles.map(row => row.length)), Math.round(gridHeight / hexHeight + 1)];

  return {
    hexWidth,
    hexHeight,
    width: gridWidth + hexWidth,
    height: gridHeight + hexHeight,
    bbox: {
      top_left: [Math.min(...xs) - hexWidth / 2, Math.min(...ys) - hexHeight / 2],
      top_right: [Math.max(...xs) + hexWidth / 2, Math.min(...ys) - hexHeight / 2],
      bottom_left: [Math.min(...xs) - hexWidth / 2, Math.max(...ys) + hexHeight / 2],
      bottom_right: [Math.max(...xs) + hexWidth / 2, Math.max(...ys) + hexHeight / 2],
    },
    xNum,
    yNum,
  };
}

export {
  ORIENTATION_FLAT,
  ORIENTATION_POINTY,
  gridDimensions,
  hexCornerOffset,
  hexToPixel,
  multiply,
  subtract,
  product,
  divide,
  hexDistance,
  pixelToHex,
  polygonCorners,
  stringifyPoints,
  hexDimensions,
};

export type { Dimensions, Layout, Orientation, Point };
