# ADR 0040: Bodies rigged in Tripo, ability clips keyed by hand

Status: accepted, December 2026 (Hystrix). Adds a second way to the pipeline of [ADR 0008](0008-animated-champion-models.md);
the steps are in `docs/MODELS.md`.

## Context

ADR 0008 builds every champion from Meshy: an image-to-3D body, Meshy's humanoid auto-rig (24 bones, no fingers) and
clips from Meshy's animation library. Two things held it back:

- **The library's moves are generic and long.** A throw is a person winding up over three seconds; nothing is staged
  for a camera looking down at 64°, and a kit's own motion (both paws shoved out together, a quill pulled from the
  crown on his back and thrown like a javelin) does not exist. `anim_import.py` can only cut a clip to its blow, turn
  it and lean it.
- **Hystrix's Meshy body read poorly**, and the remake in Tripo looked better at a face count near the roster's. Tripo's
  own AI animations were tried and were no better than the library's.

## Decisions

1. **A body may be generated and rigged in Tripo**, with Tripo's **Mixamo** skeleton preset, then cleaned up by
   `tools/blender/tripo_rig.py`: Tripo's split faces are welded, invented parts cut off (`cut`), the limb bones' weight
   kept within a capsule round each limb and the head on its own bone (`limbs`, `head`), the bones renamed to Meshy's,
   `headfront` added, the skeleton given the units of the Meshy builds. The animator, the ragdoll and the rest of the
   client take it as they take a Meshy rig.
2. **The fingers are kept.** An open palm, a spread hand and a grip are poses a hand-keyed clip needs, and Meshy's rig
   cannot make them. This exceeds `docs/PERFORMANCE.md` §4's "the humanoid skeleton as Meshy gives it": Hystrix has 64
   joints, the Meshy champions 24. Skinning cost is per vertex (four weights each), not per bone, and the joint
   matrices of 64 bones are one small upload a frame. A rig with more than the humanoid's bones and its fingers (cloth,
   hair) is still not allowed.
3. **Locomotion and the flinch are carried over** from a build that has them (`tools/blender/retarget_clips.py`: world
   rotation deltas after aligning the two rest poses, the hips' travel scaled by the hips' heights).
4. **Every ability's clip is keyed by hand** (`tools/blender/key_clips.py`): four or five poses, built on the idle in
   the character's own frame, the legs planted by a two-bone solve, and exported as clips the client fits to the
   ability's wind-up through `strike`, `hold` and `charge` (`characters.ts`). Effects that draw something in a hand
   read its place from tables measured on the clip in the game.
5. Meshy champions keep their pipeline. A champion moves to this way when its body is remade.

## Consequences

- An ability's motion is designed with the kit, not picked from a library: it can show what the description says,
  and its timing is the wind-up's.
- Keying is work for each ability (a few poses, a contact sheet, a look in the game), and the poses are code: they
  are reviewed, diffed and rebuilt from the source in a minute.
- The retarget and the keyer read unpacked builds only (ADR 0039): the unpacked build of every model is committed
  as `art-source/characters/<id>/build/<id>.glb`, with a Tripo body's cleaned `tripo/rig.glb` (amended 4 December
  2026: they were kept outside the repository at first, where a scratch folder could lose them; each is a megabyte or
  two, and the raw Tripo mesh stays out of git).
- A hand's place is measured, so an effect's paw table goes stale when a pose changes: re-measure with the pose.
- Shots fly at the view's height (1.15 m) wherever the hand lets go. An effect bridges the gap (Hystrix's tracers start
  at the paw's height) or the pose lets go lower.
