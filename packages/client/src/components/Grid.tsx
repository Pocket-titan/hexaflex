import { useContext } from 'react';
import { Dimensions } from '../ts/utils';
import { LayoutContext } from './Board';
import Hex from './Hex';

const Bbox = ({
  bbox,
  width: gridWidth,
  height: gridHeight,
}: Pick<Dimensions, 'bbox' | 'width' | 'height'>) => {
  return (
    <g className="bbox">
      <line
        x1={bbox.top_left[0]}
        y1={bbox.top_left[1]}
        x2={bbox.top_right[0]}
        y2={bbox.top_right[1]}
        stroke="gray"
        strokeWidth={5}
      />
      <line
        x1={bbox.top_left[0]}
        y1={bbox.top_left[1]}
        x2={bbox.bottom_left[0]}
        y2={bbox.bottom_left[1]}
        stroke="gray"
        strokeWidth={5}
      />
      <line
        x1={bbox.bottom_left[0]}
        y1={bbox.bottom_left[1]}
        x2={bbox.bottom_right[0]}
        y2={bbox.bottom_right[1]}
        stroke="gray"
        strokeWidth={5}
      />
      <line
        x1={bbox.bottom_right[0]}
        y1={bbox.bottom_right[1]}
        x2={bbox.top_right[0]}
        y2={bbox.top_right[1]}
        stroke="gray"
        strokeWidth={5}
      />
      <line
        x1={bbox.top_left[0]}
        y1={bbox.top_left[1]}
        x2={bbox.bottom_right[0]}
        y2={bbox.bottom_right[1]}
        stroke="gray"
        strokeWidth={5}
      />
      <line
        x1={bbox.top_right[0]}
        y1={bbox.top_right[1]}
        x2={bbox.bottom_left[0]}
        y2={bbox.bottom_left[1]}
        stroke="gray"
        strokeWidth={5}
      />

      <circle cx={bbox.top_left[0]} cy={bbox.top_left[1]} r={5} fill="black" />
      <circle cx={bbox.top_right[0]} cy={bbox.top_right[1]} r={5} fill="black" />
      <circle cx={bbox.bottom_left[0]} cy={bbox.bottom_left[1]} r={5} fill="black" />
      <circle cx={bbox.bottom_right[0]} cy={bbox.bottom_right[1]} r={5} fill="black" />

      <circle
        cx={bbox.top_left[0] + gridWidth / 2}
        cy={bbox.top_left[1] + gridHeight / 2}
        r={5}
        fill="yellow"
      />
    </g>
  );
};

const Grid = ({
  tiles,
  width,
  height,
}: {
  tiles: import('types').Hex[][];
  width: number;
  height: number;
}) => {
  const {
    layout: { size, top },
    dimensions: { bbox, hexWidth, hexHeight, width: gridWidth, height: gridHeight },
    shape,
  } = useContext(LayoutContext);

  console.log(width / gridHeight);

  // const translate = [0, 0];

  const translate =
    shape === 'rectangle' || (shape === 'rhombus' && top === 'pointy')
      ? [(hexWidth - gridWidth) / 2, (hexHeight - gridHeight) / 2]
      : shape === 'rhombus' && top === 'flat'
      ? [(gridWidth - hexWidth) / 2, 0]
      : [0, 0];

  const scale = width / gridHeight;

  return (
    <g
      className="grid"
      // transform={`translate(${translate[0]}, ${translate[1]})`}
      // transform={`translate(${translate[0]}, ${translate[1]}) rotate(0)`}
    >
      {tiles.flat().map(tile => (
        <Hex key={`hex_${tile.qrs}`} qrs={tile.qrs} size={size[0]} top={top} />
      ))}
      <Bbox bbox={bbox} width={gridWidth} height={gridHeight} />
    </g>
  );
};

export default Grid;
