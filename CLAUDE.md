# CLAUDE.md

Instructions for agents working in this repository.

## Read first

- `docs/GAME_DESIGN.md`: vision, rules, champion numbers, architecture, roadmap. It is the source of truth; update it when a decision changes.
- `docs/ART_STYLE.md`: the approved art style for champions, portraits and ability icons.
- `docs/VFX_GUIDE.md`: how to make an ability effect, in Spine (BoneGyre through its MCP connector), in code (Three.js, `render/vfx/`) or both, and bring it into the game. Read it before making or changing any effect; §0 says which way to make it.
- `docs/PERFORMANCE.md`: the performance contract, mandatory for every effect, texture and model: nothing compiles or uploads during a fight (the shader warm-up), texture sizes, triangle budgets, instancing, how to check. Read it before making any of them.
- `docs/BATTLERITE_REFERENCE.md`: what Battlerite's 28 champions do, read as the main reference for kits; its E button (control) and the rules that keep control fair. Read it before designing an ability.
- `docs/adr/`: recorded decisions. Add a new ADR for any decision that changes the stack or the architecture.

## Commands

```bash
pnpm install
pnpm dev         # client :5173 + server :2567
pnpm check       # typecheck + test + build; must pass before every commit
pnpm voice:gen   # generate voice lines that are new or changed (ElevenLabs; needs ELEVENLABS_API_KEY, ffmpeg); args: [champion] [--only kill_2] [--force] [--dry]
pnpm sim:batch   # headless bot-vs-bot batch, only on the user's request (rule 6); args: [matches] [easy|normal|hard] [champion: only its pairings, or all] [arena id]
```

## Architecture rules (enforced by tests/architecture.test.ts where possible)

1. `packages/sim`, `packages/content`, `packages/protocol` are pure TypeScript: no Three.js, React or DOM. Their tsconfig has no DOM lib.
2. The simulation is deterministic for a given seed and input stream: no `Math.random()`, `Date.now()` or `performance.now()`. Use `createRng` and the fixed tick (`TICK_DT`).
3. All gameplay numbers live in `packages/content`. No magic numbers in sim or client code. (Bot heuristics in `packages/sim/src/bot.ts` and numerical tolerances are the exception: they are not balance.)
4. The server decides hits and damage. The client predicts and presents; it never mutates sim state from rendering code.
5. Every gameplay change comes with a sim test (unit test or scripted scenario).
6. Run a headless bot-vs-bot batch (`pnpm sim:batch`) **only when the user asks for one**. It is slow; never start it on your own, not even after balance or bot AI changes. After such changes, say that a batch would be worth running and let the user decide. Read its table as `docs/GAME_DESIGN.md` §8 "How to read a bot batch" says: people play nothing like the bots, so only strong skews mean anything, and no number is tuned toward a batch.
7. `prototype/` is reference only. Read it for feel and numbers; never import from it.

## Conventions

- TypeScript strict, ES modules, imports with explicit `.ts` extensions inside packages.
- Workspace packages are consumed as source (`exports` points at `src/index.ts`); there is no build step for them.
- Units: meters, seconds, meters/second; angles in degrees in content data, radians in sim math. Facing angle 0 = +z, PI/2 = +x.
- Code, comments, docs and commit messages in English.
- Spine VFX: keep `.json`/`.skel` + `.atlas` + `.png` together in `assets/vfx/<file>/` (one skeleton may hold several effects as animations) + an entry in `apps/client/src/game/render/vfx/spineManifest.ts`; abilities reference ids through `vfx` (`fire`, `hit`, `mark`; `loop` for a channel or a projectile in flight; `cast` held through a wind-up; `lastHit` for a volley's last shot; `tick`, `end` for a channel), companions through their own `vfx` (`attack`, `command`, `shot`, `shotHit`). Authoring rules (175 px = 1 m, blow toward +X, visible on frame 0, floor or billboard, held loops): `docs/GAME_DESIGN.md` §6, ADR 0011; the whole procedure, from the draft to the browser check: `docs/VFX_GUIDE.md`.
- Code effects (ADR 0022): one module per effect in `apps/client/src/game/render/vfx/`, built from the parts in `light.ts` (fire) or `earth.ts` (stone); an ability (or a companion) names one through `vfx.code`, listed in `vfx/codeEffects.ts` with the hooks it draws on (a hybrid names Spine ids beside it). Every effect is played once in `vfx/warm.ts` so no shader compiles mid-fight: add a new one there. Procedure and rules: `docs/VFX_GUIDE.md` §9–§10.
- Effects (Spine or code) are light: no toon/cel bands and no ink outlines, those are for characters and the world only; nothing flickers or shimmers (`docs/GAME_DESIGN.md` §6).
- Sounds: `assets/sfx/<id>.mp3` + an entry in `apps/client/src/audio/manifest.ts`; abilities reference ids through `sfx`. Music: `assets/music/<id>.ogg` + `MUSIC` in the same manifest. Sources, licenses and the scripts in `tools/sfx/`: `assets/sfx/README.md`, `assets/music/README.md`.
- Voice lines (ADR 0015): a champion's lines are texts in `apps/client/src/audio/voice/packs/<championId>.ts`, by event (`audio/voice/events.ts`: the events and the rule of each); the recordings are `assets/voice/<championId>/<event>_<n>.mp3`, generated by `pnpm voice:gen` (`tools/voice/generate.ts`, ElevenLabs; `assets/voice/README.md`). Change a text and generate it again: `voice.test.ts` fails on a stale or missing recording. What triggers an event in a fight is `audio/voice/matchCues.ts` (pure, with its own test); whether the line is said is `VoiceDirector.ts`.
- A kit has seven slots (`AbilitySlot`): `primary`, `secondary`, `mobility`, `q`, `e`, `companion`, `ultimate`, on LMB, RMB, Space, Q, E, R (and the middle mouse), X (`KEY_SLOTS` in `apps/client/src/game/Game.ts` and `KEY_LABELS` in `ui/icons.ts`: change both together). What a slot is for: `docs/GAME_DESIGN.md` §3; E is control, held to it by `content.test.ts` (ADR 0021).
- An EX ability (ADR 0013) is a version of a button, played with Shift for a quarter of the energy bar on that button's cooldown: `ability.ex`, built with `withEx` (`packages/content/src/champions/ex.ts`), one per champion for now. In the sim, `abilityOf(u, slot)` is the version in play and `kitAbility(u, slot, ex)` the one a press would start: use the first for anything a started ability does, the second for what could be pressed (bots, the interface). It has no icon of its own: the interface shows its button's icon lit up while Shift is held (`.ex-on`, `.ex-armed` in `styles.css`). Recipe: `docs/GAME_DESIGN.md` §3 "Adding content".
- The arena is solid (ADR 0012), except that wood breaks (ADR 0016): the floor, the arena wall and what is built of stone or concrete (concrete walls, pillars, spiked walls, bumpers) have no health; crates, barrels, wooden barriers and walls raised by an ability break (`breakable` in `combat.ts`). A health bar is cut into equal blocks (`healthBlocks` in content), drawn by `render/blockBar.ts`. An arena's own hazard goes in its layout (`packages/content/src/arenas.ts`: surfaces, obstacles, rifts), not in the rules of every fight.
- Arena looks (ADR 0024): what an arena is drawn as (its painted paving, what stands on the wall, what its walls are built of, its light, stands and chasm, embers or snow in the air) is a row in `apps/client/src/game/render/arenaLook.ts`, presentation only, one per `ArenaId`; its drawings are `assets/art/arena/<id>.webp` (`ARENA_ART` in the same file, held by `arenaLook.test.ts`). Style: `docs/ART_STYLE.md` §8; recipe: `assets/art/README.md`, "Arena".
- Scenery (ADR 0025): shape is simple geometry (`render/kit/lowpoly.ts`: boxes, quads, roof slopes, with only the faces that are seen), surface is a drawing; what stands still is welded by material (`render/kit/StaticSet.ts`: a `StaticSet` for a scene in `render/sets/`, `weld(group)` for an obstacle or wall that never breaks; plain colours through `paintToon`). Do not add a mesh per prop to something static. A scene reads its measures off the layout. Water: `render/Water.ts`.
- Arena shape and surfaces (ADR 0018, ADR 0025): a wall is a circle, a regular polygon or a rectangle; a layout with `exactSurfaces` has patches of their own shape instead of ring tiles; `surfaceAt` and `flowAt` answer for a point either way.
- Settings (ADR 0026): what a player may set is a field of `Settings` and a row of `SETTINGS` in `apps/client/src/settings/settings.ts` (default, label, hint, its `?name=1` in the address); the panel (`ui/Settings.tsx`) draws the rows, and whatever the setting governs subscribes to `settings`. Presentation only: never the sim. Post effects go in `render/post/` and are laid over the finished frame (`Bloom.ts`), so that off costs nothing; `?perf=1` shows what a frame costs.
- Champion art: `assets/art/portraits/<championId>.webp` (cutout), `assets/art/tiles/<championId>.webp` (select tile), `assets/art/abilities/<iconId>.webp`, interface icons in `assets/art/ui/` + the id in `apps/client/src/ui/art.ts`. The approved style (hand-drawn ink, one palette per champion, one-object icons) is in `docs/ART_STYLE.md`; the generation recipe is in `assets/art/README.md`.
- Champion 3D models: reference image and raw Meshy mesh in `art-source/characters/<championId>/` (meshes git-ignored), rigged on Meshy's humanoid skeleton with library clips and built into `assets/characters/<championId>.glb` by `tools/blender/anim_import.py` (per-champion config at its top; the Hound by `tools/blender/hound_rig.py`, the Owl by `tools/blender/owl_rig.py`, the Lantern Moth by `tools/blender/lantern_moth_rig.py`), listed in `apps/client/src/game/render/characters.ts`. A thrown weapon drawn as the one in hand is cut from the built model by `tools/characters/extract_prop.py` into `assets/characters/<championId>_<prop>.glb` (a projectile's `visual.shape: "prop"`). Pipeline and contract: ADR 0007, ADR 0008.
- All text is English: the interface, content (`name`, `role`, `blurb`, `description`), code, comments, docs and commit messages. A status is a row in `packages/content/src/statuses.ts` (ADR 0009, ADR 0014): what it blocks, what its strength changes (`modifies`), what ends it or happens at its end (`breaksOnDamage`, `onExpire`), where it walks its champion (`walks`) and where the model shows it (`mote`, unless `render/statusMotes.ts` lists it as drawn by hand). Only `packages/sim/src/status.ts` reads or writes `unit.status`. The status tag over a health bar is a status's `label`, shown in place of the unit's name. A status label is one bare word of at most 6 letters (STUN, not STUNNED; 7 only when there truly is no shorter word, listed in `content.test.ts`), with a colour no other status has; which status gets the one slot is its `rank` (`docs/GAME_DESIGN.md` §2 "Status effects"). 
- A champion's `blurb` is three lines in the menu, every champion's: `BLURB_MIN_LENGTH`–`BLURB_MAX_LENGTH` characters (120–150, `rich.ts`), held by `content.test.ts`. A short one is written longer (what the kit does, then the one trait: its health), not padded.
- Ability descriptions use the rich-text markup of `packages/content/src/rich.ts`: every number in a `{value}` (`{0.8 s}`, `{11 damage}`, `{25%}`), but a distance in words, never metres (short / mid / long range, a small or wide circle, a heavy *Knockback*; the scale is in `docs/GAME_DESIGN.md` §3 "Descriptions"), statuses as `[stun]` (drawn as their tag), terms as `*Knockback*`. `content.test.ts` holds each value to the champion's own data and each description to `DESCRIPTION_MAX_LENGTH`, so it fits the menu's fixed four-line panel. Change the number in the description when you change it in the data. The same text is read in a fight: the card over a hovered HUD slot and the kit sheet held on Tab (`game/Hud.ts`, built by `ui/abilityText.ts`, which also turns the markup into HTML for the plain-DOM HUD); Tab is that sheet's key, not a slot's.
- Adding champions, ability kinds, companions: recipe in `docs/GAME_DESIGN.md` §3 "Adding content"; what a kit should contain (slot roles, knockback) in §3 "Character design guide" and §2.3.
- The dev client exposes the running `Game` as `window.__smash` for Playwright checks; look at a change in the browser before calling it done.

## Roadmap pointer

Current milestone is in `README.md` (Status). Milestone definitions: `docs/GAME_DESIGN.md` §7.
