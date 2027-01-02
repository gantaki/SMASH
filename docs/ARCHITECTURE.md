# Architecture

How the game is built: the stack, the deterministic simulation, content as data, the online model, and where each
part of the client and the server lives. The rules that hold it together are the architecture rules in
[`CLAUDE.md`](../CLAUDE.md) (enforced by `tests/architecture.test.ts` where possible); decisions are in [`adr/`](adr/).

## Tech stack

| Area | Choice | Notes |
|---|---|---|
| Language | **TypeScript** (strict) | Client, server and simulation. |
| Renderer | **Three.js**, WebGL2 | One renderer for the session ([ADR 0054](adr/0054-one-renderer-for-the-session.md)). |
| Build | **Vite** | Workspace packages are consumed as source. |
| UI | **React** for menus and the lobby | The in-fight HUD is plain DOM written per frame. |
| Characters | **glTF 2.0** built in Blender | Pipeline: [`MODELS.md`](MODELS.md); meshopt-packed ([ADR 0039](adr/0039-packed-models.md)). |
| Animation | `THREE.AnimationMixer` + own clip player | `render/animator.ts` ([ADR 0008](adr/0008-animated-champion-models.md)). |
| VFX | Spine 4.2 effects, code effects, one particle cloud | [ADR 0011](adr/0011-spine-effects-runtime.md), [ADR 0022](adr/0022-effects-in-code-spine-or-both.md), [`VFX_GUIDE.md`](VFX_GUIDE.md). |
| Server | **Node.js**, `ws` + `node-datachannel` | `apps/server`. |
| Transport | WebRTC data channels on UDP, WebSocket fallback | [ADR 0051](adr/0051-authoritative-server.md); both channels unreliable since [ADR 0063](adr/0063-compact-commands-and-snapshots-that-are-never-resent.md), snapshots short-lived since [ADR 0064](adr/0064-snapshots-that-never-wait-in-sctp.md). |
| Serialization | JSON, state deltas, fractions to four places | A binary codec is still open ([ADR 0061](adr/0061-a-server-that-keeps-up-with-3v3.md)). |
| Audio | Web Audio API | Effects, music, voice lines, announcer ([ADR 0015](adr/0015-voice-lines.md), [ADR 0042](adr/0042-announcer.md)). |
| Tests | **Vitest**, **Playwright** | Sim scenarios and unit tests; online e2e (`tests/e2e`); bot batches and the smoke run only on request. |
| Hosting | **Vercel** (client), **Fly.io** (server) | Vercel deploys `main` and a preview per PR; Fly runs one machine in Frankfurt, on four shared vCPUs, that sleeps between games ([ADR 0050](adr/0050-signaling-relay-on-fly.md), [ADR 0061](adr/0061-a-server-that-keeps-up-with-3v3.md)). |
| Accounts, match history | **Supabase** (Auth, Postgres) | Matches written by the game server only ([ADR 0068](adr/0068-accounts-and-match-history.md)); Google and Discord sign-in ([ADR 0069](adr/0069-signing-in.md)). |
| Desktop (later) | Tauri or Electron | Only if Steam becomes a goal. |

## Simulation core

`packages/sim` ([ADR 0002](adr/0002-simulation-architecture.md)):

- Pure TypeScript: no Three.js, no DOM, no clock, no `Math.random()` (seeded RNG, `rng.ts`).
- **Fixed tick, 60 Hz** (`rules.tickRate`). `createMatch(config) → state`; `step(state, inputs) → events` mutates the
  state in place.
- **Players are slots**: two, four or six; even slots play team 0, odd slots team 1. Inputs, bot state, network
  acknowledgements and replays use this order.
- The state is **plain serializable data**, entities refer to each other by id. `JSON.parse(JSON.stringify(state))`
  continues identically (tested): that is what snapshots need. What only match state can hold is in `MatchState`
  ([ADR 0032](adr/0032-history-in-match-state.md)).
- It owns all gameplay and emits **events** (`events.ts`) that carry positions, so presentation never diffs state.
- It runs identically on the server (authoritative) and in the browser (prediction, bots, offline play).

| Module | Owns |
|---|---|
| `state.ts` | State types, `createMatch`, round reset, `onField`, `liesAsCover` |
| `match.ts` | `step`: phases, input, the systems in a fixed order, round and match flow |
| `abilities.ts` | `tryCast → wind-up → fire`, one behaviour per ability kind |
| `units.ts` | Champion timers, movement, casting, channelling, collisions |
| `combat.ts` | `hurt`, `heal`, knockback and pulls, on-hit effects, damage to what breaks |
| `solids.ts`, `impact.ts` | What is solid (`contactAt`); what a body gets from it (`shoveImpact`, `setDownImpact`) |
| `status.ts` | Statuses; the only module that touches `unit.status` |
| `immaterial.ts`, `secondPress.ts` | Immaterial frames ([ADR 0047](adr/0047-immaterial-frames.md)); every second-press window (`secondPressOf`) |
| `projectiles.ts`, `companions.ts`, `obstacles.ts` | Shots and ground effects; companions; raised walls and crates |
| `mouth.ts`, `perch.ts`, `fling.ts`, `spirit.ts` | One kit's mechanic each that other kits meet |
| `floor.ts`, `surfaces.ts`, `geometry.ts` | Floor tiles and the arena wall; a layout's surfaces and fixtures; collision queries |
| `hazards.ts`, `press.ts`, `objectives.ts` | Orb, sudden death, rifts; the Press's walls; the dais, shards and the essence of the fallen |
| `vision.ts` | Fog of war, a pure query for bots and the client ([ADR 0006](adr/0006-fog-of-war.md)) |
| `preview.ts` | Where a shove would end (`shoveOutcome`), for bots |
| `stats.ts` | The match score |
| `bot.ts`, `headless.ts` | Bot AI; `runBotMatch` for batches and tests |

## Content as data

`packages/content` holds every gameplay number (architecture rule 3). Champions and abilities are typed data
(`types.ts`, `champions/<id>.ts`, registered in `index.ts`). Ability **behaviour** is a set of reusable kinds, one
behaviour each in `packages/sim/src/abilities.ts`; a new kind is a recipe in [`ADDING_CONTENT.md`](ADDING_CONTENT.md).
Balance changes touch data only. `content.test.ts` holds the data to its rules.

| File | Holds |
|---|---|
| `arena.ts` | Match rules (`rules`), the orb, `OBSTACLES`, `BODY_IMPACT` ([ADR 0041](adr/0041-solid-bodies-and-strong-shoves.md)) |
| `arenas.ts`, `lab.ts`, `testGround.ts` | Arena layouts; the mechanics lab and surfaces; the frozen test layout ([ADR 0043](adr/0043-test-ground.md)) |
| `statuses.ts` | Every status as a row ([ADR 0009](adr/0009-status-system.md), [ADR 0014](adr/0014-status-modifiers-and-hooks.md)) |
| `companions.ts`, `immaterial.ts` | Companion definitions; which phase of a moving kind can be immaterial |
| `bots.ts`, `score.ts` | Bot difficulties and the dummy; the match score's weights |
| `rich.ts`, `links.ts` | Description markup and limits; what each button works with on R |

## Netcode

Online play runs on the authoritative server ([ADR 0051](adr/0051-authoritative-server.md)). The engine is
`packages/netcode`, pure like the sim; the server and the browser's P2P host are both built from it.

1. **Commands.** Each player sends its input every tick (move, aim, pressed and held buttons, EX, cancel, a sequence
   number, the match id) as a compact array, numbers to three places (`InputPacket`, about 150 bytes for four
   commands; [ADR 0063](adr/0063-compact-commands-and-snapshots-that-are-never-resent.md)). On UDP each packet
   repeats the last four commands; nothing is resent. Each packet also confirms the last snapshot taken in. The
   player predicts with the command as the server reads it, rounding included.
2. **The authoritative side** runs the sim at 60 Hz. `MatchHost` keeps a `RemoteInputBuffer` per remote slot: through
   a gap it holds the last movement and held buttons for nine ticks (150 ms), then keeps only the aim. Each player's
   clock is nudged so its buffer stays about two commands deep. A tick played on the held command stands for the
   player's next command: one that comes in after its tick is dropped as late, its presses carried on
   ([ADR 0060](adr/0060-acknowledged-commands-are-the-ticks-played.md)).
3. **Snapshots** go out every third tick (20 Hz, `NET_SNAPSHOT_EVERY_TICKS`), and at once on a phase change, a round's
   or match's end and a death. They are deltas (`statePatch.ts`). The server's are never resent: each builds on the
   newest snapshot its player confirmed, and carries every event since, with their ticks, so a lost snapshot is simply
   passed over (ADR 0063). A snapshot that waits in SCTP's own queue for 150 ms is dropped unsent, and a link whose
   confirmations lag behind its quickest gets five snapshots a second until they catch up
   ([ADR 0064](adr/0064-snapshots-that-never-wait-in-sctp.md)). The P2P host's are deltas against the last one sent,
   on a reliable channel. A receiver that cannot apply one asks for a full one (`resync`). Each receiver has its own
   `SnapshotStream`, so a slow link delays only its own player. The server writes their fractional numbers to four
   places (`wire.ts`); the bots' memory is not sent ([ADR 0061](adr/0061-a-server-that-keeps-up-with-3v3.md)).
4. **Prediction** (`GuestSession`). Each player runs its own champion ahead and, on a snapshot, rewinds to the
   server's state and replays its unacknowledged commands: those after the last its ticks stood for (ADR 0060). Other
   champions, the bots included, are carried on with their last commands for about a round trip, then held still: a
   bot's mind runs on the server only. A bot's walk is
   known 0.2 s ahead: it rides in the snapshots (`botWalks`, [ADR 0074](adr/0074-a-bots-walk-made-known-ahead.md)). Snapshots that come in together are taken in with one rewind (ADR 0061).
5. **Hits and damage are decided only by the authoritative side.** No lag compensation.
6. Each match in a room has its own id, rematches included.
7. The death slow motion paces the ticks (`pacing.ts`): the server slows its loop, each player slows from the
   snapshots, which carry a death at once ([ADR 0020](adr/0020-death-slow-motion.md)).

The WebRTC P2P rooms (a browser hosts, `HostSession`; [ADR 0003](adr/0003-webrtc-p2p-prototype.md)) still play with
`?p2p=1`. A P2P room plays a duel or co-op, both players against two bots ([ADR 0017](adr/0017-online-coop-vs-bots.md)); the
server's rooms play any format ([ADR 0058](adr/0058-room-formats-list-and-quick-match.md)).

## Client

`apps/client` reads the sim's state and events and draws them; it **never mutates sim state** (architecture rule 4).
Paths are under `apps/client/src/`.

- **`game/`**: `Game.ts` runs one match (vs bots, online, training range, the menu's demo): the fixed-tick loop, input
  (`KEY_SLOTS`), loading. `MatchInput.ts` turns keys and mouse into a `PlayerInput`; `MatchClock.ts` and
  `simTicker.ts` keep the clocks (an online sim keeps ticking in a hidden tab). `Hud.ts` is the HUD: a card over the
  slot the pointer rests on (its details while Alt is held), the match score while Tab is (`scoreBoard.ts`); the slots are the only part that takes the pointer,
  and a click on one is never a press. `NetMeter.ts`: network readout; `kitTuning.ts`: the range's live kit table.
- **`game/render/`**: `GameView.ts` owns a match's scene and maps events to effects and sounds; `stage.ts` is the one
  renderer, `arenaWarmup.ts` compiles every arena on the title screen ([`PERFORMANCE.md`](PERFORMANCE.md)).
  - Arena: `World.ts`, `Floor.ts`, `arenaLook.ts` ([ADR 0024](adr/0024-arena-looks.md)), `sets/` and `kit/`
    ([ADR 0025](adr/0025-streets-and-scenery.md)), the walls and dressing (`IvyWall.ts`, `ArenaWalls.ts`, `Rim.ts`,
    `Hedge.ts`, `PressWalls.ts`), `Water.ts`.
  - Models: `Units.ts` (placeholders built in code), `characters.ts` (glTF), `animator.ts`, `toon.ts` (inked cel look).
  - On the ground: `Fx.ts`, `telegraph.ts`, `ReachPreview.ts`, `Hazards.ts`, `ZoneFloor.ts`, `zone.ts`,
    `Objectives.ts`, `OrbClock.ts`, `Lab.ts`, `Fog.ts`.
  - Over the canvas: `Overlay.ts` (bars, status tags, numbers, the second-press marker), `statusTags.ts`,
    `blockBar.ts`, `denial.ts`, `StatusScreen.ts`, `screenLooks.ts`, `statusLooks.ts` + `statusMarks.ts` (a
    champion's statuses round its model, ADR 0057), `statusMotes.ts` (a companion's).
  - Effects: `SpineFx.ts`, `Particles.ts`, `vfx/` (`codeEffects.ts`, `warm.ts`).
  - Camera and feel: `feel.ts`, `turnedView.ts`, `zoomCam.ts`. Ragdolls: `Ragdoll.ts`, `BoneRagdoll.ts`
    (client only, the sim knows nothing of them). Post effects: `post/`.
- **`ui/`**: `Menu.tsx` (over the demo fight; its play area: the quick match plate and the doors), `Practice.tsx`,
  `Rooms.tsx` (the list, and the window that makes a room), `RoomLobby.tsx` (what the room plays, seats, spectators, chat), `RichText.tsx` (a description's markup; in the menu a status's popup), `MatchFound.tsx`,
  `NameField.tsx` (drawn in the settings' General tab), `menuParts.tsx` (switches, pips, arena chip, card and chooser), `menuPrefs.ts`, `Controls.tsx` (the settings' Controls tab), `LoadingScreen.tsx`, `MatchLoading.tsx`
  ([ADR 0028](adr/0028-loading-screens.md)), `Lobby.tsx`, `EndScreen.tsx`, `PauseMenu.tsx`, `TrainingPanel.tsx`,
  `Settings.tsx` (tabs: General with the name and the language, Graphics, Audio, Controls), `Chat.tsx` (team and all channels, as `ChatPacket` from
  `packages/protocol/src/chat.ts`), `RichText.tsx`, `abilityText.ts`, `icons.ts`, `art.ts`.
- **`net/`**: `serverLink.ts`, `useServerRoom.ts`, `serverLobby.ts` (the game server: one connection while the menu
  shows, the room list, the room, the queue), `playerName.ts`; `p2p.ts`, `useOnlineRoom.ts`, `signalRelays.ts`
  (P2P rooms). **`audio/`**: `AudioEngine.ts`, `manifest.ts`, `voice/`. **`settings/`**
  ([ADR 0026](adr/0026-settings-and-bloom.md)). **`i18n/`** ([ADR 0037](adr/0037-interface-languages.md)).

Rules the client keeps:

- **Whatever is walked on lies exactly on y = 0.** Telegraphs are drawn 5 mm over the floor; a plate raised a
  centimetre would cover them.
- Two flat pieces overlapping on the floor are never at one height with nothing between them (it flickers): the one
  on top wins by a constant `polygonOffsetUnits`, never `polygonOffsetFactor`. See-through floor markings take
  `FLOOR_MARK_ORDER` (`gfx.ts`): after the fog of war, before the telegraphs.
- The camera is perspective, FOV 45°, pitched 66° (`CAMERA` in `GameView.ts`), following with a look-ahead toward the
  cursor (`feel.ts`). **Each team sees its own side at the bottom**: team 1 sees the arena turned half round, keys,
  stereo and camera with it (`turnedView.ts`), unless the arena is a scene built for one side (`cameraKeep`).
- Death slow motion: [`GAME_DESIGN.md`](GAME_DESIGN.md) "Death slow motion" and `render/feel.ts`.
- Reference text never goes on the menu's front page: descriptions show one at a time, the keys are in the settings' Controls tab, the arena's rules in the loading tips (`ui/loading.ts`).
- An ability names its effects and sounds in its data (`vfx`, `sfx`); one without effects gets plain particles.
- The dev client exposes the running `Game` as `window.__smash` for Playwright checks.

## Server

`apps/server` is the **authoritative game server** ([ADR 0051](adr/0051-authoritative-server.md)) and the P2P
rooms' signaling relay ([ADR 0050](adr/0050-signaling-relay-on-fly.md)), on Fly.io (`fly.toml`, `Dockerfile`).

- **Rooms** (`room.ts`, [ADR 0058](adr/0058-room-formats-list-and-quick-match.md)): a 4-character code and the link
  `/r/ABCD`; a format (1v1, 2v2 or 3v3, against players or against bots), seats on two teams and spectators (whoever
  joins watches until they take a free seat), picks, ready flags; the host picks the format, arena, bots' level, name
  and whether the room is listed. Against players a match starts when every seat is taken and everyone seated is
  ready; against bots on the host's Start, with whoever is seated (a bot in each empty seat). A rematch
  when everyone asks. An empty room closes; the host's part passes on.
- **The room list and the quick match** (`game.ts`, ADR 0058): the public rooms and the lobby's numbers go to whoever
  browses (`browse`), at most every half second while they change. The quick-match queue is one per team size,
  against players only, first come first matched; a full set gets a room of its own (never listed, teams drawn, the
  arena drawn from the pools all its players accept), a 3 s "match found", then the match.
- **One match per room** (`match.ts`): the sim at 60 Hz on a real-time clock, a snapshot stream per player, the
  loading handshake (the fight starts when both have loaded, or after 20 s). A player leaving stops the match. The
  loop runs only while a match does, so an idle machine sleeps.
- **A dropped connection** ([ADR 0055](adr/0055-reconnect-to-a-held-seat.md)): the seat is held for 30 s, the match
  paused (`hold`); the client reconnects by itself and shows its token (`resume`), from memory or, after a reload or
  a tab closed, from the browser's storage, and the menu offers "Return to the match" (`apps/client/src/net/reconnect.ts`,
  `serverLink.ts`). Each drop, return and seat given up is
  a JSON line in the server's log, with the close code, the heartbeat and the client's own report of the drop.
- **Transport** (`game.ts`, `peer.ts`): a WebSocket per player at `/play` for the room and control
  (`packages/protocol/src/server.ts`); commands and snapshots on two WebRTC data channels over one UDP port (3478), both
  unordered, commands never resent and snapshots packed (raw deflate, [ADR 0072](adr/0072-packed-snapshots.md)) and dropped after 150 ms (ADR 0063, ADR 0064), or on the WebSocket until
  they open or where they never do. The HUD tags the path (UDP, TCP, P2P). `bench/lossbench.ts` runs a match through a
  lossy UDP proxy and measures what the player sees.
- **Accounts and the match history** ([ADR 0068](adr/0068-accounts-and-match-history.md)): a player shows its account's
  token (`auth`), checked with Supabase while it plays (`accounts.ts`); a match that is over becomes a `MatchResult`
  (`results.ts`: who won, who left, each champion's count) and is written by `record_match`. No fight waits for either.
  Each player's mastery ([ADR 0070](adr/0070-champion-mastery.md)) is asked for once its account is known
  (`champions_played`), grown by each match and sent to the room. Everyone's ([ADR 0071](adr/0071-everyones-mastery.md))
  is asked for when a menu opens the board (`masters`, `everyone_played`), at most once a minute.
  The client's side is `apps/client/src/account/`, `ui/Profile.tsx`, `ui/Mastery.tsx` and `ui/Masters.tsx`; the schema is `supabase/migrations`. Off without
  `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
- **Relay** (`relay.ts`) at `/nostr`; `/health` for the platform.
- **Metrics** (`metrics.ts`): Prometheus at `/metrics` on `METRICS_PORT` (9091 on Fly), into Fly's Grafana; dashboard
  `tools/grafana/smash-server.json`.
- Not yet: a second region, a binary codec.

## Bots

A bot plays by a player's rules: it produces the same per-tick `PlayerInput`, waits out the same wind-ups and
cooldowns, does not press what a status forbids, and sees only what its team sees (`vision.ts`).

How a bot moves comes from the champion's `BotProfile` (`style`, `keepRange`). What it presses is decided **per
ability kind**, not per champion, so a champion built from existing kinds gets a working bot with no new code; a new
kind gets its rule in `packages/sim/src/bot.ts`. A bot keeps its range, strafes, dodges, contests the orb and the
dais, picks up shards and a fallen team-mate's essence, avoids sudden death and rifts, commands its companion, and
looks for slams by asking `shoveOutcome` whether a shove would end in something solid (a burning rift and sudden death's
zone count as much).

What a bot decides past the next button is in `packages/sim/src/botMind.ts`:

- **A temper** (`temperOf`: nerve, guile, patience), drawn off the match's seed and the slot: one opponent for the whole
  match, another in the next.
- **A stance** (`takeStance`): it trades; goes for the kill when what it has ready would finish the enemy; or, losing
  and with buttons on their way back, backs off from a ranged enemy for a couple of seconds, behind cover if there is any.
- **Whom it goes for** in a team fight (`pickFoe`): the near, the wounded, the one its team-mates are on, the one on a
  hurt friend, and it does not change its mind over half a metre.
- **Where it runs** (`kiteWay`, `escapeSpot`): round the arena, not straight back into its wall. A ranged bot answers a
  diver with its E at once.
- **Round what stands in the way** (`wayTo` in `bot.ts`): the turns of the shortest way round it, things that stand
  together gone round as one. A ranged bot walks it to an enemy it cannot see or shoot, and keeps to the turn it picked;
  every bot walks it to a shard and to cover.
- **When it dives**: at an enemy who is slowed, held, winding up or out of escapes; before that a patient bot waits.
- **What the arena offers** (`trickShot`): a powder barrel the enemy stands by, Thunder Court's drum; with a shove ready
  it circles until a wall is behind the enemy (`slamSide`).
- **Feints**: now and then a heavy shot is wound up and called off, for the enemy to spend their dodge on. A wind-up of
  the enemy's is answered only after the bot's reaction time.

Difficulty (`packages/content/src/bots.ts`: easy, normal, hard) scales reaction time, aim error, target leading,
how well it reads a fight (`wit`: all of the above), how late the bot makes out a turn in the enemy's walk (`tracking`: it leads by the velocity it has seen, not the one
the enemy has this tick, so a juke throws it off), dodge chance, thinking interval, ability use rate and how much
slower than a player's its basic attack comes (`primarySlack`, a share of the attack's own cycle). Aim error is for enemies: a heal thrown at a friend goes where the friend will be. The
heuristics are not balance (architecture rule 3).

Bot batches and the smoke run are run only on the user's request (CLAUDE.md rule 6); how to read them:
[`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md).

## Repository layout

```
apps/
  client/        Vite + React + Three.js
  server/        authoritative game server + signaling relay (Fly.io)
packages/
  sim/           deterministic game simulation (shared)
  netcode/       authoritative match, snapshots, prediction, input buffers (shared)
  content/       champions, abilities, arenas, statuses, match rules (data)
  protocol/      messages between client and server, and between P2P peers
assets/
  art/           portraits (and their small copies), tiles, ability and interface icons, arena drawings (WebP) + recipe
  characters/    champion and companion models (packed .glb)
  props/         prop models
  vfx/           Spine exports
  sfx/ music/ voice/   sound effects, music loops, voice lines and announcer calls
art-source/      what the assets are made from: references, stripped Tripo exports, rigs and unpacked model builds
                 (raw Meshy meshes and other meshes git-ignored: art-source/README.md)
docs/
  GAME_DESIGN.md       vision, the match, controls, resources, kits, roadmap
  MECHANICS.md         ability kinds, statuses, knockback, immaterial frames
  ARENAS.md            arenas, obstacles, fog of war, the lab, sudden death
  ARCHITECTURE.md      this file
  ADDING_CONTENT.md    recipes for new content
  OPEN_QUESTIONS.md    reading bot runs, the last batch, open questions
  champions/           one file per champion
  ART_STYLE.md MODELS.md VFX_GUIDE.md PERFORMANCE.md WRITING.md
  BATTLERITE_REFERENCE.md BATTLERITE_FEEL.md
  adr/                 architecture decision records
supabase/        the database: accounts' match history (migrations)
prototype/       single-file prototype (reference for feel and numbers)
scripts/         bot batch, smoke run, static copy, prototype server
tools/           Blender, model packing, small portraits, perf, sfx, voice, i18n, Grafana, VFX preview
tests/           repo-wide guards (architecture, assets, bot batch) and e2e tests
```
