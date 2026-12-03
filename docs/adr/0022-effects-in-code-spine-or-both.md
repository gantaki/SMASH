# ADR 0022: Effects in code, in Spine, or both

Status: accepted on 1 December 2026. Amends [ADR 0011](0011-spine-effects-runtime.md), which made Spine the way an
ability's effect is made.

## Context

ADR 0011 settled how Spine effects from BoneGyre are played, and the guide that followed treated Spine as the way to
make an ability's effect. Code effects (`render/vfx/`) existed beside it, but only for the ultimates, each chosen by
its ability's kind in `Fx.ts`.

Redrawing Pyra's kit showed where each one is better:

- **Spine** is a drawn frame sequence of a fixed size: slashes, flashes, sparks, a hand-drawn shape. It is authored
  and approved in BoneGyre.
- **Code** is what a fixed drawing cannot be: volume seen from any side (a wall of fire that may stand in any
  direction, a falling rock), a shape whose size the fight decides (the wall's length, the jump's distance), motion
  that follows the sim from frame to frame.
- **Both** together, for an ability that has a drawn accent at a point and something between points. Projectiles
  already were: a code core with a Spine loop on it.

The owner also set two rules for every effect, whatever makes it: no toon shading and no ink outlines (those are for
characters and the world), and nothing that flickers or shimmers. The second came from a ray-march that started each
ray at a random offset per pixel: it hid the slices but left a grain that shimmered as the volume moved.

## Decisions

1. **Three ways, chosen per effect.** Spine, code, or both. `docs/VFX_GUIDE.md` §0 says which to pick.
2. **An ability names its code effect in content:** `vfx.code` beside its Spine ids (`AbilityVfx.code`). The id is
   in `CODE_VFX` (`render/vfx/codeEffects.ts`) with the event it is drawn on. `codeEffects.test.ts` fails on an id
   that is not there, or on an ability that cannot make that event. Content stays pure: it holds ids only.
3. **One kit of parts for code effects drawn as light**, `render/vfx/light.ts`: a ray-marched ball of fire, a ribbon
   of flame (straight or wound as a helix), a ring on the floor, cracks of fire and char, soft smoke, lava rock. A new
   code effect is built from these before it gets parts of its own.
4. **Rules for code effects:** no cel bands or ink; ray-marched volumes sample the middle of each step, never a random
   offset per pixel; nothing flickers in time or runs in bands across it; no light at all (amended below; the first
   rule was "light comes only from the kit's one lamp").
5. **The older code effects stay chosen by kind** (Meteor, Firewall, Maelstrom, Colosseum, Ramen) until they are next
   touched; then they move to `vfx.code`.

## Consequences

- Pyra's whole kit went this way first: Blink, Fire Bolt and Fireball as hybrids with their Spine flashes, Flame
  Shield and the Wisp in code alone, the Meteor and the Firewall in code chosen by kind. A code effect names the hooks it
  draws on (`cast`, `flight`, `hit`, `blink`, `nova`, `shield`, `companion`); a companion names its own in
  `CompanionVfx.code`.
- A code effect is not approved in BoneGyre. It is shown first as a live preview: a standalone page with the game's
  camera and palette. It goes into the game only once the owner has seen it.
- Code effects cost GPU time per pixel, which Spine effects do not. Keep ray-march boxes tight and steps at 24–40.

## Amendment (3 December 2026): no lights in effects

The kit's one lamp (`Kit.flash`, `Kit.glow`) and the view's flash light (`Fx.light`), both a `THREE.PointLight`, are
gone, with the lamp of the preview (`tools/vfx-preview`). On the toon floor and models (`MeshToonMaterial`'s bands) a
point light is not a soft pool but a hard-edged white disc: nearly every champion's shot and hit left one, and the
flash bleached a model white. A glow is drawn instead (a sprite, a floor shader with its dark pass). Only the arena's
steady scenery lights (braziers, lanterns, the orb: `World.ts`, `sets/Quay.ts`) remain; `tests/architecture.test.ts`
fails on a point or spot light anywhere else.
