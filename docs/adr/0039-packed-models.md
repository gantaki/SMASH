# ADR 0039: Models shipped packed with meshopt

Status: accepted, December 2026. Adds a step to the pipeline of [ADR 0007](0007-gltf-champion-models.md) and
[ADR 0008](0008-animated-champion-models.md).

## Context

`docs/PERFORMANCE.md` §4 asked for compressed geometry, but every model was shipped as Blender exported it: float
positions, normals and UVs, float animation keys. Of a champion's 1.3–2.4 MB, the texture was 0.2–0.9 MB and the rest
geometry and clips. A match downloads its six champions, their companions and props before the fight, and the rest of
the catalog behind it.

## Decisions

1. **Every model in `assets/characters/` and `assets/props/` is packed by gltfpack** (`pnpm models:pack`,
   `tools/characters/pack.ts`, the `gltfpack` npm package pinned in the root): quantized vertices
   (`KHR_mesh_quantization`) and animation, both meshopt-compressed (`EXT_meshopt_compression`). The client's loader
   decodes it with three's `MeshoptDecoder` (`render/gltf.ts`), WebAssembly inlined in its module: no file to serve, no
   worker. `tests/assets.test.ts` fails on a model left unpacked.
2. **The options keep what the client relies on**: named nodes and materials (`-kn -km`), constant tracks (`-ac`: a
   one-shot that holds a bone at rest still drives it over the locomotion under it; Clementine's helper bones hide her
   guns by scale), and the clips' own keys (`-af 0`, no resampling).
3. **Packing is the last step.** Blender builds the model (`anim_import.py`, the rig scripts, `prop_import.py`),
   `extract_prop.py` cuts a thrown weapon from that build, then the model is packed in place. The Blender importer and
   `extract_prop.py` read only unpacked files (`extract_prop.py` refuses a packed one); `clip_review.py` is run on the
   build before packing. A packed model can be packed again (`--force`) without its error growing.
4. **Textures stay JPEG for now.** The npm build of gltfpack has no KTX2 or WebP encoder (the native build from the
   meshoptimizer releases has both). KTX2 (Basis) would cut GPU memory about fourfold, not the download; it is a
   decision of its own, with the transcoder to serve and a look at the faces at the game camera.

## Consequences

- The thirteen models went from 16.4 MB to 6.6 MB (geometry and clips about 2.5–3× smaller; the texture is what is
  left of most files).
- **Phalena's and Clementine's atlases came down from 2048 px to 1024**, the size §3 of `docs/PERFORMANCE.md` sets for a
  champion (`texture` in `anim_import.py`; the shipped files were scaled in place, JPEG quality 85). In the training
  range at the game camera, Clementine with either atlas on the same frame differs in about 1% of the pixels around her,
  her face about 10 px tall: 0.8 MB less to download each, and 16 MB less GPU memory each.
- Measured against the unpacked builds, posed through every clip at 24 fps, a packed model's vertices are at most
  6 mm off on a 2.3 m model, 0.3–0.7 mm on average: below a pixel at the game camera.
- Mesh and accessor layout changes (vertices are reordered and quantized): code that reads a model's vertex
  attributes must go through three's accessors (`getX`, `getVertexPosition`), which apply the normalization.
