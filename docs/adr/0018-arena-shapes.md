# ADR 0018: An arena's own wall: shape, spikes and spawns

- **Status:** accepted
- **Date:** 2026-11-30
- Amends [ADR 0010](0010-arena-layouts.md) (decision 1: "the floor's shape is shared").

## Context

Every arena was a circle of 18 m (`arena.radius`), with the spawns at `z = ±12`, and about twenty places in the sim and the client read the radius directly: the wall's push-out, aim clamping, the orb's bounce, raised rings of walls, the bots' edge sense, sudden death, the floor's mesh and texture, the rim, the chasm, the fog sheet, the ragdolls and the kill cam. The third arena, the Frost Gates (ARENAS.md "Arenas"), is an octagon a little larger than the circle, with a spiked wall and gates in its corners.

## Decisions

1. **The wall's shape is the arena's.** `ArenaLayout.shape?: ArenaShape`: a circle, or a regular polygon with a flat side facing +z (`sides`, `apothem`). Left out, it is the circle of `arena.radius`, so the existing arenas are unchanged to the last bit. It belongs to the arena, not to the layout that is on: the training range's lab stands inside the picked arena's wall, so switching to the lab never changes the wall (the lab fits inside an octagon of 19 m).
2. **One question for the whole wall**: `wallDistance(shape, x, z)` in `packages/sim/src/floor.ts` gives the signed distance to the wall and its inward normal (for a polygon, the nearest side's line); `wallPenetration(state, x, z, margin)` builds on it. Everything that read the radius asks it instead: units, crates, the orb, projectiles, slams, the shove forecast, aim (`reach(state, …)`), raised walls, bots, the client's ragdolls and kill cam. Sudden death closes from `wallReach` (a polygon's corners).
3. **The grid of tiles stays shared** (469 tiles to 18 m), so tile indices, surfaces per tile and snapshots are unchanged. A layout gets its own floor, `LayoutConfig.floor` (stone when left out): the surface of every tile no patch covers, and of the floor beyond the grid, where a wider arena reaches past 18 m. "Almost all ice" is `floor: "ice"` with stone patches.
4. **`ArenaLayout.spikedWall`**: a slam into the arena wall deals `rules.spikes.slamDamage` more, as a spiked wall does. **`ArenaLayout.spawns`**: the teams' spawns, `arena.spawns` when left out.
5. **Portals are a layout fixture in any match**, not only in the lab: the sim already took units, crates and projectiles through any layout's portals; the client now draws the fixtures of the layout that is on (`Lab.ts`, a colour per pair), the shove forecast follows a body through a portal, and bots keep out of portal rings.
6. **The client builds the arena's shape once per match**: a circle keeps its tiled slab and ring of blocks; a polygon is one slab of its shape with the tiles painted on, its blocks laid along the sides, the column under it and the fog sheet of the same shape. A spiked wall bristles with icicles.

## Consequences

- An arena of another shape is a content change plus whatever its look needs; a polygon's corners are approximated by the nearest side's line outside the arena, which the next push-out corrects.
- Ice got stronger at the same time (ARENAS.md "Mechanics lab": traction ×6, knockback ×1.75, crates ×0.15, and a slide after a shove, `SurfaceDef.glide`), for every layout with ice, the lab's included.
- The shove forecast does not count the slide after a shove on ice: it says where the shove ends, and whether it slams.
