# Ferro · Orbit

Ferro is playable in SMASH. The standalone model viewer and the game share the same magnetic field shader.

## Training range

Select Ferro in Practice and open Training range. For a portable Russian build run `node tools/ferro/game.mjs Ferro-Training.html` from the repository root. The HTML embeds the assets and starts the actual client in the range with energy and cooldown limits disabled. The 1 and 2 keys restore those limits. The offline copy is for local play only.

The standard client uses the same simulation. Shoot past the target, then change the return angle by stepping aside or deploying the Core. The copper disc turns cyan on the way back. Arrow marks show the locked path of Polarity and Singularity. The heavy return pushes in the direction of travel.

- Primary throws one disc. Secondary throws a heavy disc.
- Space blinks. Shift + Space leaves an address for discs already in flight.
- Q raises the plates. A catch adds six shield points up to twice during the shield.
- E grounds and slows on first contact with each field.
- R deploys the Core. Press it again to recall.
- X throws a fan of five discs. Only the return deals damage.

The content lives in `packages/content/src/champions/ferro.ts`. The renderer in `apps/client/src/game/render/vfx/ferro/` reads the phase and return address from the projectile. Test cases are in `packages/sim/src/ferro.test.ts`.

## Sound

Run `python tools/ferro/sound.py` with Python 3, NumPy, SciPy, Node 22.18+ and FFmpeg with Flite, Rubber Band, LAME and ffprobe. Use `voice` or `sfx` as an optional argument to render just that set. These tools are only needed to change the supplied recordings.

## Rebuild in SMASH

From the repository root with Blender 4.3, Node 22.18+ and the workspace dependencies installed, run

```sh
blender -b --factory-startup --python-exit-code 1 --python tools/blender/ferro.py -- /tmp/ferro-build
cp /tmp/ferro-build/ferro.glb art-source/characters/ferro/build/ferro.glb
cp /tmp/ferro-build/ferro.glb assets/characters/ferro.glb
node tools/characters/pack.ts ferro
node tools/ferro/build.mjs /tmp/ferro-build/Ferro.html
```

Open Ferro.html in a WebGL 2 browser. The document embeds Three.js and the plain GLB. It needs no web server. The packed model in assets/characters requires MeshoptDecoder. Use the plain file for import into authoring tools.

## Animation

Ferro.blend contains the generated model, camera, lights, 30 fps actions and a frame-driven material. Select the armature Ferro in the Action Editor to switch actions. The timeline opens on idle. Use F12 to see the native Cycles material and composited glow. The Blender version uses 4D noise, while the viewer uses an independent real-time shader. Their plasma patterns differ.

The glTF faces +Z, Y up, in metres. Each hard shell has one weight per vertex. Filaments interpolate between endpoint bones. The armature has 23 named body bones used by SMASH, plus Core, Disc0 through Disc2, LeftRib, RightRib, LeftGrip and RightGrip. Some foot bones are controls without geometry. The pointed shins never plant. The shoulder silhouette is intentionally separate from the arms.

| Action | Use |
| --- | --- |
| idle, walk, run | In-place loop with lift and trailing leg segments |
| flinch | Recoil |
| attack | Single disc, release near 56% |
| polarity | Three discs stack at about 56% |
| disassemble | Separation, twist and reassembly during the dash |
| plating | Cross-body guard |
| flux | Arms spread to project a field |
| deploy | Draw out the core and return it. To chain to suspend, leave near 55% and resume at 65% for recall |
| suspend | Loop with the core above the open palm |
| singularity | Spread the halo, then converge near 70% |

The model viewer animates the Core and three halo discs locally. In the game, the simulation drives the deployed Core and all projectiles. The view hides the chest orb during deployment.

## Magnetic finish

The four material names are part of the asset interface. Forge carries vertex colors. Ion is for hot inlays. Flux is weighted geometry. Lodestone is the ball. Plain glTF stores emissive fallbacks. The GLSL, particle motion, animated glints and local light spill live in field.js. Use it with Three r187 on a fresh glTF scene before any material replacement. The caller supplies elapsed seconds and intensity.

```js
import { attachField } from './field.js';
const finish = attachField(gltf.scene);
// Each frame after animation and world positioning
mixer.update(dt);
finish.update(elapsedSeconds, 1.24);
renderer.render(scene, camera);
// Once, when removing the character
finish.dispose();
```

The preview uses an extra outline, one additive billboard and one instanced draw for iron filings. Exclude this outline if a game pass already draws an inverted hull. The single-character viewer was tested independently from match rendering.
