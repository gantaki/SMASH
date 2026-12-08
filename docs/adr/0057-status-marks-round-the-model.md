# ADR 0057: A champion's statuses show round its model, one in each place

Status: accepted in December 2026, on the owner's call (take A, "places", of the status previews, without the dials of
take B; then drawn round the model only, with nothing on the model itself; then no icons: of the signs at the head,
only the stun's stars and the sleep's Zs).

## Context

A champion under several statuses showed them as motes: sparks of one size in each status's colour, at the feet, round
the body or round the head (`render/statusMotes.ts`), plus a few drawings of their own (three octahedra over the head
for a stun, embers for a burn, a bubble for every protection). In a mix the motes ran together: three of the blue
statuses look alike, and sparks are lost on a dark model or a bright floor. The tag over the health bar shows one
status only (the highest rank), so the rest had to be told apart some other way, and they could not be.

Three takes were previewed on the game's own models (toon and ink, the game's camera, mixes of up to six statuses):

- **A, places.** Every status has a place (feet, body, head) and a look there; one status shows in each place, the
  highest rank; a rim only for rank 4 (the unit can do nothing), a shell for a protection.
- **B, leader and dials.** The whole model goes to the status of the tag; every other status is an arc on a ring at
  the feet, its length the time left.
- **C, layers.** The body as a scale: every status a band, the bands of one place splitting it between them.

Take A was built first with its looks on the model: bands of the body turned to a material (frost up the legs, char on
the chest, ink down from the head) and a rim, as a patch in the champion's toon materials. Seen in the game, the owner
dropped everything drawn on the model: the statuses show over the head or on the ground, as the stun's stars and the
slow's motes always had.

Round the head every status then had a sign of its own (a barred circle for a silence, an eye for a reveal, an
hourglass for a lento...), and in the game they read as icons stuck round the head, mostly saying again what the tag
said. A row of small icons over the tag, the other statuses beside the one in the tag, was previewed on frames from
the game (three styles, up to four icons and "+N"): too noisy, dropped as well.

## Decision

1. **Take A, round the model.** A status's place is its row's `mote` (`packages/content/src/statuses.ts`); its look
   there is a row of `LOOKS` in `apps/client/src/game/render/statusLooks.ts` (pure, tested): at the feet a mark on the
   floor (frost, vines, a whirl, cracks, streaks, a ring), at the head stars for a stun and Zs for a sleep, on the
   body embers (a burn only). One status in each place, by the tag's own order
   (rank, then the table's order). A shell round the body for a protection (an immunity, a parry, a shield, a
   bubble); for a guard, four shields of light circling the chest on a level ring, face out and leaning back a little
   (`render/guardOrbit.ts`; an upright orbit was tried and squashes to a line from the game's high camera); a champion whose kit draws its own shield or guard (Flame Shield, Blubber) gets no shell for one it put
   on itself, but does for one an ally gave it. Colours are always the status's own. A status drawn in its own way is listed in `BY_HAND`;
   every other status at the head is said by the tag alone, `TAG_ONLY`. `statusLooks.test.ts` holds every status to
   exactly one of the three.
2. **Nothing is drawn on the model.** No status changes a champion's materials: no bands, no rim, no paling. The one
   thing a status does to the model is its animation: a stun or a sleep all but stops it.
3. **The floor's mark, the shell, the guard's shields and the signs** (`render/statusMarks.ts`) are one ShaderMaterial each (the kind a
   uniform) and sprites cut from one drawn sheet, made with the view, hidden, and compiled by the scene's warm-up
   (`warmHidden`). Applying any status compiles nothing.
4. **The dials of take B are not made.** A status that loses its place to a higher one (a slow under a root, a weaken
   under a silence) is shown by the tag if it is the highest, otherwise not at all.
5. **Companions keep the motes** (`statusMotes.ts`).
6. **Stars circle round the head, low, not over it; Zs rise beside it**: from the game's camera what is over the
   head is under the health bar.
7. **No icons.** No status is drawn as a symbol of itself, round the head or over the health bar: a status that has
   no motion or mark of its own (a silence, a fear, a weaken, a reveal) is the tag's or nothing.

## Consequences

- A new status needs a row in `LOOKS`, a place in `BY_HAND` or one in `TAG_ONLY` besides its content row; the test
  names it.
- A status at the head under a higher one in the tag (a weaken under a stun) is not seen at all while the higher one
  lasts. Accepted: the fight is read off the strongest status, and the HUD strikes through what a status forbids.
- A new floor kind is a branch in the floor's shader and a word in `statusLooks.ts`. A new sign at the head is not
  expected; one would be a motion (circling, rising), never a symbol.
