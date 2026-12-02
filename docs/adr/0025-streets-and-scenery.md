# ADR 0025: An arena can be a street, and scenery is welded

Status: accepted and built on 2 December 2026. Adds to [ADR 0018](0018-arena-shapes.md) (arena shapes), [ADR 0010](0010-arena-layouts.md) (layouts) and [ADR 0024](0024-arena-looks.md) (looks).

## Context

The owner asked for an arena that is a street in the old quarter of a town, chose the quay between two canals out of three plans, and asked that its water be a shader "optimized very well", its buildings low-poly with their decoration in textures, and for the infrastructure to build optimized models, shaders and effects from then on. Looking at the first screenshots, he added that walls and surroundings should have simple geometry of their own: fronts that were only a drawing on a box looked flat.

Three things stood in the way. The wall could only be a circle or a regular polygon. Surfaces were painted in the floor's ring tiles, so a canal's bank would have been a ragged arc. And every piece of scenery was a mesh of its own, drawn three times (colour, outline, shadow): the Stone Arena cost 399 draw calls a frame.

## Decisions

1. **The wall can be a rectangle.** `ArenaShape` gets `{ kind: "rect", halfWidth, halfDepth }`. In the sim the wall is its straight sides (`wallSides` in `floor.ts`), the same code for a polygon and a rectangle; `wallReach`, `wallInradius` and `wallCorners` answer for it. A layout's spawns may be at the two ends of a street: team-mates then stand side by side across it (along z), and everyone starts facing the middle.
2. **A layout's surfaces can be exact.** With `exactSurfaces`, a patch is its own shape to the centimetre instead of the ring tiles it covers; a query walks the layout's few patches (seven on the quay). `flowAt(state, x, z)` gives the velocity the floor carries at a point. Layouts painted in tiles (the lab, the frost) are unchanged and still O(1).
3. **A canal is a surface row**: shallow water that also carries (`flow`) and has a `depth`, which is only how low the client draws whoever stands in it. The floor stays flat to the rules.
4. **The mechanics lab stands only where it fits** (`labFits`: a wall at least as wide as the round arena every way). On the quay the training range opens on the arena itself.
5. **A look may be a scene** (`ArenaLook.scene`, `render/sets/`): it builds its own ground and surroundings behind the `Ground` interface the painted floor also implements, and reads every measure off the layout, so the picture cannot drift from the rules.
6. **Shape is geometry, surface is a drawing.** A building's volumes are modelled, simply: storeys, a jetty on a beam and brackets, corner posts, sills, shutters, an awning, a sign, a roof with a fascia or barge boards, a dormer, a chimney; a gate has buttresses, battlements and arch frames; a wall has buttresses and stones standing proud. What is flat on a real wall stays a drawing: plaster, beams between posts, glass, planks, masonry joints. `render/kit/lowpoly.ts` has the shapes, each with texture coordinates made for an atlas cell or a pattern laid in meters, and leaves out the faces nobody sees.
7. **What stands still is welded by material** (`render/kit/StaticSet.ts`). A scene adds parts to a `StaticSet` and gets one mesh per material; `weld(root)` does the same in place for something assembled mesh by mesh. Plain colours share one vertex-coloured material (`paintToon`), so parts of any number of colours are one mesh. Instancing is kept for many copies of one thing that share a texture and may need to move; for a street of different houses welding is the better tool, since each part has its own size and its own cell of the atlas.
8. **Water is one draw call** (`render/Water.ts`): an opaque unlit mesh; no reflection, refraction, transparency, depth read or second pass. Which way the water runs and how far the bank is are baked into the vertices when the mesh is built; the fragment shader reads one 256 px mask of ripples twice and steps the result into flat tones with a line of foam at the bank. The only per-frame input is the time.

9. **A scene draws the walls its layout lists** (`walls: "scene"`): on the quay the gates' walls and the buildings round the spawn courts are concrete obstacles in the layout (solid, sight-cutting) and masonry and houses in the scene; the world builds nothing for them. What moves is not welded: a gate's doors are four meshes of their own, shut in the countdown and swung open when the fight starts. They are not in the rules, because nobody moves before then.
10. **The floor is one plane.** Everything walked on lies exactly on y = 0; what has to win over the paving it lies in (the dais) does so by a polygon offset, not by height. Telegraphs are drawn 5 mm over the floor: a dais plate 16 mm up and a kerb 12 mm up hid every telegraph that crossed them.
11. **A look can keep the camera to its arena** (`cameraKeep`): the point looked at is clamped inside the wall by a margin at the ends, the far side and the near one. For an arena longer than the screen is wide; the menu's camera swings to and fro before a scene instead of circling it, since a scene has no back.

12. **Cover on the quay is two walls and two statues** (owner's choice of 2 December 2026, out of three plans): a wall across half the street on each side of the yard and a stone guardian between each gate and the dais. The scene draws both, as it draws everything of the layout that never breaks: the walls as the old town's masonry under ivy, the guardians as simple geometry (`render/sets/statues.ts`), a knight and a miller. The shards moved from landings in the canals to the gate side of each wall.

## Consequences

- Measured in the software renderer at 1280 × 720, one frame of a duel: the quay 111 draw calls with its gates, courts and lower town (92 before them); the Stone Arena 399 → 155, the Forge 369 → 155, the Frost Gates 120 after welding. Triangles are about the same (120 k, most of them the champions); frame time on real hardware was not measured.
- A welded obstacle cannot be tinted or taken apart: only what never breaks is welded (stone, concrete, spikes, the rim, a scene). Crates, barriers, stalls and raised walls stay meshes of their own.
- Bots do not know the current. Nothing in `bot.ts` or the shove forecast (`preview.ts`) reads `flowAt`: a bot neither avoids the canal nor shoves into it on purpose, and the forecast of where a shoved body ends does not add the drift after the shove.
- The fog of war, the orb, sudden death, portals and the kill cam work on a rectangle as on a polygon; only the fog's sheet needed a shape of its own.
- A second street (the crossing, the market row) is now a layout and a set, not new rules.
