import type { PropsWithChildren, MouseEvent } from 'react';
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

const Hex = ({
  qrs,
  size,
  top,
  children,
  fill = '#c775ca',
  stroke = 'black',
  strokeWidth = 5,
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

  const handleClick = (event: MouseEvent<SVGElement>) => {};

  const handleMouseOver = (event: MouseEvent<SVGGElement>) => {};

  const handleMouseLeave = (event: MouseEvent<SVGGElement>) => {};

  return (
    <g
      className="hex-container"
      transform={`translate(${center[0]}, ${center[1]})`}
      onClick={handleClick}
      onMouseOver={handleMouseOver}
      onMouseLeave={handleMouseLeave}
    >
      <g className="hex">
        <polygon
          points={top === 'pointy' ? POINTS_POINTY(size) : POINTS_FLAT(size)}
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
