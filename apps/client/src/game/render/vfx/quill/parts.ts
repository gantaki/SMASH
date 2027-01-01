// Hystrix's parts (docs/VFX_GUIDE.md §9): his palette as uniforms, the floor and wall shaders of his kit, and the quill
// itself, one shared geometry drawn instanced: every quill his module draws this frame, and the venom tracer behind
// each, are two draw calls whatever their number (three with the procedural fallback) (docs/PERFORMANCE.md §2).
// Light, not ink: bone shafts lit by the scene with a glowing venom tip, magenta light on the floor with a dark pass
// under it (umber), so it reads pink-white on the pale floor instead of burning to white.

import * as THREE from "three";
import { getChampion } from "@smash/content";
import { TAU, keep, rand, rgb, share, type RGB } from "../../gfx.ts";
import { rigidPropMesh } from "../../characters.ts";
import { NOISE, color, tex, type Kit } from "../kit.ts";
import { flareAt } from "../light.ts";
import { mats, under, type FloorMesh } from "../earth.ts";

// ---------- the palette ----------

/** ART_STYLE §3: Hystrix's dark tone (forest umber), the colour of every dark pass. */
const DARK = "#1e1712";
/** How far his light particle colour is taken toward white for the hot tone (a flare's core). */
const HOT_MIX = 0.5;

export interface QuillPal {
  /** Uniforms for palCol: core, yel (hot → main), mid (signature), edge (deep), dark. */
  readonly u: Record<string, THREE.IUniform>;
  readonly hot: RGB;
  readonly main: RGB;
  readonly deep: RGB;
  /** The quills' bone (the projectiles' `visual.core`). */
  readonly bone: RGB;
  readonly hotHex: THREE.Color;
}

const pals = new Map<string, QuillPal>();
/** The palette of a champion's light: its two particle colours and its signature (FxCtx.palette), its quills' bone. */
export function quillPal(col: [RGB, RGB], hex: string, bone: RGB): QuillPal {
  const key = `${col.flat().join()}|${hex}|${bone.join()}`;
  let p = pals.get(key);
  if (p) return p;
  const light = color(col[0]);
  const deep = color(col[1]);
  const main = color(hex);
  const hot = light.clone().lerp(new THREE.Color(1, 1, 1), HOT_MIX);
  p = {
    u: {
      uCore: { value: hot.clone().lerp(new THREE.Color(1, 1, 1), 0.35) },
      uYel: { value: hot.clone().lerp(main, 0.45) },
      uMid: { value: main },
      uEdge: { value: deep },
      uDark: { value: new THREE.Color(DARK) },
    },
    hot: [hot.r, hot.g, hot.b],
    main: [main.r, main.g, main.b],
    deep: [deep.r, deep.g, deep.b],
    bone,
    hotHex: hot,
  };
  pals.set(key, p);
  return p;
}

/** The bone of a champion's quills: the visual of its basic attack's projectile. */
export function boneOf(champion: string): RGB {
  const a = getChampion(champion).abilities.primary;
  return rgb(a?.kind === "projectile" ? a.visual.core : "#ffffff");
}

/** Copies of the palette uniforms (a material owns its uniforms; the colours are shared and never changed). */
const palU = (p: QuillPal): Record<string, THREE.IUniform> => Object.fromEntries(Object.entries(p.u).map(([k, v]) => [k, { value: v.value }]));

// ---------- GLSL ----------

/** The palette, noise and `palCol(v)`: the colour of light `v` deep (0 at its edge, about 1.3 at its heart). */
const HEAD = /* glsl */ `
uniform vec3 uCore, uYel, uMid, uEdge, uDark;
uniform float uUnder;
${NOISE}
vec3 palCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;
/** The end of a floor shader: the dark pass (uUnder > 0) or the light. */
const OUT = (gain: number): string => /* glsl */ `
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * ${gain.toFixed(2)}) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;
const LOCAL_VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const UV_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * The guarded arc of a bristle stance (unit disc, local +z the guarded side): thin radial quill-strokes and a rim,
 * closing toward its middle as the stance runs out (uK 1..0). uArc = PI and uK > 1 make a full ring (the Hoglet's cover).
 */
const ARC_FRAG = /* glsl */ `
uniform float uA, uArc, uK, uSp, uIn, uSeed;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float r = length(p); float a = atan(p.x, p.y);
  float edge = uArc * uK; float inA = 1.0 - smoothstep(edge - 0.12, edge + 0.01, abs(a));
  float band = smoothstep(uIn, uIn + 0.3, r) * (1.0 - smoothstep(0.88, 0.99, r));
  float gap = (r - 0.93) * 30.0;
  float rim = exp(-gap * gap);
  float f = a / uArc * uSp * 0.5; float sp = abs(fract(f + 0.5) - 0.5) * 2.0;
  float len = 0.72 + 0.2 * hash(vec3(floor(f + 0.5), uSeed, 1.0));
  float stroke = exp(-sp * sp * 22.0 / max(r, 0.2)) * smoothstep(uIn, uIn + 0.2, r) * (1.0 - smoothstep(len - 0.12, len, r));
  float v = (band * 0.105 + rim * 0.62 + stroke * 0.72) * inA * uA * (1.0 - smoothstep(0.99, 1.0, r));
  ${OUT(1.25)}`;

/**
 * Quill Rain's warning (unit disc): a rim and a venom stain that build up through the delay (uK 0..1), landing spots
 * lighting one by one; uLand: the flash of the volley landing.
 */
const RAIN_FRAG = /* glsl */ `
uniform float uA, uK, uLand, uR, uSeed;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float r = length(p); float disc = 1.0 - smoothstep(0.93, 1.0, r);
  float rim = exp(-pow((r - 0.965) * 30.0, 2.0)) * (0.3 + 0.7 * uK);
  float stain = (0.35 + 0.65 * fbm(vec3(p * uR * 0.8, uSeed))) * disc * uK * uK * 0.32;
  vec2 q = p * uR * 1.5; vec2 c = floor(q); vec2 f = fract(q) - 0.5; float h = hash(vec3(c, uSeed));
  vec2 o = vec2(hash(vec3(c, uSeed + 3.1)), hash(vec3(c, uSeed + 7.7))) - 0.5; float d = length(f - o * 0.55);
  float spot = exp(-d * d * 70.0) * smoothstep(h * 0.85, h * 0.85 + 0.12, uK) * disc;
  float v = (rim * 0.6 + stain + spot * 0.75) * uA + uLand * disc * (0.45 + 0.4 * fbm(vec3(p * 3.0, uSeed + 2.0)));
  ${OUT(1.25)}`;

/** Quillburst's floor (unit disc, uR m): uN streaks along the quills' lines, the front at uK of the radius, a tail behind. */
const STAR_FRAG = /* glsl */ `
uniform float uA, uK, uN, uR, uSeed;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float s = length(p); float a = atan(p.x, p.y);
  float f = a / 6.2831853 * uN; float dm = abs(fract(f + 0.5) - 0.5) * 6.2831853 / uN * s * uR;
  float line = exp(-dm * dm * 155.0); float dd = uK - s;
  float tail = dd < 0.0 ? exp(-dd * dd * uR * uR * 12.0) : exp(-dd * uR / 2.0);
  float v = line * tail * smoothstep(0.05, 0.1, s) * (1.0 - smoothstep(0.97, 1.0, s)) * uA + exp(-s * s * uR * uR * 0.8) * uA * 0.25 * (1.0 - uK);
  ${OUT(1.25)}`;

/** A fan of streaks rushing out along local +z (uS m to the plane's edge): the front at uK of uR, within uArc radians. */
const GUST_FRAG = /* glsl */ `
uniform float uR, uS, uArc, uK, uA, uSeed, uLen;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz * uS; float l = length(p); float r = l / uR; float a = atan(p.x, p.y);
  float inCone = 1.0 - smoothstep(uArc * 0.75, uArc, abs(a));
  float d = uK - r; float tail = d < 0.0 ? exp(-d * d * 300.0) : exp(-d / uLen);
  float st = smoothstep(0.42, 0.85, noise(vec3(a * 9.0 / uArc, (l - uK * uR) * 0.9, uSeed)));
  float v = inCone * tail * (0.25 + st * 1.1) * smoothstep(0.03, 0.15, r) * uA;
  ${OUT(1.2)}`;

/** A disc turning on the floor: soft spiral arms drawn inward, an eye at the middle (unit disc). */
const VORTEX_FRAG = /* glsl */ `
uniform float uA, uSeed, uTime, uSpin, uArms, uTwist, uEye;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float r = length(p); float a = atan(p.y, p.x);
  float s = a * uArms + log(max(r, 0.02)) * uTwist + uTime * uSpin;
  float arm = pow(0.5 + 0.5 * sin(s), 2.0);
  float n = fbm(vec3(cos(s / uArms) * 2.0, r * 3.0, uSeed));
  float rim = smoothstep(1.0, 0.75, r) * smoothstep(uEye * 0.6, uEye + 0.12, r);
  float v = (arm * 0.8 + n * 0.4) * rim * uA + exp(-pow((r - uEye) * 14.0, 2.0)) * uA * 0.6;
  ${OUT(1.1)}`;

/** A ring of light on the floor at radius uK (share of the plane's half size), uWid wide; it varies only around itself. */
const RING_FRAG = /* glsl */ `
uniform float uK, uWid, uA, uSeed;
varying vec3 vL;
${HEAD}
void main() {
  float l = length(vL.xz); float d = (l - uK) / uWid;
  float n = noise(vec3(vL.xz / max(l, 0.001) * 2.5, uSeed));
  float v = exp(-d * d) * (0.8 + 0.35 * n) * uA;
  ${OUT(1.0)}`;

/** Venom veins in a wall where a quill is nailed (on a plane with uv): forking cracks from the puncture, a hot point. */
const VEIN_FRAG = /* glsl */ `
uniform float uA, uSeed;
varying vec2 vUv;
${HEAD}
void main() {
  vec2 p = (vUv - 0.5) * vec2(1.3, 1.0); float r = length(p) * 2.0; float a = atan(p.y, p.x);
  float n = fbm(vec3(a * 2.2, r * 1.3, uSeed));
  float c = (1.0 - smoothstep(0.0, 0.045 + 0.03 * r, abs(n - 0.5))) * smoothstep(1.0, 0.15, r);
  float v = (c * 1.2 + exp(-r * r * 12.0) * 0.8) * uA;
  gl_FragColor = vec4(palCol(v * 1.2) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;

/** A pale shell of guard: bright on its rim only, steady (it neither flickers nor crawls). */
const SHELL_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV;
void main() {
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const SHELL_FRAG = /* glsl */ `
uniform float uA;
varying vec3 vN; varying vec3 vV;
${HEAD}
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float g = (pow(rim, 2.6) * 0.9 + 0.05) * uA;
  gl_FragColor = vec4(palCol(g * 1.6) * g, 1.0);
  #include <colorspace_fragment>
}`;

// ---------- floor meshes ----------

/** A flat square on the floor, −1 to 1 in x and z: scale it to the radius. Shared, never disposed. */
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
/** The wall plane veins are drawn on (m), facing +z. Shared. */
const VEIN_PLANE = new THREE.PlaneGeometry(3, 2);
/** The guard shell (radius 1). Shared. */
const SHELL = new THREE.SphereGeometry(1, 32, 20);

function shaderMat(vert: string, frag: string, pal: QuillPal, uniforms: Record<string, THREE.IUniform>, side: THREE.Side = THREE.FrontSide): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { ...palU(pal), uUnder: { value: 0 }, uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side,
  });
}

/** A floor mesh of `frag` scaled to `r` m, with a dark pass of `dark` under it (0: none). */
function floorMesh(frag: string, pal: QuillPal, r: number, uniforms: Record<string, THREE.IUniform>, dark: number): FloorMesh {
  const m = new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, frag, pal, uniforms)) as FloorMesh;
  m.scale.setScalar(r);
  m.renderOrder = 2;
  return dark > 0 ? under(m, dark) : m;
}

export const setU = (m: THREE.Mesh, name: string, v: number): void => {
  (m.material as THREE.ShaderMaterial).uniforms[name]!.value = v;
};

/** The arc a bristle stance guards (radius r, half angle `half`), or with `full` a whole ring. `sp`: strokes across it. */
export const arcMesh = (pal: QuillPal, r: number, half: number, o: { sp: number; inner: number; full?: boolean }): FloorMesh =>
  floorMesh(ARC_FRAG, pal, r, { uA: { value: 0 }, uArc: { value: o.full ? Math.PI : half }, uK: { value: o.full ? 1.3 : 1 }, uSp: { value: o.sp }, uIn: { value: o.inner } }, 0.5);

export const rainMesh = (pal: QuillPal, r: number): FloorMesh => floorMesh(RAIN_FRAG, pal, r, { uA: { value: 0 }, uK: { value: 0 }, uLand: { value: 0 }, uR: { value: r } }, 0.45);

export const starMesh = (pal: QuillPal, r: number, n: number): FloorMesh => floorMesh(STAR_FRAG, pal, r, { uA: { value: 0 }, uK: { value: 0 }, uN: { value: n }, uR: { value: r } }, 0.4);

export const vortexMesh = (pal: QuillPal, r: number, o: { arms: number; twist: number; spin: number; eye: number }): FloorMesh =>
  floorMesh(VORTEX_FRAG, pal, r, { uA: { value: 0 }, uSpin: { value: o.spin }, uArms: { value: o.arms }, uTwist: { value: o.twist }, uEye: { value: o.eye } }, 0.35);

export function shellMesh(pal: QuillPal): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(SHELL, shaderMat(SHELL_VERT, SHELL_FRAG, pal, { uA: { value: 0 } }));
  m.renderOrder = 5;
  return m;
}

/** Every material of a mesh and its dark pass, for kit.fade or dispose. */
export { mats };
export const disposeMesh = (m: THREE.Object3D): void => {
  m.removeFromParent();
  for (const x of mats(m)) x.dispose();
};

// ---------- one-shots on the floor ----------

/** A ring of light on the floor from radius r0 to r1 (shrinking if r1 < r0) over `dur`, fading out. */
export function ringWave(kit: Kit, pal: QuillPal, x: number, z: number, r0: number, r1: number, dur: number, wid = 0.3, a = 0.9): void {
  const m = floorMesh(RING_FRAG, pal, 1, { uK: { value: 0 }, uWid: { value: 0.1 }, uA: { value: 0 } }, 0);
  m.position.set(x, 0.05, z);
  kit.fade(m, mats(m), dur, (k) => {
    const r = r0 + (r1 - r0) * (1 - (1 - k) ** 2);
    const half = r + wid * 2;
    m.scale.setScalar(half);
    setU(m, "uK", r / half);
    setU(m, "uWid", wid / half);
    setU(m, "uA", a * (1 - k));
  });
}

/** Streaks rushing out along the floor from (x, z) toward `angle` (radians, 0 = +z), within ±arc, r m long. */
export function gust(kit: Kit, pal: QuillPal, x: number, z: number, angle: number, o: { r: number; arc: number; dur: number; len: number; a: number }): void {
  const s = o.r * 1.05;
  const m = floorMesh(GUST_FRAG, pal, s, { uR: { value: o.r }, uS: { value: s }, uArc: { value: o.arc }, uK: { value: 0 }, uA: { value: 0 }, uLen: { value: o.len } }, 0.4);
  m.position.set(x, 0.07, z);
  m.rotation.y = angle;
  kit.fade(m, mats(m), o.dur, (k) => {
    setU(m, "uK", (1 - (1 - k) ** 2) * 1.02);
    setU(m, "uA", o.a * (1 - k * k));
  });
}

/** Quillburst's (or the Hoglet's echo) streaks along `n` lines from (x, z), the first at `angle`, out to r m. */
export function star(kit: Kit, pal: QuillPal, x: number, z: number, angle: number, r: number, n: number, run: number, a: number): void {
  const m = starMesh(pal, r, n);
  m.position.set(x, 0.045, z);
  m.rotation.y = angle;
  const dur = run * 1.4;
  kit.fade(m, mats(m), dur, (k) => {
    const s = (k * dur) / run;
    setU(m, "uK", Math.min(1, s));
    setU(m, "uA", a * (s < 1 ? 1 : 1 - (s - 1) / 0.4));
  });
}

/** Venom veins on a wall at p (its face turned to `nx, nz`, the way back out of the wall), fading over `dur`. */
export function veins(kit: Kit, pal: QuillPal, p: THREE.Vector3, nx: number, nz: number, dur: number, peak: number): void {
  const m = new THREE.Mesh(VEIN_PLANE, shaderMat(UV_VERT, VEIN_FRAG, pal, { uA: { value: peak } }, THREE.DoubleSide));
  m.position.copy(p);
  m.rotation.y = Math.atan2(nx, nz);
  m.renderOrder = 3;
  kit.fade(m, [m.material], dur, (k) => setU(m, "uA", peak * Math.max(0, 1 - Math.max(0, k * dur - 0.1) / (dur - 0.1))));
}

// ---------- small accents ----------

/** A soft glow that swells and fades, in the hot tone. */
export const flare = (kit: Kit, pal: QuillPal, x: number, y: number, z: number, size: number, dur: number): void => flareAt(kit, tex().glow, x, y, z, size, dur, pal.hotHex);

/** Bone splinters thrown back off a hit along (dx, dz). */
export const splinters = (kit: Kit, pal: QuillPal, x: number, y: number, z: number, n: number, dx: number, dz: number, spd = 6, cone = 0.7): void =>
  kit.particles.emit(x, y, z, { n, spd, dx, dz, cone, up: 0.5, vy: 1.2, col: pal.bone, col2: pal.main, life: 0.32, size: 0.24, drag: 3, grav: 7 });

/** Venom motes. */
export const motes = (kit: Kit, pal: QuillPal, x: number, y: number, z: number, n: number, spd = 1.5, life = 0.45): void =>
  kit.particles.emit(x, y, z, { n, spd, vy: 0.6, col: pal.hot, col2: pal.main, life, size: 0.26, drag: 2.5 });

/** A quill striking something: a glint of venom, splinters thrown back, motes. */
export function glint(kit: Kit, pal: QuillPal, x: number, y: number, z: number, dx: number, dz: number, big: boolean): void {
  flare(kit, pal, x, y, z, big ? 1.9 : 1.0, big ? 0.16 : 0.1);
  splinters(kit, pal, x, y, z, big ? 14 : 5, -dx, -dz, big ? 6 : 4, 1.1);
  motes(kit, pal, x, y, z, big ? 10 : 3, big ? 3 : 1.6);
}

// ---------- the quill ----------

/**
 * Along +z, from −0.5 (root) to +0.5 (point), radius 1 at its widest (scaled per instance by length and thickness): a
 * bone shaft lit by the scene (vertex colours: bone, then a dark iron band) and a venom tip (unlit, glowing).
 */
const QUILL_PROFILE: [number, number][] = [
  [0.001, -0.5],
  [0.5, -0.45],
  [0.9, -0.34],
  [1, -0.24],
  [0.84, 0.02],
  [0.7, 0.14],
  [0.68, 0.16],
  [0.64, 0.22],
];
const TIP_PROFILE: [number, number][] = [
  [0.64, 0.22],
  [0.42, 0.33],
  [0.001, 0.5],
];
/** The profile's points from this one on are the iron band. */
const BAND_FROM = 6;
const lathe = (prof: [number, number][]): THREE.LatheGeometry => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 8).rotateX(Math.PI / 2);

/** The tip's glow over the signature: toward the hot tone, not tone-mapped. */
const TIP_HOT = 0.3;
/** The shaft: a little of its own light so it reads in the shade, a touch of gloss. */
const SHAFT = { roughness: 0.42, emissive: 0.3 };

interface QuillLook {
  body: THREE.LatheGeometry;
  tip: THREE.LatheGeometry;
  bodyMat: THREE.MeshStandardMaterial;
  tipMat: THREE.MeshBasicMaterial;
}
let look: QuillLook | null = null;
/** The one quill of the kit: geometry and materials made once, shared by every set, never disposed. */
function quillLook(pal: QuillPal): QuillLook {
  if (look) return look;
  const body = share(lathe(QUILL_PROFILE));
  const n = QUILL_PROFILE.length;
  const cnt = body.attributes.position!.count;
  const ca = new Float32Array(cnt * 3);
  const band = new THREE.Color(DARK).multiplyScalar(1.6);
  for (let i = 0; i < cnt; i++) {
    const c = i % n >= BAND_FROM ? [band.r, band.g, band.b] : pal.bone;
    ca.set(c, i * 3);
  }
  body.setAttribute("color", new THREE.BufferAttribute(ca, 3));
  const tipCol = color(pal.main).lerp(color(pal.hot), TIP_HOT);
  return (look = {
    body,
    tip: share(lathe(TIP_PROFILE)),
    bodyMat: keep(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: SHAFT.roughness, emissive: color(pal.deep).multiplyScalar(0.5), emissiveIntensity: SHAFT.emissive })),
    tipMat: keep(new THREE.MeshBasicMaterial({ color: tipCol, toneMapped: false })),
  });
}

/**
 * The venom tracer: a camera-facing strip from the instance's origin back along its −z for its z scale (m); the
 * instance colour's r is its fade, g its width. The clean tracer (no noise), so a hundred of them are one draw.
 */
const TRAIL_VERT = /* glsl */ `
uniform float uW, uTaper;
varying vec2 vUv; varying float vF;
void main() {
  vUv = uv; vF = instanceColor.r; float wm = instanceColor.g;
  mat4 M = modelMatrix * instanceMatrix;
  vec3 head = (M * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec3 ax = (M * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
  float L = length(ax); vec3 d = ax / max(L, 1e-4); vec3 c = head + ax * (uv.y - 1.0);
  vec3 side = normalize(cross(d, normalize(cameraPosition - c)));
  float w = uW * wm * pow(uv.y, uTaper) + 0.003;
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * w, 1.0);
}`;
const TRAIL_FRAG = /* glsl */ `
uniform float uGain, uHot;
varying vec2 vUv; varying float vF;
${HEAD}
void main() {
  float u = 1.0 - vUv.y; float a = abs(vUv.x - 0.5) * 2.0;
  float core = exp(-a * a * 16.0), halo = exp(-a * a * 3.0) * 0.4;
  float along = pow(1.0 - u, 1.5) * smoothstep(0.0, 0.06, 1.0 - u + 0.02);
  float v = (core * uHot + halo) * along;
  gl_FragColor = vec4(palCol(v * 1.3) * v * uGain * vF, 1.0);
  #include <colorspace_fragment>
}`;
/** A tracer's width (m) at a width of 1, and how it tapers toward its tail. */
const TRACER = { w: 0.14, taper: 0.6, gain: 1.15 };

const ZZ = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();

/** Each kit owns its quill instances. GameView upgrades them after the match assets have arrived, before battle. */
const sets = new WeakMap<Kit, QuillSet>();

/** Warms one instance of the newly loaded, textured quill. Geometry and material are session-owned.
 *  Called after model preload; never fetches or decodes an asset on a cast. */
export function prepareHystrixQuills(kit: Kit): THREE.InstancedMesh | null {
  const set = sets.get(kit);
  if (!set?.useModel()) return null;
  const sample = new THREE.InstancedMesh(set.modelGeometry!, set.modelMaterial!, 1);
  sample.setMatrixAt(0, new THREE.Matrix4());
  sample.count = 1;
  sample.frustumCulled = false;
  sample.userData.ownUpload = true;
  return sample;
}

/** Every quill (and tracer) the module draws this frame: two instanced draws, three for the fallback. */
export class QuillSet {
  private readonly body: THREE.InstancedMesh;
  private model = false;
  get modelGeometry(): THREE.BufferGeometry | null { return this.model ? this.body.geometry : null; }
  get modelMaterial(): THREE.Material | THREE.Material[] | null { return this.model ? this.body.material : null; }
  private readonly tip: THREE.InstancedMesh;
  private readonly tr: THREE.InstancedMesh;
  private readonly fade: THREE.InstancedBufferAttribute;
  private n = 0;
  private k = 0;

  constructor(
    kit: Kit,
    pal: QuillPal,
    private readonly max: number,
  ) {
    const lk = quillLook(pal);
    this.body = new THREE.InstancedMesh(lk.body, lk.bodyMat, max);
    this.tip = new THREE.InstancedMesh(lk.tip, lk.tipMat, max);
    const tm = new THREE.ShaderMaterial({
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      uniforms: { ...palU(pal), uUnder: { value: 0 }, uW: { value: TRACER.w }, uTaper: { value: TRACER.taper }, uHot: { value: 1 }, uGain: { value: TRACER.gain } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.tr = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 1, 10), tm, max);
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.tr.instanceColor = this.fade;
    for (const m of [this.body, this.tip, this.tr]) {
      m.frustumCulled = false;
      m.count = 0;
      kit.group.add(m);
    }
    this.tr.renderOrder = 3;
    sets.set(kit, this);
    this.useModel();
  }

  /** Switch the body to the normalized Tripo mesh, leaving the old two-part shape intact when it isn't available. */
  useModel(): boolean {
    if (this.model) return true;
    const model = rigidPropMesh("hystrixQuill");
    if (!model || Array.isArray(model.material)) return false;
    this.body.geometry = model.geometry;
    this.body.material = model.material;
    this.tip.count = 0;
    this.model = true;
    return true;
  }

  /** Starts the next frame's list. */
  begin(): void {
    this.n = 0;
    this.k = 0;
  }

  /** A quill centred at c, pointing along dir, len long and r thick. */
  quill(c: THREE.Vector3, dir: THREE.Vector3, len: number, r: number): void {
    if (this.n >= this.max || len < 0.01) return;
    _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize());
    _m.compose(c, _q, _s.set(r, r, len));
    this.body.setMatrixAt(this.n, _m);
    if (!this.model) this.tip.setMatrixAt(this.n, _m);
    this.n++;
  }

  /** A tracer from `head` back against `dir`, len m long, at `fade` of its light and `w` of its width. */
  trail(head: THREE.Vector3, dir: THREE.Vector3, len: number, fade = 1, w = 1): void {
    if (this.k >= this.max || len < 0.03 || fade < 0.01) return;
    _q.setFromUnitVectors(ZZ, _d.copy(dir).normalize());
    _m.compose(head, _q, _s.set(1, 1, len));
    this.tr.setMatrixAt(this.k, _m);
    this.fade.setXYZ(this.k, fade, w, 0);
    this.k++;
  }

  /** Shows what was added since begin(). */
  end(): void {
    this.body.count = this.n;
    this.tip.count = this.model ? 0 : this.n;
    this.tr.count = this.k;
    this.body.instanceMatrix.needsUpdate = this.tip.instanceMatrix.needsUpdate = this.tr.instanceMatrix.needsUpdate = true;
    this.fade.needsUpdate = true;
  }

  dispose(): void {
    for (const m of [this.body, this.tip, this.tr]) m.removeFromParent();
    this.tr.geometry.dispose();
    (this.tr.material as THREE.Material).dispose();
    this.body.dispose();
    this.tip.dispose();
    this.tr.dispose();
  }
}

// ---------- quills of the module's own: shots and stuck quills ----------

/** A quill the module flies itself (not a projectile of the sim): Quill Rain's sheaf and its falls. */
export interface Shot {
  p0: THREE.Vector3;
  dir: THREE.Vector3;
  /** m/s; the module's clock when its point leaves p0. */
  sp: number;
  t0: number;
  /** How far its point travels before it stops (a hit, the floor) or shrinks away (a miss). */
  stop: number;
  len: number;
  r: number;
  /** Its tracer's length and width. */
  tl: number;
  w: number;
  hit: boolean;
  done?: boolean;
  onEnd?: (at: THREE.Vector3) => void;
}

/** A quill stuck in something: its point at p, along dir; from t1 it sinks in over `fade` s, then it is gone. */
export interface Stuck {
  p: THREE.Vector3;
  dir: THREE.Vector3;
  len: number;
  r: number;
  t1: number;
  fade: number;
}

/** Seconds a quill's tracer takes to catch up once its quill has stopped. */
export const CATCH_UP = 0.12;
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/** Draws the shots at clock t; drops the ones that are over. */
export function drawShots(list: Shot[], t: number, qs: QuillSet): void {
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i]!;
    const d = (t - s.t0) * s.sp;
    if (d < 0) continue;
    if (d < s.stop) {
      _a.copy(s.p0).addScaledVector(s.dir, d);
      qs.quill(_b.copy(_a).addScaledVector(s.dir, -s.len / 2), s.dir, s.len, s.r);
      qs.trail(_b.copy(_a).addScaledVector(s.dir, -s.len * 0.85), s.dir, Math.min(d, s.tl), 1, s.w);
      continue;
    }
    _a.copy(s.p0).addScaledVector(s.dir, s.stop);
    if (!s.done) {
      s.done = true;
      s.onEnd?.(_a.clone());
    }
    const k = (t - s.t0 - s.stop / s.sp) / CATCH_UP;
    if (k >= 1) {
      list.splice(i, 1);
      continue;
    }
    qs.trail(_b.copy(_a).addScaledVector(s.dir, -s.len * 0.85), s.dir, Math.min(s.stop, s.tl) * (1 - k), 1 - k, s.w);
    if (!s.hit) qs.quill(_b.copy(_a).addScaledVector(s.dir, -s.len / 2), s.dir, s.len * (1 - k), s.r * (1 - k));
  }
}

/** Draws the stuck quills at clock t; drops the ones that have sunk in. */
export function drawStuck(list: Stuck[], t: number, qs: QuillSet): void {
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i]!;
    const k = t > s.t1 ? (t - s.t1) / s.fade : 0;
    if (k >= 1) {
      list.splice(i, 1);
      continue;
    }
    qs.quill(_b.copy(s.p).addScaledVector(s.dir, k * s.len * 0.9 - s.len / 2), s.dir, s.len, s.r);
  }
}

// ---------- what the module's effects share ----------

/** The module's state every effect works on: the kit, the palette, the one quill set, its clock, its own quills. */
export interface Q {
  readonly kit: Kit;
  readonly pal: QuillPal;
  readonly qs: QuillSet;
  /** Seconds, advanced by every frame's dt. */
  t: number;
  readonly shots: Shot[];
  readonly stuck: Stuck[];
}

/** The way (unit) from one point to another on the floor; (0, 1) when they meet. */
export function toward(ax: number, az: number, bx: number, bz: number): { dx: number; dz: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const d = Math.hypot(dx, dz);
  return d > 1e-4 ? { dx: dx / d, dz: dz / d } : { dx: 0, dz: 1 };
}

/** Where a paw is: metres ahead along the aim and out to its side. */
export interface PawAt {
  ahead: number;
  side: number;
}
/** The throwing paw: a little ahead and to the right. */
const PAW: PawAt = { ahead: 0.55, side: 0.25 };
/**
 * Where a champion's paw is, drawn at (x, z) aiming (dx, dz): the right paw (`hand` 1) or the left (-1), by default
 * the throwing paw's place, a little ahead and to the side.
 */
export function paw(x: number, z: number, dx: number, dz: number, y = 1.15, hand: 1 | -1 = 1, at: PawAt = PAW): THREE.Vector3 {
  const s = at.side * hand;
  return new THREE.Vector3(x + dx * at.ahead - dz * s, y, z + dz * at.ahead + dx * s);
}

/** A point in a disc of radius r around (x, z), evenly spread. */
export function inDisc(x: number, z: number, r: number): THREE.Vector3 {
  const a = rand(0, TAU);
  const q = Math.sqrt(Math.random()) * r;
  return new THREE.Vector3(x + Math.cos(a) * q, 0, z + Math.sin(a) * q);
}
