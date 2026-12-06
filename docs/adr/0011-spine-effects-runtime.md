# ADR 0011: Spine effects through spine-core and our own batcher

Status: accepted

## Context

Effects authored in BoneGyre are exported as Spine 4.2 skeletons. ADR 0001 planned to play them through the official
`spine-threejs` runtime. Until now the client had a hand-written player (`SpineBillboard.ts`) that read the JSON
itself: region attachments only, the first animation only, an atlas without trimmed or rotated regions, always a
camera-facing billboard. Grakk's new effects are five animations in one skeleton, and a swing has to lie on the floor,
turned to the aim.

Options:

1. **Keep the hand-written player and extend it.** No dependency, but every Spine feature (meshes, sequences, binary
   skeletons, atlas trimming) is ours to reimplement and to keep right.
2. **`@esotericsoftware/spine-threejs`.** The whole official stack. Version 4.2 declares `three >=0.162 <0.185` as a
   peer; the client is on 0.187. Its `SkeletonMesh` is one object and one or more draw calls per playing instance, and
   it draws in the object's own plane: the billboard and floor placements and the shared batch would still be ours.
3. **`@esotericsoftware/spine-core` + our own Three.js batcher.** The official runtime does what is hard and what
   changes with the format (reading `.skel` and `.atlas`, timelines, world transforms, attachment vertices); a small
   file of ours turns posed attachments into triangles.
4. **A PixiJS runtime** (BoneGyre can export for one). A second renderer beside Three.js: either a canvas over the
   scene or a shared WebGL context with manual state resets, and no way to lay an effect on the arena floor in
   perspective.

## Decisions

1. **Option 3.** `spine-core` (4.2.x, the version family of the exports) is the only Spine dependency. It has no
   dependency on Three.js, so a Three.js upgrade cannot be blocked by it.
2. **`render/SpineFx.ts` is the only code that knows about Spine.** `parseSpine` reads a binary skeleton against its
   atlas (no textures needed, so it runs in tests). Each skeleton file is a sheet: one texture, one mesh, one draw
   call for all its playing instances. Region and mesh attachments are drawn; normal and additive slots keep their
   draw order in that one mesh by writing premultiplied colour with alpha 0 for additive slots.
3. **Effects are data.** `render/vfx/spineManifest.ts` maps an id to file, animation, placement (`floor` or
   `billboard`), height, offset and empowered scale. Abilities name ids in `vfx: { fire, hit }` (content stays pure:
   ids only; a channel also has `loop`, `tick` and `end`, a companion `attack` and `command`). An id that is missing or
   not loaded yet is not played and the caller falls back to particles.
4. **One-shots are played, loops are held.** `SpineFx.play` starts an effect that ends by itself. A manifest entry
   with `loop: true` is driven by `SpineFx.hold`, called every frame by whatever it belongs to (a channel, through
   `Fx.onChannel`): it follows the position given and is dropped on the first update it was not held for, so there is
   no handle to leak and a rewind (kill cam) or a round reset cannot leave one behind. A projectile's trail is held
   the same way (`Fx.onProjectile`), turned along its flight and scaled to its core; the core itself is a 3D mesh
   with a shader (`render/vfx/projectileCore.ts`), because it is the part that needs depth.
5. **Authoring contract** (VFX_GUIDE.md §0): 175 px = 1 m, the blow toward +X, something visible on frame 0, one
   atlas page per file. `SpineFx.test.ts` checks the shipped files against it.

## Consequences

- The Spine Runtimes License applies to `spine-core`: everyone who works on the client needs a Spine licence. The
  project owner has one.
- Features we do not draw yet: clipping attachments, two-colour tint, multiply and screen blend modes, more than one
  atlas page. A test fails if an export uses another blend mode; the others fail loudly at load (pages) or are simply
  not drawn (clipping).
- The prototype (`prototype/`) still loads `assets/vfx/ink_blade_hit/` with its own code; the game no longer does.
