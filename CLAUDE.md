# Hexaflex

A browser game for playing **Hex** online with a friend: create a game, share the URL (`/<game-id>`),
and play in real time. **By default there is no game server**: games run peer-to-peer over WebRTC
and the app deploys as a static site. The engine is written to support more hex-grid games later (Havannah,
Yavalath, Y, Cross were the original ideas), but only Hex is implemented.

**Visual inspiration: [tix.tax](https://tix.tax)** (Ultimate tic-tac-toe by Jesper the End). We
borrow its look: light background, soft rounded tiles with a "pressed button" bottom edge, white
cards, chunky white logo with the X's in player colours, and a "P1 VS P2" name bar. tix uses coral
vs. sky blue; we use muted **purple (player_1, `--p1`) vs. cyan (player_2, `--p2`)**. Keep new UI in
that style. Colour tokens live at the top of `packages/client/src/styles.css`, and player display
names ("Purple", "Cyan") in `client/src/lib/players.ts`. Code and CSS say `p1`/`p2`, never colour
names, so a palette change touches only those two files. (tix.tax itself is server-based: one binary WebSocket to
`wss://ws.tix.tax`, no WebRTC.)

**Themes.** Light and dark themes, driven entirely by CSS tokens at the top of `styles.css`. Dark
applies when the device prefers it (unless the user picked light), or when the user picked dark
(`<html data-theme>`). The dark block is repeated once inside the media query and once for
`[data-theme="dark"]`, so **edit both** when changing dark colours. Dark uses slightly brighter
player colours, dark-tinted `--p*-soft`, and a dimmed background (not opacity) for inactive name
chips. The toggle (`components/ThemeToggle.tsx`, sun when light, moon when dark) lives in
`lib/theme.ts` and stores an override in localStorage. Picking the device's own theme clears it.
An inline script in `index.html` applies the override before first paint. **Never hardcode
colours in components or CSS rules; add a token.**

## Layout

Bun workspaces monorepo:

```
packages/
  engine/  @hexaflex/engine: pure TS, no deps. Types, board geometry, Hex rules, wire protocol,
           and the `Games` referee.
  client/  Vite + React 19 + react-router 8 + zustand 5 + Trystero. SVG board.
  server/  Optional Bun.serve: game WebSocket at /ws, /health, and the built client (SPA fallback).
```

## Transports (picked at build time with `VITE_TRANSPORT`)

- **`p2p` (default).** Peers find each other with [Trystero](https://github.com/dmotz/trystero)
  (WebRTC, signalling over public Nostr relays; room = game id, password = game id). The browser
  that **created** the game is the **host**: it runs the `Games` referee locally, loops its own
  messages back, and saves a `RoomSnapshot` to localStorage (`hexaflex:host:<id>`) after every
  change, so a reload resumes the game. Guests talk only to the host, and run `isValidSuccessor`
  on every state, which rejects doctored states or rewritten history. A Web Lock
  (`hexaflex-host:<id>`) keeps a second tab from becoming a second host; it waits ~1.5s, because
  React StrictMode mounts twice. With no host after 10s, a guest shows "Nobody is hosting" but keeps
  listening. Limits: the host's tab must stay open; if the host never comes back, the game is
  stuck. Networks that block direct WebRTC (VPNs like Cloudflare WARP, some corporate or mobile
  networks) need the TURN relay (`TURN_*` in `.env`, see below).
- **`server`.** The client opens a WebSocket to `/ws` and the Bun server runs `Games`.

Both transports speak the same `ClientMessage` / `ServerMessage` protocol and implement
`client/src/net/transport.ts`. **The UI and rules don't know which one is active.**

- `engine/src/hex.ts` holds the rules: `createHexGame`, `applyMove` (a **pure reducer** that
  validates and returns a new state, never mutates), `findWinningChain` (flood fill), `replay`
  (rebuild a game from its move log), `canSwap`, and `verifyState` / `isValidSuccessor` (guest-side
  checks). All game logic goes here so every transport runs exactly the same rules.
- `engine/src/board.ts`: axial coords (`{q, r}`, cube `s = -q - r`), `coordKey` (`"q,r"`),
  `DIRECTIONS`, `neighbors`, `boardCells` / `isOnBoard` for rhombus, hexagon and rectangle.
- Game ids are `adjective-animal` (`randomGameId`, 64×64 words ≈ 4k combinations). With no server
  there's no uniqueness check, so grow the word lists if traffic grows.
- `engine/src/protocol.ts`: `ClientMessage` / `ServerMessage` unions (JSON strings on the wire).
  To add a message, add it here first. Both sides are typed from it. `hover` is ephemeral: players
  report their pointer cell (client-throttled to ~60ms), `Games` relays it to the other connections,
  and it is never stored in the game state. The UI shows it faintly in that player's colour.
- `engine/src/rooms.ts`: the `Games` class (the referee), an in-memory room registry. Seats are keyed by a
  secret per-browser `player_id` (so reloads reclaim the seat); the first joiner is red, the
  second blue, the rest spectators. The server is authoritative and broadcasts full state after
  every change (and calls `onChange`, which P2P uses to persist). `snapshot()` / `restore()` handle
  persistence. Games without connections are swept after 24h. `Games` only needs a `Conn`
  (`send` + `data`): a Bun socket, a WebRTC peer, a local loopback, or a test fake.
- `server/src/index.ts`: `startServer({ port, staticDir })`; runs when executed directly.
- `client/src/net/`: `p2p.ts` (Trystero host/guest; Trystero is injected as `JoinRoomFn`, so tests
  use an in-memory fake), `websocket.ts` (reconnects with backoff), `index.ts` (picks one; TURN
  config), `obfuscate.ts`.
- **TURN credentials** (Metered, free plan) come from `TURN_URLS` / `TURN_USERNAME` /
  `TURN_CREDENTIAL` in the root `.env`. These are deliberately _not_ `VITE_`-prefixed, so Vite never
  inlines them as plain text. `vite.config.ts` reads them with `loadEnv`, XOR-obfuscates them with a
  random per-build key, and injects them as `__TURN_CONFIG__`. This only stops naive bundle
  scrapers; it is not security, since anyone can read the values in DevTools. Keep paid overage off;
  if a credential is abused, rotate it in the Metered dashboard and rebuild. For deploys, set the same
  three variables in the host's build environment.
- `client/src/state/connection.ts`: the zustand store (status incl. `no_host`, isHost, game, seats,
  you, errors). A `session` counter drops events from replaced transports (StrictMode).
- `client/src/components/Board.tsx`: SVG renderer; viewBox fits the board bounds; coloured edges
  come from `boardEdges` in `client/src/lib/hexmath.ts`.
- `client/src/lib/identity.ts`: player id, name and preferred size in localStorage (try/catch guarded).
- `client/src/pages/GamePage.tsx`: you rename yourself by clicking your own name chip. It becomes an
  input; Enter or blur saves, Escape cancels.

## Hex rules as implemented

n×n rhombus, pointy top, `q` = column (a, b, c…), `r` = row (1, 2, 3…). `player_1` (purple) moves
first and connects top↔bottom (r). `player_2` (cyan) connects left↔right (q). Swap (pie) rule: on
move two, blue may swap; red's stone at (q,r) becomes a blue stone at (r,q). Resign is allowed any time.
A rematch swaps colours. Sizes: 7, 9, 11 (default), 13, 19.

## Commands

```sh
bun install
bun run dev           # P2P mode: Vite on :3000 only
bun run dev:server    # server mode: Vite :3000 (proxies /ws) + Bun server :3004 with --watch
bun test              # engine, server (real WebSockets) and P2P (fake Trystero network) tests
bun run typecheck     # tsc (TypeScript 7) in every package
bun run check         # Biome lint + format check (`bun run format` to fix)
bun run build         # static P2P site -> packages/client/dist (deploy anywhere static)
bun run build:server  # client build for server mode
bun run start         # Bun server: serves dist + /ws on $PORT (default 3004)
```

Settings live in the root `.env` (Vite reads it via `envDir`; Bun loads it automatically); see
`.env.example`. **Deploying P2P:** any static host with an SPA fallback, e.g. Cloudflare Pages
(build `bun run build`, output `packages/client/dist`). **Deploying server mode:** the Dockerfile
(untested; Docker wasn't available).

**Testing P2P locally:** open the game in two browsers (e.g. normal and incognito). This dev
machine runs Cloudflare WARP, which blocks direct WebRTC, so connections there only work through
the TURN relay. Without `TURN_*` in `.env` they fail with `peer-connect-failed` (signalling still
works).

## Conventions

- Biome: 2 spaces, single quotes, width 120, `arrowParens: asNeeded`. Run `bun run format`.
- TS is strict with `noUncheckedIndexedAccess`; imports use explicit `.ts` extensions.
- snake_case for wire/data fields (`game_id`, `winning_chain`), camelCase for code.
- Plain CSS with BEM-ish class names (`.cell--red`, `.chip.is-active`), no CSS framework.
- Server handlers use early `return send(...)`, so Biome's `noVoidTypeReturn` is turned off.

## Known gaps / ideas

- No clocks/timers, no keyboard input for moves, no bot/offline mode, no move history or undo.
- Server mode has no persistence (games die on restart).
- P2P: no host migration (a guest can't take over when the host disappears). TURN is Metered's free
  plan (500 MB/month). If that runs out, Cloudflare Realtime TURN offers 1,000 GB/month free, but
  needs a tiny Worker to mint credentials.
- The board is a wide parallelogram, which gets small on portrait phones. Rotating it to a diamond
  on narrow screens would help.
