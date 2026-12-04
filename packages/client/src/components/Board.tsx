import { boardCells, type Coord, coordKey, type GameState, type Player, type Role, RULESETS } from '@hexaflex/engine';
import { useMemo, useState } from 'react';
import { boardBounds, boardEdges, hexPoints, hexToPixel } from '../lib/hexmath.ts';
import { playerCls } from '../lib/players.ts';
import { RULESET_UI } from '../lib/rulesets.tsx';

const TILE = 0.9; // tile radius relative to cell radius; the rest is the gap between tiles
const DEPTH = 0.1; // height of the tile's "pressed button" bottom edge

function lastPlaced(game: GameState): string | undefined {
  const last = game.moves.at(-1);
  if (last?.kind === 'place') return coordKey(last);
  if (last?.kind === 'swap') {
    const first = game.moves[0];
    if (first?.kind !== 'place') return undefined;
    return RULESETS[game.ruleset].swap === 'mirror' ? coordKey({ q: first.r, r: first.q }) : coordKey(first);
  }
  return undefined;
}

export function Board({
  game,
  you,
  peeks = {},
  onPlace,
  onHover,
}: {
  game: GameState;
  you: Role;
  /** Other players' pointer positions, drawn as faint previews in their colour. */
  peeks?: Partial<Record<Player, Coord>>;
  onPlace: (cell: Coord) => void;
  /** Our pointer moved to an empty cell, or off the board / onto a stone (null). */
  onHover?: (cell: Coord | null) => void;
}) {
  const { board, size } = game;
  const ui = RULESET_UI[game.ruleset];
  const [hover, setHoverState] = useState<string>();
  const setHover = (key: string | undefined, cell: Coord | null) => {
    if (key === hover) return;
    setHoverState(key);
    onHover?.(cell);
  };

  const { cells, edges, bounds, labels, marked } = useMemo(() => {
    const cells = boardCells(board);
    const [width, height] = board.size;
    // Coordinate labels (a, b, c… across, 1, 2, 3… down) only make sense on the rhombus.
    const labels = ui.labels
      ? [
          ...Array.from({ length: width }, (_, q) => ({
            at: hexToPixel({ q, r: -1 }, board.top),
            text: String.fromCharCode(97 + q),
          })),
          ...Array.from({ length: height }, (_, r) => ({
            at: hexToPixel({ q: -1, r }, board.top),
            text: String(r + 1),
          })),
        ]
      : [];
    const edges = boardEdges(board, cells, 1.06).map(e => ({ ...e, style: ui.edge(e.cell, e.outside, size) }));
    const marked = new Set(cells.filter(c => ui.marked?.(c, size)).map(coordKey));
    return { cells, edges, bounds: boardBounds(cells, board.top, ui.labels ? 2 : 1.4), labels, marked };
  }, [board, size, ui]);

  const myTurn = !game.outcome && you !== 'spectator' && game.turn === you;
  const highlight = useMemo(() => new Set(game.outcome?.highlight.map(coordKey)), [game.outcome]);
  const last = lastPlaced(game);
  const tile = hexPoints(board.top, TILE);
  const peekAt = new Map<string, Player>();
  for (const [player, cell] of Object.entries(peeks) as [Player, Coord | undefined][]) {
    if (cell && player !== you && !game.outcome) peekAt.set(coordKey(cell), player);
  }

  return (
    <svg
      className="board"
      viewBox={`${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`}
      role="img"
      aria-label={`${ui.name} board, ${ui.sizeCaption(size)}`}
      onPointerLeave={() => setHover(undefined, null)}
    >
      <g className="edges">
        {edges.map((e, i) => (
          <line key={i} className={`edge edge--${e.style}`} x1={e.from[0]} y1={e.from[1]} x2={e.to[0]} y2={e.to[1]} />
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
        const peeker = peekAt.get(key);
        const state = owner
          ? playerCls(owner)
          : playable && hover === key
            ? `ghost-${playerCls(you as Player)}`
            : peeker
              ? `peek-${playerCls(peeker)}`
              : 'empty';
        const dimmed = game.outcome && highlight.size > 0 && owner && !highlight.has(key);
        const mark = !owner && marked.has(key);

        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: board cells are pointer targets; a keyboard move input is a TODO
          <g
            key={key}
            data-cell={key}
            className={`cell cell--${state}${playable ? ' cell--playable' : ''}${dimmed ? ' cell--dimmed' : ''}${mark ? ' cell--marked' : ''}`}
            transform={`translate(${x} ${y})`}
            onPointerEnter={() => setHover(key, owner ? null : cell)}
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
