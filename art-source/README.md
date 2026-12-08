# Art sources

Inputs for generated game assets. Not served and not part of the build (`assets/` is).

- `characters/<id>/reference.png`: the image the 3D model was generated from.
- `characters/<id>/meshy.glb`: the raw image-to-3D mesh (git-ignored with the task JSON: size and signed URLs). Turn it into the game model
  with `blender -b --factory-startup --python tools/blender/rig_import.py -- <id> art-source/characters/<id>/meshy.glb assets/characters/<id>.glb`.
- `characters/<id>/tripo/<id>_tripo.glb`: a body generated and rigged in Tripo (Mixamo preset; git-ignored). Its rig,
  carried-over clips and hand-keyed clips are built by `tripo_rig.py`, `retarget_clips.py` and `key_clips.py`: the steps
  and commands are in `docs/MODELS.md`.
- `props/<id>/reference_*.png`: references for a prop made in Tripo (image to model), with the `prompt.txt` they were
  drawn from (`/v1/images/edits`, Trill's `views/fork/front.png` as the style guide). `props/powder_barrel/`: the
  powder barrel, two marks to choose from (a flame, a burst), and the flame redrawn with its form and occlusion painted
  in (`reference_shaded_*`, `prompt_shaded.txt`: the flame as image 1, `assets/art/arena/masonry.webp` as the style).
  A flat reference gives Tripo a flat texture.
- `magic_orb.glb`: the arena orb's source mesh (git-ignored). Turn it into the game model with
  `blender -b --factory-startup --python tools/blender/prop_import.py -- art-source/magic_orb.glb assets/props/orb.glb 1 8000 512`.
