# ADR 0053: Sudden death is drawn inside the toon materials, and its void takes things out of the fight

Status: accepted in December 2026, on the owner's call (the "abyss, cosmos" take of the previews, with the void's
damage and what it takes out of the fight decided with it).
Numbered 0037 when written, beside another ADR 0037; renumbered in the docs audit of December 2026.

## Context

Sudden death was a red line on the floor, a pulsing red cylinder and a red disc outside, rebuilt as a new mesh about
seven times a second as the zone closed (a compile-free but allocating change of geometry in the middle of a fight).
It said where the edge was and nothing about being outside it. The owner wanted the world past the edge to read as a
limbo (drained, dark, a slow mist), a second, wider circle past which the arena is gone (a void, space), things beyond
it gone from the fight, the zone closing until nowhere is safe, and a screen vignette while one stands outside.

Three ways to draw "the world past the edge loses its colour" were weighed:

- **A pass over the finished frame** (a post effect reading depth to find the floor point of each pixel): one more
  full-screen pass every frame, depth reads, and it would drain the team rings, health bars and telegraphs too, which
  must keep their colour.
- **Extra meshes** over the world (a dark dome, a per-object overlay): overdraw, sorting trouble, and nothing could be
  eaten away.
- **A patch in the materials the world is drawn with.** Everything that should change (the floor, the walls, crates,
  pillars, the stands, the champions and companions) is drawn with the toon material (`render/toon.ts`) and its
  outline; nothing that must stay readable is (rings, bars, telegraphs, effects are basic, Spine or effect shaders).

## Decision

1. **The mark is a patch in every toon material and outline** (`render/zone.ts`): a world position from the vertex
   shader, and in the fragment shader the limbo (drain to a tinted monochrome, darker further out, a mist pinned to the
   ground) and the void. One block of uniforms shared by all of them, set once a frame by `Hazards`; strength 0 until
   sudden death.
2. **A material has a role to the void**: a *thing* (the default) is eaten by a ragged burning lip and cut out
   (`discard`); the *ground* (the floor) is not cut, the void's floor lies over it; a *body* (a champion's or a
   companion's model) darkens to a silhouette with a rim of light, and is cut only as it melts (a champion dead in the
   void).
3. **Cutting is compiled only into a variant** of each program (`ZONE_VOID`). A program that can discard loses the
   GPU's early depth rejection (and, on tile-based GPUs, hidden surface removal) for everything it draws, so the
   fight before sudden death must not carry it. Sudden death switches every patched material to its variant at once
   (`setVoid`: a version bump, three.js finds the program by its key). Those variants are compiled before the fight,
   with the rest of the warm-up (`GameView.prepare`, `compileWithVoid`, the effects' kit), so the switch compiles
   nothing (checked: 0 programs compiled through a whole sudden death and a death in the void, and through every cast
   of Krom's stone kit with it on).
4. **The floor is one ring** (`render/ZoneFloor.ts`) built once, its radii moved by the vertex shader: the edge's line
   and the mist past it, and past the void, space seen through the floor (the view ray carried under it to fixed
   depths). Premultiplied blending; opaque past the void, so the chasm and the arena's ground are covered. Drawn over
   the floor's marks and under the telegraphs.
5. **What is not toon is hidden by distance**: a lantern's glow, a brazier's coals, a sprite (`World.setVoid`, found
   once when the void first comes), and a fire past the void goes out. A mesh is hidden whole, so this is only for
   what stands in one place. Scenery with a shader of its own that is one mesh round the arena (the distant props,
   the Quay's pennants) takes the same patch through `zoneScenery`: its shaders call `zoneAt(position)` and
   `zoneMark(colour)`. `Scenery.test.ts` fails on scenery above the floor that the void would leave standing.
6. **In the sim, the void takes things out of the fight.** The zone shrinks to 0; the void follows it `gap` (6 m)
   further out and stops with it; past it a champion takes `void.damage` (25) a tick in place of the zone's (5). An
   obstacle the void has passed all of is put out (`alive` false, without breaking: no debris, no fuse; a raised wall
   is removed), so nothing invisible blocks; a shard is gone as soon as the void touches it. A new round (or the
   range's switch) brings them back. The arena's own wall stays: it is the edge of the map. The void's drawn edge lies
   inside its circle (its jag reaches out to the circle and no further), so what stands on the drawn void is in it.

## Consequences

- A new toon material gets the mark for free; a material made some other way does not (and a clone of a toon material
  loses three.js's `onBeforeCompile`: `toonCopy` puts the patch back on a champion's cloned model). Found doing this:
  those cloned champion materials never had the flat ambient either; they keep the look they have.
- Every toon program exists twice (with and without the cut): more programs compiled at the loading screen, none in
  the fight.
- Cost while sudden death is on, measured in headless Chromium (software rendering, so only relative: about +15 % of a
  frame for the floor's ring, +15 to 20 % for the patch, at 1100×700). The ring skips the mist where space covers all
  and space inside the void's edge; the patch returns at once inside the zone.
- An effect that is not toon (a Spine flash, a code effect's light) is never drained or eaten: that is the point, a
  danger stays readable, even out in the void.
