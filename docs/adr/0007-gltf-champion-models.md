# ADR 0007: glTF champion models from image-to-3D, rigged by a Blender script, in an inked cel look

Status: accepted

## Context

Champions are drawn from Three.js primitives (`apps/client/src/game/render/Units.ts`). GAME_DESIGN.md §6 "Roadmap" plans glTF
characters for M3 (shared skeleton, animation state machine). The placeholders read as a prototype next to the
painted portraits, and we want to move to real models one champion at a time without waiting for the whole M3
pipeline. A model built from primitives in a Blender script (tried first for Gochu) hits the same ceiling; sculpted
quality needs either an artist or image-to-3D generation.

## Decisions

1. **glTF 2.0 (`.glb`) in `assets/characters/<championId>.glb`**, served at `/characters/<id>.glb`, loaded with
   Three's `GLTFLoader` (`render/characters.ts`). The list of champions that have one is in `characters.ts`.
2. **Load the current roster first.** Each scene requests its champions immediately and replaces each living
   placeholder as soon as its model is ready. Their companions and weapon props load next, followed by the rest of the catalog
   one at a time. A new scene takes priority and shares requests already in flight. Unlisted or failed models
   keep their primitive forms. A later match retries a failed model if it needs it.
3. **The pivot contract.** The model keeps the placeholders' body space (Y up, facing +Z, meters, scaled ×1.22 by the
   view). Named pivots, nodes or bones, carry the existing code animation: `arm` (swing), `shield` (off-hand),
   `leg_L` / `leg_R` (stride), and `focus` inside `arm` for the wind-up glow. A rigid-part model's top-level nodes are
   body parts the ragdoll takes apart; a skinned model is not split (an animated one goes limp on its skeleton, ADR 0008). Materials are cloned per
   champion (hit flash, veil).
4. **Source meshes come from image-to-3D (Meshy).** A full-body front reference in the champion's art style
   (generated, A-pose, limbs apart, plain background) goes through Meshy image-to-3D with smart topology (about 18k
   triangles), a base-colour-only texture and **symmetry off** (its default evens out asymmetric designs, such as one
   big claw). Sources live in `art-source/characters/<id>/` (outside `assets/`, so they are never served); the raw
   meshes and task files are git-ignored (size, signed URLs), and the reference image is committed.
5. **`tools/blender/rig_import.py` turns a source mesh into the game model** (`blender -b --factory-startup --python
   tools/blender/rig_import.py -- <id> <input> <output.glb>`): join, face +Z, normalise the height, decimate, shrink
   the texture, bake a stance, scale to the roster's size, and skin to a small armature whose bones are the pivots.
   Weights come from per-champion regions in game space measured on ortho views (a generated mesh is one fused
   shell). Bones point straight up with no roll, so they have no rest rotation and the code animation can set their
   rotations outright; the stance is therefore baked into the vertices, not into the bones. The `.glb` is committed,
   so the build does not need Blender.
6. **Characters are drawn in an inked cel look** (`render/toon.ts`), placeholders and models alike: `MeshToonMaterial`
   with three hard light bands, a flat ambient tone instead of the hemisphere gradient, and a warm dark outline drawn
   as an inverted hull. The outline has a fixed world thickness capped at a few pixels close up, so thin limbs are
   not swallowed by it at the game camera's distance. The hull sits a few line widths behind the model in depth, so
   it shows past the silhouette but not through small reliefs of the surface (a face seen close up). A loaded model's PBR materials are converted on load, so a
   model only brings colours and a texture; the look stays one for the whole roster. The arena keeps its standard
   materials.

## Consequences

- One champion at a time can move to a real model; the others keep working.
- No skinned animation clips yet: bones pivot as the placeholders' parts did, and there are no elbows or knees. The
  M3 skeleton and clips extend decision 5, not the loading and fallback.
- Changing a model means a new reference or Meshy run, then re-running the rig script; hand edits in Blender are lost
  on the next run unless they are moved into the script's config.
- Back up `art-source/` meshes outside git: without them a model can only be re-rigged from the committed `.glb`.
