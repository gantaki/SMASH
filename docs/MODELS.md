# Champion models: body, texture, rig, clips

How a champion's 3D model is made and brought into the game, from the reference image to the packed `.glb` checked in
the browser. The budgets it must meet are `docs/PERFORMANCE.md` §4; the style of the reference is `docs/ART_STYLE.md`;
the decisions behind it are [ADR 0007](adr/0007-gltf-champion-models.md), [ADR 0008](adr/0008-animated-champion-models.md),
[ADR 0039](adr/0039-packed-models.md) and [ADR 0040](adr/0040-tripo-bodies-hand-keyed-clips.md). Companions with a
skeleton of their own (the Hound, the Owl, the Lantern Moth) are built by their own scripts (ADR 0008 §5) and are not
covered here.

All Blender scripts run headless: `blender -b --factory-startup --python tools/blender/<script>.py -- <args>`. Every
script's header says its arguments, inputs and steps; each has a per-champion config at its top.

## 0. Which way

| | Meshy (ADR 0008) | Tripo + hand-keyed clips (ADR 0040) |
|---|---|---|
| Body | image-to-3D, smart topology (18–24 k) | image-to-3D at the lowest face count that still reads (Hystrix: 23 k; Jana: 32 k, decimated to 12 k by `tris`) |
| Rig | Meshy's auto-rig, 24 bones, no fingers | Tripo's rig with the **Mixamo** preset, cleaned by `tripo_rig.py`: Meshy's bone names plus the fingers |
| Clips | Meshy's animation library, cut to the blow by `anim_import.py` | idle, walk, run and flinch carried over from a build that has them (`retarget_clips.py`), or keyed too (Chanchu); every ability's clip keyed by hand (`key_clips.py`) |
| Champions | all but Pyra, Hystrix, Jana, Senba, Trill, Chanchu, Atrax, Borza, Zari and Efua | Pyra, Hystrix, Jana, Senba, Trill, Chanchu, Atrax, Borza, Zari, Efua |

**A body without legs** (Rosmar, a walrus sitting up on his blubber) is not rigged in Tripo: its Mixamo preset puts
leg bones into the body. `tools/blender/haul_rig.py` rigs his unrigged Tripo export (its colour map painted first,
§3) on the same 24 bones by name, the leg chains laid in his side flippers, with weights set from his shells, his
colour map and capsules round the limbs instead of an auto-rig, then collapsed to about 18 k triangles; its header
says how. Every clip of such a body is keyed (no humanoid locomotion carries over): `tools/blender/haul_clips.py` keys
his idle, walk (a waddle on one side flipper at a time), run (a galumphing bound on both) and hit as functions of time,
as the Hound's are, locks a planted flipper's nail to the floor and prints both gaits measured on it. His ability clips
(the Gaff's thrust, the Harpoon's throw and the yank on its line, Tangle's flick, the Belly Slide, Blubber's swell,
the Anchor's whirl and sling, Heave-Ho's grab, hoist and hurl) set the hands by a two-bone IK from offsets off the
shoulder, and the harpoon's own orientation in the world; the harpoon rides a helper bone (`Harpoon`, a copy of
RightHand) that the throw swells to ×1.3 over the wind-up (a telegraph, with the arm drawn far back and the body
twisted away), scales to 0 from the release until the line is reeled in, and that `extract_prop.py --whole` cuts the
flying harpoon from (drawn at the swollen size, so it does not shrink as it leaves his fist). Blubber swells him by the
Hips and Spine bones' scale; every bone a clip scales is keyed in every clip, so the next clip puts it back.
`clip_review.py` judges them as any build's.

**A body of wax** (Tenebra: a mound of melted tallow that spreads into a puddle, a torso and long-fingered arms rising
out of it, a big witch's hat) is the same case, and worse: Tripo's auto-rig read her upside down and mirrored (the hips
and legs in the hat, the head chain pointing down into the mound, which rode the Head bone). Look at the bones of any
Tripo rig of a body that is not a person before using it. `tools/blender/wick_rig.py` throws its rig away and rigs the
export on the 24 bones by name: the leg chains laid in two lobes of the mound, from inside it out to the puddle's lip at
the front-left and front-right (a clip pushes a lobe ahead for a creep, or spreads both for the Melt), the rest of the
heap on Hips and Spine02 by height, the arms in capsules as thin as the arms (the shawl stays on the chest when they
rise), the belt and the candles rigid. Her fingers (a thumb and three, no pinky) are found on the mesh: the distance
over the hand from the wrist, swept down from the fingertips, each tip a piece of its own until it runs into another;
their rolls lie on the palm, so a turn about a finger's x curls it in. Beyond the 24 it adds `Hat` and `HatTip` (the
crown and its hooked tip, weighted by the distance over the cloth from the band) and four helpers on the candles' wicks
(`CandleHatL`, `CandleHatR`, `CandleShoulderL`, `CandleShoulderR`, pointing up) for the flames, which are effects, not
mesh: `render/candleFlames.ts` draws them, every flame of a model one quad of one mesh (one draw call), named by the
model's `flames` in `characters.ts`. Her wax is the plain toon material: a wax shader was tried (warm translucent
shadows, a swelling heap, drips sliding down) and left out, as it hardly showed from the game's camera for its cost. It collapses her to 14 k triangles, sparing the face, the hands, the candles and the rivets. Keyed clips must not
scale a bone unevenly where a child turns (the child shears: the hat smears); her Melt is the torso moved down into the
heap and the heap scaled evenly, the view's own squash (`Units.ts`, `MELT_FLAT`) on top. Her clips are keyed as
functions of time by `tools/blender/wick_clips.py` (as Rosmar's by `haul_clips.py`): an idle, a glide whose lobes ooze
ahead in turn (nothing is planted, so its gait in `characters.ts` is set in the script, not measured), a flinch, and a
clip for each button. The Wax Seal's and the Melt's are held for the stance and the time under the floor (`hold` on a
stance, a shield or a melt; a model whose counter has no held clip plays its attack motion), and the Melt's `rise` is played as
she comes up.

**Grakk, Gochu and Phalena's four-view rebuilds.** The selected Smart Mesh triangles are 16,355, 15,941 and
16,731 respectively; the Tripo originals were textured from the four view references at 4K with PBR. The game's toon
rendering uses only the colour maps, and retains the full geometry (except eight degenerate triangles in Phalena).
Grakk's mixamo rig carries a 1,954-triangle axe and 1,894-triangle shield on separate bones; the body and both
props share one atlas. His walk/run/idle/hit are retargeted from his previous build, with both hands gripping their
separate props, and seven ability clips are keyed in `grakk_clips.py`. Run `grakk_skin.py` on the animated unpacked GLB to remove torso weights from the distal arms, then `python tools/characters/grakk_grip.py input.glb output.glb` (NumPy/SciPy) to fit anatomical finger flexion and thumb opposition to the two grips. The shield is offset behind the hand and has a rigid 144-triangle internal grip; the original axe and shield geometry is kept. The grip repair changes finger rotation channels only, keeps all ability timings, and is checked by `blender -b -P tools/blender/grakk_grip_check.py -- output.glb` (99 sampled poses, no shield plate/hand intersections). Then apply `grakk_wrist.py grip-fixed.glb wrist-fixed.glb` to bound right-wrist flexion to 12° with zero axial twist and distribute rotation through the upper arm and forearm. Apply the checked-in `wrist-clearance.json` and `wrist-clearance-subframes.json` sequentially using `grakk_wrist_apply.py input.glb correction.json output.glb`; these are generated with the Blender clearance solvers `grakk_axe_clearance.py` and `grakk_clearance_subframes.py`. Finally use `grakk_wrist_apply_dense.py` to apply `wrist-clearance-dense.json` and `wrist-clearance-final.json` in order (sampled quarter-frame shoulder corrections, generated by `grakk_clearance_dense.py` and `grakk_clearance_final.py`). They preserve the finger pose and all gameplay timings. Verify with `grakk_wrist_check.py` on the meshopt-decoded final GLB: 573 wrist samples across eleven clips, flexion ≤12.1°, residual axial twist ≤0.03°. Extract the projectile by Axe, not the hand.
Gochu's rig is bespoke: 32 bones with independent lower arms, two pincers and jaws. His full 13-clip set is keyed
on that rig, including alternating claws and three-hit double pinch. Both top pincers now match in all three dimensions; `tools/characters/gochu_claws_equal.py` reproduces the geometry-only correction on the original PBR model, preserving UVs and triangles.
Phalena (content id `hush`) is now a legless flying moth: 21 bones including abdomen, antennae, two wings and a
pivot for the original lantern. Motion is flight instead of humanoid gait and all eleven clips are keyed on that
skeleton. There are no leg joints, and the lantern hangs while the right claw gestures. Fast travel uses forward pitch and stable suspension rather than a ground stride. Runtime wingbeat cadence responds continuously to speed and sweeps in two axes. Gochu and Phalena deliberately
do not pass through Mixamo. Their reproducible build inputs live under the corresponding `art-source/characters/<id>/tripo`:

```sh
# Gochu
p=art-source/characters/gochu/tripo
blender -b --factory-startup --python tools/blender/gochu_rig.py -- "$p/gochu_tripo.glb" /tmp/gochu-rig.glb --mirror --joints "$p/gochu_joints.json"
blender -b --factory-startup --python tools/blender/gochu_clips.py -- /tmp/gochu-rig.glb assets/characters/gochu.glb --joints "$p/gochu_joints.json"
pnpm models:pack gochu
# Phalena
p=art-source/characters/hush/tripo
blender -b --factory-startup --python tools/blender/phalena_rig.py -- "$p/hush_tripo.glb" "$p/lantern_tripo.glb" /tmp/hush-rig.glb "$p/phalena_landmarks.json"
blender -b --factory-startup --python tools/blender/phalena_clips.py -- /tmp/hush-rig.glb assets/characters/hush.glb
pnpm models:pack hush
```

**Varga and her bat.** The four-view image references, stripped source and unpacked builds are under
`art-source/characters/varga` and `art-source/characters/bat`. Varga keeps all 19,295 triangles, with a single
1024 colour atlas, 64 joints including fingers, her own two foot-contact gaits and 13 hand-keyed clips. The bat
keeps 7,080 triangles, 17 joints, single 1024 atlas, independently articulated wing roots, forewings, tips and
membrane fingers. The bite clip begins on contact for the simulation's bite event. Runtime fitting preserves the
ground pivot and the larger ridden silhouette. Both use meshopt-packed GLBs; build with:

```sh
p=art-source/characters/varga
blender -b --factory-startup --python tools/blender/tripo_rig.py -- varga "$p/tripo/varga_tripo.glb" "$p/tripo/rig.glb"
# Correct the four-view source rig before keying; the weight-only pass preserves UVs, all faces and bone transforms.
python tools/characters/varga_skin.py body "$p/tripo/rig.glb" /tmp/varga-skin.glb
cp /tmp/varga-skin.glb "$p/tripo/rig.glb"
blender -b --factory-startup --python tools/blender/key_clips.py -- varga "$p/tripo/rig.glb" "$p/build/varga.glb"
cp "$p/build/varga.glb" assets/characters/varga.glb
p=art-source/characters/bat
blender -b --factory-startup --python tools/blender/bat_rig.py -- "$p/tripo/bat_tripo.glb" /tmp/bat-build
python tools/characters/varga_skin.py bat /tmp/bat-build/bat.glb "$p/build/bat.glb"
cp "$p/build/bat.glb" assets/characters/bat.glb
pnpm models:pack varga bat
```

The body wind-up clips use release fractions from `varga_clips.py` and `characters.ts`. Possession's lunge and
exit are timed by the actual travel state rather than gait or a fixed animation length. Blood Rite's sign placement
is the body's release; damage and spheres come later from simulation events. No extra decimation is applied to
the face, fingers or coat.

**Animation readability pass.** The thirteen body clips use the same release frames and
durations, but have deliberately different silhouettes in the game camera: a low outside
scoop and unilateral snap (Blood Orb), a left-arm reaching line and low right-hand anchor
(Vein), a distinct protective palm (Pact), a larger coil and rake (Open Wound), a low
contraction and swept-back arms (Possession travel), a diagonal summons and a broad
overhead-to-low V (Blood Rite). The gait's feet and contact timing stay unchanged; the
hands now stay lower during ordinary locomotion. Recovery ends on the shared idle pose
except the state-owned lunge. No damage or healing event timing changed.

For an animation-only rebuild on the corrected body, preserve its original non-animation
buffers and graft new clip channels from a fresh Blender export (both layouts and bind
transforms must match, checked by the tool). Before the pass the corrected unpacked body
had 14 unique sampled edges over 2× and a 2.44 peak. The new packed/decoded body has 19
over 2× and a 2.44 peak; zero over 3× and no face areas above 4×. The bat's 5 clips are
unchanged (258 samples, four edges over 2×, 2.15 maximum).

```sh
p=art-source/characters/varga
blender -b --factory-startup --python tools/blender/key_clips.py -- varga "$p/tripo/rig.glb" /tmp/varga-new-clips.glb
python tools/characters/varga_animation_graft.py "$p/build/varga.glb" /tmp/varga-new-clips.glb /tmp/varga-preserved.glb
cp /tmp/varga-preserved.glb "$p/build/varga.glb"
cp "$p/build/varga.glb" assets/characters/varga.glb
pnpm models:pack varga
```
The weight-only correction reassigns the hanging sleeve fabric from the pelvis to its own arm, smooths the shoulder
transition and the trouser seam, and lets the separate skirt and sash panels follow the hips with a bounded thigh share.
On the bat the connected head/ear surfaces have no wing influences; the membrane root uses a wider blend. The source
and built GLBs have corrected weights; apply the correction once to a freshly generated rig (not again to a corrected rig).
The test below samples every action at quarter frames on the real skinned surface. On the unpacked body (1,085 samples)
edges longer than 1.5 mm that stretched beyond 2× rest length dropped from 751 to 14 (per-file unique edges incl. UV seams),
and the maximum ratio from 26.25 to 2.44. On the bat (258 samples), 92 to 4 and 3.26 to 2.15. No triangle increased its area
by more than 4× on either corrected build; small compressed edges remain at ordinary folds.

```sh
blender -b -P tools/blender/varga_skin_audit.py -- art-source/characters/varga/build/varga.glb /tmp/varga-qa
blender -b -P tools/blender/varga_skin_audit.py -- art-source/characters/bat/build/bat.glb /tmp/bat-qa
```


Use the Tripo way for a new body. Library clips are generic humanoid moves: a throw takes three seconds and nothing is
aimed at the game's camera, and Tripo's AI animations were no better. A clip keyed from four or five poses is fitted
to the ability's wind-up, reads from above, and can do what the kit says (both paws at once, a javelin throw out of
the crown on his back). The Meshy way stays for the champions built on it; its steps are in ADR 0008 and
`anim_import.py`'s header.

## 1. The reference

One full-body image in the champion's palette (`docs/ART_STYLE.md`), front view, **an A-pose or T-pose with the limbs
clear of the body and of what it carries**, nothing between the legs, the weapon held away from the thighs. An
auto-rig takes a fist against a thigh for part of the leg, and a maul's head low in front of the feet for a knee
(Krom's first model). Keep it in `art-source/characters/<id>/reference.png`.

**Four views** (front, left, back, right) for Tripo's multiview, in `art-source/characters/<id>/views/` (a set per
variant in a folder of its own when there is a question to settle, as Rosmar's legs and Jana's capes), with an
`overview.png` of the four side by side, a row per set. They are drawn after the portrait, flat cel colour on plain
grey-blue `#CDD0D8`, 1024×1536 each:

1. **Front** with `tools/characters/views_gen.py`: the portrait (flattened on white) as image 1, an existing front
   view (`latch/views/front.png`) as image 2 for the style and framing only. The prompt states the palette as strict,
   the A-pose above, and what is changed or left out for the model: a companion, flames, loose strands, a robe or gown
   down to the floor (shortened to the knee, or trousers instead), anything that hides the gap between the legs. Flat
   facets and hard creases (Senba's origami) come out as loose separate polygons, and small hard details (clasps,
   buttons) take the face budget: draw folds as solid volumes and leave small details to the texture. Look at it
   before the other three: it is what they copy.
2. **Left, back, right** with the same script: the new front as image 1, the portrait as image 2 (for the back of the
   head and costume). Left faces the left edge of the image, right the right edge; what is in a hand stays in the
   same hand in every view (say which).
3. **Align** with `tools/characters/views_align.py <in> <out>`: each view is scaled to the front's height, set on its
   ground line, centred, on its background; it writes the overview.

## 2. The body (Tripo)

1. **Image to model.** Generate from the reference; try two or three seeds. Pick the face count by eye at the game
   camera: lower until it stops reading, then one step up (Hystrix's 23 k; lower lost the snout and the paws). The
   budget is 10–15 k (`docs/PERFORMANCE.md` §4): say so in the PR when it is not met.
2. **What it added.** Image-to-3D invents what it cannot see: a tail, a back plate, a second weapon. Note it; the rig
   script cuts it (`cut`), so there is no need to fix it in Tripo.
3. **Rig in Tripo with the Mixamo skeleton preset.** Any other preset has other bone names, which `tripo_rig.py`
   does not know. Generate no animations: none is used.
4. **Export** as GLB with the rig and the texture (PBR off or on: only the colour map is kept).
5. Save it as `art-source/characters/<id>/tripo/<id>_tripo.glb`. It is kept in git (`art-source/.gitignore` lets
   `*_tripo.glb` through), stripped first of the maps the build never reads:
   `python3 tools/characters/strip_pbr.py <export.glb> art-source/characters/<id>/tripo/<id>_tripo.glb` drops the
   metallic-roughness and normal maps (most of the file: Trill's 26 MB export keeps 7 MB) and copies the mesh, the
   rig and the colour map byte for byte; an export with the colour map alone (Chanchu's) is saved as it is. A colour
   map that came as a large PNG with no alpha is saved again as a JPEG with `--jpeg` (Efua's 16 MB PNG: 4 MB). Bodies
   are often handed over in a cloud session, which has nowhere else to back them up, and rigged and keyed in another.
   A prop made on its own (Trill's Fork, unrigged) is saved beside it as `<prop>_tripo.glb`.

   **A prop with flat, measured shapes needs no generator** (Solara's hammer): have a front and a side view drawn on one
   sheet at one scale, strictly orthographic, and build the mesh in a script from the sheet's own pixels, each face
   painted by the view it looks at (`tools/blender/sun_hammer.py`). A thousand clean triangles, the ink where it was
   drawn, and nothing to decimate.

**From a cloud session, without Tripo Studio.** The cloud environment holds two keys, injected by its proxy (no
environment variable holds either; a script that wants one gets a placeholder):

- **fal.run** makes the body: `tripo3d/h3.5/image-to-3d` (or `multiview-to-3d`) and `tripo3d/p2/image-to-3d` take the
  reference by URL, with `face_limit`, `texture`, `model_seed`; `tripo3d/tripo/remesh` collapses a mesh to a face
  count. Call them through `queue.fal.run`. fal has no rig.
- **api.tripo3d.ai** (Tripo's API, `/v2/openapi/...`) rigs it with the Mixamo preset (step 3). Its balance is its own,
  not the Studio subscription's: `GET /v2/openapi/user/balance` says what is left; at zero no task runs.

Tripo's MCP server (`msapi.tripo3d.ai/mcp`) cannot be added as a claude.ai connector: its sign-in has no dynamic
client registration. Use the two APIs above.

## 3. Texture

- **The colour map only.** The toon material (`render/toon.ts`, `toonFrom`) lights it in bands; normal, roughness and
  metalness maps are dropped by the build. An emissive map is the one other map a toon material keeps (the Lantern
  Moth's glow).
- **1024 px on the longer side** (`texture` in the config), JPEG inside the `.glb`. Faces and paws must read at the
  game camera, not up close: check there before raising it.
- **Detail is painted, not modelled** (`docs/PERFORMANCE.md` §3): a seam, a buckle, a scar.
- **A flat colour map gets its shade painted in** by `tools/blender/paint_shade.py` (`-- <id> <in.glb> <out.glb>`,
  config at its top): image-to-3D can return a body in one fill (Rosmar's blubber). It bakes, on the same UVs,
  occlusion in creases and at contacts, a darker back, underside and floor line, and optionally ink lines of folds
  the mesh lacks, into the colour map only; no light, which is the toon material's. Only the image in the `.glb` is
  replaced, so it runs on Tripo's raw export or on a rigged one. `PAINT_PREVIEW=1` bakes small and fast to tune by.
- No KTX2 or WebP yet (ADR 0039 §4).

## 4. The rig: `tools/blender/tripo_rig.py`

```bash
blender -b --factory-startup --python tools/blender/tripo_rig.py -- <id> art-source/characters/<id>/tripo/<id>_tripo.glb art-source/characters/<id>/tripo/rig.glb
```

It welds Tripo's split faces, cuts what was added, reweights, renames the bones to Meshy's, adds `headfront`, scales to
the roster and puts the skeleton in the units of the Meshy builds (an armature node scaled 0.01 over bones a hundred
times larger: the client's generic wind-up glow and the ragdoll are sized for that). It stops if the model does not
face glTF +z.

The config (`CONFIG["<id>"]`):

- `height`: meters before the view's ×1.22 (BODY_SCALE), matched to the roster on screen.
- `texture`: the longer side in pixels.
- `cut`: boxes of faces to delete, relative to the hips (Hystrix's tail: behind the hips, near the middle, at hip height).
- `limbs`: an inner and an outer radius per limb segment. Tripo's auto-rig spreads the arm and leg bones far past the
  limbs; a bone keeps its weight only within these radii of its own segment, and what it loses goes to the spine.
  **Too wide**, and the arm drags what is near it: Hystrix's crown tore open when his arms rose, and his face moved with
  the shoulders. **Too narrow**, and the limb's own surface stays behind on the chest. Size each one round the limb
  plus what rides on it (a pauldron).
- `head`: an ellipsoid round the Head joint inside which everything rides the Head bone alone (the face, the jaw, the
  ears), blended to the neck over `blend`.
- A colour map that reaches Base Color through a Mix node (Tripo's base colour factor, Senba's ×0.8) is linked straight
  in and the factor dropped: every body's map is used unscaled.
- `tris` (optional): collapse the body to about this many triangles after weighting, when Tripo's lowest face count
  is still over the budget (Jana: 32 k to 12 k). The hair is where a Tripo head's faces are; collapsed evenly, the
  face's UV seams smear (the mouth's corners). `keep_face` spares the face (the head ellipsoid's front, ahead of the
  Head joint by more than `ahead`) by `factor` (1: kept whole, about 2.9 k of Jana's 12 k): look at it close up.
  `collapse_first` collapses before weighting instead: collapsing after it moves vertices weighted to one part onto
  another (Chanchu's belly onto his wrist bands, which spiked when the arms moved).

For a body whose arms lie on a large trunk (Chanchu's hands on his belly), these narrow what an arm takes; each is off
unless the config names it:

- `fingers`: the hand's capsule is one per finger, wrist to fingertip, plus the palm (`palm` radii, the forearm's by
  default), not one round the hand bone: a fist against the belly no longer takes the belly's flank. Long spread fingers
  (Zari's claws) need it too: one capsule to the middle finger's tip left the other claws to the hips, and they
  stretched into spikes down to the floor when the arms moved.
- `pass_on`: what a limb lets go goes to the neighbouring limb whose capsule holds the vertex (the hand's to the
  forearm), not to the spine.
- `free`: vertices of a colour (read off the texture, within `tol`) give up the listed limbs: the cream belly under the
  hands. Keep `tol` tight; a loose one takes a band's highlights too.
- `claim`: a vertex that was mostly on that limb takes the trunk's weight inside the limb's capsule to its own bone of
  it (the fingers' undersides, which the spine had pulled out of the hand).
- `split`: faces joining a limb's vertex to a vertex mostly on the trunk are cut, where Tripo fused the two (Chanchu's
  thumb tip to his belly: 13 faces). It leaves a few tiny holes; look close.
- `helpers`: a bone of its own under a parent, at a point, that takes everything inside an ellipsoid (`region`):
  Chanchu's `Throat` under the Head, which the client swells while his mouth is full.
- `mouth`: a mouth that opens, where Tripo sculpted only its line (Chanchu). `line` is the line as seen from the front
  (across, up from the Head joint), mirrored; `corner` where it ends. Everything in front below the line within the
  corners rides a `Jaw` bone at `hinge` (fully up to `full` metres deep, fading out by `fade`, tapering off over
  `taper` radians before the corners), and a strip of `steps` faces in the `colour` lies along the line, `off` out from
  the skin: its top row on the head, its bottom on the jaw, so it opens as the jaw drops. The two rows are `shut`
  apart, too little to see shut. Where the line is painted under the fold of the lips, measure the fold's height, not
  the paint's: the jaw otherwise leaves a sliver of the lower lip on the head. Do not cut the mouth open: Tripo builds
  a face from hundreds of loose layered shells (lips over lips, a tongue inside the head) and a cut shows them all, and
  the texture has no free room for an inside. The client turns the `Jaw` (`MODEL_JAW_OPEN` in `Units.ts`) after the
  clips and tips the head back with it (`MODEL_HEAD_TOSS`): from the game's camera, high above, a mouth that opens
  forward is only its top lip.

- `cut_pieces` (optional): whole connected pieces of the mesh by a joint, within `radius` of it across the floor and
  reaching more than `above` over it: a prop Tripo modelled in a fist as a piece of its own (Trill's fork, 600 faces).
  With `behind`, only a piece wholly behind the joint by more than that: Borza's second fox tail, down her back from
  under the cap, beside the one over her shoulder.
- `repaint` (optional): where a cut piece lay on the body, Tripo painted its colour there too (the fox tail's orange
  on the back of Borza's fur collar). On the faces inside a box round the Head joint and further than `off` from its
  vertical, the pixels of that colour (`sat`, `hue`) take the median colour of the rest of those faces at their own
  relative brightness. Look at it close up: the thresholds are read off the texture.
- `collar` (optional): a standing collar Tripo hung on the Head (two thirds of Zari's), which turned with every nod.
  Below the Head joint by more than `top` and wider than `side` across or further than `back` behind it (each faded in
  over `fade`), a vertex of the body's largest piece gives its Head weight to the bones of `to`; the chin and the front
  of the neck keep theirs, and so do earrings, pieces of their own.
- `rigid` (optional): whole connected pieces inside a box round the Hips joint ride the listed bones with the same
  weights at every vertex, so they keep their shape: the iron traps and the quiver at Borza's belt, which the thigh's
  capsule bent and swung with the leg (a share on the thigh lets them swing a little without bending), and the horn on
  her chest (on `Spine1` alone). Tripo's bone names, before the renaming (`Spine1`, `LeftUpLeg`).
- `braids` (optional): long locks that hang from the back of the head, each a piece of its own that Tripo put on the
  Head whole (Efua's eight). A piece whose top is within `top` under the Head joint, which reaches more than `below`
  under it and lies wholly within `reach` of it is a braid; its long axis, from the end nearer the head, takes a chain
  of `links` joints (`BraidL0_0`, `BraidL0_1`, ..., a child of `Head` first, sides by where the tip hangs) and a last
  joint at the tip that deforms nothing, the weights blended over half a link either side of each joint. Clips key
  them at rest; the client swings them (`render/Braids.ts`, §7).
- `copies` (optional): a copy of a piece of the body put in a hand, where Tripo left the hand empty (Efua's mask, the
  Spirit's home, copied from one at her belt). The piece nearest `near` is copied, scaled by `scale`, its face out of
  the palm and its top toward the fingers, `palm` metres off the knuckles and `along` toward the finger tips, on a
  bone of its own (`bone`, a child of `parent`) that carries it alone, so the client can hide it (`stow`).
- `props` (optional): a prop made on its own, saved beside the body (§2 step 5), put in place of a cut piece (`fit`,
  its index): turned onto the piece's long axis through the fist, scaled to its length, its foot where the piece's was,
  on a bone of its own (`bone`, a child of `parent`) that carries it alone. Its colour map goes into a strip under the
  body's (`atlas` pixels square), so the model keeps one material. A thrown thing the client hides in the hand while it
  stands on the field is named by `stow` in `characters.ts` (§7). `tris` decimates the prop first (under 2 k,
  `docs/PERFORMANCE.md`). With no piece in the fist to fit to (Borza's crossbow), `place` lays it in the rest pose by
  the knuckles instead: its own frame is +y its front and +z its top, scaled to `length`; `grip` (in its own frame, as
  exported) is the point the fist closes round, put `palm` metres off the knuckles on the palm side and `back` toward
  the wrist; its axis runs along the knuckles from the pinky to the index, tipped `tilt` degrees off square toward the
  finger tips, as a gripped haft lies across the palm, its top out of the palm (`top`: "palm") or the back of the
  hand. Only the grip has to be right: the poses turn the hand to lay the prop (`prop` in `key_clips.py`, §5.2), but
  the grip decides what the forearm has to do. Choose it by the poses the prop is held in most: with no twist bones,
  a forearm turned far from the hand's rest wrings the skin at the wrist or the elbow. Borza's crossbow held level
  ahead underhand (`tilt` 60, the top out of the palm) asked about 145 degrees of twist, and the wrist looked broken;
  overhand with the front out of the pinky side (`tilt` -60, `top` "back"), the forearm lies along the stock and
  asks under 20. The prop's bone takes its top as its z (`align_roll`), so a pose can say which side is up.

What a cape or a held prop asks of the capsules (Jana): a mantle over the shoulders goes to the chest only if the
arm's capsules are as thin as the arm, or it tears into spikes when the arms rise; a cape's panels behind the thighs
are kept inside a wide, soft thigh capsule (Jana's 0.12 to 0.45), so each follows its leg partly and a long stride
does not push the leg through a panel the hips alone would move; a hand mirror is kept on the hand by a hand capsule
as long as the mirror (which only keeps weight the hand already had: the hips are not taken).

Below the knee nothing is freed: a shin's surface stays on the shin even outside its capsule (boots are wide).

**Check the weights by posing**, not by looking at the rest pose: raise both arms to the sides and overhead, take a
long stride, throw a punch across the body. In each pose look for the face or the crown moving with a shoulder, a hip
pulled out by a thigh, and a sleeve left behind. `clip_review.py` (§6) draws a built clip from three sides; a pose made
by hand in a scratch script shows a problem before any clip exists.

## 5. Clips

### 5.1 Locomotion and the flinch: `tools/blender/retarget_clips.py`

```bash
blender -b --factory-startup --python tools/blender/retarget_clips.py -- <old build.glb> art-source/characters/<id>/tripo/rig.glb <out.glb> [--plant]
```

It moves every clip of a built model onto the new rig: each bone turns in world space as the old one turns from its
rest, after the new rest is aligned to the old one's directions (the two rigs' A-poses differ). The hips' travel is
scaled by the ratio of the hips' heights. Bones only the new rig has (fingers, `headfront`) follow their parent.

- **The source must be unpacked**: Blender's importer reads no meshopt. For an already packed donor, use `node tools/characters/unpack.mjs <packed.glb> <out.glb>`. Otherwise take it from a revision before it was packed
  (`git show <rev>:assets/characters/<id>.glb > old.glb`), or from `art-source/characters/<id>/build/<id>.glb`, where
  the unpacked build of every model made this way is committed (§6).
- A remade champion takes its own old clips. A new champion takes idle, walk, run and hit from a roster champion
  with a similar build and gait, then gets its own `gait` (§7).
- Keep only what the game plays: what the old build had for abilities is dropped in the next step (`drop`).
- **A prop held another way.** The donor's hand held its own thing its own way (Jana's mirror, flat ahead); Trill's
  Fork, put in the same hand, came out level, like a spatula. `key_clips.py`'s `carry` turns that hand in every frame
  of the carried-over clips so the prop's bone stands along a direction (upright, a little ahead). With `pose` in
  place of `dir` it holds the whole arm on that side as the named pose holds it (its arm, forearm, hand, fingers and
  `prop`), in every frame, in the frame the hips face then: Borza's crossbow stays on her shoulder through Senba's walk
  and run, whose swinging right hand had put it through her thigh, the left arm still swinging.
- **`--plant`, for a donor of another build.** Turned bone for bone, a leg of other proportions does not put its
  foot where the donor's was: Jana on Lune's walk sank 8.6 cm into the floor. With `--plant` the hips' height is
  scaled as before, then each ankle stands off its own hip joint as the donor's stands off its (scaled like the hips),
  laid on the donor's sole height (the sole's lowest point, the toe's bend included) by a two-bone leg IK, the knee
  bent the way the donor's bends, the foot pointing where the hips face (`SPLAY` turns the toes out a little), and the
  hips are lowered where a leg cannot reach. Not off the new rig's own rest: an A-pose with the feet apart (Jana's)
  plus the donor's travel straddles, and a rest that splays the toes would splay them in every pose.
  Use it whenever the soles of a clip from another champion read off the floor in `clip_review.py`; a remade champion
  taking its own clips does not need it.
- **`--abduct DEG`** turns the upper arms and forearms out by that many degrees in every frame, for a body wider than
  the donor's (Hystrix's arms swung through Chanchu's belly without it, `--abduct 18`, before he had a waddle of his
  own).
- A donor's idle is a stance of its own (Hystrix's half-turned marksman): a champion of another build keys its own
  idle and flinch on the base `rest` (every bone at the rig's rest), and a gait no donor has (a waddle) is keyed too
  (§5.2, `gait`). Chanchu takes nothing from a donor: every clip is keyed on the bare `tripo/rig.glb`.

### 5.2 Abilities: `tools/blender/key_clips.py`

```bash
blender -b --factory-startup --python tools/blender/key_clips.py -- <id> <retargeted.glb> <keyed.glb>
```

A clip is a few key poses at 24 fps. Each pose is built on a base pose (the first frame of a clip in the file,
normally `idle`, so the clip leaves and comes back to the stance the animator blends from) by turning bones **in the
character's own frame**: F ahead, U up, S its left, O out to the side of a limb. Its header lists what a pose may name:
`square` (the chest brought round from a half-turned stance), `hips`, `drop` (the feet stay planted: two-bone leg IK),
`lean` (+S bows forward), `head`, `clav`, `arm`/`forearm` directions, `hand` (fingers and palm), `spread`, `curl`, and
`L`/`R` for one side's own pose (a throwing arm), and `point` for the fingers the curl leaves straight (Zari's
forefinger on her lips). A run replaces clips of the same name, so it can be repeated on its
own output while the poses are tuned.

A walk or a run can be keyed too: a clip with `gait` instead of `keys` is made a frame at a time, each foot planted and
swept back `stride` metres over `duty` of the cycle by the leg IK, then lifted and carried forward, the pelvis rocked
over the planted foot (`roll`, `sway`), rising on it (`bob`), turned with the stride (`yaw`), the arms held in a named
pose and moved with the stride (`swing`, `flap`); the header lists the fields. The soles stay on the floor by
construction, and the game's `gait` is `stride / (duty × cycle)` × 1.22, which the measure of §7 confirms. Short legs
need long, quick strides to keep up with the champions' 6.6 m/s: Chanchu's run bounds (`duty` 0.32, both feet off
the floor between steps) to reach 5.3 m/s at its own pace.

How to key an ability's clip:

1. **Read the ability first**: its wind-up, what the kit text says the body does, and the timing checklist in
   `docs/BATTLERITE_FEEL.md`. The clip is stretched so its `strike` falls exactly when the ability goes off (§7), so
   only the ratios inside it matter: how long the gather is against the blow and the follow-through.
2. **Four or five poses**: the base, the gather (weight back, the arm drawn in), the blow (the moment the shot leaves),
   a short hold, and back to the base. A held stance (`hold`) is the base and the stance, keyed early and held. A
   `charge` clip is the gather alone, and the release its own clip from the gathered pose.
3. **Make it read from above.** The game camera looks down about 64°: what sells a move is the arms' reach along
   the aim and the chest's turn, not the knees. Exaggerate the reach; square the shoulders when both arms act
   together (Hystrix's stance stands half-turned, and an unsquared push came out lopsided).
4. **Symmetry**: limb keys apply to both sides mirrored; a one-armed move overrides the other side with `L`/`R`.
5. **The strike** is the blow's frame over the clip's length (Quill Spray: frame 8 of 19, 0.42). Put the hands where
   the shot appears to come from at that frame (§6).
6. **A weapon that rides one hand** (`prop` in the config: Krom's maul) is posed by where it points and where its
   head's face looks, and optionally by where its head is (`at`, the arm reaching for it), so a blow puts the head on
   the floor where the ability hits; `grip` puts the other hand on the haft. The log prints where the head ended up
   and how far an arm fell short of its reach. It works on a Meshy build as well: Krom's clips are keyed on his
   (no fingers, so no `hand`, `spread` or `curl`). A weapon held in the fist rather than swung (Borza's crossbow)
   takes `straight` (the forearm laid in line with the hand, the wrist never bent), `settle` (the elbow bending
   forward and the twist shared between elbow and wrist), `top` (the face is the weapon's top, never upside down) and,
   where its roll does not matter (on the shoulder, swung off it), `face: "any"`, which picks the roll that twists the
   wrist least. Measure the wrist and the elbow on the built clips, the bend and the twist of each joint, frame by
   frame: a twist of more than about 45 degrees at one joint reads as broken; and the other hand's palm on the haft
   matters as much (Borza's left hand under the fore-end, palm up, twisted 80 at the wrist and 80 at the elbow; on top
   of it, palm down, 10). Good numbers are not the whole check: Borza's wrist still reads as broken to the owner with a
   straight hand and under 20 degrees of twist (`docs/champions/borza.md`, "Open"); look at the wrist close up, with
   the skin, in the pose.
7. **Drop the old clips** the game no longer plays (`drop`): `docs/PERFORMANCE.md` §4 allows no unused clip in the
   file.

### Cast poses in the client

`castGesture.ts` selects a socket by the clip actually playing, including a mirrored strike, a held charge
and a shield lead. Keep the scene hierarchy intact. `Animator` distributes the extra lean and turn over the
spine after sampling the clip. It opens only free arms and restores every rotation before the next mixer
update. Leave spread at zero for a fixed two-hand grip. Check the pose without the overlay at contact and
with reduced motion. A short tap raises the weapon for its minimum draw while the glint still reports the
charge actually stored. A companion command during a swing leaves the swing in control.

To check a new profile, sample the same clip at rest and moving, with and without the extra pose. Compare
feet in world space, the grip span, wrist and elbow rotations, local translations and scales. Repeat an
unchanged frame to catch drift. Check the hand, weapon and shadow at game zoom before and after release.

### Taking a hit in the client

`ImpactMotion` drives the upper spine in the direction of the blow. A centred ground blast folds the
torso forward. Apply arm spread before the shared turn so the hand span survives a hit during a cast.
Keep the hips, feet, weapon sockets and gameplay position intact. LMB recovers immediately. RMB and an
ultimate can briefly hold the stationary flinch for 35 and 68 ms respectively. Running and casting keep
their clocks. Preserve the wind-up, channel and release even on a heavy hit unless the simulation
interrupts them. Check both attack directions, a simultaneous stagger, a running cast and reduced motion.

Match the upper-body flinch to the contact family in `impactMotion.ts`. A tether pulls toward the
source while a bash pushes away. Keep the snare low, the echo short and companion contacts light.
EX accents follow the same joint limits. Check the overlaps in `teamfightFixture.ts` with the
capture command in `VFX_GUIDE.md`.

## 6. Check

1. **Contact sheets** of the unpacked build: `blender -b --factory-startup --python tools/blender/clip_review.py --
   <keyed.glb> <out dir> [clip ...]`. It draws every other frame from the game's camera, the side and the front, and
   prints the soles' height (a planted foot reads about 0), the hips' height, the hands' speed (its peak is the blow)
   and the pose jump at a one-shot's ends (large values pop when the animator cross-fades).
2. **Install and pack**: copy the build to `assets/characters/<id>.glb` and run `pnpm models:pack <id>`. Commit the
   unpacked file as `art-source/characters/<id>/build/<id>.glb` (`art-source/.gitignore` lets it through, with a
   Tripo body's `tripo/rig.glb`): it is the source of every later rebuild and retarget.
3. **In the game**: `pnpm dev`, the training range, each button pressed. In Playwright, step the page's clock to see a
   wind-up frame by frame: `page.clock.install()`, then `page.clock.pauseAt(now + 4000)` with `now` the page's own
   `Date.now()`, then `page.clock.runFor(step)` between screenshots. Keep the aim point on screen or the press does
   not register. Look at idle, walk, run (no sliding feet: the stride is the `gait`), each ability's wind-up and
   blow, the flinch and the death ragdoll. Run sideways and backwards to the aim as well: the legs turn to the way and
   run the clip back to front going away from the aim (below).
4. **Measure the feet**: `node tools/characters/foot_slip.cjs <Name>` (the dev client running) prints how fast a planted
   foot slides at a run and a walk, ahead, sideways and backwards; with `--fit`, the `gait` it slides least at, which is
   the one to set. A fitting stride reads about 0.3 to 0.6 m/s. It reads the heel and toe bones, so it is no measure
   for a body that does not stand on them (Rosmar's flippers, Tenebra's wax).
5. **Measure where the hands are** for the effects. An effect that draws something in a paw (a held quill, a flare)
   reads the paw's place from a table in its module, measured on the model in the game: step the clock through the
   wind-up and read the hand bone's world position (`window.__smash.view.scene`, the bone by name) against the unit's
   position and aim, as metres ahead, to the side and up (Hystrix: `PAWS` in `vfx/quill/Spray.ts`, `PAW_PATH` in
   `vfx/quill/LongQuill.ts`). Re-measure after changing a pose.
6. **Shots fly at the view's height** (1.15 m, `Fx.ts`), wherever the hand is. If the clip lets go higher, the effect
   carries the eye from the hand down to the shot (Hystrix's tracers start at the paw's height and come down over their
   first length, `vfx/quill/Flight.ts`), or the pose lets go lower.
7. **Budgets**: triangles and bones against `docs/PERFORMANCE.md` §4, the download size in the PR. A champion
   with a new kind of ability also goes through `node tools/perf/cast_programs.cjs <Name>` (§1 there).

## 7. Wiring it up: `apps/client/src/game/render/characters.ts`

An entry under the champion's id with `anim`:

- `weapon`: the bone the generic wind-up glow sits on (`RightHand`).
- `gait`: the stride of the walk and the run in m/s of ground speed at the clip's own pace, measured on the planted
  foot (the comment over `ModelAnim` says how; `tools/blender/gait.py` prints it for a built file) and checked in the
  game with `tools/characters/foot_slip.cjs --fit` (§6), which wins when the two disagree: it measures what is drawn.
  A short-legged body has a shorter stride. The same `gait` serves the run backwards, which is the run played back to
  front; a model that has its own backward clips names them `walkBack` and `runBack` and gives their strides as
  `gait.walkBack` and `gait.runBack`. When the feet reach forward at different times in a walk and a run, set
  `gait.runPhase` to the run phase minus the walk phase, in cycles. Sample the forward separation of left and right
  feet 48 times per clip and take the phase of the first harmonic. The animator carries that step across changes
  of pace and direction, and resumes the arm swing on the current step after a moving attack.

The legs turn to the way the champion goes (`render/animator.ts`): a champion faces its aim, so running sideways the
hips are turned up to a quarter turn toward the way and the spine turned back in three parts (`Spine02`, `Spine01`,
`Spine`) so the chest stays on the aim; past a quarter turn it runs backwards. It needs the hips and those three spine
bones in a chain, as Meshy's humanoid skeleton has them; a model without them runs as it faces.

`render/TravelPose.ts` bends the spine over the animated legs on starts, turns and stops. Each movement style sets
the response to acceleration, the lean on a sideways step and the resting rhythm. Keep the hips and feet in the
clip. The bend fades during attacks and hit reactions and is disabled with reduced motion.

- `stow`: the bone of the R's thing in hand, hidden while that thing stands on the field (Trill's `Fork`). The thing
  on the field is the same model, cut from the build by `tools/characters/extract_prop.py <id> <bone> <out> --whole`
  into `assets/characters/<id>_<prop>.glb` (it reads `assets/characters/<id>.glb`, which must be the unpacked build:
  copy `art-source/characters/<id>/build/<id>.glb` over it first and put the packed one back after), listed in
  `PROP_OWNERS` and packed like any model.
- Braids need no entry: a model whose `Head` has joints named `Braid...` (`braids` in `tripo_rig.py`, §4) has them
  swung by `render/Braids.ts` after its clips, in every view (light springs in the world; presentation only).
- `abilities`: ability id → clip, or `{ clip, strike }` with `strike` the blow's share of the clip; `hold: true` keeps
  the last pose to the state's end (a stance, a roll, a dash); `charge: "<clip>"` is reached over the wind-up and held
  until the ability goes, when `clip` plays. An EX version plays its base ability's clip unless given its own. A clip is
  fitted to between 0.4 and 1.3 s (`CLIP_MIN`, `CLIP_MAX` in `Units.ts`). `leap` is a clip of its own for a leap out of
  the ability, while `clip` stays its wind-up's; `lands` says where in it the champion comes down, and the rest plays after
  the landing (Solara's Sunfall). `min` and `max` widen that for one clip, so a
  long wind-up is acted out in full (Zari's Embroidery: four stitches over 1.6 s, `max: 2.4`).

Write in a comment over the abilities which frame each strike is, so the next change to a pose keeps them in step.
Then update the "Look" section of the champion's page in `docs/champions/` (what each clip does) and the triangle count in
`docs/PERFORMANCE.md` §4 if it is off the budget.

## 8. Rebuilding

The commands from the source in order, with the intermediate builds in a scratch folder (`$S`). The rig and the
finished unpacked build are committed (`art-source/characters/<id>/tripo/rig.glb`, `.../build/<id>.glb`), and so is
the raw Tripo export, stripped (§2 step 5); a body made before that rule has its raw mesh wherever it is backed up.

```bash
blender -b --factory-startup --python tools/blender/tripo_rig.py -- <id> art-source/characters/<id>/tripo/<id>_tripo.glb art-source/characters/<id>/tripo/rig.glb
```

```bash
blender -b --factory-startup --python tools/blender/retarget_clips.py -- $S/<id>_old.glb art-source/characters/<id>/tripo/rig.glb $S/<id>_rt.glb [--plant]
```

Lune skips retargeting. The Tripo pass separates four dress panels, the skirt edge and the locks. Keep
the non-deforming tip joints for the client springs. All eleven actions start from the rest rig and are
keyed in `tools/blender/lune_clips.py`. The planted foot travels 0.78 m in 14 frames walking and 0.94 m in 5 frames running. Multiply by 24 fps and the 1.22 body scale to get 1.6313 and 5.5046 m/s. Release markers
in `characters.ts` are the contact frame divided by the last frame of each action.

```bash
blender -b --factory-startup --python tools/blender/key_clips.py -- lune art-source/characters/lune/tripo/rig.glb art-source/characters/lune/build/lune.glb
cp art-source/characters/lune/build/lune.glb assets/characters/lune.glb
pnpm models:pack lune
```

(Jana: `$S/lune_old.glb`, Lune's unpacked build, with `--plant`. Senba: Jana's committed build,
`art-source/characters/feint/build/feint.glb`, with `--plant`; her idle and flinch are keyed again on her own stance,
the legs set with `thigh`, `shin` and `level`, so a donor's stance is not carried into every clip. Trill and Zari: the same build of Jana's, with `--plant`; Zari's idle and flinch keyed again. Borza: Senba's committed build,
`art-source/characters/fold/build/fold.glb`, with `--plant`; her idle and flinch keyed again.)

```bash
blender -b --factory-startup --python tools/blender/key_clips.py -- <id> $S/<id>_rt.glb $S/<id>_keyed.glb
```

```bash
cp $S/<id>_keyed.glb art-source/characters/<id>/build/<id>.glb && cp $S/<id>_keyed.glb assets/characters/<id>.glb && pnpm models:pack <id>
```

A change to a pose only needs the last two, and can start from the committed build: `key_clips.py` replaces the
clips of the same name, so `art-source/characters/<id>/build/<id>.glb` is its input as well as its output.

## R objects: the five rigid Tripo props

Grakk's Standard, Gochu's Kimchi Jar, Atrax's Grapple Stake, Zari's Shuttle and Rosmar's Anchor now use a single rigid Tripo mesh with a painted 512 px JPEG each. The original models are generated privately using Smart Mesh / P2.0 triangular topology, then textured. The 4K exports were saved separately; the 1024 px stripped exports in `art-source/props/<id>/tripo/<id>_tripo.glb` are the repeatable game build inputs. No decimation, skin, or runtime PBR maps.

| ID | Selected Tripo asset | Triangles | Fit in original view |
|---|---|---:|---|
| standard | 2fdbe6b2-0439-4462-91aa-166daf3cfdbc | 2572 | Ground to 3.03 m; aura unchanged |
| kimchiJar | 577bf39d-eeb5-4c44-afd2-c8405d273927 | 2602 | 1.08 m width, 0.90 m height, centred about existing ball pivot; original pepper mark remains |
| stake | 199ae6a1-ab40-483e-9528-f991ed5bb493 | 2268 | Actual flat perch at 1.95 m, same model in flight and obstacle |
| shuttle | 4c01d4a7-e5d9-4265-8690-868cc0edfe12 | 2748 | Open eye centre at 1.96 m |
| anchor | 87c7a646-4d0e-45f0-adad-89e2665c9028 | 2449 | Open eye centre local Y=1.54 m before existing ×1.25 scale, crown on ground; loose chain retained |

Rebuild the five in place from the checked-in source copies:

```sh
python tools/characters/r_props.py - .
pnpm models:pack standard kimchiJar stake shuttle anchor
```

The fit script also accepts the original Tripo export directory instead of `-`. The two open eyes were selected using a projected through-hole test, then verified against the packed, decoded mesh; the Stake's five perch samples are within 1 mm of 1.95 m. All five packed assets together are about 400 KB. The R meshes preload from the owning heroes even before the companion is summoned; `GameView.warmCompanions` warms them and the planted Stake ink variant. The kit's movement, timing, collision, effects and fallback primitive models are unchanged. Test: `RProps.test.ts` decodes the actual packed assets with the production loader and exercises the companion command and placement, with images/HTTP stubbed for Node.

### Small solid ability props

Six private Smart Mesh P2.0 Tripo models (triangle topology, quick base-colour texture) are fitted to the original view contracts. The compact 1024 px source GLBs are stored in `art-source/props/<id>/tripo/<id>_tripo.glb`; game assets use 256 px (needles) or 512 px (other props) JPEG textures and meshopt. No mesh decimation.

| Model | Tripo model ID | Triangles | Fit |
| --- | --- | ---: | --- |
| hystrixQuill | 671dbb2c-8194-480e-a7a4-487960e91b32 | 528 | Unit-length along +Z, radial extent 1; pointed magenta tip repainted in UV space |
| zariNeedle | f2a431e4-0d70-4ffd-8e31-21ec61055309 | 854 | +Z point at .65 m, open eye at (0,0,-.477), local XZ ring plane |
| borzaTrap | bbdfe57e-6e72-4bfc-b659-7154d129d65a | 1600 | Floor Y=0, width/depth 1.92 trigger-radius units, height .40 |
| effigy | 0d0f09e1-c736-4d21-8350-3869061dfa63 | 1777 | Floor at Y=0, height 1.48 m, base 1.12 m |
| votive | c804f054-c083-4446-8679-e58ee8f38475 | 1683 | Floor at Y=0, dish .54 m, four measured lit-wick anchors |
| boulder | fedd6053-912c-4aca-8991-3e1c4d53341d | 1423 | Centred at rolling pivot, max diameter 1.4 m; emerald jade tint |

Rebuild with `python tools/characters/small_props.py - .` (NumPy, SciPy, Pillow), then `pnpm models:pack hystrixQuill zariNeedle borzaTrap effigy votive boulder`. The six packed assets are ~380 KB total. The needle/quill geometry is transformed once on load by `rigidPropMesh`, so instancing does not rely on the meshopt quantization node's scale. The matched champion roster preloads each prop and warms the actual model variants; the previous shapes remain as fallbacks. Both needle systems instance the meshes, keep trails, threading, and ability timing. The trap still uses the original reveal, arm and opacity behavior; the Votives' original candle flame and glyph effects attach to the fitted wick tops. The Effigy tether and Boulder rolling/squash behavior are unchanged.
