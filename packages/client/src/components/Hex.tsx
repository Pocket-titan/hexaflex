import { PropsWithChildren } from 'react';
import { stringifyPoints, multiply, hexToPixel } from '../ts/utils';

const POINTS_FLAT = (size: number) =>
  stringifyPoints(
    multiply(size, [
      [1, 0],
      [0.5, Math.sqrt(3) / 2],
      [-0.5, Math.sqrt(3) / 2],
      [-1, 0],
      [-0.5, -Math.sqrt(3) / 2],
      [0.5, -Math.sqrt(3) / 2],
    ])
  );

const POINTS_POINTY = (size: number) =>
  stringifyPoints(
    multiply(size, [
      [0, 1],
      [Math.sqrt(3) / 2, 1 / 2],
      [Math.sqrt(3) / 2, -1 / 2],
      [0, -1],
      [-Math.sqrt(3) / 2, -1 / 2],
      [-Math.sqrt(3) / 2, 1 / 2],
    ])
  );


let test = multiply(5, [
  [0, 1],
  [Math.sqrt(3) / 2, 1 / 2],
  [Math.sqrt(3) / 2, -1 / 2],
  [0, -1],
  [-Math.sqrt(3) / 2, -1 / 2],
  [-Math.sqrt(3) / 2, 1 / 2],
]);

let xs = test.map(([x, _]) => x);
let ys = test.map(([_, y]) => y);

let [minx, maxx] = [Math.min(...xs), Math.max(...xs)];
let [miny, maxy] = [Math.min(...ys), Math.max(...ys)];

console.log('minx, maxx, miny, maxy', minx, maxx, miny, maxy);

let [width, height] = [maxx - minx, maxy - miny];

console.log('test width', width);

const Hex = ({
  qrs,
  size,
  top,
  children,
  fill = '#c775ca',
  stroke = 'black',
  strokeWidth = 0,
}: PropsWithChildren<{
  qrs: [q: number, r: number, s: number];
  size: number;
  top: 'flat' | 'pointy';
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}>) => {
  const [q, r, s] = qrs;
  const center = hexToPixel({ qrs }, { top, size: [size, size], origin: [0, 0] });

  return (
    <g
      className="hex-container"
      transform={`translate(${center[0]}, ${center[1]})`}
      onClick={event => {}}
      onMouseOver={event => {}}
      onMouseLeave={event => {}}
    >
      <g className="hex">
        <polygon
          // points={top === 'pointy' ? POINTS_POINTY(size) : POINTS_FLAT(size)}
          points={"-20,-20 20,-20 20,20 -20,20"}
          strokeWidth={strokeWidth}
          stroke={stroke}
          fill={fill}
        />
        {children}
        <text x={0} y={'0.3em'} textAnchor="middle" fontSize={10} fill="#fff">
          {q}, {r}, {s}
        </text>
      </g>
    </g>
  );
};

export default Hex;
