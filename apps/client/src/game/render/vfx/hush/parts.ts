// Phalena's parts (docs/VFX_GUIDE.md §9): every effect of hers is dust and lantern light. Ash grey, soot charcoal and one
// saturated colour, foxfire sulphur-lime (her lantern, the eye-spots of her wings): soft motes of scale dust drifting,
// ash-grey puffs (normal blend), a pool or a cone of foxfire light, wing shapes. Calm and slow; nothing bursts harder
// than it must. Dust, not earth: no rock, no cracks, nothing thrown up from the floor (that is Cairn's moss and stone).
// Additive light alone burns white on the pale floor: every floor layer of light has a dark pass under it (earth.ts
// `under`), and the grey dust is drawn in normal blend.
// Built once and shared: the geometries, the wing pictures, the two sprite pools; materials are made when an effect
// starts and disposed when it ends (their programs are kept for the session: vfx/warm.ts).

import * as THREE from "three";
import { TAU, rand, type RGB } from "../../gfx.ts";
import { NOISE, tex, type Kit } from "../kit.ts";
import { LOCAL_VERT, marchMain, marched, smokeTexture } from "../light.ts";
import { under } from "../earth.ts";

// ---------- palette ----------

/** Her colours, from her champion (FxCtx.palette): particles pale and olive, her foxfire, the dark of her dark passes. */
export interface Pal {
  /** Particle colours (linear): the near-white of her light, the olive it dies to, her foxfire. */
  pale: RGB;
  olive: RGB;
  fox: RGB;
  /** Her signature colour. */
  hex: THREE.ColorRepresentation;
  hot: THREE.Color;
  main: THREE.Color;
  deep: THREE.Color;
  dark: THREE.Color;
}

/** The dark tone of her dark passes, as a share of her olive (soot-olive, ART_STYLE §3). */
const DARK_OF_DEEP = 0.28;

const rgbOf = (c: THREE.Color): RGB => [c.r, c.g, c.b];

export function hushPal(col: [RGB, RGB], hex: THREE.ColorRepresentation): Pal {
  const hot = new THREE.Color().setRGB(...col[0]);
  const deep = new THREE.Color().setRGB(...col[1]);
  const main = new THREE.Color(hex);
  return { pale: col[0], olive: col[1], fox: rgbOf(main), hex, hot, main, deep, dark: deep.clone().multiplyScalar(DARK_OF_DEEP) };
}

/**
 * Wingbeat's gust is ash, not foxfire (its `color` in content): a palette of her greys. Additive grey burns white on
 * the pale floor, so these are drawn as dust (normal blend) in `dark`; the shares of the ash colour each tone takes.
 */
const ASH_TONES = { hot: 0.87, main: 0.6, deep: 0.29, dark: 0.645 };
export function ashPal(ash: THREE.ColorRepresentation, base: Pal): Pal {
  const a = new THREE.Color(ash);
  const t = (k: number): THREE.Color => a.clone().multiplyScalar(k);
  return { ...base, hot: t(ASH_TONES.hot), main: t(ASH_TONES.main), deep: t(ASH_TONES.deep), dark: t(ASH_TONES.dark) };
}

/** The tints of her dust (normal blend), as shares of the ash colour, and soot leaning to her olive. */
export interface Dust {
  ash: RGB;
  /** Ash dust, a lighter and a darker grey of it, the soot of a weakened foe, the haze at a blinded foe's eyes. */
  dust: THREE.Color;
  light: THREE.Color;
  darker: THREE.Color;
  soot: THREE.Color;
  haze: THREE.Color;
}
export function dustOf(ash: THREE.ColorRepresentation, pal: Pal): Dust {
  const a = new THREE.Color(ash);
  const soot = a.clone().multiplyScalar(0.18).lerp(pal.deep, 0.25);
  return { ash: rgbOf(a), dust: a.clone().multiplyScalar(0.62), light: a.clone().multiplyScalar(0.56), darker: a.clone().multiplyScalar(0.42), soot, haze: a.clone().multiplyScalar(0.3).lerp(pal.deep, 0.2) };
}

/** The palette as uniforms, for the shaders below (`palCol`, the dark pass's `uDark`). */
export function palU(p: Pal): Record<string, THREE.IUniform> {
  const white = new THREE.Color(1, 1, 1);
  return {
    uCore: { value: p.hot.clone().lerp(white, 0.35) },
    uYel: { value: p.hot.clone().lerp(p.main, 0.45) },
    uMid: { value: p.main.clone() },
    uEdge: { value: p.deep.clone() },
    uDark: { value: p.dark.clone() },
    uUnder: { value: 0 },
  };
}

const HEAD = /* glsl */ `
uniform vec3 uCore, uYel, uMid, uEdge, uDark;
uniform float uUnder;
${NOISE}
vec3 palCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;

const shaderMat = (vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, o: { additive?: boolean; side?: THREE.Side } = {}): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, uGain: { value: 1 }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: o.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    side: o.side ?? THREE.FrontSide,
  });

export type FloorMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
export const setU = (m: THREE.Mesh, name: string, v: number): void => {
  ((m.material as THREE.ShaderMaterial).uniforms[name] as THREE.IUniform).value = v;
};

/** A flat square on the floor, −1 to 1 in x and z: scale it to the radius. Shared, never disposed. */
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

// ---------- a pool of lantern light on the floor ----------

/**
 * Unit disc. uFill: the circle filling from its rim inward (a delay counting down; 1 full). uK: how strong the light is
 * (the lantern fed). Dust shadows drift through it by noise scrolled one way; the rim is a soft line of reach.
 */
const POOL_FRAG = /* glsl */ `
uniform float uA, uK, uFill, uRim, uBody, uBurst, uSeed, uTime, uGain;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float r = length(p);
  float inside = smoothstep(1.0, 0.965, r);
  float fe = 1.0 - uFill; float filled = smoothstep(fe - 0.05, fe + 0.05, r) * inside;
  float n = fbm(vec3(p * 2.4 + vec2(uTime * 0.07, uTime * 0.11), uSeed));
  float fall = exp(-r * r * 2.0);
  float body = filled * (0.05 + 0.3 * fall * (0.7 + 0.6 * uK)) * (0.4 + 0.9 * smoothstep(0.25, 0.75, n)) * uBody;
  float front = exp(-pow((r - fe) * 20.0, 2.0)) * step(0.02, fe) * filled * 0.6;
  float rim = exp(-pow((r - 0.978) * 48.0, 2.0)) * uRim;
  float v = (body + front * 0.3 + rim * 0.32) * uA + uBurst * exp(-r * r * 1.6) * (0.7 + 0.5 * n);
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v * 2.2, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.3) * v * 1.25 * uGain, 1.0);
  #include <colorspace_fragment>
}`;

export function lightPool(p: Pal, r: number, o: { rim?: number; under?: number; gain?: number; body?: number } = {}): FloorMesh {
  const m = new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, POOL_FRAG, { ...palU(p), uA: { value: 0 }, uK: { value: 0 }, uFill: { value: 1 }, uRim: { value: o.rim ?? 1 }, uBody: { value: o.body ?? 1 }, uBurst: { value: 0 } })) as FloorMesh;
  setU(m, "uGain", o.gain ?? 1);
  m.renderOrder = 2;
  if ((o.under ?? 0.6) > 0) under(m, o.under ?? 0.6);
  m.scale.setScalar(r);
  return m;
}

// ---------- a ring of light on the floor (with its dark pass) ----------

const RING_FRAG = /* glsl */ `
uniform float uK, uWid, uA, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  float l = length(vL.xz);
  float d = (l - uK) / uWid;
  float n = noise(vec3(vL.xz / max(l, 0.001) * 2.5, uSeed));
  float g = exp(-d * d) * (0.8 + 0.35 * n) * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(g, 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(g * 0.9) * g, 1.0);
  #include <colorspace_fragment>
}`;

/** A ring of her light from radius r0 to r1 (m) over `dur`, `wid` m wide, at alpha `a`. Shrinks when r1 < r0. */
export function wave(kit: Kit, p: Pal, x: number, z: number, r0: number, r1: number, dur: number, wid = 0.35, a = 1, darkPass = 0.5): void {
  const m = new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, RING_FRAG, { ...palU(p), uK: { value: 0 }, uWid: { value: 0.1 }, uA: { value: 0 } })) as FloorMesh;
  m.renderOrder = 2;
  if (darkPass > 0) under(m, darkPass);
  m.position.set(x, 0.05, z);
  kit.fade(m, mats(m), dur, (k) => {
    const r = r0 + (r1 - r0) * (1 - (1 - k) ** 2);
    const s = r + wid * 2;
    m.scale.setScalar(s);
    setU(m, "uK", r / s);
    setU(m, "uWid", wid / s);
    setU(m, "uA", a * (1 - k));
  });
}

/** Every material of a mesh and its children (its dark pass): what kit.fade disposes. */
export function mats(o: THREE.Object3D): THREE.Material[] {
  const out: THREE.Material[] = [];
  o.traverse((c) => {
    const m = (c as THREE.Mesh).material;
    if (m) out.push(...(Array.isArray(m) ? m : [m]));
  });
  return out;
}

// ---------- wings and gusts swept on the floor, as dust or as light ----------

/**
 * A crescent swept around the mesh's origin, the blow along local +z: uR outer radius (m), uIn inner radius (share),
 * uArc half angle, uSweep 0..1 the leading edge from −arc to +arc, uTrail how far behind it the body lasts.
 */
const SLASH_FRAG = /* glsl */ `
uniform float uR, uIn, uArc, uSweep, uTrail, uA, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float r = length(p) / uR; float a = atan(p.x, p.y);
  float edge = mix(-uArc, uArc, uSweep); float behind = edge - a;
  float body = (behind < 0.0 ? exp(-behind * behind * 400.0) : exp(-behind / uTrail)) * smoothstep(-uArc - 0.25, -uArc + 0.05, a) * (1.0 - smoothstep(uArc, uArc + 0.25, a));
  float mid = (1.0 + uIn) * 0.5, hw = (1.0 - uIn) * 0.5;
  float th = hw * (0.45 + 0.55 * exp(-behind * behind * 6.0));
  float band = 1.0 - smoothstep(0.0, 1.0, abs(r - mid) / max(th, 0.01));
  float streak = 0.75 + 0.5 * noise(vec3(r * 14.0, a * 1.5, uSeed));
  float lead = exp(-behind * behind * 120.0) * smoothstep(0.0, 0.6, band);
  float v = (band * body * streak * 1.1 + lead * 0.6) * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.25) * smoothstep(0.02, 0.25, v), 1.0);
  #include <colorspace_fragment>
}`;

/** A gust in a cone along local +z: streaks rushing out, the front at uK of uR. */
const GUST_FRAG = /* glsl */ `
uniform float uR, uArc, uK, uA, uSeed, uTime, uLen;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float l = length(p); float r = l / uR; float a = atan(p.x, p.y);
  float inCone = 1.0 - smoothstep(uArc * 0.75, uArc, abs(a));
  float d = uK - r; float tail = d < 0.0 ? exp(-d * d * 300.0) : exp(-d / uLen);
  float st = smoothstep(0.42, 0.85, noise(vec3(a * 9.0 / uArc, (l - uK * uR) * 0.9, uSeed)));
  float v = inCone * tail * (0.25 + st * 1.1) * smoothstep(0.03, 0.15, r) * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.2) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;

const easeOut = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;
const easeOut3 = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

/**
 * A floor layer drawn as dust (normal blend, its palette's `dark` at `dust` of its strength) or as light (additive,
 * with a dark pass at `darkPass`).
 */
function floorLayer(m: FloorMesh, dust: number, darkPass: number): FloorMesh {
  if (dust > 0) {
    m.material.blending = THREE.NormalBlending;
    setU(m, "uUnder", dust);
    m.renderOrder = 1;
  } else if (darkPass > 0) under(m, darkPass);
  return m;
}

export interface SlashOpts {
  r: number;
  inner: number;
  arc: number;
  dur: number;
  trail: number;
  a: number;
  flip?: boolean;
  /** Drawn as dust at this strength (0: as light). */
  dust?: number;
  darkPass?: number;
}

/** A wing (a crescent) swept on the floor at (x, z), the blow toward `angle` (0 = +z). */
export function slash(kit: Kit, p: Pal, x: number, z: number, angle: number, o: SlashOpts): void {
  const m = floorLayer(
    new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, SLASH_FRAG, { ...palU(p), uR: { value: o.r }, uIn: { value: o.inner }, uArc: { value: o.arc }, uSweep: { value: 0 }, uTrail: { value: o.trail }, uA: { value: 0 } })) as FloorMesh,
    o.dust ?? 0,
    o.darkPass ?? 0,
  );
  m.position.set(x, 0.06, z);
  m.rotation.y = angle;
  m.scale.set(o.flip ? -o.r : o.r, 1, o.r);
  kit.fade(m, mats(m), o.dur, (k) => {
    setU(m, "uSweep", easeOut3(k * 1.6));
    setU(m, "uA", o.a * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4));
  });
}

export interface GustOpts {
  r: number;
  arc: number;
  dur: number;
  len: number;
  a: number;
  dust?: number;
  darkPass?: number;
}

/** A gust rushing out from (x, z) toward `angle` over a cone of half angle `arc`. */
export function gust(kit: Kit, p: Pal, x: number, z: number, angle: number, o: GustOpts): void {
  const m = floorLayer(
    new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, GUST_FRAG, { ...palU(p), uR: { value: o.r }, uArc: { value: o.arc }, uK: { value: 0 }, uA: { value: 0 }, uLen: { value: o.len } })) as FloorMesh,
    o.dust ?? 0,
    o.darkPass ?? 0,
  );
  m.position.set(x, 0.07, z);
  m.rotation.y = angle;
  m.scale.setScalar(o.r * 1.05);
  kit.fade(m, mats(m), o.dur, (k) => {
    setU(m, "uK", easeOut(k) * 1.02);
    setU(m, "uA", o.a * (1 - k * k));
  });
}

// ---------- a cone of lantern light, a column of light ----------

/** Bright where it faces the camera, soft at its silhouette (no rim line), brighter near the lantern; dust drifts down. */
const FRES_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv;
void main() { vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vW = position; vUv = uv; gl_Position = projectionMatrix * mv; }`;
const CONE_FRAG = /* glsl */ `
uniform float uA, uTime, uSeed;
varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv;
${HEAD}
void main() {
  float f = abs(dot(normalize(vN), normalize(vV))); float h = vUv.y; float a = atan(vW.z, vW.x);
  float n = fbm(vec3(cos(a) * 2.0 + uSeed, sin(a) * 2.0, h * 2.5 + uTime * 0.18));
  float v = pow(f, 2.0) * (0.08 + 0.6 * h * h) * (0.7 + 0.5 * n) * uA;
  gl_FragColor = vec4(palCol(v * 1.4) * v, 1.0);
  #include <colorspace_fragment>
}`;
/** An open cone, its tip a share of its foot's radius, hanging from y = 0 down to −1: scale (foot, height, foot). Shared. */
const CONE_TIP = 0.06;
const CONE = new THREE.CylinderGeometry(CONE_TIP, 1, 1, 40, 1, true).translate(0, -0.5, 0);

export function lightCone(p: Pal): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(CONE, shaderMat(FRES_VERT, CONE_FRAG, { ...palU(p), uA: { value: 0 } }, { side: THREE.DoubleSide }));
  m.renderOrder = 5;
  return m;
}

/** An open column of light from the floor up: brighter at its rim and foot, wisps rising. */
const PILLAR_FRAG = /* glsl */ `
uniform float uTime, uA, uSeed, uRise;
varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv;
${HEAD}
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float a = atan(vW.z, vW.x); float h = vUv.y;
  float n = fbm(vec3(cos(a) * 1.5 + uSeed, sin(a) * 1.5, h * 3.0 - uTime * uRise));
  float v = (pow(rim, 1.6) * 0.7 + 0.25) * (0.55 + 0.8 * n) * pow(1.0 - h, 1.6) * uA;
  v += exp(-h * h * 60.0) * 0.5 * uA;
  gl_FragColor = vec4(palCol(v * 1.2) * v, 1.0);
  #include <colorspace_fragment>
}`;
/** A unit column, y from 0 to 1, radius 1: scale (r, h, r). Shared. */
const COLUMN = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0);

export function pillar(p: Pal, rise: number): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(COLUMN, shaderMat(FRES_VERT, PILLAR_FRAG, { ...palU(p), uA: { value: 0 }, uRise: { value: rise } }, { side: THREE.DoubleSide }));
  m.renderOrder = 5;
  return m;
}

// ---------- a cloud of dust with lantern light deep in it (the one ray-marched volume) ----------

const CLOUD_FRAG = /* glsl */ `
uniform float uTime, uSeed, uA, uFlow, uDens;
${HEAD}
float field(vec3 p) {
  float r = length(p * vec3(1.0, 1.3, 1.0));
  float n = fbm(p * 1.9 + vec3(uSeed, uSeed - uTime * uFlow, uSeed * 0.5));
  return ((1.0 - r) * 1.2 + (n - 0.5) * 1.3) * uA - 0.15;
}
vec3 shade(float v) { return palCol(v * uDens) * 0.55; }
`;
/** Steps through the cloud: few, it is soft. */
export const CLOUD_STEPS = 22;

/** A soft ball of radius 1 (scale it uniformly); uA how thick it is. */
export function dustCloud(p: Pal, o: { gain: number; flow: number; dens: number }): THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial> {
  const m = marched(CLOUD_FRAG + marchMain(CLOUD_STEPS), { ...palU(p), uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, uA: { value: 0 }, uFlow: { value: o.flow }, uDens: { value: o.dens } }, new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
  m.material.uniforms.uGain!.value = o.gain;
  m.frustumCulled = false;
  return m;
}

// ---------- strips: a clean tracer, a ribbon of dust ----------

/** A camera-facing strip from uHead back along uDir for uLen m (its vertices are placed here). */
const STRIP_VERT = /* glsl */ `
uniform vec3 uHead, uDir; uniform float uLen, uW, uTaper;
varying vec2 vUv;
void main() {
  vUv = uv; float u = 1.0 - uv.y; vec3 c = uHead - uDir * u * uLen;
  vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  float w = uW * pow(max(1.0 - u, 0.0), uTaper) + 0.01;
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * w, 1.0);
}`;
/** A clean tracer: a hot line with a soft glow, fading toward the tail. No noise. */
const BEAM_FRAG = /* glsl */ `
uniform float uGain, uFade, uHot;
varying vec2 vUv;
${HEAD}
void main() {
  float u = 1.0 - vUv.y; float a = abs(vUv.x - 0.5) * 2.0;
  float v = (exp(-a * a * 18.0) * uHot + exp(-a * a * 3.0) * 0.45) * pow(1.0 - u, 1.4);
  gl_FragColor = vec4(palCol(v * 1.35) * v * uGain * uFade, 1.0);
  #include <colorspace_fragment>
}`;
/** A ribbon of dust light, its noise pinned to the path travelled (uDist), its head fading in over uHeadSoft m. */
const RIBBON_FRAG = /* glsl */ `
uniform float uTime, uSeed, uGain, uFade, uDist, uLen, uRough, uHeadSoft;
varying vec2 vUv;
${HEAD}
void main() {
  float u = 1.0 - vUv.y; float a = abs(vUv.x - 0.5) * 2.0;
  float n = fbm(vec3((uDist - u * uLen) * 1.6, vUv.x * 2.5, uTime * 0.6 + uSeed));
  float v = (1.0 - u) * (1.0 - a * a) * 1.4 + (n - 0.5) * uRough;
  float head = uHeadSoft > 0.0 ? smoothstep(0.0, uHeadSoft, u * uLen) : 1.0;
  gl_FragColor = vec4(palCol(v) * smoothstep(0.05, 0.35, v) * uGain * uFade * head, 1.0);
  #include <colorspace_fragment>
}`;
const STRIP = new THREE.PlaneGeometry(1, 1, 2, 28);

export type Strip = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

/** `beam`: a clean tracer; else a ribbon of dust light. */
export function strip(p: Pal, beam: boolean, width: number, taper: number, gain: number, o: { hot?: number; rough?: number; headSoft?: number } = {}): Strip {
  const m = new THREE.Mesh(
    STRIP,
    shaderMat(STRIP_VERT, beam ? BEAM_FRAG : RIBBON_FRAG, {
      ...palU(p),
      uHead: { value: new THREE.Vector3() },
      uDir: { value: new THREE.Vector3(0, 0, 1) },
      uLen: { value: 0.01 },
      uW: { value: width },
      uTaper: { value: taper },
      uFade: { value: 1 },
      uDist: { value: 0 },
      uHot: { value: o.hot ?? 1 },
      uRough: { value: o.rough ?? 0.9 },
      uHeadSoft: { value: o.headSoft ?? 0 },
    }, { side: THREE.DoubleSide }),
  );
  setU(m, "uGain", gain);
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

/** Points a strip: its head, the unit direction it travels, the length shown, the distance travelled. */
export function aimStrip(s: Strip, x: number, y: number, z: number, dx: number, dz: number, len: number, dist: number, time: number): void {
  const u = s.material.uniforms;
  (u.uHead!.value as THREE.Vector3).set(x, y, z);
  (u.uDir!.value as THREE.Vector3).set(dx, 0, dz);
  u.uLen!.value = Math.max(0.01, len);
  u.uDist!.value = dist;
  u.uTime!.value = time;
}

// ---------- the wings: one drawing, three layers (canvas, drawn once) ----------

/** The wing pictures' size (px): large on screen (the Vigil's wings span ten metres). */
const WING_TEX = 512;

/**
 * A moth seen from above: forewings and hindwings, an eye-spot on each hindwing. `body` is the ash wing with a soot
 * pupil (normal blend); `eyes` the foxfire in it alone (additive: the iris rings, glints, the small forewing spots);
 * `light` the wings filled with foxfire light around the same eyes (the Vigil's).
 */
function wingTex(layer: "body" | "eyes" | "light", p: Pal, ash: THREE.Color): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = WING_TEX;
  const g = c.getContext("2d")!;
  const s = WING_TEX;
  const k = s / 512;
  const cx = s / 2;
  const cy = s * 0.5;
  const css = (col: THREE.Color, a: number): string => `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${a})`;
  // Canvas colours are sRGB: the palette's linear colours converted back.
  const srgb = (col: THREE.Color): THREE.Color => col.clone().convertLinearToSRGB();
  const fox = srgb(p.main);
  const hot = srgb(p.hot);
  const deep = srgb(p.deep);
  const dark = srgb(p.dark);
  const grey = srgb(ash);
  const glint = hot.clone().lerp(new THREE.Color(1, 1, 1), 0.5);
  const fill = layer === "light" ? 0.8 : 0;
  const eye = layer === "eyes" ? 1 : layer === "light" ? 0.7 : 0;
  const wing = (sx: number, x: number, y: number, rx: number, ry: number, rot: number, a: [string, string, string]): void => {
    g.save();
    g.translate(cx + sx * x * k, cy + y * k);
    g.rotate(sx * rot);
    g.scale(rx * k, ry * k);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, a[0]);
    gr.addColorStop(0.7, a[1]);
    gr.addColorStop(1, a[2]);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 1, 0, TAU);
    g.fill();
    g.restore();
  };
  g.filter = `blur(${5 * k}px)`;
  for (const sx of [-1, 1]) {
    if (layer === "body") {
      // Darker than the ash itself: grey over the pale floor has to read.
      wing(sx, 112, -44, 128, 66, -0.42, [css(grey.clone().multiplyScalar(0.6), 0.92), css(grey.clone().multiplyScalar(0.48), 0.8), css(grey.clone().multiplyScalar(0.32), 0)]);
      wing(sx, 84, 48, 92, 70, 0.45, [css(grey.clone().multiplyScalar(0.55), 0.92), css(grey.clone().multiplyScalar(0.43), 0.8), css(grey.clone().multiplyScalar(0.28), 0)]);
    } else if (fill > 0) {
      wing(sx, 112, -44, 128, 66, -0.42, [css(hot, fill), css(fox, fill * 0.7), css(deep, 0)]);
      wing(sx, 84, 48, 92, 70, 0.45, [css(hot, fill * 0.9), css(fox, fill * 0.6), css(deep, 0)]);
    }
  }
  g.filter = `blur(${2 * k}px)`;
  const disc = (x: number, y: number, r: number, stops: [number, string][]): void => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  };
  for (const sx of [-1, 1]) {
    const ex = cx + sx * 92 * k;
    const ey = cy + 52 * k;
    if (layer === "body") {
      // The soot pupil, soft-edged.
      disc(ex, ey, 26 * k, [[0, css(dark, 0.95)], [0.6, css(dark, 0.85)], [1, css(dark, 0)]]);
    } else if (eye > 0) {
      // The foxfire iris: a soft ring around the pupil, and a glint.
      disc(ex, ey, 44 * k, [[0, "rgba(0,0,0,0)"], [0.36, "rgba(0,0,0,0)"], [0.5, css(fox, eye)], [0.62, css(hot, eye)], [0.78, css(fox, eye * 0.6)], [1, css(deep, 0)]]);
      disc(ex - sx * 6 * k, ey - 8 * k, 8 * k, [[0, css(glint, eye)], [1, css(glint, 0)]]);
      // A smaller spot on each forewing.
      disc(cx + sx * 150 * k, cy - 58 * k, 18 * k, [[0, css(hot, eye * 0.7)], [0.5, css(fox, eye * 0.45)], [1, css(deep, 0)]]);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface Wings {
  body: THREE.Texture;
  eyes: THREE.Texture;
  light: THREE.Texture;
}
const wingCache = new Map<string, Wings>();
/** Her wing pictures, drawn once for her palette and shared. */
export function wings(p: Pal, ash: THREE.ColorRepresentation): Wings {
  const a = new THREE.Color(ash);
  const key = `${p.main.getHexString()}:${a.getHexString()}`;
  let w = wingCache.get(key);
  if (!w) wingCache.set(key, (w = { body: wingTex("body", p, a), eyes: wingTex("eyes", p, a), light: wingTex("light", p, a) }));
  return w;
}

/** A sprite of a wing picture: the ash (normal blend) or its light (additive). */
export function wingSprite(map: THREE.Texture, additive: boolean): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: 0 }));
  s.renderOrder = additive ? 9 : 8;
  return s;
}

/** The wings laid on the floor: ash (normal blend) under foxfire light (additive). Unit square in xz; scale it. The head toward −z. */
export function wingFloor(w: Wings): { group: THREE.Group; ash: THREE.MeshBasicMaterial; light: THREE.MeshBasicMaterial } {
  const mk = (map: THREE.Texture, add: boolean): THREE.MeshBasicMaterial =>
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false, fog: false });
  const ash = mk(w.body, false);
  const light = mk(w.light, true);
  const group = new THREE.Group();
  const a = new THREE.Mesh(FLAT_UNIT, ash);
  const l = new THREE.Mesh(FLAT_UNIT, light);
  a.renderOrder = 1;
  l.renderOrder = 3;
  l.position.y = 0.005;
  group.add(a, l);
  return { group, ash, light };
}
const FLAT_UNIT = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

// ---------- motes ----------

export interface MoteOpts {
  n?: number;
  spd?: number;
  vy?: number;
  up?: number;
  life?: number;
  size?: number;
  drag?: number;
  grav?: number;
  jit?: number;
  dx?: number;
  dz?: number;
  cone?: number;
  col?: RGB;
  col2?: RGB;
}

/** Motes of scale dust: pale, dying to olive, drifting. */
export function motes(kit: Kit, p: Pal, x: number, y: number, z: number, o: MoteOpts = {}): void {
  kit.particles.emit(x, y, z, { spd: 0.5, vy: 0.2, life: 0.6, size: 0.16, drag: 1.5, ...o, col: o.col ?? p.pale, col2: o.col2 ?? p.olive });
}

/** Motes drawn in to (x, y, z) from a ring `r0`–`r1` m out over `life`: dust gathering in a hand. */
export function gather(kit: Kit, p: Pal, x: number, y: number, z: number, r0: number, r1: number, life: number, o: MoteOpts = {}): void {
  const a = rand(0, TAU);
  const r = rand(r0, r1);
  // The speed a particle gets is 35–100% of `spd`: aim for the middle, so it ends round the hand.
  kit.particles.emit(x + Math.cos(a) * r, y + rand(-0.3, 0.3), z + Math.sin(a) * r, { spd: r / life / 0.68, dx: -Math.cos(a), dz: -Math.sin(a), cone: 0, life, size: 0.14, col: p.pale, col2: p.fox, ...o });
}

/** Regen of hers on a friend: motes rising off the body, `rate` a second. */
export function regenMotes(kit: Kit, p: Pal, x: number, z: number, rate: number, dt: number): void {
  if (dt <= 0 || Math.random() > rate * dt) return;
  const a = rand(0, TAU);
  const r = rand(0.3, 0.5);
  motes(kit, p, x + Math.cos(a) * r, rand(0.2, 1.2), z + Math.sin(a) * r, { spd: 0.1, vy: rand(0.7, 1.1), life: 0.9, size: rand(0.12, 0.19), drag: 0.5, col2: p.fox });
}

// ---------- sprite pools: ash puffs and soft flares, made once ----------

interface PoolItem {
  s: THREE.Sprite;
  m: THREE.SpriteMaterial;
  live: boolean;
  t: number;
  life: number;
  delay: number;
  s0: number;
  s1: number;
  op: number;
  v: THREE.Vector3;
  /** 0: a puff (swells, fades soft); 1: a flare (swells, falls off). */
  kind: 0 | 1;
}

/** How fast a puff of dust slows (1/s). */
const PUFF_DRAG = 0.9;
/** The share of its life a puff takes to come in. */
const PUFF_IN = 0.06;

/**
 * A fixed set of sprites reused in turn: puffs of dust (normal blend) or flares of light (additive). Nothing is made
 * or freed while they play.
 */
export class SpritePool {
  private readonly items: PoolItem[] = [];
  private next = 0;

  constructor(
    kit: Kit,
    n: number,
    additive: boolean,
    map: THREE.Texture,
    order: number,
  ) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      const s = new THREE.Sprite(m);
      s.visible = false;
      s.renderOrder = order;
      kit.group.add(s);
      this.items.push({ s, m, live: false, t: 0, life: 1, delay: 0, s0: 1, s1: 1, op: 1, v: new THREE.Vector3(), kind: 0 });
    }
  }

  private take(): PoolItem {
    const it = this.items[this.next]!;
    this.next = (this.next + 1) % this.items.length;
    return it;
  }

  /** A soft puff at (x, y, z), drifting at `v` (slowing), swelling from s0 to s1 m over `life`. */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, op: number, tint: THREE.Color, delay = 0): void {
    const it = this.take();
    it.s.position.set(x, y, z);
    it.v.set(vx, vy, vz);
    it.m.color.copy(tint);
    it.m.rotation = rand(0, TAU);
    Object.assign(it, { live: true, t: -delay, life, delay, s0, s1, op, kind: 0 });
    it.s.visible = false;
  }

  /** A flare of light at (x, y, z) that swells to `size` m and falls off over `dur`. */
  flare(x: number, y: number, z: number, size: number, dur: number, c: THREE.ColorRepresentation): void {
    const it = this.take();
    it.s.position.set(x, y, z);
    it.v.set(0, 0, 0);
    it.m.color.set(c);
    it.m.rotation = 0;
    Object.assign(it, { live: true, t: 0, life: dur, delay: 0, s0: size * 0.5, s1: size * 1.3, op: 1, kind: 1 });
  }

  update(dt: number): void {
    for (const it of this.items) {
      if (!it.live) continue;
      it.t += dt;
      if (it.t < 0) continue;
      const q = Math.min(1, it.t / it.life);
      it.s.visible = true;
      if (it.kind === 0) {
        it.s.position.addScaledVector(it.v, dt);
        it.v.multiplyScalar(Math.exp(-PUFF_DRAG * dt));
        it.s.scale.setScalar(it.s0 + (it.s1 - it.s0) * Math.sqrt(q));
        // Seen at once (a puff is there on its first frame), thinning as it spreads.
        it.m.opacity = it.op * Math.min(1, q / PUFF_IN) * (1 - q * q);
      } else {
        it.s.scale.setScalar(it.s0 + (it.s1 - it.s0) * q);
        it.m.opacity = 1 - q;
      }
      if (q >= 1) {
        it.live = false;
        it.s.visible = false;
      }
    }
  }

  clear(): void {
    for (const it of this.items) {
      it.live = false;
      it.s.visible = false;
    }
  }

  /** Shows every sprite once (the warm-up compiles what is visible). */
  warm(): void {
    for (const it of this.items) it.s.visible = true;
  }
}

/** The pools every effect of hers draws on: ash puffs (normal blend) and flares of light (additive). */
export interface Pools {
  ash: SpritePool;
  glow: SpritePool;
}

/** Ash puffs and flares in flight at once, at most. */
const POOL_SIZE = { ash: 120, glow: 32 };

export function pools(kit: Kit): Pools {
  return { ash: new SpritePool(kit, POOL_SIZE.ash, false, smokeTexture(), 6), glow: new SpritePool(kit, POOL_SIZE.glow, true, tex().glow, 9) };
}

/** A soft glow sprite of her light held on something (a head, a lantern): additive. */
export function glowSprite(c: THREE.ColorRepresentation, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex().glow, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity }));
  s.renderOrder = 9;
  return s;
}

export { easeOut, easeOut3 };

/** Where her throwing hand is when she stands at (x, z) facing (dx, dz): a little ahead and to her right, `h` m up. */
export function hand(x: number, z: number, dx: number, dz: number, h: number): THREE.Vector3 {
  return new THREE.Vector3(x + dx * 0.5 + dz * 0.35, h, z + dz * 0.5 - dx * 0.35);
}

/** How many of something to emit this frame at `rate` a second (a whole number, carried by chance). */
export function count(rate: number, dt: number): number {
  const n = rate * dt;
  return Math.floor(n) + (Math.random() < n - Math.floor(n) ? 1 : 0);
}
