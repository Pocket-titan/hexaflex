# Hexaflex

A browser game for playing **Hex** online with a friend: create a game, share the URL (`/<game-id>`),
and play in real time. The engine is written to support more hex-grid games later (Havannah,
Yavalath, Y, Cross were the original ideas), but only Hex is implemented.

**Visual inspiration: [tix.tax](https://tix.tax)** (Ultimate tic-tac-toe by Jesper the End). We
borrow its look: light background, soft rounded tiles with a "pressed button" bottom edge, coral
red (`#f46d6d`) vs. sky blue (`#7fb8ea`), white cards, chunky white logo with the X's in player
colours, and a "red VS blue" name bar. Keep new UI in that style; the tokens live at the top of
`packages/client/src/styles.css`. (tix.tax itself is server-based: one binary WebSocket to
`wss://ws.tix.tax`, no WebRTC.)

## Layout

Bun workspaces monorepo:

```
packages/
  engine/  @hexaflex/engine: pure TS, no deps. Types, board geometry, Hex rules, wire protocol.
  server/  Bun.serve: game WebSocket at /ws, /health, and the built client (SPA fallback).
  client/  Vite + React 19 + react-router 8 + zustand 5. SVG board.
```

- `engine/src/hex.ts` holds the rules: `createHexGame`, `applyMove` (a **pure reducer** that
  validates and returns a new state, never mutates), `findWinningChain` (flood fill), `replay`
  (rebuild a game from its move log), `canSwap`. All game logic goes here so that any transport
  (the server today, maybe P2P later) runs exactly the same rules.
- `engine/src/board.ts`: axial coords (`{q, r}`, cube `s = -q - r`), `coordKey` (`"q,r"`),
  `DIRECTIONS`, `neighbors`, `boardCells` / `isOnBoard` for rhombus, hexagon and rectangle.
- `engine/src/protocol.ts`: `ClientMessage` / `ServerMessage` unions (JSON over one WebSocket).
  To add a message, add it here first. Both sides are typed from it.
- `server/src/games.ts`: the `Games` class, an in-memory room registry. Seats are keyed by a
  secret per-browser `player_id` (so reloads reclaim the seat); the first joiner is red, the
  second blue, the rest spectators. The server is authoritative and broadcasts full state after
  every change. Games without connections are swept after 24h. **All state is lost on restart.**
  `Games` only needs a `Conn` (`send` + `data`), so it's testable with fakes and could run in
  a browser.
- `server/src/index.ts`: `startServer({ port, staticDir })`; runs when executed directly.
- `client/src/state/connection.ts`: the singleton WebSocket and zustand store (status, game, seats,
  you, errors). Reconnects with backoff and re-sends `join`. Stale sockets are ignored, which
  matters under React StrictMode.
- `client/src/components/Board.tsx`: SVG renderer; viewBox fits the board bounds; coloured edges
  come from `boardEdges` in `client/src/lib/hexmath.ts`.
- `client/src/lib/identity.ts`: player id, name and preferred size in localStorage (try/catch guarded).

## Hex rules as implemented

n×n rhombus, pointy top, `q` = column (a, b, c…), `r` = row (1, 2, 3…). `player_1` = red, moves
first, connects top↔bottom (r). `player_2` = blue connects left↔right (q). Swap (pie) rule: on
move two, blue may swap; red's stone at (q,r) becomes a blue stone at (r,q). Resign is allowed any time.
A rematch swaps colours. Sizes: 7, 9, 11 (default), 13, 19.

## Commands

```sh
bun install
bun run dev        # Vite :3000 (proxies /ws) + Bun server :3004 with --watch
bun test           # engine unit tests + server integration tests (real WebSockets, port 0)
bun run typecheck  # tsc (TypeScript 7) in every package
bun run check      # Biome lint + format check (`bun run format` to fix)
bun run build      # client production build -> packages/client/dist
bun run start      # production: one Bun process serving dist + /ws on $PORT (default 3004)
```

Docker: `docker build -t hexaflex . && docker run -p 8080:8080 hexaflex` (Dockerfile not yet
tested). Bun loads `.env` automatically; see `.env.example`.

## Conventions

- Biome: 2 spaces, single quotes, width 120, `arrowParens: asNeeded`. Run `bun run format`.
- TS is strict with `noUncheckedIndexedAccess`; imports use explicit `.ts` extensions.
- snake_case for wire/data fields (`game_id`, `winning_chain`), camelCase for code.
- Plain CSS with BEM-ish class names (`.cell--red`, `.chip.is-active`), no CSS framework.
- Server handlers use early `return send(...)`, so Biome's `noVoidTypeReturn` is turned off.

## Known gaps / ideas

- No persistence (games die on server restart), no clocks/timers, no keyboard input for moves,
  no bot/offline mode, no move history list or undo.
- The board is a wide parallelogram, which gets small on portrait phones. Rotating it to a diamond
  on narrow screens would help.
- Peer-to-peer (no server) is being considered. Because `applyMove` is pure and all networking is
  isolated in `client/src/state/connection.ts`, a WebRTC transport (e.g. Trystero) could replace
  the WebSocket without touching the rules or UI.
