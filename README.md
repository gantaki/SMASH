# SMASH

Fast top-down arena brawler for quick PvP with friends. Send a link, fight a first-to-three match in a few minutes. Runs in the browser.

## ▶ Play / test

| What | Link |
|---|---|
| **Production: game** (latest `main`) | https://smash-snowy-five.vercel.app |
| Old single-file prototype | https://smash-snowy-five.vercel.app/prototype/ |
| **Preview of a PR / branch** | link in the PR (Vercel bot comment) or on the deployments page |
| All deployments | https://vercel.com/aleksandr-chernovs-projects-5d557d3c/smash/deployments |

Every branch gets a stable preview alias that follows its latest push. Short branch names give `https://smash-git-<branch>-aleksandr-chernovs-projects-5d557d3c.vercel.app` (`/` becomes `-`, e.g. `feat/walls` → `smash-git-feat-walls-…`); long names are shortened with a hash (`prototype-companions` → `smash-git-prototype-fc037e-…`), so take those from the PR. Previews require a Vercel login (deployment protection); production is meant to be shared with friends.

- Design and rules: [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md) (it maps the other docs); champions: [`docs/champions/`](docs/champions/); architecture: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [Combat polish plan and verification](docs/COMBAT_POLISH.md)
- Art style for champions, icons and interface: [`docs/ART_STYLE.md`](docs/ART_STYLE.md)
- Why a web stack: [`docs/adr/0001-web-stack.md`](docs/adr/0001-web-stack.md)
- Playable single-file prototype (feel and numbers reference): [`prototype/`](prototype/)

**Status:** M1 done; **M2 online on an authoritative server**: create/join `/r/CODE`, the server runs the 60 Hz sim and sends 20 Hz snapshots, each player predicts its own champion; the match goes over WebRTC data channels on UDP, over the WebSocket where UDP does not get through; rematch, ping, chat ([`docs/adr/0051-authoritative-server.md`](docs/adr/0051-authoritative-server.md)); a dropped connection pauses the match and comes back to its seat within 30 s ([`docs/adr/0055-reconnect-to-a-held-seat.md`](docs/adr/0055-reconnect-to-a-held-seat.md)). The first P2P rooms are still played with `?p2p=1` ([`docs/adr/0003-webrtc-p2p-prototype.md`](docs/adr/0003-webrtc-p2p-prototype.md)).
The menu plays every format ([`docs/adr/0058-room-formats-list-and-quick-match.md`](docs/adr/0058-room-formats-list-and-quick-match.md)): **Quick match** (1v1, 2v2 or 3v3 against players, on the arenas the player accepts), **Rooms** (a list of open rooms, a lobby with two teams and spectators, against players or bots) and **Practice** (1v1, 2v2 or 3v3 against bots offline, and the training range); the player's name is set in the top bar.
Next: a binary protocol if needed.
Twenty playable champions with animated 3D models ([champion notes](docs/champions/)). Also **2v2 with bots** (offline, or online: two friends against two bots, [`docs/adr/0017-online-coop-vs-bots.md`](docs/adr/0017-online-coop-vs-bots.md)), companions that are summoned by their command ([`docs/adr/0005-player-slots-and-summoned-companions.md`](docs/adr/0005-player-slots-and-summoned-companions.md)).
Seven buttons a champion (LMB, RMB, Space, Q, **E for control**, R for the companion, X for the ultimate; [`docs/adr/0021-e-is-control.md`](docs/adr/0021-e-is-control.md)), and a **slam** wherever a shove meets something solid ([`docs/MECHANICS.md`](docs/MECHANICS.md) "Knockback and the slam").
The menu offers six arenas including **Thunder Court** (strike a drum to send a wave from its partner across the orb), the Stone Arena, **the Mill Quay** (a street in an old town between two canals that run opposite ways and carry whoever is in them; the teams start in dead-end courts at its two ends, [`docs/adr/0025-streets-and-scenery.md`](docs/adr/0025-streets-and-scenery.md)), **the Forge** (a six-sided foundry: troughs of fire run out from the orb like spokes and erupt in turn, an anvil wall along each) and **the Frost Gates** (an octagon of ice with a spiked wall, where a gate in each corner sends whatever goes in out of the opposite corner), and **the Press** (a long hall whose side walls close in during sudden death, [`docs/adr/0044-the-press-walls-that-close-in.md`](docs/adr/0044-the-press-walls-that-close-in.md); [`docs/ARENAS.md`](docs/ARENAS.md), [`docs/adr/0010-arena-layouts.md`](docs/adr/0010-arena-layouts.md), [`docs/adr/0018-arena-shapes.md`](docs/adr/0018-arena-shapes.md)); the orb in the middle can be shoved and rams enemies. Each arena has a look of its own, drawn after Battlerite's arenas: an overgrown garden court, a foundry, a frozen court; the quay is a scene of its own ([`docs/ART_STYLE.md`](docs/ART_STYLE.md) §8, [`docs/adr/0024-arena-looks.md`](docs/adr/0024-arena-looks.md)).
A round is fought over the middle and the rim: energy charges only for the team alone on the dais in the middle, and health and energy shards lie out by the walls; damage also takes down what a heal can restore (the heal cap) ([`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md) §2 "Objectives", §4 "Resources").
Also in: the training range's **mechanics lab** (floor surfaces: ice, water, mud, hot stone, conveyor, grass; bumpers, spiked walls, powder barrels, portals, jump pads, a rift; [`docs/ARENAS.md`](docs/ARENAS.md) "Mechanics lab") and **fog of war** behind concrete walls ([`docs/ARENAS.md`](docs/ARENAS.md) "Fog of war", [`docs/adr/0006-fog-of-war.md`](docs/adr/0006-fog-of-war.md)).
The arena itself is solid: no floor breaks away under anybody ([`docs/adr/0012-solid-arena-six-buttons.md`](docs/adr/0012-solid-arena-six-buttons.md)). Stone and concrete stand for the whole match; everything wooden (crates, barriers) breaks ([`docs/adr/0016-wood-breaks.md`](docs/adr/0016-wood-breaks.md)). Each champion has one EX ability: a version of one of its buttons, played with Shift for a quarter of the energy bar ([`docs/adr/0013-ex-abilities.md`](docs/adr/0013-ex-abilities.md)).
Seven champions have voice packs (Pyra, Grakk, Krom, Lune, Hystrix, Rosmar and Ferro). See the voice system ([`docs/adr/0015-voice-lines.md`](docs/adr/0015-voice-lines.md)); an announcer calls the match, in a male or a female voice or not at all ([`docs/adr/0042-announcer.md`](docs/adr/0042-announcer.md)).

**Languages**: English and Russian, switched in the settings (the gear, General tab) or by `?lang=ru`; champion and ability names, statuses and effects stay English ([`docs/adr/0037-interface-languages.md`](docs/adr/0037-interface-languages.md)).

**Settings** (the gear in the menu and in the pause menu, kept in the browser): graphics (bloom, the status tint at the screen's edge, a frame-time readout), network stats, sound and music with their volumes, and the announcer's voice. An address can set one for a visit: add `?bloom=1&perf=1` to any link, preview links included, to see what bloom costs on the machine at hand ([`docs/adr/0026-settings-and-bloom.md`](docs/adr/0026-settings-and-bloom.md)).

## Quick start

Requires Node 22+ and pnpm 10+ (`corepack enable` gives you the pinned pnpm).

```bash
pnpm install
pnpm dev          # client on http://localhost:5173, server on ws://localhost:2567
```

Open the client, pick a champion from the tiles on the left, pick a mode in the bar at the bottom — **Vs bot** (duel vs a bot), **2v2** (you and a bot against two bots), **Online** (create a room or share `/r/CODE` over WebRTC P2P; the host picks **1v1** or **2v2 vs bots**, the two of you against two bots) or **Training** (practice range; opens on the mechanics lab, **6** switches to the arena) — and press the big button. The keys are in the settings (the gear in the corner, or Esc in a fight), tab **Controls**; the arena's rules come up as tips on the loading screens.

| Command | What it does |
|---|---|
| `pnpm dev` | Client + server with hot reload |
| `pnpm test` | All unit tests (Vitest) + architecture guards |
| `pnpm test:online` | Two Chromium processes play a WebRTC duel, rematch and co-op match through a local TURN relay. Requires `turnserver` (coturn) and `pnpm exec playwright install chromium`. |
| `pnpm typecheck` | TypeScript across every package |
| `pnpm build` | Production build of the client |
| `pnpm check` | typecheck + test + build (what CI runs) |
| `pnpm sim:batch [matches] [easy\|normal\|hard] [champion\|all] [arena]` | Duels and all distinct 2v2 pairings. Teams play each seed from both sides, rounding odd match counts up to the next even number. A champion filter runs only that champion's duels. |
| `pnpm sim:smoke [seconds] [new\|all\|champion] [shard k/n]` | Headless cross-kit smoke run: bots play 2v2 with the kits beside and against each other; reports crashes, broken state and mechanics the bots never used. No win rates |
| `pnpm prototype` | Serves the prototype at http://localhost:5180/prototype/ |

## Deployment

- **Client + prototype → Vercel.** Linked to this repo: every push to `main` deploys production, every branch/PR gets a preview URL. Config in [`vercel.json`](vercel.json). `pnpm build:web` builds the client and lays out the site: `/` = client, `/prototype/` = the old prototype, `/r/CODE` → client.
- Vercel project settings: **Root Directory must stay empty** (repo root); build settings come from `vercel.json`.
- **Caching.** The files of `assets/` keep their names, so the build gives each a version, a hash of its bytes (`apps/client/assetVersions.ts`), and the client asks for `/sfx/x.mp3?v=<hash>` (`asset()` in `apps/client/src/asset.ts`; also the paths in `index.html` and `styles.css`). `vercel.json` lets a browser keep a versioned file, and Vite's hashed `/assets/*.js|css`, for a year: a returning player asks the CDN only for `index.html` and what changed, instead of every file of the game on every visit (each one an edge request). A file asked for without its version keeps Vercel's default (`max-age=0`).
- **Server → Fly.io**, app `smash-chr4pg`: `apps/server`, the authoritative game server (`wss://smash-chr4pg.fly.dev/play`; the matches on UDP port 3478) and the signaling relay of the P2P rooms (`/nostr`), health at `/health`, built from [`Dockerfile`](Dockerfile) by [`fly.toml`](fly.toml); one small machine that sleeps between games ([ADR 0050](docs/adr/0050-signaling-relay-on-fly.md), [ADR 0051](docs/adr/0051-authoritative-server.md)). **UDP needs a dedicated IPv4** ($2 a month): `fly ips allocate-v4 -a smash-chr4pg`, once (done: 137.66.26.185, named as `PUBLIC_IP` in `fly.toml`); without it the matches go over the WebSocket (TCP), which works but stalls on packet loss. Every push to `main` deploys it (the app is linked to this repository, with deploy on push), like Vercel deploys the client; by hand, `fly deploy --ha=false`; keep the app at **one machine** (`fly scale count 1 -a smash-chr4pg`): the rooms live in one machine's memory and the UDP port is reached at one IP, so a second machine splits rooms and drops players' UDP. Fly's deploy on push makes two machines for a new app, as it did on the first deploy; the workflow [`fly-machines.yml`](.github/workflows/fly-machines.yml) checks the count every three hours ([`tools/fly/check-machines.sh`](tools/fly/check-machines.sh), with a read-only token, `fly tokens create readonly`, as the repository secret `FLY_API_TOKEN`). **Metrics**: the server's own (players and their path, matches, loop time, dropped ticks, late commands, snapshot bandwidth, round trips, memory) are scraped by Fly into its Grafana: Fly dashboard → the app → Metrics (fly-metrics.net); import [`tools/grafana/smash-server.json`](tools/grafana/smash-server.json) there (Dashboards → New → Import, data source "Prometheus on Fly"). Overrides at build time on Vercel: `VITE_GAME_SERVER` (the game server's `wss://…/play` in place of ours), `VITE_SIGNAL_RELAYS` (comma-separated relay URLs in place of ours), `VITE_ICE_SERVERS` (JSON array of `RTCIceServer`, for a TURN relay for strict NATs).
- **Accounts and the match history → Supabase** ([ADR 0068](docs/adr/0068-accounts-and-match-history.md)). The schema is [`supabase/migrations`](supabase/migrations), and the project needs, under Authentication: **anonymous sign-ins** and **manual linking** on, **Google** and **Discord** on with the client id and secret of an OAuth application each (its callback is `https://jphbepptgznpozeqddho.supabase.co/auth/v1/callback`), and in URL Configuration the production address (`https://smash-snowy-five.vercel.app`, the one that opens without a Vercel login) as the Site URL and `https://smash-*-aleksandr-chernovs-projects-5d557d3c.vercel.app/` beside it in the redirect list for previews. Project **SMASH** (`jphbepptgznpozeqddho`, Frankfurt). The game server takes its address from [`fly.toml`](fly.toml) and its secret key from the Fly secret `SUPABASE_SECRET_KEY` (`fly secrets set`); without the key the game plays and no match is kept. The production client has the address and the publishable key in `apps/client/src/account/account.ts`; `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` name another project, and a development build has no accounts without them.

## Layout

```
apps/
  client/      Vite + React + Three.js
  server/      authoritative game server (rooms, matches, WebRTC on UDP) + signaling relay
packages/
  sim/         deterministic simulation, shared by client and server (pure TS)
  netcode/     prediction, reconciliation, snapshots, input buffers (pure TS, client and server)
  content/     champions, abilities, arena and match rules (data)
  protocol/    client/server message types
assets/
  art/         champion portraits, select tiles, ability and interface icons
  vfx/         Spine exports (Grakk FX; Ink Blade Hit for the prototype)
  sfx/         sound effects (mp3)
  music/       battle music loops (ogg)
  characters/  glTF characters (M3)
docs/          design doc, art style guide, ADRs
prototype/     single-file Three.js prototype
tests/         repo-wide guards
```

## Stack

TypeScript (strict) · Three.js · React · Vite · Web Audio · Node + ws · Vitest · pnpm workspaces. Details and reasoning in the design doc.
