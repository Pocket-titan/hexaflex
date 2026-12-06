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
- `GameState.first` says who moved first. **Players keep their colour (and Hex sides) across rematches;
  only `first` alternates.** The swap rule belongs to whoever moves second (`player !== first`), and
  after a swap it's `first`'s turn again. `GameRecord.first` carries this over the wire (absent means player_1).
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
- `rooms.ts`: the `Games` referee, an in-memory room registry. Members are keyed by
  `playerKey(player_id)`, a public one-way hash (cyrb53) of each browser's secret id. Seats carry that
  `key` and never the secret, so any browser can rebuild a referee from public info and still
  recognise returning players (P2P host handover). The first joiner is player_1, the second player_2,
  the rest spectators. A rematch keeps ruleset, size and colours, and flips `first`. **Chat:** `chat`
  messages (anyone, max 280 chars, whitespace collapsed, 5 per 10s per connection) are relayed to
  everyone, and the last 50 are kept (sent in `state`, included in snapshots).
  `snapshot()` / `restore()` persist rooms as GameRecords; restore refuses invalid or old-format
  snapshots. `onChange` fires for persistence. `Games` only needs a `Conn` (`send` + `data`).
- Game ids are `adjective-animal` (`randomGameId`, 64×64 words ≈ 4k combinations). With no server
  there's no uniqueness check, so grow the word lists if traffic grows.

## Transports (picked at build time with `VITE_TRANSPORT`)

- **`p2p` (default).** Peers find each other with [Trystero](https://github.com/dmotz/trystero)
  (WebRTC, signalling over public Nostr relays; room = game id, password = game id). The browser
  that **created** the game starts as **host**: it runs `Games` locally and loops its own messages
  back. Guests talk only to the host. `p2p.ts` is a small role state machine (`pending` / `host` /
  `guest`):
  - **Handover:** guests mirror the public game (record, seats with keys, chat) and save it to
    localStorage (`hexaflex:host:<id>`, snapshot `v: 2`). When the host leaves, the remaining peer
    with the lowest peer id (`room.getSelf()`) rebuilds a referee from its mirror, and the others
    follow its `hello`. With two people, the one left simply takes over.
  - **Returning with a saved game** (host or guest): listen `CLAIM_WAIT_MS` (2.5s) for an existing
    host, and only then host yourself. So an old host rejoins as a guest, and anyone who saw the game
    can resume it.
  - **Two hosts meeting** (split brain): `hello` carries `{moves}`. More moves wins, then the lower
    peer id. The loser steps down, and guests switch to a better host.
  - A Web Lock (`hexaflex-host:<id>`) keeps a second tab of the same browser from hosting. With no
    host and no mirror, a guest shows "Nobody is hosting" after 10s but keeps listening.
  - `sessions.ts` keeps a left game's transport alive for 15 min (see below).
  - Networks that block direct WebRTC (VPNs like Cloudflare WARP, some corporate or mobile networks)
    need the TURN relay.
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
  `boardEdges` (`lib/hexmath.ts`), built at the cells' true corner radius (1) and joined into
  continuous paths by `joinEdges`. They're styled by the ruleset and drawn _over_ the tiles, so the
  tiles' "pressed" bottom edges can't cover them and there are no segment caps poking into the gaps. Coordinate labels appear only for
  Hex, and only above 600px. **On portrait phones, wide boards (aspect > 1.3, i.e. Hex) are rotated
  90°** (`rotate(90)` on an inner `<g>`, viewBox axes swapped, and the tile "depth" offset turned to
  keep pointing down), which makes tiles about 60% bigger. Rules text therefore never says "top/bottom".
  Cells carry `data-cell="q,r"`, which browser tests use to click specific cells.
- `components/RulesDialog.tsx`: a native `<dialog>` with a ruleset's rules (Escape, ×, or a
  backdrop click closes it). The round "?" button sits top-left on the game page, and the home page
  has "How to play <game>".
- `components/Celebration.tsx`: end-of-game effects. Confetti for the winner; a burst of 🇱 for the
  loser (Twemoji SVG bundled at `public/emoji/regional-l.svg`, CC-BY 4.0, credited in the rules
  dialog). Pure CSS keyframes, with random values per element as custom properties. They play only
  when a game ends while the page is open, never for spectators or draws, and never under
  prefers-reduced-motion.
- Objective line: `RULESET_UI[r].objective(colour)` gives each game a one-line goal under the game
  name. The player's colour word is tinted (`.objective__colour--p1/p2`), and spectators get a
  neutral line.
- `components/Chat.tsx`: floating chat button (bottom-right, unread badge) and panel. On phones the
  game footer gets symmetric side padding to stay clear of it, and the panel becomes a sheet over
  most of the screen. It follows `visualViewport` (`--vv-top` / `--vv-height`), so iOS's keyboard
  can't push it off screen, and it locks the page behind it (`html.chat-open`). On touch devices
  opening the chat doesn't focus the field (that would pop the keyboard up straight away).
  **Text fields on touch devices must be at least 16px**, or iOS zooms the page in when they get focus.
- `components/SetupPicker.tsx`: game and size picker (home, "not found", "no host" pages).
- `lib/identity.ts`: player id, name, preferred ruleset, and preferred size per ruleset (localStorage, guarded).
  **Your name is one remembered value** (`hexaflex:name`). The home page saves it on every
  keystroke, and your chip saves it too. `useName()` (`lib/useName.ts`) keeps every view live,
  including other tabs via the `storage` event. GamePage renames your seat whenever the remembered
  name differs from your seat's name; your own seat is found via `playerKey(getPlayerId())`, which
  works for spectators too.
- **Game page layout never shifts.** The footer is one fixed-height row: actions on the left (Swap,
  Resign, or Rematch once the game ends), the status centred (a fixed line box, so the bigger "You
  win!" fits), and a balancing spacer on the right. Banners float above the footer (`.game__toasts`).
  The spectator count lives on the game-name line. The end-of-game reason is only a tooltip on the
  status. On phones the actions sit in the bottom-left corner. **Landscape phones**
  (`orientation: landscape` and `max-height: 520px`) move the header and footer into a left
  sidebar, the board takes the full height, and the corner buttons stack down the right edge.
  The phone and landscape overrides live at the end of `styles.css`, so they win on source order.
- `pages/GamePage.tsx`: click your own name chip to rename yourself (Enter or blur saves, Escape cancels).
- **Themes.** Light and dark, driven entirely by CSS tokens at the top of `styles.css`. Dark
  applies when the device prefers it (unless the user picked light), or when the user picked dark
  (`<html data-theme>`). **The dark block appears twice** (inside the media query and for
  `[data-theme="dark"]`): edit both. An explicit choice from the toggle is always stored and always
  overrides the device setting, even when it matches it. The toggle (`components/ThemeToggle.tsx`, sun/moon,
  top-right) lives in `lib/theme.ts`. An inline script in `index.html` applies the choice before
  first paint. Player display names ("Purple", "Cyan") live in `lib/players.ts`. Code and CSS say
  `p1`/`p2`, never colour names. **Never hardcode colours in components or CSS rules; add a token.**

## Branding and icons

- `branding/`: **the logo** is `logo-hexaflex-light.svg` / `-dark.svg`: the mid-game cluster (a
  purple chain crossing two cyan tiles) on a faint board laid out on the same grid, in each theme's
  own palette. The solid-background icons are `icon-app-{light,dark}.svg` (padded for OS icon masks)
  and `icon-tab-{light,dark}.svg` (nearly edge to edge, for 16–32px). PNGs are in `branding/png/`:
  the logo at 1024, the app icon at 1024/512/192/180, the tab icon at 64/32/16. The three original
  options (`logo-a/b/c-*`) are kept for reference. Rasterise by drawing the SVG onto a canvas, not
  with screenshots, which corrupted the tiny sizes.
- `packages/client/public/`: the site's icons, **all dark by default**: `favicon.ico` (16 and 32px
  PNGs inside, for Safari and old browsers), `icon.svg` (the dark tab icon), `icon-32.png`,
  `icon-192/512.png` and `apple-touch-icon.png` (the dark app icon), and `manifest.webmanifest`. `index.html` links them with root-absolute paths; Vite prefixes the Pages
  base path. When the icon changes, give the files **new names**, because browsers cache favicons
  very aggressively.
- `client/src/lib/sounds.ts`: synthesised tile clicks (Web Audio, no files). The game uses
  `GAME_SOUND = 'snap'`, a lowered snap with a little low body. Your own placement or swap clicks
  instantly on tap (GamePage); other people's moves click (at nearly the same volume) when their
  delta arrives (store), so you hear them from a background tab; the echo of your own move stays
  silent. Browsers block audio until the first user interaction, so `installAudioUnlock()` (called
  in `main.tsx`) starts the engine on the first pointer or key event anywhere in the app. Until
  then the speaker button shows a dot (`.is-locked`). The speaker corner button (slot 4) mutes it, stored as
  `hexaflex:sound`. `playClick(name, volume, tune)`: `tune` scales the pitch.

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

**Live site:** https://pocket-titan.github.io/hexaflex/ (GitHub Pages, `gh-pages` branch). Deploy with
`bun run deploy` (`scripts/deploy-pages.sh`). It builds locally with `BASE_PATH=/hexaflex/`, using the
TURN creds from `.env`, adds `404.html` (a copy of `index.html`, as the SPA fallback) and `.nojekyll`,
then force-pushes one fresh commit to `gh-pages`.

**P2P sessions** (`client/src/net/sessions.ts`): leaving a game page keeps its transport alive for
15 min with the UI detached, so Home → Back reattaches instantly. Trystero can't reliably rejoin the
same room within one page; after the linger period, returning reloads the page.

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
