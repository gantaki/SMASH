# ADR 0057: A champion's statuses show on its body, one in each place

Status: accepted in December 2026, on the owner's call (take A, "places", of the status previews, without the dials of
take B).

## Context

A champion under several statuses showed them as motes: sparks of one size in each status's colour, at the feet, round
the body or round the head (`render/statusMotes.ts`), plus a few drawings of their own (three octahedra over the head
for a stun, embers for a burn, a bubble for every protection). In a mix the motes ran together: three of the blue
statuses look alike, sparks are lost on a dark model or a bright floor, and the model under a stun looked as it did
without one. The tag over the health bar shows one status only (the highest rank), so the rest had to be told apart on
the model, and they could not be.

Three takes were previewed on the game's own models (toon and ink, the game's camera, mixes of up to six statuses):

- **A, places.** Every status has a place (feet, body, head) and a look there; one status shows in each place, the
  highest rank; a rim only for rank 4 (the unit can do nothing), a shell for a protection.
- **B, leader and dials.** The whole model goes to the status of the tag; every other status is an arc on a ring at
  the feet, its length the time left.
- **C, layers.** The body as a scale: every status a band, the bands of one place splitting it between them.

## Decision

1. **Take A.** A status's place is its row's `mote` (`packages/content/src/statuses.ts`); its look there is a row of
   `LOOKS` in `apps/client/src/game/render/statusLooks.ts` (pure, tested): a band of the body turned to a material
   (frost, vines, char, stone, ink, fog, drain, streams, glow, steel), a mark on the floor for some at the feet, or
   signs circling the head. One status in each place, by the tag's own order (rank, then the table's order). A rim
   round the whole model only at rank 4, the body paled, and the animation all but stopped under a stun or a sleep. A
   shell for a protection (an immunity, a guard, a parry, a shield, a bubble). Colours are always the status's own.
   A status drawn in its own way is listed in `BY_HAND`; `statusLooks.test.ts` holds every status to one or the other.
2. **The body's look is a patch in the champion's own toon materials** (`render/statusBody.ts`), on top of sudden
   death's (ADR 0053): uniforms for the rim, the paling and three bands. Every status and every mix is a change of
   uniforms on a program the model already has; the patch is the same for every champion, so it is one program for
   all of them, compiled with the models before the fight. Heights are measured in the body's own space (a band stays
   on the legs of a body lying down), the noise in the mesh's rest pose (the frost stays on the skin as it moves).
3. **The floor's mark, the shell and the signs** are one ShaderMaterial each (the kind a uniform) and sprites cut from
   one drawn sheet, made with the view, hidden, and compiled by the scene's warm-up (`warmHidden`). Applying any
   status compiles nothing (checked in the training range: the program count does not move).
4. **The dials of take B are not made.** A status that loses its place to a higher one (a slow under a root) is shown
   by the tag if it is the highest, otherwise not at all. That was the price accepted for a quiet model.
5. **Companions keep the motes** (`statusMotes.ts`): their models are too small for bands.
6. **Signs circle round the head, low, not over it**: from the game's camera what is over the head is under the
   health bar.

## Consequences

- A new status needs a row in `LOOKS` (or a place in `BY_HAND`) besides its content row; the test names it.
- A new band or floor kind is a branch in the patch's shader and a word in `statusLooks.ts`.
- The toon program of every champion carries the patch's cost: three bands of noise, skipped when no status is on.
- What a status looks like is tuned against the game's bloom: the preview's numbers were too hot in the game.
