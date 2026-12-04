# Hexaflex

A browser game for playing hex-grid board games online with a friend: pick a game, create it, share
the URL (`/<game-id>`), and play in real time. Five games: **Hex** (the default), **Havannah**,
**Y**, **Yavalath** and **Cross**. **By default there is no game server**: games run peer-to-peer
over WebRTC and the app deploys as a static site.

**Visual inspiration: [tix.tax](https://tix.tax)** (Ultimate tic-tac-toe by Jesper the End). We
borrow its look: light background, soft rounded tiles with a "pressed button" bottom edge, white
cards, chunky white logo with the X's in player colours, and a "P1 VS P2" name bar. tix uses coral
vs. sky blue; we use muted **purple (player_1, `--p1`) vs. cyan (player_2, `--p2`)**. Keep new UI in
that style. (tix.tax itself is server-based: one binary WebSocket to `wss://ws.tix.tax`, no WebRTC.)

## Layout

Bun workspaces monorepo:

```
packages/
  engine/  @hexaflex/engine: pure TS, no deps. Board geometry, rulesets, the game reducer, the wire
           protocol, and the `Games` referee. Runs on the server and in the browser.
  client/  Vite + React 19 + react-router 8 + zustand 5 + Trystero. SVG board.
  server/  Optional Bun.serve: game WebSocket at /ws, /health, and the built client (SPA fallback).
```

## Rulesets

`type Ruleset = 'hex' | 'havannah' | 'yavalath' | 'Y' | 'cross'`. Each one is a small module in
`engine/src/rules/` (a `RulesetDef`): its board shape and sizes, its swap style, and an `evaluate()`
that judges the position right after a placement. Only the new stone's group or lines can have
changed, so it only looks there. Everything shared lives in `engine/src/game.ts`: turns, the swap
timing (player_2's first move), resigning, and a **draw when the board fills up** without an outcome.

| Ruleset  | Board (`size` means) | Swap    | Outcome                                                                                               |
| -------- | -------------------- | ------- | ----------------------------------------------------------------------------------------------------- |
| hex      | rhombus n×n          | mirror  | connect your two coloured edges (P1 top↔bottom, P2 left↔right)                                        |
| havannah | hexagon, n per side  | recolor | ring (loop around ≥1 cell, any contents), bridge (2 corners), or fork (3 sides; corners aren't sides) |
| Y        | triangle, n per side | recolor | one group touching all 3 sides (corners count for both)                                               |
| yavalath | hexagon, n per side  | recolor | 4 in a row wins; exactly 3 (without 4) loses; full board = draw                                       |
| cross    | hexagon, n per side  | recolor | 3 non-adjacent sides (0-2-4 / 1-3-5) wins; 2 opposite sides (without the win) loses                   |

- Swap `'mirror'` moves the stone to (r,q), because Hex's edges belong to the players; `'recolor'`
  just changes its colour.
- Hexagon sides are numbered 0–5 around the board (`hexagonSides`): side i is opposite i+3, and
  corner cells lie on two sides. Triangle sides come from `triangleSides`.
- `GameState.outcome = { winner: Player | 'draw', reason, highlight }`. `reason` says why (e.g.
  `'ring'`, `'three'`), and `highlight` holds the cells the UI emphasises (the winning or losing chain or line).
- **To add a ruleset:** write `rules/<name>.ts`, register it in `rules/index.ts`, add its UI entry
  (name, size labels, edge styling, rules text, credit) to `client/src/lib/rulesets.tsx`, and add
  tests to `engine/test/rulesets.test.ts`. If it needs a new shape, add it to `board.ts`
  (`boardCells` + `isOnBoard`).
- Sources: Cross rules are Cameron Browne's (2008): https://jpneto.github.io/world_abstract_games/rognlie/cross.html.
  Havannah follows Freeling's clarification that ring interiors may hold any stones.

## Engine

- `board.ts`: axial coords (`{q, r}`, cube `s = -q - r`), `coordKey` (`"q,r"`), `DIRECTIONS`,
  `neighbors`, and `boardCells` / `isOnBoard` for rhombus, hexagon, triangle and rectangle.
- `game.ts`: `createGame({ id, ruleset, size })`, `applyMove` (a **pure reducer**; it validates and
  never mutates), `replay`, `canSwap`, and the compact wire format. Wire moves are `"q,r"` (place),
  `"s"` (swap) or `"r1"`/`"r2"` (resign). Who placed a stone is implied by turn order. A
  `GameRecord` is `{ id, ruleset, size, moves: string[] }`. `fromRecord` rebuilds (and thereby
  validates) a game, `applyWireMove` applies one move, and `isValidSuccessor` rejects rewritten history.
- `protocol.ts`: `ClientMessage` / `ServerMessage` (JSON strings). **Traffic is kept tiny** because
  P2P traffic may go through a paid TURN relay. The referee sends a full `state` (a GameRecord) only
  on join or rematch. After that, each move is a `move` delta `{ n, move }`, where `n` is the move
  index, so a client that sees a gap re-joins to resync. Presence and names go out as `seats`, and
  `hover` is relayed, never stored. A 60-move 11×11 game costs a guest about 2 KB (it used to be
  about 130 KB with full-state broadcasts); `engine/test/rooms.test.ts` guards this.
- `rooms.ts`: the `Games` referee, an in-memory room registry. Seats are keyed by a secret
  per-browser `player_id` (so reloads reclaim the seat); the first joiner is player_1, the second
  player_2, the rest spectators. A rematch keeps the ruleset and size and swaps colours.
  `snapshot()` / `restore()` persist rooms as GameRecords; restore refuses invalid or old-format
  snapshots. `onChange` fires for persistence. `Games` only needs a `Conn` (`send` + `data`).
- Game ids are `adjective-animal` (`randomGameId`, 64×64 words ≈ 4k combinations). With no server
  there's no uniqueness check, so grow the word lists if traffic grows.

## Transports (picked at build time with `VITE_TRANSPORT`)

- **`p2p` (default).** Peers find each other with [Trystero](https://github.com/dmotz/trystero)
  (WebRTC, signalling over public Nostr relays; room = game id, password = game id). The browser
  that **created** the game is the **host**: it runs `Games` locally, loops its own messages back,
  and saves a snapshot to localStorage (`hexaflex:host:<id>`), so a reload resumes the game. Guests
  talk only to the host. A Web Lock (`hexaflex-host:<id>`) keeps a second tab from becoming a second
  host; it waits ~1.5s because React StrictMode mounts twice. With no host after 10s, a guest shows
  "Nobody is hosting" but keeps listening. Limits: the host's tab must stay open, and if the host never
  returns the game is stuck. Networks that block direct WebRTC (VPNs like Cloudflare WARP, some
  corporate or mobile networks) need the TURN relay.
- **`server`.** The client opens a WebSocket to `/ws`, and the Bun server runs `Games`.

Both transports implement `client/src/net/transport.ts` and carry the same protocol. **The client
validates everything it receives** in `client/src/state/connection.ts`, whichever transport is
active: `fromRecord` for states and `applyWireMove` for moves, so illegal moves or a doctored host
are rejected. A gap or an invalid move triggers a resync.

**TURN credentials** (Metered, free plan) come from `TURN_URLS` / `TURN_USERNAME` /
`TURN_CREDENTIAL` in the root `.env`. They are deliberately _not_ `VITE_`-prefixed, so Vite never
inlines them as plain text. `vite.config.ts` reads them with `loadEnv`, XOR-obfuscates them with a
random per-build key (`client/src/net/obfuscate.ts`), and injects them as `__TURN_CONFIG__`. This
only stops naive bundle scrapers; it is not security, since anyone can read the values in DevTools.
Keep paid overage off. If a credential is abused, rotate it in the Metered dashboard and rebuild.
Hovers are the chattiest message, so they're throttled to 120ms; don't lower that casually.

## Client

- `lib/rulesets.tsx`: UI metadata per ruleset: name, tagline, size labels, how to colour each board
  edge (Hex: player colours; hexagons: two alternating greys so the six sides are distinguishable,
  which makes Cross's "three sides of the same shade" visible; Y/Yavalath: neutral), marked cells
  (Havannah corners), rules text, credits, and outcome messages (`describeOutcome`).
- `components/Board.tsx`: shape-agnostic SVG renderer. The viewBox fits the board; edges come from
  `boardEdges` (`lib/hexmath.ts`) and are styled by the ruleset. Coordinate labels appear only for Hex.
  Cells carry `data-cell="q,r"`, which browser tests use to click specific cells.
- `components/RulesDialog.tsx`: a native `<dialog>` with a ruleset's rules (Escape, ×, or a
  backdrop click closes it). The round "?" button sits top-left on the game page, and the home page
  has "How to play <game>".
- `components/SetupPicker.tsx`: game and size picker (home, "not found", "no host" pages).
- `lib/identity.ts`: player id, name, preferred ruleset, and preferred size per ruleset (localStorage, guarded).
- `pages/GamePage.tsx`: click your own name chip to rename yourself (Enter or blur saves, Escape cancels).
- **Themes.** Light and dark, driven entirely by CSS tokens at the top of `styles.css`. Dark
  applies when the device prefers it (unless the user picked light), or when the user picked dark
  (`<html data-theme>`). **The dark block appears twice** (inside the media query and for
  `[data-theme="dark"]`): edit both. The toggle (`components/ThemeToggle.tsx`, sun/moon,
  top-right) lives in `lib/theme.ts`. An inline script in `index.html` applies the choice before
  first paint. Player display names ("Purple", "Cyan") live in `lib/players.ts`. Code and CSS say
  `p1`/`p2`, never colour names. **Never hardcode colours in components or CSS rules; add a token.**

## Commands

```sh
bun install
bun run dev           # P2P mode: Vite on :3000 only
bun run dev:server    # server mode: Vite :3000 (proxies /ws) + Bun server :3004 with --watch
bun test              # engine (rules, wire format, referee), server (real WebSockets), client (P2P with a fake Trystero, store)
bun run typecheck     # tsc (TypeScript 7) in every package
bun run check         # Biome lint + format check (`bun run format` to fix)
bun run build         # static P2P site -> packages/client/dist (deploy anywhere static)
bun run build:server  # client build for server mode
bun run start         # Bun server: serves dist + /ws on $PORT (default 3004)
```

Settings live in the root `.env` (Vite reads it via `envDir`; Bun loads it automatically); see
`.env.example`. **Deploying P2P:** any static host with an SPA fallback, e.g. Cloudflare Pages
(build `bun run build`, output `packages/client/dist`, plus the `TURN_*` variables). **Deploying
server mode:** the Dockerfile (untested; Docker wasn't available).

**Testing P2P locally:** open the game in two browsers (e.g. normal and incognito). This dev
machine runs Cloudflare WARP, which blocks direct WebRTC, so connections only work through the TURN
relay. Without `TURN_*` they fail with `peer-connect-failed`, even though signalling works.

## Conventions

- Biome: 2 spaces, single quotes, width 120, `arrowParens: asNeeded`. Run `bun run format`.
- TS is strict with `noUncheckedIndexedAccess`, target ES2023; imports use explicit `.ts` extensions.
- snake_case for wire/data fields (`game_id`, `player_id`), camelCase for code.
- Plain CSS with BEM-ish class names (`.cell--p1`, `.edge--a`, `.chip.is-active`), no CSS framework.
- Referee handlers use early `return send(...)`, so Biome's `noVoidTypeReturn` is turned off.

## Known gaps / ideas

- No clocks/timers, no keyboard input for moves, no bot/offline mode, no move history or undo.
- Server mode has no persistence (games die on restart).
- P2P: no host migration (a guest can't take over when the host disappears). TURN is Metered's free
  plan (500 MB/month). If that runs out, Cloudflare Realtime TURN offers 1,000 GB/month free, but
  needs a tiny Worker to mint credentials.
- Hex's parallelogram and the big Havannah boards (base 10 = 271 cells) get small on portrait phones.
