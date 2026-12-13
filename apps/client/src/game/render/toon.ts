// Inked cel look for characters and the arena (docs/ART_STYLE.md): banded toon lighting plus a dark brush outline
// drawn as an inverted hull. The outline is a fixed world thickness, capped at a pixel width close up: from the game
// camera a thin limb stays readable instead of drowning in a fixed-pixel line.

import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { isShared, share, shareTexture } from "./gfx.ts";
import { setZoneRole, zonePatch, type ZoneRole } from "./zone.ts";

/** Light bands: core shadow, half tone, lit. Hard steps read as cel shading; the floor keeps shadows coloured. */
const BANDS = [0.32, 0.64, 1];
/** Most an outline gets, in CSS pixels at a 1080-pixel-high viewport (close up); it scales with the viewport height. */
const INK_WIDTH = 3.2;
/** Outline thickness in meters; at the game camera's distance this is about a pixel. */
const INK_WORLD = 0.012;
/**
 * How far the outline hull sits behind the model, in line widths. The hull only needs to lose to the model's own
 * surface; anything this much nearer than the hull hides it, so small reliefs (nose, lips, eye sockets) draw no line.
 */
const INK_DEPTH = 4;
/** A warm dark brown rather than black: at a distance the line blends with the colours instead of reading as a blot. */
const INK_COLOR = 0x2e1519;
/**
 * The arena's line weight against a champion's. Its blocks are big and plain and seen from far, so at the champions'
 * weight their outline all but vanishes; a little heavier, it still reads as less detail than a champion (ART_STYLE §8).
 */
export const ENV_INK = 1.4;

let gradient: THREE.DataTexture | null = null;
function gradientMap(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array(BANDS.map((b) => Math.round(b * 255)));
  gradient = shareTexture(new THREE.DataTexture(data, BANDS.length, 1, THREE.RedFormat));
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

/**
 * Flat ambient for toon surfaces. The scene's hemisphere light would shade them in a smooth top-to-bottom gradient
 * and wash out the bands; a cel drawing has one ambient tone, so toon materials take the hemisphere's colour at
 * this height (0 = ground colour, 1 = sky colour) everywhere instead.
 */
const AMBIENT_MIX = 0.62;
const ambient = { value: new THREE.Color(0, 0, 0) };

/** Takes the flat ambient tone from the scene's hemisphere light (GameView calls it once). */
export function setInkAmbient(hemi: THREE.HemisphereLight): void {
  ambient.value.copy(hemi.groundColor).lerp(hemi.color, AMBIENT_MIX).multiplyScalar(hemi.intensity);
}

/**
 * How the stage is toned down under the champions (ART_STYLE §8, "Quiet palette"): x keeps that share of its colour
 * (1 as drawn, 0 grey), y keeps that share of its light. One for every stage material, set from the arena's look
 * (`setStageTone`); what is not the stage (a champion, an effect, the training stake) keeps `AS_DRAWN`.
 */
const stageTone = { value: new THREE.Vector2(1, 1) };
// Cosmetic time shared by the garden floor and the ivy cards. Static for reduced motion.
const wind = { value: 0 };
export function setWind(time: number): void {
  wind.value = time;
}

const AS_DRAWN = { value: new THREE.Vector2(1, 1) };

/** Tones the stage down as the arena's look says (GameView calls it with the look). */
export function setStageTone(tone: { saturation: number; value: number }): void {
  stageTone.value.set(tone.saturation, tone.value);
}

// These are vertex-only movements. Each keeps a separate program key, including the void variant.
const MOTION = {
  // After welding, world coordinates keep the gust in phase across adjacent cards.
  ivy: `
    vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
    transformed.x += (1.0 - uv.y) * 0.065 * sin(1.5 * uWind + dot(world.xz, vec2(0.6, 0.37)));`,
  // The tiled garden floor interpolates shade per vertex, outside the dais.
  clouds: `
    float patchShade = sin(position.x * 0.37 + uWind * 0.25) + sin(position.z * 0.52 - uWind * 0.15);
    vColor.rgb *= 1.0 - 0.095 * smoothstep(0.25, 1.7, patchShade) * smoothstep(6.0, 12.0, length(position.xz));`,
  // Most leaves rest by their hedge. A few fall at a time and shrink before looping.
  leaves: `
    float phase = float(gl_InstanceID) * 0.618;
    float age = fract(phase + uWind * 0.085);
    float air = max(0.0, 1.0 - age * 3.0);
    transformed *= smoothstep(0.0, 0.035, age) * (1.0 - smoothstep(0.87, 1.0, age));
    transformed.x *= 1.0 - air * 0.85 * sin(age * 52.0 + phase);
    transformed.xz += air * vec2(sin(age * 15.0 + phase) * 0.6, cos(age * 13.0) * 0.38);
    transformed.y += air * 3.4;`,
};

/**
 * A toon surface: flat ambient, and sudden death's mark (zone.ts). `role` is what it is to the void: a thing is eaten
 * (the default), the ground is covered by the void's floor, a body darkens. `stage`: part of the arena, toned down
 * with it (`setStageTone`); false for what is read against the arena, which keeps its colour. Either way it is the
 * same program: only the uniform it reads differs.
 */
export function toon(color: THREE.ColorRepresentation, map: THREE.Texture | null = null, role: ZoneRole = "thing", stage = true, motion?: keyof typeof MOTION): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color, map, gradientMap: gradientMap() });
  const tone = stage ? stageTone : AS_DRAWN;
  zonePatch(m, motion ? "toon-" + motion : "toon-flat-ambient", true, (shader) => {
    if (motion) {
      shader.uniforms.uWind = wind;
      const begin = "#include <begin_vertex>";
      shader.vertexShader = "uniform float uWind;\n" + shader.vertexShader.replace(begin, begin + MOTION[motion]);
    }
    shader.uniforms.inkAmbient = ambient;
    shader.uniforms.inkStage = tone;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform vec3 inkAmbient;\nuniform vec2 inkStage;\nvoid main() {")
      .replace(
        "#include <lights_fragment_end>",
        "#include <lights_fragment_end>\n\treflectedLight.indirectDiffuse = inkAmbient * BRDF_Lambert( diffuseColor.rgb );",
      )
      .replace(
        "#include <opaque_fragment>",
        "outgoingLight = mix( vec3( dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) ) ), outgoingLight, inkStage.x ) * inkStage.y;\n#include <opaque_fragment>",
      );
  });
  if (role !== "thing") setZoneRole(m, role);
  return m;
}

/**
 * A glowing material's emissive map, kept while a hit flash has taken it off. Not in `userData`: a clone copies
 * `userData` through JSON, which turns a texture into a plain object (and reads its picture back from the GPU); put
 * back as the emissive map, that object threw in the renderer every frame, and nothing after the model was drawn.
 */
const glows = new WeakMap<THREE.Material, THREE.Texture>();
export const glowMap = (m: THREE.Material): THREE.Texture | undefined => glows.get(m);

/**
 * A copy of a toon material (a champion's model is cloned for each view, characters.ts). A clone does not carry the
 * original's `onBeforeCompile`, so the copy has sudden death's mark put back on (and only that: such a copy has never
 * had the flat ambient, and the champions are drawn as they look with the hemisphere's).
 */
export function toonCopy(m: THREE.Material): THREE.Material {
  const c = m.clone();
  const glow = glows.get(m);
  if (glow) glows.set(c, glow);
  return c instanceof THREE.MeshToonMaterial ? zonePatch(c, "toon-hemi", true) : c;
}

let paint: THREE.MeshToonMaterial | null = null;
/**
 * The one toon material for everything that is a plain colour and no more: it takes the colour from the vertices, so
 * parts of any number of colours weld into a single mesh (kit/StaticSet.ts). Shared by every arena; never disposed.
 */
export function paintToon(): THREE.MeshToonMaterial {
  if (!paint) {
    paint = toon(0xffffff);
    paint.vertexColors = true;
    paint.userData.keep = true;
  }
  return paint;
}

/** A toon copy of a loaded model's material (glTF materials arrive as standard PBR). */
export function toonFrom(m: THREE.Material): THREE.MeshToonMaterial {
  const s = m as THREE.MeshStandardMaterial;
  const t = toon(s.color ?? 0xffffff, s.map ?? null, "thing", false);
  t.name = m.name;
  // A glowing part (the Lantern Moth's abdomen and eye-spots) comes as an emissive map: it stays lit in the bands'
  // shadow. Kept aside too (`glowMap`), so a hit flash can take it off and put it back (Units.ts).
  if (s.emissiveMap) {
    t.emissiveMap = s.emissiveMap;
    t.emissive.copy(s.emissive);
    glows.set(t, s.emissiveMap);
  }
  return t;
}

/** Viewport size in device pixels, shared by every outline. GameView updates it on resize. */
const resolution = { value: new THREE.Vector2(1920, 1080) };
const width = { value: INK_WIDTH };
const world = { value: INK_WORLD };

export function setInkViewport(w: number, h: number, pixelRatio: number): void {
  resolution.value.set(w * pixelRatio, h * pixelRatio);
  width.value = INK_WIDTH * pixelRatio * (h / 1080);
}

/**
 * One outline material per model: the veil fades it with the rest of the model. `weight` scales the line (the arena
 * has its own, `ENV_INK`).
 */
export function inkMaterial(weight = 1): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: INK_COLOR, side: THREE.BackSide });
  const inkWeight = { value: weight };
  zonePatch(m, "ink", false, (shader) => {
    shader.uniforms.inkResolution = resolution;
    shader.uniforms.inkWidth = width;
    shader.uniforms.inkWorld = world;
    shader.uniforms.inkWeight = inkWeight;
    shader.vertexShader = shader.vertexShader
      .replace(
        "void main() {",
        "uniform vec2 inkResolution;\nuniform float inkWidth;\nuniform float inkWorld;\nuniform float inkWeight;\nvoid main() {",
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        // Push the back faces out along the screen-space normal by a fixed number of pixels. A skinned hull uses
        // the skinned normal, so the line follows a bent limb.
        #ifdef USE_SKINNING
          vec3 inkObjN = objectNormal;
        #else
          vec3 inkObjN = normal;
        #endif
        #ifdef USE_INSTANCING
          inkObjN = mat3(instanceMatrix) * inkObjN;
        #endif
        vec4 inkN = projectionMatrix * vec4(normalize(normalMatrix * inkObjN), 0.0);
        vec2 inkDir = inkN.xy * inkResolution;
        // INK_WORLD meters seen at this depth, in pixels; never more than the close-up width.
        float inkPx = min(inkWidth, inkWorld * projectionMatrix[1][1] / gl_Position.w * inkResolution.y * 0.5) * inkWeight;
        if (dot(inkDir, inkDir) > 1e-8) gl_Position.xy += normalize(inkDir) * inkPx * 2.0 / inkResolution * gl_Position.w;
        // Sink the hull behind the model by INK_DEPTH line widths (in meters at this depth). Only the depth moves,
        // not the line on screen: the line still shows wherever the model stands in front of something farther
        // away, but no longer over the model's own surface where a fold or a small relief (the side of the nose,
        // under the eyes, the lips) is nearer than that, which drew dark streaks across a face seen close up.
        float inkDepth = ${INK_DEPTH.toFixed(1)} * inkPx * 2.0 / inkResolution.y * gl_Position.w / projectionMatrix[1][1];
        vec4 inkBack = projectionMatrix * vec4(mvPosition.xy, mvPosition.z - inkDepth, 1.0);
        gl_Position.z = inkBack.z / inkBack.w * gl_Position.w;`,
      );
  });
  return m;
}

const smoothHulls = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/**
 * The geometry with its corners welded and its normals averaged. A box or a cylinder has split normals at its edges,
 * and a hull pushed out along those breaks open at every corner; pushed along averaged ones it stays closed.
 */
function smoothHull(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let h = smoothHulls.get(g);
  if (h) return h;
  const bare = new THREE.BufferGeometry();
  bare.setAttribute("position", g.getAttribute("position"));
  if (g.index) bare.setIndex(g.index);
  h = mergeVertices(bare);
  h.computeVertexNormals();
  // The hull of a shared geometry (G.box) is shared too: discard() must not free it along with one obstacle.
  if (isShared(g)) share(h);
  smoothHulls.set(g, h);
  return h;
}

/**
 * Gives every toon mesh under `root` an outline hull (a child sharing its geometry). Glows, halos and other
 * basic-material parts stay unlined, and so does a mesh marked `userData.noInk` (a detail too thin to outline). Call
 * it once, after the model is built. `smooth` welds the hull's corners, for hard-edged primitives (the arena's blocks
 * and pillars); characters are smooth already and keep their own normals.
 */
export function addInk(root: THREE.Object3D, ink: THREE.Material, smooth = false): void {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.material instanceof THREE.MeshToonMaterial && !mesh.userData.noInk) meshes.push(mesh);
  });
  for (const mesh of meshes) {
    // A skinned mesh gets a skinned hull on the same skeleton, so the outline bends with it.
    const skinned = mesh as THREE.SkinnedMesh;
    let hull: THREE.Mesh;
    if (skinned.isSkinnedMesh) {
      const s = new THREE.SkinnedMesh(skinned.geometry, ink);
      s.bind(skinned.skeleton, skinned.bindMatrix);
      s.frustumCulled = false;
      hull = s;
    } else if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      // The hull shares the instances' matrices, so the outline follows every instance.
      const inst = mesh as THREE.InstancedMesh;
      const i = new THREE.InstancedMesh(smooth ? smoothHull(inst.geometry) : inst.geometry, ink, inst.count);
      i.instanceMatrix = inst.instanceMatrix;
      i.frustumCulled = false;
      hull = i;
    } else hull = new THREE.Mesh(smooth ? smoothHull(mesh.geometry) : mesh.geometry, ink);
    hull.name = "ink";
    hull.castShadow = false;
    hull.raycast = () => undefined;
    mesh.add(hull);
  }
}
