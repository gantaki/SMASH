# ADR 0028: A loading screen before every fight, and music from the first screen

Status: accepted and built on 2 December 2026, on the owner's request. The fresh canvas and context per match are
gone since [ADR 0054](0054-one-renderer-for-the-session.md): one renderer serves the session, and the title screen
warms every arena on it.

## Context

Every match gets a fresh canvas and WebGL context, so every shader compiles again for it. The warm-ups
(docs/PERFORMANCE.md §1) already compiled the effects, the veiled looks, the companions and what the scene holds
hidden before anything was cast, but in the background (`compileAsync`) while the fight was already running: on a
weak GPU the first seconds of a fight still stuttered, and a model, a Spine sheet or a picture that arrived late was
uploaded mid-fight. The owner asked for a loading screen before every fight, as games of the genre have, during which
everything the fight can show is loaded and compiled, so that the fight has no loading in it at all.

The owner also found the menu's music starting late: everything else was in, and the music was silent. The track was
not loaded late; browsers hold sound back until the player has done something on the page (a click, a key), and the
audio engine only made its context on the first click.

## Decisions

1. **A match is built behind its loading screen and held until it is ready.** `Game` draws the match from its first
   frame but does not run it (no tick, no input, no pause, no voice) until `begin`. Meanwhile `GameView.prepare` waits
   for: the match's glTF models and weapon props (each ready model replaces its placeholder), the Spine sheets (loaded and warmed), everything three.js's
   loaders have in flight (`render/loadTracker.ts`, which counts `THREE.DefaultLoadingManager`; a file fetched
   without a three.js loader, the floor's painting, reports itself there with `trackLoad`), every warm-up's
   compile, two drawn frames (they build what the fight shows from the start), and then one last `warmHidden` over the
   whole scene once all of that is in. `Game` also waits for the sounds and the champions' voices to be decoded
   (`AudioEngine.settled`). The battle track starts on the loading screen. The screen shows at least
   `MATCH_LOAD_MIN_S`. It gives up on files at `MATCH_LOAD_MAX_S` (a stuck file must not hold the match, nor keep the
   rest from being compiled) and on this machine's own compiling and drawing `MATCH_COMPILE_MAX_S` later (what is left
   then finishes in the fight); both in `game/matchLoading.ts`. No frame of the match is drawn behind the screen until
   everything has compiled: a frame waiting for one program would hold the page.
2. **The screen is the line-up** (`ui/MatchLoading.tsx`): the arena's name and the mode, the viewer's side on the left
   (the viewer first) against the other side (their portraits turned to face them), a bar and a tip. The App builds
   the match a frame after the screen is up, so the screen shows before the warm-ups start. The faces are the small
   portraits (`assets/art/portraits-small/`, 400 × 600, about 80 KB each), every champion's fetched with the title
   card, so the line-up is drawn whole at once whoever is in it; the full portraits (300–650 KB each, the menu and
   the end screen) would arrive one by one over the loading arena on an ordinary line.
3. **Online, both players load before the fight starts.** The guest says `loaded` (a `PeerControlMessage`) when it has,
   and again every `LOADED_RESEND_S` until the fight starts. The host starts once it has loaded and the guest has, or
   after `PEER_LOAD_WAIT_S` without it, and says `go`. The guest starts on `go` or on the first snapshot from its host.
   Both messages must identify the current match (ADR 0030).
4. **The demo fight behind the menu has no loading screen**: it is the menu's backdrop and never waits.
5. **The title card plays the music.** It starts the menu's track before anything else (`AudioEngine.prime` makes the
   audio context without a gesture; the browser keeps it suspended unless it lets this page play sound on its own),
   then the menu's pictures and faces (the selected champion's portrait, every champion's small one), every sound of the manifest (decoded with that context) and the selected champion's
   model. Once the menu is open, the other champions' full portraits are fetched one at a time behind it (`loadImagesInTurn`), and stop while a match is on. The demo starts its own roster at once. It shows up to `LOADING_MAX_S` (15 s, from 5 s), long enough for the models on an ordinary line. When the
   browser still holds the sound back once it is done, it waits for a click or a key ("Click to start"): that click is
   what lets the music play, and the menu opens with it playing. A click during the loading starts the music at once.
   No wait when the player has turned the music off (the sound switch leaves the music playing).

## Consequences

- No fight starts with a shader to compile or a file to fetch; the price is a screen of at least 1.6 s before each
  fight (longer on a weak GPU, which is where it matters).
- Playwright checks must click through the title card when the browser holds sound back (headless Chromium does):
  `tools/perf/cast_programs.cjs` shows how.
- A new kind of asset a fight can show must be loaded through three.js's loaders (counted by the tracker) or added to
  `GameView.prepare`.
