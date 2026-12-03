# VFX preview pages

A code effect is approved from a live preview before it goes into the game (`docs/VFX_GUIDE.md` §9, "Preview
first"). `pyra_kit.html` is the one Pyra's kit was approved from: start a new champion's preview from a copy of it.

What it already has, so a new page only writes the effects:

- **The game's look**: camera (fov 45°, 26 m up, 12.5 m back, scaled to a 1080-px-tall window) and a closer one, the
  arena's lights and tone mapping, a sandstone floor, capsules with team rings for the champions.
- **The parts of `apps/client/src/game/render/vfx/light.ts`, in plain JS**: `fireBall` (ray-marched ball with a tail),
  `ringWall` (ring of low flames), `ribbon`, `wave` (ring on the floor), `scorch` (cracks and char), soft `smoke`,
  `flare`, a lava rock, the game's particle cloud (`Particles`), `fade` for one-shots. No lamp: a point light on the
  floor is a hard white disc (VFX_GUIDE §0).
  The shaders are the same; keep them in step with `light.ts` when either changes.
- **A take per button** (`SK`: `name`, `key`, `loop` in seconds, `now` / `neu` / `time` for the card, `init()`,
  `frame(t, dt, ev)` where `ev(t0)` is true once when the loop passes `t0`), tabs, camera, ¼× speed, a phase bar.
- **`window.__kit`** for `shoot.cjs`.

To make one:

1. Copy `pyra_kit.html` into the scratchpad, not into the repository. Replace the takes in `SK` and the buttons in
   `#skill`; put the champion's palette in `PAL` (from `packages/content/src/champions/<id>.ts` and `ART_STYLE.md` §3).
   Fire parts tint by palette, so water, moon or poison need their own colours, not Pyra's.
2. Use the ability's real numbers: cast time, speed, range, radius, duration.
3. Look at it: `node tools/vfx-preview/shoot.cjs <page> <out-dir> bolt:0:0.55 meteorA:1.4:1.7`, then zoom into the
   edges of each effect (grain and bands show there first).
4. Publish it as an Artifact for the owner and stop until a take is chosen.

Two or three takes of something new; one proposal per button is enough for a whole kit.
