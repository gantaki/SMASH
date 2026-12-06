# VFX Guide: Spine, code, or both

How an agent makes an ability effect and brings it into the game. An effect is made one of three ways
([ADR 0022](adr/0022-effects-in-code-spine-or-both.md)):

- **Spine**: drawn in BoneGyre through its MCP connector, exported, played by `render/SpineFx.ts` (§1–§8; written
  from making Grakk's skeletons `assets/vfx/grakk_fx`, `assets/vfx/grakk_skills_fx`; [ADR 0011](adr/0011-spine-effects-runtime.md)).
- **Code**: Three.js meshes and shaders in `apps/client/src/game/render/vfx/` (§9).
- **Both**: a hybrid, the two drawn together for one ability (§10).

The rules behind all three are in §0 below and §11.

## 0. Which one

| The effect is… | Make it |
|---|---|
| A flat drawn moment of a fixed size: a slash, a flash, a ring of sparks, a hand-drawn shape | **Spine** |
| Volume the camera sees from any side: a wall of fire that may stand in any direction, a falling rock, a dome | **Code** |
| Sized by the fight: a wall's length, a jump's distance, a path from one point to another | **Code** |
| Moving with the sim from frame to frame: a fall that follows its delay, a wall that opens and burns down | **Code** |
| A drawn accent at a point *and* something between points or around them | **Both** |

When in doubt, Spine: it is approved in the owner's editor and costs nothing per pixel. Examples in the game:

| Effect | Made | Why |
|---|---|---|
| Grakk's Cleave, Tala's shots | Spine | Drawn moments at the caster or on a body |
| Pyra's Firewall | Code (`Firewall.ts`) | A wall of any direction and length that opens, surges on its ticks and cools |
| Pyra's Meteor | Code (`Meteor.ts`) | A rock seen from the side as it falls, a ball of fire, rings counting down the delay |
| Pyra's Blink | Both | Spine flashes where she leaves and lands; three ribbons of fire braided along the jump in code |
| Pyra's Fire Bolt, Fireball | Both | Spine flashes at the release (and where a bolt lands); in code the flight, the ball gathered in her hand, the Fireball's blast |
| Pyra's Flame Shield, the Wisp | Code | A ring of flames rushing out and a shell of heat that lasts the shield; a companion's body that is a living flame |
| Cairn's kit | Code (`earth.ts`) | Cracks that open from a point or run along a line, slabs that heave out of the ground, a furrow and walls of any length: all sized and timed by the sim |
| Most projectiles | Both | A code core (`projectileCore.ts`) with the ability's Spine `vfx.loop` held on it (a shot whose `vfx.code` draws its flight has no core) |

### Rules for every effect, whichever way it is made

- **Light, not ink.** Soft gradients, additive glow, a white-hot core in the champion's colours. No toon shading, no
  cel bands, no ink outlines: those belong to the characters and the world, and on effects they shout.
- **No lights.** An effect never adds or flashes a `THREE.PointLight` (or a spot light), not even for a frame: on the
  toon floor and models (`MeshToonMaterial`'s bands) a point light is a hard-edged white disc, and every shot and hit
  that flashed one left a white circle under it. Glow is drawn: an additive sprite or flare, a floor shader with its
  dark pass. Only the arena's own steady lights (braziers, lanterns, the orb) are lights; `tests/architecture.test.ts`
  fails on any other.
- **Nothing flickers or shimmers.** No brightness that jumps from frame to frame, no bands that run across a ring or
  a crack, no grain. Motion is flames rising, a ring growing, heat breathing as a whole.
- **The champion's palette** (§1, "The palette comes first"). Team cyan and red belong to telegraphs only.
- **No longer than the ability's own rhythm**, and something visible on the event's own frame: the character's
  wind-up is the anticipation.
- **The order of work:** show the effect first (a BoneGyre draft, or for code a live preview page), **stop for the
  owner's approval**, and only then wire it into the game, check it in the browser and commit.

The order of work for Spine, always:

1. Read the ability and its events (§1).
2. Draft in BoneGyre, look at the sheets, open the draft in the owner's editor (§3–§5).
3. **Stop and ask for approval.** The owner looks at it in BoneGyre and approves or asks for changes.
4. Only then export, wire it into the game, check it in the browser, commit (§6–§8).

## 1. Before opening BoneGyre

Decide these from the code, not by eye:

- **Which event plays it.** Find the ability in `packages/content/src/champions/<id>.ts` and the event the sim emits
  for it in `packages/sim/src/events.ts`; see how `apps/client/src/game/render/GameView.ts` draws that event now.
  That code stays as the fallback.
- **Floor or billboard.** A swing, a release, a landing, anything around the caster: `floor`. A hit on a body:
  `billboard`. This decides whether the effect may use gravity (floor: never) and how you draw it (floor: seen from
  straight above; billboard: seen from the side).
- **Its size in pixels.** 175 px = 1 m. Take the radius or range from the ability data: a 2.9 m cone is 507 px, a
  2.4 m landing 420 px, a champion is about 245 px wide.
- **Its length.** No longer than the ability's own rhythm: Cleave has a 0.37 s cooldown, so its effects end in
  0.4–0.7 s. A loop's length is a multiple of the ability's tick (Whirlwind ticks every 0.3 s, its loop is 0.6 s).
- **One-shot or loop.** Only something that lasts as long as the ability does (a channel, a projectile in flight)
  is a loop.
- **The champion's palette.** Write the colours down before drawing anything (below).

### The palette comes first

**An ability's effect is in its champion's colours, every time.** A player reads whose spell it is by its colour
before reading its shape; an effect in another champion's colours is a bug, however good it looks. The settings in
§4 were made for Grakk and carry his gold: they are examples of *structure*. Never copy their colour values to
another champion.

Take the palette from three places and write it into the project's `note`:

| Source | Gives |
|---|---|
| `ART_STYLE.md` §3 | The champion's two or three colours, the metal, the dark background colour |
| The champion in `packages/content/src/champions/<id>.ts` | `color` (signature), `particles` (a light and a dark tone), each ability's own `color`, a projectile's `visual.core` / `visual.glow` |
| What the game already draws for the ability | The tone players know it by |

Build four tones from them and use only these:

| Tone | Role | Grakk | Pyra |
|---|---|---|---|
| Hot | The core of a flash, the head of a spark. Near white, tinted with the palette; pure white only at the very centre | `#fff3c4` | `#ffe2a0` |
| Main | The signature colour: bodies, rings, glow | `#ffc93c` | `#ff7a2b` |
| Deep | Where light dies: the end of a gradient, afterglow, the last tone of a spark | `#d9730d` | `#cc2405` |
| Dark | Normal-blend partners, smoke | `#1a1420` | `#3a0d14` |

- A gradient over life runs hot → main → deep. A spark gradient is white → hot → main → deep.
- A secondary palette colour (Pyra's violet lining) is an accent on **one** ability at most, never a second theme.
- Reserved and never an effect's colour: ally cyan `#39d0ff`, enemy red `#ff4d3d`. Team colour belongs to the
  telegraph the game draws under the effect, not to the effect.
- A white tint on a sprite with a wide halo (`hot-core`) gives a grey halo. Start the tint at the hot tone.
- Sprites that bake their own colours (the `fire` style: `flame`, `fireball`) take the palette in the recipe
  (`styleParams.edgeColor`, `coreColor`), not from the particle.

Is it a Spine effect at all? See §0.

## 2. The contract an effect must meet

| Rule | Why |
|---|---|
| 175 px = 1 m | `SPINE_PX_PER_M`; sizes in the game come out right without per-effect scale |
| The blow goes toward **+X**; the origin is the event's point | The game turns +X to the aim (floor) or mirrors it to the blow (billboard) |
| Something is visible on **frame 0** | The game plays the effect on the event's own frame. The character's wind-up is the anticipation; do not build one into the effect |
| A one-shot is **empty on its last frame**; a loop is seamless | A test checks both |
| Floor effects have **no gravity** | They are seen from above; gravity would slide everything to one side |
| Only **normal** and **additive** slots; regions (and meshes); **one atlas page** | What `SpineFx` draws. No clipping, no two-colour tint |
| Look: **light, not ink** | Soft gradient sprites, additive, a white-hot core in the champion's signature colour. No flat toon fills, outlines or `toon-*` presets: the owner rejected them |
| Colours from the champion's palette only | §1, "The palette comes first" |

One skeleton holds several effects as animations. Group them by champion and keep a file under the limits in §4:
Grakk has `grakk_fx` (basic strikes) and `grakk_skills_fx` (the rest and the ultimate).

## 3. Working with the connector

The tools are `mcp__Preview_BoneGyre_Connector__*` (load their schemas with ToolSearch). They act on the editor
the owner has open in a browser.

**Every session starts the same way**, and a session ends after about 30 minutes without a call (its builds, patch
base and view are gone, and the guides must be read again):

1. `describe_kit {topic: "guide", entry: "essentials"}` and `{topic: "guide", entry: "workflow"}`. The building
   tools refuse until both are read. Send a refused call again unchanged afterwards.
2. `get_state`: which tabs are open, what is saved.
3. `get_project {tab, summary: true, sheet: false}` before any `build_effect` or edit.

Rules that cost time when ignored:

- **Send `tab` with every call.** Without it a call goes to whatever tab the owner is looking at.
- **`build_effect` does not change the project.** It builds a draft and returns sheets. Iterate with `patch`
  (`"#layerId.setting"` paths); send `brief: true` when you only need the lint, then `look` for pictures.
- **Look at sprites before building with them:** `look {lab: [recipe, …]}` draws up to four Sprite Lab recipes.
- **Look at every animation.** A build draws the first animation large and the others as one small row each;
  only four of them. Use `look {animation: "<name>", frames: […]}` for each of the rest.
- **`open_in_editor {mode: "new", ifUnsaved: "cancel"}`** puts a build in a tab of its own; the answer gives the
  tab id. `mode: "replace"` swaps a rework into the same tab (one undo step for the owner).
- **A multi-animation project cannot be patched in place.** `edit_project` refuses ("changes the animations"),
  and `replace` with `rebase` fails as soon as the owner has switched the animation they are viewing. Call
  `get_project` again, then `build_effect` with the whole spec, then `open_in_editor {mode: "replace"}`.
- **Save.** `save_to_files {tab, open: true, name}` after opening. It has failed without a reason while the
  editor's browser tab was in the background, and an unsaved project was lost when the editor reloaded. If it
  fails, tell the owner to press Ctrl+S, and keep going.
- **Export needs the owner's eyes on the project.** `export_spine` runs only on the project tab that is in front
  in the editor, and with the browser tab in the background a big project takes over a minute: the client gives up
  at 60 s and the download link in the late answer is lost (`get_state` shows that it finished, not the link). Ask
  the owner to bring BoneGyre forward with that project open, then export. A project opened with
  `open_in_editor {mode: "new"}` lands *behind* when the owner is working in another tab, so it is no way round.
  Keep a project small enough to export in time: about 40 layers and 400 bones was already too slow in the
  background.
- `export_settings` answers with every layer's thresholds each time (5 KB on a 40-layer project): set what you
  need in one call.
- Look names up (`describe_kit {names: […]}`, `{topic: "lab"}`, `{topic: "technique", query: "…"}`) instead of
  guessing a setting.
- Send `send_feedback` when a tool got in the way; tell the owner in one line that you did.

Lint lines that are fine to leave for these effects: "no events" (bursts use plain frames, see §4), a hit ring
"suits a subject of N px" when N is the size you meant, and "baked as one still frame" for the `fog` sprite.

## 4. The spec

One project, one animation per effect. The shape that builds:

```json
{
  "name": "SMASH <Champion> FX", "frames": 20, "loop": false,
  "animationName": "cleave_slash",
  "note": "175 px = 1 m; which animation is floor / billboard; what each origin and +X mean",
  "labSprites": [ { "name": "n_core", "preset": "hot-core", "size": 256 } ],
  "layers": [
    { "$playsIn": [ { "$particle": ["ch_core", "Hit - Core flash", { "$bursts": [[1, 1]] }, { "$lab": ["n_core"] }, { "blendMode": "additive", "…": "…" }] }, "cleave_hit" ] }
  ],
  "animations": [ { "name": "cleave_hit", "frames": 22, "loop": false } ],
  "drawOrder": ["ch_core"],
  "budget": { "bones": 220, "atlasMP": 2 }
}
```

- **Every layer is wrapped in `$playsIn`** with the one animation it belongs to. Layer ids carry a prefix per
  animation (`cs_`, `ch_`, `ww_`) and names say the effect ("Hit - Core flash"), so the owner finds them.
- **Bursts use plain frame numbers** (`{"$bursts": [[1, 28]]}`). Events belong to one animation each; with five
  animations in a project they are more trouble than they are worth.
- `drawOrder` lists **every** layer, top first: flashes and cuts on top, rings, dust and afterglow at the bottom.
- The exported animation is named `<project key>_<animation>`: project "SMASH Grakk FX" gives
  `smash_grakk_fx_cleave_hit`. The manifest uses that name.

Limits: 48 layers a spec, 8 animations beside the first, 12 Sprite Lab sprites, 150 operations a patch, 3 MB for
an export handed to the agent. In the game one sheet draws at most 12 instances and 8192 vertices at once.

### Sprites that worked

Colour values in this section are Grakk's. Swap them for the four tones of the champion you are working on (§1).

All from Sprite Lab, baked in the project; a particle's Size multiplies the baked pixels.

| Sprite | Recipe | Used for |
|---|---|---|
| Crescent body | shape `arc`, radius 0.33, thickness 0.11, `startAngle` 288 → `endAngle` 72, taper 1, `taperCenter` 0.62; style `gradient` (core `#ffffff`, edge `#9a9a9a`, depth 0.4, glow 0.45, glowSize 0.7); `mask: false`, size 512 | Slashes, whirl blades; tint it with the particle's colour |
| Crescent edge | the same arc at radius 0.372, thickness 0.024, white, glow 0.35 | The white leading edge over the body |
| Dark partner | the same arc, thickness 0.13, `edgeSoftness` 0.06, style `none`, size 256, **normal** blend, alpha 0.42 | Under a slash, so it reads on a bright floor |
| Cut | shape `path`, points `[[-1.7,-0.05,0.1],[0.3,0.06,1],[1.7,-0.02,0.1]]`, width 0.16, taper 1; style `gradient` (core white, edge gold, glow 0.7, glowSize 1.2); aspect `4:1`, size 512 | Cuts, claw marks, speed lines, a throw's streak |
| Presets | `hot-core` 256, `ray-burst` 256, `soft-glow` 128, `thinning-ring` 256 (10 frames), `thinning-arc` 128, `spark-dot` 64, `glimmer` 128, `impact-cracks` 512, `fog` 128 | Flash, rays, afterglow, shock ring, thrown arcs, sparks, glitter and embers, ground cracks, dust |

- **An arc runs counter-clockwise from `startAngle` to `endAngle`.** 288 → 72 is a 144° crescent bulging toward
  +X; 62 → 298 goes the long way round the left.
- **Keep `radius + thickness` under about 0.44** with `mask: false`, or the frame cuts the arc flat.
- **The arc is drawn around the sprite's centre.** Put the particle on the caster and the crescent sits at its
  radius; spin the particle (`initialSpinMode`, degrees per second) and the crescent sweeps around the caster.
  Outer radius in px = (radius + thickness / 2) × baked size × particle Size: 0.385 × 512 × 2.3 = 453 px.
- An animated preset is used as `{"$lab": ["n_ring", "particle", "hold"]}` on a particle that lives as long as
  the sequence should play.

### Layer patterns that worked

Values at 30 fps; lifetimes in seconds.

| Layer | Settings |
|---|---|
| Core flash | `hot-core`, one particle, life 0.17–0.2, size curve `[[0,1.4],[0.3,0.95],[0.6,1.02],[1,1]]` (the punch), colour white → gold, alpha `[[0,1],[0.5,0.9],[1,0]]` |
| Rays | `ray-burst`, life 0.23, the same punch curve, a **warm** gradient (`#ffe9a0` → `#ffb52e`): white rays read cold blue on a dark plate |
| Shock ring | `thinning-ring` hold, life 0.3–0.33, size curve `[[0,0.5],[0.2,0.86],[0.5,0.96],[1,1]]` (fast, then easing), alpha `[[0,0.3],[0.3,1],[0.6,0.8],[1,0]]`. The low start hides the fat first frames. Ring diameter ≈ 230 px × Size; about 2× what is hit |
| Sparks | `spark-dot`, 16–32 in one burst from a small circle, speed `R[800, 2300]`, life `R[0.2, 0.45]`, drag 3–4, velocity stretch (amount 1.2, max 5, volume 0.6, align), size `OL[0.75, 1.15]` (bigger reads as blobs and lint says so), gradient white → `#ffe073` → `#ffc93c` → `#d9730d`. Gravity 700–900 on a billboard, none on the floor |
| Slash | dark partner + body (life 0.27, colour over life pale gold → gold → orange) + edge (life 0.17), all on frame 0, no rotation, size growing 0.93 → 1.06; glitter (`glimmer`, bursts on frames 1–4 from a circle edge on the arc: `circleArc`, `radialBlend: 1`, the orbital module) as it breaks up |
| Afterglow | `soft-glow`, born 2 frames after the hit, life 0.5, alpha 0.3–0.4 fading: the end that dissolves |
| Embers | 6–8 `glimmer`, born 3 frames after the hit, life 0.33–0.5, twinkling alpha |
| Dust (floor) | `fog`, **normal** blend, born on a circle edge, pushed outward with drag, born at half size and faded in over 2–3 frames |
| Direction | Throw things along the blow: `angle: 0` with a spread for "forward", `angle: 180` for a pull back. Emission on an arc: `shape: "circle"`, `emissionMode: "edge"`, `shapeRadius`, `circleArc`, `shapeRotation`, `radialBlend: 1` |

### A loop

Whirlwind is the model. The animation has `"loop": true`; its layers emit with `{"$stream": rate}` (prewarmed
and seamless by itself) instead of bursts:

- blades: the crescent body, `spawnAngleMode: "random"`, `initialSpinMode: {"$K": 520}`, life `R[0.2, 0.27]`, alpha
  in and out, so arcs keep appearing at new angles and sweep about 120° each;
- the white edges on the same spin; smaller, fainter inner blades on a faster one;
- glitter orbiting the rim (orbital module) and sparks thrown off it.

No beat inside the loop: the beats are separate one-shots the game plays on top (`whirlwind_tick` on every damage
tick, `whirlwind_end` when it stops). Check the seam with `look {animation, frames: [0, …, last]}`.

### A loop on a projectile

A projectile is drawn in two parts: a 3D core with a shader (`render/vfx/projectileCore.ts`, in the projectile's
own `visual.core` / `visual.glow` colours) and a Spine loop held on it. Draw the loop with the origin on the
projectile's centre, flying toward +X, everything trailing toward −X, and **keep the middle clear**: the core is
there. Write the core radius you drew for (in px and meters) in the note; the manifest's `coreSize` takes the
meters, and the game scales the loop to smaller shots of the same kind. Streams only, a loop of 12–18 frames;
no particle may live as long as the loop (lint: keep lifetimes a frame or two under it).

### A warning before a delayed area

`vfx.mark` is a one-shot exactly as long as the area's delay (Meteor: 36 frames for 1.2 s): the game stretches it
to the delay and draws it over the team-coloured marker. Build it up, do not fade it out: heat growing, cracks
brightening, rings pulsing at shrinking intervals (0, 10, 18, 24), sparks in rising bursts. Set `endsLit: true` in
the spec so that lint accepts the lit last frame. The export still ends on an empty key, which is what the game's
test wants.

### Fire

The owner's verdict on fire sprites: they come out poor. Flame tongues (`flame`) are kept to the two projectile
trails and were removed everywhere else. Draw fire as light: a core flash, a ring, sparks, embers, and the boiling
`fireball` puff (two to eight of them, growing and fading in 0.3 s) where a body of fire is needed. Dark smoke is
`fog` in the palette's dark tone, normal blend.

### What went wrong before

- Flat toon fills with ink outlines and `toon-*` presets: rejected, redone as light.
- `toon-puff` dust: a dark clump that hung in the middle of a hit. Use `fog`, or no dust.
- A comic star with blunt points read as a sheriff's badge. A hit is a core, rays and a ring.
- A ring and a flash on the same frame at full alpha: one white disc. Start the ring's alpha low.
- A point light flashed at a shot or a hit (`Fx.light`, the kit's lamp `kit.flash` / `kit.glow`): on the toon floor a
  hard white disc at every attack of nearly every champion. Removed everywhere in December 2026, with the lamp in the
  preview (`tools/vfx-preview`); no effect may bring one back (§0).
- Additive gold on the arena's light floor burns to white. Keep the dark partner under a slash; check in the game.

## 5. Handing over for approval

Open the build (`open_in_editor`), save it, then stop. Tell the owner, in a table: each animation, when it plays,
what is in it. Say what you think is weak and what you did not look at. A sheet of frames is not motion: say
so. Name every decision that is theirs (replace existing code or keep both, which abilities are covered).

## 6. Export and files

1. `export_settings {tab, settings: {exportSpineBundle: true, includeHtmlViewer: false}}`.
2. `export_spine {tab, forAgent: true}` returns a `curl` line; the link lives 10 minutes. Download and unzip it in
   the scratchpad, never inside the repository.
3. Copy `bundle/*.{skel,json,atlas,png}` to `assets/vfx/<file>/` under the name `<file>` (`grakk_fx.skel`, …) and
   set the first line of the atlas to `<file>.png`. The zip's root JSON and `images/` are for the Spine editor
   and are not kept.
4. Write `assets/vfx/<file>/README.md`: the animations, their ids, when they play, how they are placed.

## 7. Into the game

| Step | Where |
|---|---|
| An entry per effect: file, animation, `floor` / `billboard`, height, offset along the blow, `empoweredScale`, `loop`, `scale` (one animation at two sizes is two entries), `coreSize` (the projectile core it was drawn around) | `apps/client/src/game/render/vfx/spineManifest.ts` |
| The id on the ability | `vfx` in `packages/content/src/champions/<id>.ts` (ids only; content stays pure) |
| The id on a companion's blows | `vfx: { attack, command }` in `packages/content/src/companions.ts` |
| A hook, if the event has none yet | `GameView.ts`, as below |
| The champion's page (its "Look") | `docs/champions/<name>.md` |

Hooks that exist:

| Sim event | Plays | Position, direction |
|---|---|---|
| a champion winding up (every frame, `Fx.onCast`) | `vfx.cast`, held, growing from ×0.6 to ×1.3 as the wind-up fills | the champion as drawn, the aim |
| `abilityFire` of a cone, a projectile (a bullet too) or charge shot, a counter, a recoil | `vfx.fire` | the caster, the aim |
| `burstShot` (every later shot of a volley) | `vfx.fire` | the caster, the aim |
| `buff` | `vfx.fire` | the caster |
| a projectile in flight (every frame, `Fx.onProjectile`) | `vfx.loop`, held; a companion's shot: its `vfx.shot` | the projectile as drawn, its flight; scaled to its core |
| `blink` | `vfx.fire` where it left, `vfx.hit` where it arrives | along the jump |
| `nova` | `vfx.fire` | the caster |
| `groundSpawn` | `vfx.mark`, stretched to the ability's delay | the area's centre |
| `groundBurst` | `vfx.hit` | the area's centre |
| `meleeHit` | `vfx.hit` | the target, from source to target; empowered scale |
| `projectileEnd` with reason `hit` | `vfx.hit` (the last shot of a volley: `vfx.lastHit` if it has one); a companion's shot: its `vfx.shotHit` | where it landed, along its flight; scaled to its core |
| `projectilePierce` | the shot's hit effect at ×0.7 | where it went through, along its flight |
| `leapLand` | `vfx.hit` | the landing point |
| `counter` | the counter ability's `vfx.hit` | the champion, toward the attacker |
| a champion channelling (every frame, `Fx.onChannel`) | `vfx.loop`, held | the champion as drawn |
| `channelTick`, `channelEnd` | `vfx.tick`, `vfx.end` | the champion |
| `companionAttack` of a ground companion | the companion's `vfx.attack`, or `vfx.command` when `heavy` | the target, from the companion |
| `companionBlast` (a mine going off) | the companion's `vfx.command` | the mine |

A new hook follows one pattern: the Spine effect, or what was drawn before.

```ts
if (!this.spine.play(a?.vfx?.hit, this.camera, x, z, dx, dz, empowered)) {
  // the particles that were here
}
```

`play` returns false for an id that is missing, not in the manifest or not loaded yet, so nothing breaks while
assets load. `(dx, dz)` is a unit vector; the last argument takes `{ empowered, scale, seconds }` (`seconds`
stretches the effect to that length). A loop is not played: call
`this.spine.hold(id, holderId, camera, x, z, dx, dz, scale)` every frame while it should show; it follows what it is
given and ends by itself on the first frame it is not held. One skeleton file that fails to load does not stop the
others. Telegraphs that show a
hit area (`fx.cone`, a landing marker) stay: they are gameplay, the Spine effect is drawn over them.

Heights that read: 1 m for a swing at axe height, 1.25 m for a hit on a chest with offset −0.35 m (toward the
attacker, so the body does not hide it), 0.08 m for something that belongs to the ground.

## 8. Checks

- **`pnpm check`** before the commit. Do not trust `pnpm -s typecheck`: `-s` hid real errors once.
- **`apps/client/src/game/render/SpineFx.test.ts`** loads the shipped files through the runtime. It fails when an
  id in content is not in the manifest, an animation name is wrong, a one-shot is empty on frame 0 or not empty
  at its end, a loop is on a non-loop hook, or a slot uses a blend mode the renderer does not draw.
- **In the browser** (`pnpm --filter @smash/client dev`, Playwright, `window.__smash`), two things:

  *Each effect at fixed frames.* Freeze the player's clock and step it by hand, then screenshot:

  ```js
  const sp = window.__smash.view.spine;
  const step = sp.update.bind(sp);
  sp.update = (cam) => step(cam, 0);                       // the game no longer advances it
  sp.clear(); sp.play("grakk_cleave_hit", view.camera, x, z, 1, 0);
  step(view.camera, 3 / 30);                               // now it shows frame 3
  ```

  Play floor effects in several directions and billboards to the left and to the right. Read the size back
  from the mesh's vertices if it looks wrong. A held loop cannot be frozen this way (nobody holds it between
  frames): judge it from a screenshot taken during a real channel. A projectile is caught by screenshotting a tall
  strip along its path as soon as `state.projectiles.length > 0`; pausing the game puts the pause menu over it.
  Do not edit source files while a check runs: the dev server reloads the page under it.

  *The real events.* Wrap `sp.play` and `sp.hold` to record `[id, result, tick]`, then use the abilities in the
  training range (menu: the champion, "Training", "To the range"; `Digit2` refills energy for the ultimate). Wait on
  `state.tick`, not on wall-clock time: the headless browser renders several times slower than real time, and
  fixed sleeps miss everything. An ability that needs an enemy to act (a counter) can only be played directly.

- Say in the report what was seen only as frames. Motion at real speed is the owner's to judge.

## 9. Effects in code

### Where things go

| What | Where |
|---|---|
| One module per effect, a class built on the shared `Kit` | `apps/client/src/game/render/vfx/<Effect>.ts` |
| Earth parts (Cairn's): `split` and `crackLine` (cracks from a point or along a line), `earthRing`, `runeRing`, `furrowMesh`, `trackMesh`, `plowMesh`, his stone (`stoneTextures`, `stoneMaterial`, `stoneBox`), `heave` and `fling` (stone pieces, one InstancedMesh a set), `chips`, `dust`; every floor layer with its dark pass (`under`) | `render/vfx/earth.ts` |
| Parts drawn as light: `fireBall` (ray-marched ball of fire with a tail), `ribbon` + `aimRibbon` + `helixRibbon` (a ribbon of flame, straight or wound), `ringWave` (a ring on the floor), `cracks` and `scorch` (cracks of fire and char), `smokeTexture` (soft smoke for `Kit.puff`), `lavaRockMaterial`, `flareAt`, and `marched` + `marchMain` + `FIRE_HEAD` for a volume of your own | `render/vfx/light.ts` |
| Noise, fades, puffs, debris | `render/vfx/kit.ts` |
| The id an ability names through `vfx.code`, with its event | `render/vfx/codeEffects.ts` (`CODE_VFX`) |
| The instance, and the hook on its event | a field on `Fx` (`Fx.ts`); the event's case in `GameView.ts` |

Build from `light.ts` first. A part of your own goes there too once a second effect wants it.

### How a code effect lives

- **Something that lasts** (a wall, a fall) is drawn every frame from the sim's state: `burn(w, dt, col)`,
  `fall(id, …)`. Keep a local clock advanced by `dt` and pull it back to the sim's when it drifts more than 0.1 s:
  the sim moves in ticks, the picture must not. `retain(alive)` ends what the sim no longer has (it may play out:
  the Firewall's fissure cools); `clear()` drops everything at once (round over, rewind).
- **A one-shot** (an impact, a jump) is a set of `kit.fade(obj, mats, dur, step)` calls. `fade` disposes the
  materials it is given, not geometry: dispose a geometry made for this one effect in `step` at `k >= 1`. Shared
  geometry (`light.ts`'s disc and square, `G`) is never disposed.
- **Fog of war** (ARENAS.md "Fog of war"): what is drawn on a unit is hidden with it. `Fx.hidden` holds the units the fog
  hides this frame (a shell skips them, without its burst); an effect at a point checks `pointVisibleTo` (Blink's ends).
  Dangers (projectiles, telegraphs, damaging blasts) are never hidden.
- **No light** (§0): a glow is a sprite (`flare`), a floor shader or particles, never a `THREE.PointLight`. There is
  no lamp in the kit or in `Fx` any more; a new light would also recompile every material in the scene.
- **Colours** from the champion: `Fx.paletteOf` / `GameView.palette` give its two particle colours; `firePalette(col)`
  adds white-hot and yellow. No colour typed into an effect that a champion's palette should give.
- **Numbers** that shape the picture are named constants at the top of the module, each with a comment. They are
  presentation, not balance; what the fight decides (a radius, a length, a delay, a tick) comes from the sim's state
  or the ability's data, never a copy of it.
- `Math.random` is fine here: effects are cosmetic and never feed back into the sim.
- **No shader compiles during a fight.** three.js compiles a material's program the first time it is drawn, on the
  main thread, and drops it when the last material using it is disposed; an effect that makes and disposes its
  materials on every use would compile its shaders mid-frame on every cast (the freezes seen in December 2026).
  `vfx/warm.ts` plays every effect once at the start of a match on a kit that is never drawn, compiles it in the
  background (`compileAsync`) and keeps it, and `keepPrograms` keeps every program the renderer has compiled until the
  match ends. **A new effect, or a new variant of a material (another ray-march step count, a map, `side`, fog), gets a
  call in `warm.ts`**; check with the program count (`renderer.info.programs`) that casting adds none. The warm-up's
  own lights are removed before it compiles: the number of lights is part of every program's key.
- Textures drawn on a canvas are made once and shared (`stoneTextures`, `smokeTexture`, `tex()`), never per use.

### A champion's module

A champion whose effects are new (all but Pyra's and Cairn's, which are wired in `Fx.ts` by hand) has one module,
`render/vfx/<championId>/index.ts`, a `ChampionFxFactory` (`vfx/kits.ts`), listed in `vfx/champions.ts`, with its
effects in files beside it and its code ids in `vfx/<championId>/codes.ts` (merged into `CODE_VFX`). It plugs into the
view without editing `Fx.ts` or `GameView.ts`:

| Method | Called | For |
|---|---|---|
| `claims(e, c)` | every sim event, before the view draws it | true for an event the module draws: the view leaves out its plain particles, rings and flashes (`Fx.wave`, `disc`, `cone`, `boom`, `scorch`); sound, shake, floating text and Spine stay |
| `event(e, c)` | every sim event | the one-shots: a swing, a hit, a blast |
| `frame(c, dt)` | every frame | what lasts: a channel's area, a status on a unit, a companion's light, a held zone |
| `projectile(p, x, z, dx, dz, c, dt)` | every projectile in flight | its trail (true: no plain sparks); with `flight` in its code's hooks, its head too (no core) |
| `cast(…)`, `channel(…)` | every frame of a wind-up, of a channel | what gathers in the hand, what the channel holds |
| `clear()` | a round ends, the view rewinds | drop everything |
| `warm(kit, c)` | once, at the start of a match | build every effect once on a kit that is never drawn: the shaders compile before the fight (docs/PERFORMANCE.md §1) |

An ability names its effect through `vfx.code` with the `kit` hook (`on: ["kit"]`, plus `flight` when the module draws
the projectile's head); a companion through its own `vfx.code`. Spine ids stay beside the code id in a hybrid. The
module checks the ability's or the companion's code to know what is its own; `c.palette(unitId)` gives the champion's
colours, `c.pos(unit)` where a unit is drawn this frame, `c.hidden` what the fog hides.

### Trails

A sprite or a solid ribbon that follows a moving champion (a dash, a glide) reads as a static sticker: leave it out. If
the motion needs a trace, make it a near-transparent ribbon (or a floor strip) whose look is a noise flow: the noise
pinned to the ground or the path travelled and scrolling slowly, the alpha low (0.1–0.3 at its head), fading softly to
nothing along its length and over its life. Never a stretched glow sprite.

### Shaders

- `THREE.ShaderMaterial`, not tone-mapped (no tone-mapping chunk); every fragment shader ends with
  `#include <colorspace_fragment>`. Fire is additive with `depthWrite: false`; char and smoke are normal blending.
- **Ray-marching** (`marched`): a box in the mesh's own space, the camera brought into that space before every draw
  (`onBeforeRender` + `worldToLocal`). Scale the mesh uniformly or not at all. Sample the **middle of each step**
  (`marchMain` does): a random offset per pixel hides the slices but leaves a grain that shimmers as the volume
  moves. 24–40 steps; keep the box tight around what can burn, since every pixel of it costs the whole march.
- **No flicker, no running bands.** Do not multiply brightness by noise that changes every frame or by
  `sin(time * k + distance)`: the first flickers, the second runs bands across the effect. Let a ring vary only
  around itself, let cracks breathe as a whole, let flames move by noise scrolling upward.
- **Pin noise to the world or to the path**, not to a moving head: a ribbon's flames are keyed to the distance
  travelled (`uDist`), so they stay where they were left instead of sliding along with it.
- A ribbon whose head is in the open fades in over its first metres (`ribbon(…, headSoft)`); one whose head sits
  inside a ball of fire (the Meteor's) can end hard.

### Preview first

A code effect is approved from a live preview, not from the game: a standalone page with Three.js from a CDN, the
game's camera (fov 45°, 26 m up, 12.5 m back, scaled to a 1080-px-tall window), its lights (hemisphere `#fff0dc` /
`#3a2416` at 1.25, sun `#ffdcb0` at 2.5, ACES at 0.92), a sandstone floor, capsules for the champions, and the
ability's real numbers. Offer two or three takes of something new, a camera closer than the game's, a ¼× speed, and
the aim in several directions. Publish it for the owner and stop. Only once a take is chosen does it go into the game,
where it is built from `light.ts` and checked again.

Start from `tools/vfx-preview/pyra_kit.html` (the page Pyra's kit was approved from: the camera, lights, floor, the
parts of `light.ts` in plain JS, a take per button) and look at it with `tools/vfx-preview/shoot.cjs` before
publishing; its README says how.

### Checks

- **`pnpm check`.** `codeEffects.test.ts` fails on a `vfx.code` that is not in `CODE_VFX` or that an ability cannot
  draw (a blink trail on something that is not a blink).
- **In the browser**, as in §8 (`window.__smash`, training range, wait on `state`, not on time), and two things more:
  - *Slow it down.* A code effect often lasts a fraction of a second, shorter than a headless frame. Slow the kit and
    the particles before you look, then call the effect directly:

    ```js
    const fx = window.__smash.view.fx, kit = fx.kit, p = kit.particles;
    const ku = kit.update.bind(kit); kit.update = (dt, t) => ku(dt * 0.1, t);
    const pu = p.update.bind(p); p.update = (dt) => pu(dt * 0.1);
    fx.blinkTrail.play(-6.5, 9, 0.5, 9, [[1, 0.62, 0.2], [0.8, 0.14, 0.02]]);
    // A held effect lives on the sim: wait on `state.tick`, not on the clock (60 ticks a second).
    ```

  - *Every direction.* An effect that has a direction (a wall, a jump) is looked at across the screen, along it and
    at a slant: a flat shape that reads one way can vanish edge-on another.
- Zoom into a screenshot of the effect's edges before calling it done: grain and bands show there first.

## 10. Hybrids

Code hooks (`CodeHook` in `codeEffects.ts`) and where they are drawn:

| Hook | Drawn | By |
|---|---|---|
| `cast` | every frame of the ability's wind-up | `Fx` beside `onCast` |
| `flight` | every frame its projectile flies (the core is not made); a companion's shots through the companion's `vfx.code` | `Fx`'s projectile loop |
| `hit` | where its projectile lands, in place of the Spine hit | `GameView`, `projectileEnd` |
| `blink` | on the jump, beside the Spine ends | `GameView`, `blink` |
| `nova` | on its blast, or on the blast its EX blink arrives in, in place of the Spine one | `GameView`, `nova` |
| `shield` | every frame its champion holds a shield, in place of the plain bubble | `Fx`, the end of `sync`; `Units` drops the bubble |
| `guard` | every frame its champion holds a guard, in place of the plain bubble (with `kit`: its module draws it) | its champion's module; `Units` drops the bubble |
| `companion` | the companion's body, in place of a model | `CompanionView` (`Units.ts`) |
| `smash` | where a blow into the ground lands, in place of the plain disc | `GameView`, `smash` |
| `wall` | a raised wall coming up, every frame it stands, its crumbling | `GameView`, `wallRaise`; `Fx` over the obstacles |
| `dash` | every frame of a charge, and its catch | `Fx` over the champions; `GameView`, `dashHit` |
| `brace` | every frame of a brace, and its burst | `Fx`, the braces; `GameView`, `nova` of a brace |
| `fault` | a fault line's shock, and its furrow in place of the furrow's model | `GameView`, `faultLine`; `Fx` over the obstacles; `World` skips the model |
| `ring` | a ring of walls rising, the ground inside while it stands, a slam inside | `GameView`, `ringRaise` and `slam`; `Fx`, the arenas |
| `roll` | a companion's roll command: called out, rolling, a bounce, curling up | `GameView`, the companion's events; `Fx` over the companions |

A held code effect (a flight, a wind-up, a shell) ends on the first frame nobody draws it: `endFrame()` after the
frame's draws, the pattern of Spine's held loops.

One ability, Spine and code together: each does what it is better at. Pyra's Blink plays its Spine `vfx.fire` where
she leaves and `vfx.hit` where she lands, and its `vfx.code` (`pyra_blink`, `BlinkTrail.ts`) braids three
ribbons of fire along the jump between them, and the blast its EX (Flash Fire) arrives in is a ring of flames: one id, `pyra_blink`, drawn on two hooks.

To add one:

1. Content: the Spine ids as usual and `code: "<id>"` in the ability's `vfx`.
2. `CODE_VFX` in `codeEffects.ts`: the id, the hooks it is drawn on, its module.
3. `Fx.ts`: a field for the effect, built on the kit.
4. Where its hook is drawn (the table above), beside the Spine call: `if (codeOn(a?.vfx?.code, "<hook>")) fx.<effect>.play(…)`.
   The Spine fallback (`play` returned false) still stands for the Spine half; the code half does not depend on it.
5. Keep the two from doing the same job. The Meteor's Spine warning was dropped when its code effect began to warm
   the floor and count down with rings: two warnings at once is noise.


## 11. Art & VFX direction (moved from GAME_DESIGN.md §6, to be merged)


- **Camera-first design**: everything must read from ~60° pitch at gameplay zoom.
- Character look, palettes, portraits and ability icons: [`ART_STYLE.md`](ART_STYLE.md).
- Stylized 3D characters with strong silhouettes from above. Team-colored ring under the feet and a facing arrow.
- Arena look (prototype): sun-baked sandstone, warm dusk light, stone pillars with braziers. The arena is the top of a column of rock; the stands are across a chasm, and far below something glows. Bright orange on the floor is reserved for danger about to happen (rift warnings, telegraphs); pale gold lines are the viewer's own slam cue (§2.3).
- **Three ways to make an effect** ([ADR 0022](adr/0022-effects-in-code-spine-or-both.md)): Spine for flat drawn moments of a fixed size, code (`render/vfx/`) for volume, shapes the fight sizes and motion that follows the sim, or both for one ability (a hybrid: an ability names its code effect in `vfx.code` beside its Spine ids). Which to pick, and how: [`VFX_GUIDE.md`](VFX_GUIDE.md) §0.
- **Spine pipeline**: BoneGyre → Spine 4.2 export (the `bundle/` folder: `.skel` + `.json`, `.atlas`, one PNG page) → `assets/vfx/<file>/` → an entry in `render/vfx/spineManifest.ts` → the id in the ability's `vfx`. `spine-core` poses the skeleton; `render/SpineFx.ts` draws it on top of characters (ADR 0011). The procedure step by step, with the sprites and layer settings that worked: [`VFX_GUIDE.md`](VFX_GUIDE.md).
  - Scale: **175 Spine px = 1 m**. An effect is authored with the blow going toward **+X** and shows on its **first frame**: the character's wind-up is the anticipation, so nothing in the effect waits for a later frame (a test checks it).
  - Two placements. **`floor`**: laid flat at a height, +X turned to the aim: swings and releases seen from above, drawn around the caster (no gravity in the effect). **`billboard`**: facing the camera, mirrored when the blow goes left on screen and tilted with it (at most 0.55 rad): hits on a body, a little toward the attacker so that the body does not hide them.
  - One skeleton file may hold several effects as animations (`grakk_fx`: `cleave_slash`, `cleave_hit`, `bash_hit` (not played right now: Shield Bash was cut), `harpoon_throw`, `harpoon_hit` (played by Axe Throw until its own are drawn); `grakk_skills_fx`: `leap_land`, `counter_stance`, `counter_hit`, `hound_bite`, `hound_pin`, `whirlwind_loop`, `whirlwind_tick`, `whirlwind_end`; `pyra_fx`: `bolt_loop`, `bolt_hit`, `fireball_loop`, `fireball_hit`, `cast`, `blink_out`, `blink_in`, `nova`, `ring_burst` (`bolt_loop`, `fireball_loop`, `fireball_hit`, `nova` and `ring_burst` not played right now: those parts of Pyra's kit are drawn in code); `pyra_meteor_fx`: `meteor_warn`, `meteor_sparks` (neither played right now: the Meteor is drawn in code); `tally_fx`: `six_fire`, `six_hit`, `fanfire`; `tally_skills_fx`: `kickback`, `overwind`, `ticker_blast`; `tally_rifle_fx`: `rifle_aim`, `longshot_fire`, `longshot_hit`, `longshot_loop`; `tally_drumfire_fx`: `drumfire_fire`, `drumfire_loop`, `drumfire_hit`, `drumfire_last_hit`); they share one atlas page and one draw call. One atlas page per file.
  - **A loop** (`loop: true` in the manifest, a seamless loop in BoneGyre) is not played but *held*: `SpineFx.hold` is called every frame while it should show, it follows the position given and is gone on the first frame nobody held it. Grakk's Whirlwind is one: the blades turn around him for the whole channel (a 0.6 s loop, a damage tick every half loop), a `tick` one-shot flashes on each tick and an `end` one-shot throws the blades apart.
  - **A projectile is a 3D core with a Spine loop held on it.** The core (`render/vfx/projectileCore.ts`) is a small boiling ball of light in the projectile's own colours (`visual.core`, `visual.glow`), longer along its flight, with a soft halo: the part that has volume. What trails behind it is the ability's `vfx.loop`, laid flat, turned along the flight and scaled to the core (`coreSize` in the manifest is the core radius the loop was drawn for, so a Fireball's three shards and the Wisp's sparks get the same loop smaller). The loop keeps its middle clear for the core. A projectile without a loop keeps its sparks.
  - **A delayed area's warning** (`vfx.mark`) is a one-shot stretched to the area's delay, drawn over the team-coloured marker. (Meteor's warning used to be one; it is now part of its code effect.)
  - **Fire** is drawn as light: flashes, rings, sparks, embers and a boiling fire puff. Flame-tongue sprites are kept to the two projectile trails; everywhere else they were tried they looked poor and were removed.
  - Look: light, not ink. Soft gradient sprites, additive, a white-hot core in the champion's signature colour; no flat toon fills or outlines (they read as stickers over the 3D scene).
  - **No toon shading and no ink on effects** (decided December 2026). Cel bands and ink outlines belong to the characters and the world (arena, props); an effect drawn with them is underlined like a character, and a fight full of them is noise. An effect is light: soft gradients, additive glow, smoke without an ink edge. Things an effect throws or brings that are solid (a meteor's rock, debris, Gochu's pot) are the exception only in being lit as objects, still without an ink hull. The older code effects below still carry ink and cel bands (Maelstrom's ribbons, the ramen pot, the inked smoke puff that `Kit.puff` draws unless given `smokeTexture()`): they are being redrawn, Pyra's first (Firewall, Meteor done), then Cairn's (Colosseum done).
  - A ray-marched volume samples each step at its middle, not from a random offset per pixel: that offset hides the slices but leaves a grain that shimmers as the volume moves. Nothing on an effect flickers in time or runs in bands across it (a ring varies only around itself, cracks breathe as a whole).
  - **Authored in code** when an effect is mostly volume and motion rather than a drawn frame sequence: Three.js meshes with small shaders (noise-driven light; a volume can be ray-marched in its own box so it reads from any side), the shared particle cloud and smoke sprites. They live in `apps/client/src/game/render/vfx/`, one module per effect on a shared kit (`kit.ts`: noise and cel shader chunks, the ribbon and burn shaders, textures, fades, puffs and debris; no light: an effect never adds or flashes one, `docs/VFX_GUIDE.md` §0). Every ultimate but Grakk's has one (his Whirlwind is a Spine loop, above), and so does Pyra's Firewall:
    - **Firewall** (Pyra, not an ultimate): the ground splits along the line into a white-hot fissure with glowing side cracks, opening from the middle out as its telegraph filled; low flames burn over it, a ray-marched additive volume, so the wall reads whichever way it is turned. On every `tickInterval` a surge of flame runs along it, turning back each time: the rhythm of the burn. A shot kindled through it flashes a ring of flame in the wall's plane. At the end the flames sink and the fissure cools from white through orange to dark red and closes over its char.
    - **Pyra's kit** (December 2026) is drawn in code from the parts in `light.ts`, mostly as hybrids with her Spine flashes: Fire Bolt and Fireball in flight (`FireShots.ts`: a ray-marched ball of fire and a ribbon of flame; the Fireball gathered in her hand and its blast), Blink's braid of three ribbons (`BlinkTrail.ts`), Flame Shield's ring of flames and shell of heat (`FlameShield.ts`, the ring shared with Flash Fire), the Wisp's body, a living flame (`Wisp.ts`), whose sparks fly as small fire bolts. Each is named by its ability through `vfx.code`.
    - **Meteor** (Pyra, redrawn as light in December 2026): a rock of dark crust with lava in its cracks, lit like an object, wrapped in a ray-marched comet head with a ribbon of flame behind it, dives in from the upper right, so the whole fall stays in frame. The floor under it warms and its cracks begin to glow, and rings of light close in on the point, faster as it comes: a count-down. Impact: a flash, a ball of fire that grows, rises and cools to dark red, two soft shockwaves, cracks of fire in the floor that cool over their char, burning debris, soft smoke. The pieces it shares with the Firewall (fire volume, flame ribbon, cracks, rings, soft smoke) are in `render/vfx/light.ts`.
    - **Maelstrom** (Lune): a whirlpool on the ground whose eye opens as the pull goes on, a ring of water at its rim; on the burst a spout, a breaking crown of water and falling droplets.
    - **Cairn's kit** (December 2026, the owner's pick from the preview `tools/vfx-preview/kits/`) is drawn in code from the parts in `earth.ts`, the counterpart of `light.ts`: earth and stone are objects lit by the scene, his moss light lives in their seams, and every floor layer has a dark pass under it so the light does not burn white on the pale floor and a crack stays a dark line once its light has gone. Cracks are thin (widths in metres, antialiased to a pixel) and flying grit is small (the owner's notes). Maul (`Maul.ts`): the ground splits in cracks of his light, shards heave up round the edge, a ring, dust. The charged blow (from the preview's `cairn.maulCharged`, December 2026) is announced through its longer wind-up: a ring of runes fades in round its wider circle, pebbles in it lift and tremble, sparks of his light are drawn to the maul overhead; it lands with wider, longer cracks, a double ring, tall fangs round the edge, a column of dust, more grit, and stone fangs closed round the feet of each foe it roots for as long as the root holds. Raise Wall (`RaiseWall.ts`): a seam of light runs along its line, its foot cracks (dark while it stands), dust and grit; dust when it goes. Ram (`Ram.ts`): a bow wave of light under the charge, a scrape and dust behind; Landslide adds a ram of slabs in front, a crack along the path and shards heaving up behind. Stoneskin (`Stoneskin.ts`): seven slabs stand round him, a ring of runes fades in at his feet (a glyph circle never draws itself round: it fades in as a whole); the burst throws the slabs out. Fault Line (`FaultLine.ts`): a crack of light runs the line, slabs heave up on both sides and stand there for as long as the furrow is open; the furrow is drawn as a dark trench with a thin line of light on its floor (it replaces the furrow's model). The Boulder (`Boulder.ts`): rings and dust round its model, a scrape as it rolls, grit on a bounce. Each is named through `vfx.code` (the Boulder's by its companion).
    - **Cairn's walls** (Raise Wall, the Colosseum's ring) are world objects, toon like the arena, but their roughness is a texture, not geometry: plain boxes with his stone (strata, a few forking cracks, moss along the foot; `stoneTextures()` in `earth.ts`), UVs in metres so every block shows it at one scale, the cracks glowing in the ability's colour through the emissive map, flaring as the wall comes up.
    - **Colosseum** (Cairn, redrawn as light in December 2026): rings of his light rush out to the walls and past them, dust and grit burst along the ring; the ground inside stays whole; a ring of carved runes inside fades in and turns while it stands, and fades out over the last second (no flicker); a slam inside makes a double ring, a small crack and motes.
    - **The other six kits** (December 2026, the owner's picks from the preview `tools/vfx-preview/kits/`) are each a module of their own, `vfx/<championId>/` (`ChampionFx` in `vfx/kits.ts`, listed in `vfx/champions.ts`): its codes carry the `kit` hook, it claims the events it draws (Fx then draws none of its plain flashes, discs or particles for them; Spine, sound and shake stay) and warms every material it makes. **Grakk** (gold and navy): Cleave's crescent of light on the floor, the axe's faint streak and the Hooked Axe's chain, Leap's push-off, flowing arc and cracked landing, Counter's dome of hex plates (whole: it catches a blow from any side), Shield Bash's two gusts and a crack star where a body hits a wall, the Hound's pin ring and scent column, Whirlwind's ray-marched wall of wind. **Lune** (moonlight and tide, blue-violet so it does not go pink on the warm floor): Moonshard's needles and the sparks that count her light, Ebb's crest of a wave (Undertow's runs back), Drift's tide on the floor and nothing that follows her body, Repulse's ray-marched tide wall and dome, Adrift's bubble, the Moon's half-lit body and the tide it pulls in, Collapse's spiral and closing wall. **Gochu** (chili, broth, cast iron): Sear Claw's jaws, Pepper Ambush's chili cloud, the glazed Tteokbokki, Side Scuttle's glossy strip of sauce, Broth Steam's cloud, Pinch Toss, the Kimchi Jar's brine and shards, Crab Ramen's falling pot and pool. **Hystrix** (venom): one instanced set draws every quill (tracers, the stuck quills, the falling Quill Rain), Spray's floor fan, the Long Quill nailed into a wall, Tumble's whirl and shell with no trail, Bristle's guarded arc, the Hoglet's cover ring, Quillburst's whirl and sixteen streaks. **Tala** (patina and brass): halos along the bullets' real paths, the drum that counts a reload chamber by chamber, Longshot's cooling line, Kickback's smoke and boot scuffs, Overwind's spring of brass light, the Wire Net in flight and on the floor, the Ticker's fuse ring burning down a dash a tick, Drumfire's drum of four. **Phalena** (foxfire, moth dust and ash): Mothdust's dust and tracer, Lullaby's pool filling from its rim, Flit's ray-marched cloud, Wingbeat's ash wings, Eyespots' eyes and the wings that open over the feared, the Lantern Moth's cone and pool, Vigil's wings of light. A zone a module draws keeps only its team edge from Fx; Pyra's fire ball (`flight`) is drawn only for the older codes.
    - **Crab Ramen** (Gochu): an inked cast-iron pot of broth tumbles down steaming, lands with a crown splash, flung noodles and steam, then sinks into its puddle, where bubbles swell and pop.
  - Lesson from the prototype: dark, small elements (ink puffs) get lost from the top-down camera and on dark targets. Check contrast and size at gameplay zoom before shipping an effect.

---
