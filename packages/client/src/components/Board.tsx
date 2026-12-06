import { boardCells, type Coord, coordKey, type GameState, type Player, type Role, RULESETS } from '@hexaflex/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { boardBounds, boardEdges, hexPoints, hexToPixel, joinEdges } from '../lib/hexmath.ts';
import { playerCls } from '../lib/players.ts';
import { RULESET_UI } from '../lib/rulesets.tsx';
import { useMediaQuery } from '../lib/useMediaQuery.ts';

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
  // On phones every pixel counts: drop the coordinate labels so the board (and its tiles) can grow.
  const compact = useMediaQuery('(max-width: 600px), (max-height: 520px)');
  const portrait = useMediaQuery('(max-width: 600px) and (orientation: portrait)');
  const showLabels = Boolean(ui.labels) && !compact;
  const [hover, setHoverState] = useState<string>();
  const hoverRef = useRef<string>(undefined);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const setHover = (key: string | undefined, cell: Coord | null) => {
    clearTimeout(leaveTimer.current);
    if (key === hoverRef.current) return;
    hoverRef.current = key;
    setHoverState(key);
    onHover?.(cell);
  };
  // Leaving a tile clears the hover, but only after a moment: crossing the gap to the next tile
  // shouldn't flicker (or send a pointless "nothing" hover). The svg's own pointerleave isn't enough,
  // because the svg is a rectangle that extends well past the board's edge.
  const leaveCell = () => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setHover(undefined, null), 60);
  };
  useEffect(() => () => clearTimeout(leaveTimer.current), []);

  const { cells, edges, bounds, labels, marked } = useMemo(() => {
    const cells = boardCells(board);
    const [width, height] = board.size;
    // Coordinate labels (a, b, c… across, 1, 2, 3… down) only make sense on the rhombus.
    const labels = showLabels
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
    // True corner radius (1), so neighbouring cells share corners and the sides join into clean lines.
    const edges = joinEdges(boardEdges(board, cells, 1).map(e => ({ ...e, style: ui.edge(e.cell, e.outside, size) })));
    const marked = new Set(cells.filter(c => ui.marked?.(c, size)).map(coordKey));
    return { cells, edges, bounds: boardBounds(cells, board.top, showLabels ? 2 : 1.25), labels, marked };
  }, [board, size, ui, showLabels]);

  // Wide boards (Hex's parallelogram) waste a portrait phone's height: turn them a quarter so they fill
  // it. Rotating (x, y) -> (-y, x) swaps the viewBox's axes; the game itself doesn't care about orientation.
  const rotate = portrait && bounds.width / bounds.height > 1.3;
  const view = rotate
    ? { minX: -(bounds.minY + bounds.height), minY: bounds.minX, width: bounds.height, height: bounds.width }
    : bounds;
  // Keep the tiles' "pressed button" depth pointing down on screen: in the rotated frame, down is +x.
  const down = (d: number) => (rotate ? `translate(${d} 0)` : `translate(0 ${d})`);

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
      viewBox={`${view.minX} ${view.minY} ${view.width} ${view.height}`}
      role="img"
      aria-label={`${ui.name} board, ${ui.sizeCaption(size)}`}
      onPointerLeave={() => setHover(undefined, null)}
    >
      <g transform={rotate ? 'rotate(90)' : undefined}>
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
              onPointerLeave={leaveCell}
              onClick={playable ? () => onPlace(cell) : undefined}
            >
              <polygon className="cell__base" points={tile} transform={down(DEPTH)} />
              <polygon className="cell__top" points={tile} transform={owner ? undefined : down(-DEPTH / 3)} />
              {last === key && <circle className="cell__last" r={0.18} />}
            </g>
          );
        })}
        {/* Drawn over the tiles, so the tiles' "pressed" bottom edges can't cover the outline. */}
        <g className="edges">
          {edges.map((e, i) => (
            <path key={i} className={`edge edge--${e.style}`} d={e.d} />
          ))}
        </g>
      </g>
    </svg>
  );
}
