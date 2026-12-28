# Art sources

Inputs for generated game assets. Not served and not part of the build (`assets/` is).

What `.gitignore` here keeps out: raw Meshy meshes, the task JSON beside them and any other mesh, except the unpacked
build of a model (`characters/<id>/build/<id>.glb`), a Tripo body's cleaned rig (`characters/<id>/tripo/rig.glb`) and
the stripped Tripo exports (`characters/<id>/tripo/*_tripo.glb`, `props/<id>/tripo/*_tripo.glb`), which are kept
(`docs/MODELS.md` §2, §8).

- `ui/cursors/aim.svg`: the arena's cursor, written with the pictures the game loads by
  `node tools/art/cursors.ts` (the drawing is that file's code; change it there).
- `characters/<id>/reference.png`: the image the 3D model was generated from.
- `characters/<id>/meshy.glb`: the raw image-to-3D mesh (git-ignored with the task JSON: size and signed URLs). Turn it into the game model
  with `blender -b --factory-startup --python tools/blender/rig_import.py -- <id> art-source/characters/<id>/meshy.glb assets/characters/<id>.glb`.
- `characters/<id>/tripo/<id>_tripo.glb`: a body generated and rigged in Tripo (Mixamo preset; kept, stripped of the
  maps the build never reads, `docs/MODELS.md` §2). Its rig,
  carried-over clips and hand-keyed clips are built by `tripo_rig.py`, `retarget_clips.py` and `key_clips.py`: the steps
  and commands are in `docs/MODELS.md`.
- `props/solara_hammer/`: Solara's hammer: the drawing (`concept.png`), the front and side sheet it is built and painted
  from (`sheet.png`), their prompts. `tools/blender/sun_hammer.py -- <sheet.png> assets/characters/solara_hammer.glb`, then
  `pnpm models:pack solara_hammer`.
- `props/<id>/reference_*.png`: references for a prop made in Tripo (image to model), with the `prompt.txt` they were
  drawn from (`/v1/images/edits`, Trill's `views/fork/front.png` as the style guide). `props/powder_barrel/`: the
  powder barrel, two marks to choose from (a flame, a burst), and the flame redrawn with its form and occlusion painted
  in (`reference_shaded_*`, `prompt_shaded.txt`: the flame as image 1, `assets/art/arena/masonry.webp` as the style).
  A flat reference gives Tripo a flat texture.
  `tripo/powder_barrel_tripo.glb` is the export made from the shaded reference (only its colour map, 2.7 MB, kept
  in git); the game model is built from it, one metre tall, and packed:
  `blender -b --factory-startup --python tools/blender/prop_import.py -- art-source/props/powder_barrel/tripo/powder_barrel_tripo.glb assets/props/powder_barrel.glb 1 2000 512`,
  then `pnpm models:pack powder_barrel`. The game stretches it to the barrel's size and puts the fuse's flame on the
  tip of its fuse (`render/BarrelModel.ts`: `BARREL_FUSE_TIP`, `WAIST`; measure them again if the model changes).
- `magic_orb.glb`: the arena orb's source mesh (git-ignored). Turn it into the game model with
  `blender -b --factory-startup --python tools/blender/prop_import.py -- art-source/magic_orb.glb assets/props/orb.glb 1 8000 512`.
