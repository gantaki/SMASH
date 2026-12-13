# Ferro · Orbit

Ferro is playable in SMASH. The standalone model viewer and the game share the same magnetic field shader.

## Training range

Select Ferro in Practice and open Training range. For a portable Russian build run `node tools/ferro/game.mjs Ferro-Training.html` from the repository root. The HTML embeds the assets and starts the actual client in the range with energy and cooldown limits disabled. The 1 and 2 keys restore those limits. The offline copy is for local play only.

The standard client uses the same simulation. Shoot past the target, then change the return angle by stepping aside or deploying the Core. The copper disc turns cyan on the way back. Arrow marks show the locked path of Polarity and Singularity. The heavy return pushes in the direction of travel.

- Primary throws one disc. Secondary throws a heavy disc.
- Space blinks and magnetises nearby enemies at departure.
- Q raises the plates and pushes nearby enemies away. A catch adds four shield points up to three times.
- E slows and magnetises. Shift + E opens Flux Gate, which also grounds enemies, shields allies and empowers discs.
- R deploys the Core. Press it again to recall.
- X throws a fan of five discs. Only the return deals damage.

The content lives in `packages/content/src/champions/ferro.ts`. The renderer in `apps/client/src/game/render/vfx/ferro/` reads the phase and return address from the projectile. Test cases are in `packages/sim/src/ferro.test.ts`.

## Sound

Run `python tools/ferro/sound.py` with Python 3, NumPy, SciPy, Node 22.18+ and FFmpeg with Flite, Rubber Band, LAME and ffprobe. Use `voice` or `sfx` as an optional argument to render just that set. These tools are only needed to change the supplied recordings.

## Rebuild in SMASH

The source in `art-source/characters/ferro/tripo/ferro_tripo.glb` is the supplied Tripo body processed by `tools/characters/strip_pbr.py`. The build reads its exact component order. The 4096² colour atlas includes painted lighting. SMASH shades the metal in code and does not use Tripo's normal or metallic-roughness maps.

From the repository root with Blender 4.3.2, Node 22.18+ and workspace dependencies installed, run

```sh
blender -b --factory-startup --python-exit-code 1 -P tools/blender/ferro.py -- /tmp/ferro-build
node_modules/.bin/gltfpack -i /tmp/ferro-build/arena.glb -o art-source/characters/ferro/build/ferro.glb -noq -km -kn -ac -af 0 -si 0.445 -sp -se 0.006
cp art-source/characters/ferro/build/ferro.glb assets/characters/ferro.glb
node tools/characters/pack.ts ferro
node tools/ferro/build.mjs /tmp/ferro-build/Ferro.html /tmp/ferro-build/Ferro.glb
```

The viewer defaults to the simplified, unpacked build if the last argument is absent. The second gltfpack pass compresses only the match file. The match version has 14,525 triangles, three material draws and a 1024² atlas. The authoring version has 28,677 triangles including the two temporary rings and the filaments.

## Animation

Ferro.blend holds a 42-bone armature, 15 actions at 30 fps, camera, lights and procedural emission. Select Ferro in the Action Editor. Each one-shot has a Contact pose marker. Render with F12 to see the animated 4D noise and composited glow. The game and viewer use their own real-time plasma pattern.

The glTF faces +Z, Y up, in metres. Each of the 35 original components is weighted rigidly. Only the magnetic bridges blend endpoints. The two extra rings are copies of the side discs and collapse to negligible scale outside the ultimate. The pointed shins float. The foot controls, neck and headfront let the death simulation pose the rig.

| Action | Gesture | Contact frame |
| --- | --- | --- |
| idle, walk, run | Hover, glide, forward bank with trailing shins | Loop |
| flinch | Arm spread, chest recoil, rebound | 3 |
| attack, backhand | Alternate throwing hands | 9 / 18 |
| polarity | Stack three rings and push with both hands | 21 / 37 |
| disassemble | Separate the plates and twist during blink | 10 / 23 |
| plating | Three discs turn to guard the torso | 4 / 17 |
| flux, fluxGate | Open the field, lifting the lateral rings higher and wider for the gate | 15 / 27 |
| deploy, suspend, recall | Lift the Core, hold, draw back | 8 / 18, loop, 7 / 17 |
| singularity | Open a five-ring crown and throw the fan | 17 / 39 |

Open the self-contained HTML in a WebGL 2 browser. Click the canvas to alternate hands or right-click to wind up a heavy disc. Use the match keys for abilities, H for a flinch, and the arrow keys to step frames. In a match the simulation owns the projectile flight and the deployed Core. The residual filaments meet at the vacant socket. Recall plays when it will not interrupt a shot.

## Magnetic finish

Forge carries the colour atlas. Its cyan areas light up on the visor, knees and discs. Flux is the skinned filament geometry. Lodestone is the sphere. Plain glTF keeps static emissive fallbacks. The GLSL, traveling particles and reflected light live in `apps/client/src/game/render/vfx/ferro/field.ts`, re-exported by field.js. With Three r187 call this once per fresh glTF instance.

```js
import { attachField } from './field.js';
const finish = attachField(gltf.scene);
// Each frame after animation and world positioning
mixer.update(dt);
finish.update(elapsedSeconds, 1.24);
renderer.render(scene, camera);
// On removal
finish.dispose();
```

The viewer adds an outline, an additive billboard and an instanced draw for iron filings. Pass true as the second argument to attachField if a game pass already draws an inverted hull.
