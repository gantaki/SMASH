# Arena visual audit

Scope covers six playable arenas, the mechanics lab, six summons and the transitions of two heroes. Paths below start at
`apps/client/src/game/render/` unless they start with `assets/`, `docs/` or `tests/`.
The distinction that matters is what a player sees after the match has loaded.

## Follow-up pass in a loaded match

All five groups identified in the first audit now have dedicated artwork or effects.

| In play | Rendering and behaviour | Implementation |
|---|---|---|
| Rosmar and Grakk | Forged flukes, a wrapped shank, a wooden stock and a grounded chain. A two-sided legion crest on hanging cloth, with the original guard radius. | `kit/CompanionModels.ts`, `Units.ts`, `anchorLay.ts` |
| Senba, Hystrix, Tala and Gochu | Folded paper wings, a rolling quilled back, a clockwork mine with a separate fuse and key, a glazed jar with a cloth lid. | `kit/CompanionModels.ts` and the existing companion poses in `Units.ts` |
| Tenebra | Wet wax contracts on Melt and spreads to the hit radius on Rise. A crossed eye marks an interrupted cast. The Votives' circle snaps toward a visible target. A moving thread links the doll to a visible victim. Breakage and expiry have distinct endings. | `vfx/wick/Rites.ts`, `vfx/wick/Thread.ts`, `vfx/wick/index.ts` |
| Senba | Gate seams separate and fold shut. A single dart leaves one crease, the return fans out according to the stored shot count. | `vfx/fold/Hoops.ts`, `vfx/fold/Pleat.ts`, `vfx/fold/index.ts` |
| Mechanics lab | Six painted surfaces follow the exact tiles selected by the simulation. Hot seams and directional chevrons retain the gameplay cues. | `Floor.ts`, `assets/art/arena/lab.webp` |

The six new objects use custom geometry assembled in Three.js. The existing pivots animate their parts.
Each body uses one toon material and the shared `assets/art/arena/companions.webp` drawing. The hero GLBs,
ability rules, hit areas, timings and audio are unchanged. In the same fixed view of the Hoglet and Ticker,
renderer calls fell from 397 to 234. The Anchor and Standard view fell from 240 to 197 and the Crane and
Jar view from 200 to 173. These separate captures isolate the summons and omit the champion bodies.

`CompanionModels.test.ts` checks atlas seams, draw and triangle budgets, the guard radius, anchor chain and
rolling poses. `vfx/Transitions.test.ts` checks event handling, visibility, endpoint placement and reset.
Also check both teams, the back of the banner, a kicked mine, the thrown jar, single and multiple returns,
and the reduced-motion setting in a browser. The interactive review uses controlled event sequences.

## What already has artwork

- All 20 playable champions have model entries in `characters.ts` and textured GLBs in `assets/characters/`.
  Across the 28 GLBs in that directory and `assets/props/`, two small materials use explicit solid colours
  without colour maps, Ferro's **Flux** and Chanchu's **Mouth**. Both have authored colour and roughness.
  `tests/assets.test.ts` checks for a mapped embedded texture on each playable body, orb and powder barrel.
- `World.ts` and `BarrelModel.ts` use `assets/props/orb.glb` and `assets/props/powder_barrel.glb`.
  A plain crystal or drum after loading suggests an asset failure. Check the network response and loader
  warnings. The same applies to a primitive champion body or a missing weapon prop.
- The Quay has its own textured street, water and market in `sets/Quay.ts`. Its empty `paving` field is intentional.
  `Floor.ts` retains a procedural base for a missing or pending floor image. No current arena selects the plain
  slab wall option. The training dummy, outlines, health cues and lights intentionally use simple geometry.
- Check `claims()` in the hero effect module before counting an old event branch as visible.
  See [the ability audit](ABILITY_VFX_AUDIT.md) for all 20 heroes.
  For example, `vfx/latch/index.ts` takes over Atrax's reel, perch and landing. Senba's Fold Over has its own module too.

## Arena pass

| Scope | Visible change | Implementation |
|---|---|---|
| All six arenas | Local stone inlay inside the 24 runes, shared recessed orb socket | `arenaLook.ts`, `Floor.ts`, `sets/Quay.ts`, `World.ts` |
| Stone Arena and Mill Quay | Painted jump pads with separate arrows and charge feedback | `Lab.ts`, `kit/drawn.ts` |
| Forge | Faceted steel points, glowing coals, a hot seam that remains visible through the eruption | `ArenaWalls.ts`, `Hazards.ts`, `kit/spikes.ts` |
| Press | Forged spikes, inward chevrons and a fixed stop line while the warning contracts | `PressWalls.ts`, `Floor.ts` |
| Frost Gates | Textured ice teeth and corner shards | `Floor.ts`, `kit/spikes.ts` |
| Thunder Court and lab | Painted drum skins and rebound pad caps | `sets/ThunderCourt.ts`, `World.ts` |
| Movable and breakable objects | Recessed crate panels, strapped barriers, visible wear, rolling keg warning with a fixed radius and advancing fuse | `kit/crate.ts`, `World.ts`, `BlastMark.ts` |

## Floor alignment

The painted courses, carved socket surround and orb spawn share the world origin. The lab exposes a
different joint on the same painting. Check both with the camera directly overhead and again at play
distance. See [the art recipe](../assets/art/README.md#arena) for the source measurements.

On a 1440 × 900 overhead close-up of the Stone Arena lab, the socket had a radius of about 126 px.
Fitting a circle to the stone joint along 720 rays put its centre 17.7 px from the spawn point before
alignment and about 0.1 px after it. Individual hand-painted edges still vary. The floor canvas returned
pixel-for-pixel to the same lab image after toggling to the arena and back in Classic, Forge and Thunder.

## Arena pass measurements

Same fixed two-champion views in headless Chromium at 1440 × 900, with the HUD and the fog-of-war overlay
hidden. The counts are from the renderer at the normal camera distance. They include the champions and
scene passes. These counts describe rendering work in those views. They do not predict device FPS.

| Arena | Draws before → after | Triangles before → after |
|---|---:|---:|
| Stone Arena | 331 → 322 | 171,818 → 173,434 |
| Forge | 200 → 186 | 132,124 → 134,420 |
| Frost Gates | 138 → 120 | 150,644 → 156,392 |
| Mill Quay | 243 → 226 | 136,868 → 139,116 |
| Press | 178 → 166 | 148,756 → 151,728 |
| Thunder Court | 97 → 96 | 134,536 → 133,736 |

Recheck the orb both absent and present, charged pads, a burning keg, a moving press wall, the Forge
warning and eruption, and the lab toggle. `ArenaDetails.test.ts` checks emission at 30, 60 and 144 Hz,
reduced motion, rift rebinding, the two stop lines and crate depth. A physical mobile GPU still needs a
frame-time and overdraw check, especially on the ice perimeter where triangle count increased the most.
