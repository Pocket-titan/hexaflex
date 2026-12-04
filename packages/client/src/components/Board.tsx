import { boardCells, type Coord, coordKey, type GameState, type Player, type Role } from '@hexaflex/engine';
import { useMemo, useState } from 'react';
import { boardBounds, boardEdges, hexPoints, hexToPixel } from '../lib/hexmath.ts';

const TILE = 0.9; // tile radius relative to cell radius; the rest is the gap between tiles
const DEPTH = 0.1; // height of the tile's "pressed button" bottom edge

const colorClass = (p: Player) => (p === 'player_1' ? 'red' : 'blue');

function lastPlaced(game: GameState): string | undefined {
  const last = game.moves.at(-1);
  if (last?.kind === 'place') return coordKey(last);
  if (last?.kind === 'swap') {
    const first = game.moves[0];
    if (first?.kind === 'place') return coordKey({ q: first.r, r: first.q });
  }
  return undefined;
}

export function Board({ game, you, onPlace }: { game: GameState; you: Role; onPlace: (cell: Coord) => void }) {
  const { board } = game;
  const [hover, setHover] = useState<string>();

  const { cells, edges, bounds, labels } = useMemo(() => {
    const cells = boardCells(board);
    const [width, height] = board.size;
    const labels = [
      ...Array.from({ length: width }, (_, q) => ({
        at: hexToPixel({ q, r: -1 }, board.top),
        text: String.fromCharCode(97 + q),
      })),
      ...Array.from({ length: height }, (_, r) => ({ at: hexToPixel({ q: -1, r }, board.top), text: String(r + 1) })),
    ];
    return { cells, edges: boardEdges(board, cells, 1.06), bounds: boardBounds(cells, board.top, 2), labels };
  }, [board]);

  const myTurn = !game.winner && you !== 'spectator' && game.turn === you;
  const chain = useMemo(() => new Set(game.winning_chain?.map(coordKey)), [game.winning_chain]);
  const last = lastPlaced(game);
  const tile = hexPoints(board.top, TILE);

  return (
    <svg
      className="board"
      viewBox={`${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`}
      role="img"
      aria-label={`Hex board, ${board.size[0]} by ${board.size[1]}`}
      onPointerLeave={() => setHover(undefined)}
    >
      <g className="edges">
        {edges.map((e, i) => (
          <line
            key={i}
            className={`edge edge--${e.edge === 'rows' ? 'red' : 'blue'}`}
            x1={e.from[0]}
            y1={e.from[1]}
            x2={e.to[0]}
            y2={e.to[1]}
          />
        ))}
      </g>

      <g className="labels">
        {labels.map(l => (
          <text key={l.text} x={l.at[0]} y={l.at[1]} dy="0.35em">
            {l.text}
          </text>
        ))}
      </g>

      {cells.map(cell => {
        const key = coordKey(cell);
        const owner = game.stones[key];
        const [x, y] = hexToPixel(cell, board.top);
        const playable = myTurn && !owner;
        const state = owner
          ? colorClass(owner)
          : playable && hover === key
            ? `ghost-${colorClass(you as Player)}`
            : 'empty';
        const dimmed = game.winner && chain.size > 0 && owner && !chain.has(key);

        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: board cells are pointer targets; a keyboard move input is a TODO
          <g
            key={key}
            className={`cell cell--${state}${playable ? ' cell--playable' : ''}${dimmed ? ' cell--dimmed' : ''}`}
            transform={`translate(${x} ${y})`}
            onPointerEnter={() => setHover(key)}
            onClick={playable ? () => onPlace(cell) : undefined}
          >
            <polygon className="cell__base" points={tile} transform={`translate(0 ${DEPTH})`} />
            <polygon className="cell__top" points={tile} transform={owner ? undefined : `translate(0 ${-DEPTH / 3})`} />
            {last === key && <circle className="cell__last" r={0.18} />}
          </g>
        );
      })}
    </svg>
  );
}
