// Tala's parts (tools/vfx-preview/kits/tally.js, approved): gunpowder, brass and clockwork drawn as light. Patina is the
// light (glows, rings, tracer halos), powder the hot core of every shot, brass the metal (casings, cogs, the spring,
// the wire); brass is the light of one button only, the Drumfire. Every floor layer has a dark pass under it
// (earth.ts `under`): additive light alone burns white on the pale floor.
// Built once and shared: the geometries, the brass pools (one InstancedMesh each). Made per effect: its materials
// (disposed by kit.fade; their programs are kept by the warm-up, vfx/warm.ts).

import * as THREE from "three";
import { getChampion, type Champion } from "@smash/content";
import type { MatchState, Unit } from "@smash/sim";
import { TAU, rand, rgb, type RGB } from "../../gfx.ts";
import { under, type FloorMesh } from "../earth.ts";
import { NOISE, tex, type Kit } from "../kit.ts";
import { flareAt, smokeTexture } from "../light.ts";

// ---------- tones ----------

/** The dark verdigris of her palette (docs/ART_STYLE.md §3): the dark passes and the blast's smoke. */
const DARK = "#0f2a26";
/** Powder smoke: a sun-bleached grey-green, normal blend. */
const SMOKE = "#6e7f74";

/** Her tones, from her champion's data: the shots' powder core, her patina, its deep tone, the brass of her companion. */
export interface Tones {
  hot: THREE.Color;
  main: THREE.Color;
  light: THREE.Color;
  deep: THREE.Color;
  dark: THREE.Color;
  brass: THREE.Color;
  smoke: THREE.Color;
  /** The same as linear RGB for the particle cloud. */
  rgb: { hot: RGB; main: RGB; light: RGB; deep: RGB; brass: RGB; dust: RGB; dust2: RGB };
}

const tonesCache = new Map<string, Tones>();
export function tonesOf(champ: Champion): Tones {
  let t = tonesCache.get(champ.id);
  if (t) return t;
  const primary = champ.abilities.primary;
  const hot = new THREE.Color(primary?.kind === "projectile" ? primary.visual.core : "#fff3c4");
  const brass = new THREE.Color(champ.companion?.color ?? primary?.color ?? "#d9b358");
  t = {
    hot,
    main: new THREE.Color(champ.color),
    light: new THREE.Color(champ.particles[0]),
    deep: new THREE.Color(champ.particles[1]),
    dark: new THREE.Color(DARK),
    brass,
    smoke: new THREE.Color(SMOKE),
    rgb: { hot: rgb(hot), main: rgb(champ.color), light: rgb(champ.particles[0]), deep: rgb(champ.particles[1]), brass: rgb(brass), dust: rgb("#b9ad94"), dust2: rgb("#6f6656") },
  };
  tonesCache.set(champ.id, t);
  return t;
}

/** A unit's champion: its own, or for a companion its owner's. */
export function championOf(state: MatchState, unitId: number): Champion | undefined {
  let u: Unit | undefined = state.units.find((x) => x.id === unitId);
  if (u?.kind === "companion") {
    const owner = u.owner;
    u = state.units.find((x) => x.id === owner);
  }
  return u?.kind === "champion" ? getChampion(u.champion) : undefined;
}

/** Which palette a layer burns in. */
export type PalKind = "patina" | "brass" | "wire";

/** The palette uniforms of a layer: hot, a pale mid, main, deep and the dark of its dark pass. */
export function palU(t: Tones, kind: PalKind): Record<string, THREE.IUniform> {
  let hot = t.hot.clone();
  let main = t.main.clone();
  let deep = t.deep.clone();
  if (kind === "brass") {
    main = t.brass.clone();
    deep = t.brass.clone().multiplyScalar(0.45);
  } else if (kind === "wire") {
    // Wire on the floor: a duller brass, so the knots end in brass and not in white on the pale sand.
    hot = t.brass.clone().lerp(t.hot, 0.5);
    main = t.brass.clone().multiplyScalar(0.85);
    deep = t.brass.clone().multiplyScalar(0.43);
  }
  return {
    uCore: { value: hot },
    uYel: { value: main.clone().lerp(hot, 0.55) },
    uMid: { value: main },
    uEdge: { value: deep },
    uDark: { value: t.dark.clone() },
    uUnder: { value: 0 },
  };
}

/** The palette uniforms, noise, and `palCol(v)`: the colour of light `v` deep (0 at its edge, about 1.3 at its heart). */
const HEAD = /* glsl */ `
uniform vec3 uCore, uYel, uMid, uEdge, uDark;
uniform float uUnder;
${NOISE}
vec3 palCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;

const LOCAL_VERT = /* glsl */ `varying vec3 vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const END = /* glsl */ `#include <colorspace_fragment>
}`;

function mat(vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, o: { additive?: boolean; side?: THREE.Side } = {}): THREE.ShaderMaterial {
  const additive = o.additive ?? true;
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, uGain: { value: 1 }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: o.side ?? THREE.FrontSide,
  });
}

export const setU = (m: THREE.Mesh, name: string, v: number): void => {
  (m.material as THREE.ShaderMaterial).uniforms[name]!.value = v;
};

// ---------- shared geometry (never disposed) ----------

/** A flat square on the floor, 2 × 2: scale it to the radius. */
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
/** A strip along +z from 0 to 1, −1 to 1 across (floor marks). */
const STRIP = new THREE.PlaneGeometry(2, 1, 4, 48).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
/** A camera-facing strip, placed in its vertex shader: a tracer's few segments, a smoke thread's many. */
const BEAM_GEO = new THREE.PlaneGeometry(1, 1, 2, 6);
const THREAD_GEO = new THREE.PlaneGeometry(1, 1, 1, 32);

// ---------- a tracer: a hot line with a soft halo, from a head back along its flight ----------

const BEAM_VERT = /* glsl */ `
uniform vec3 uHead, uDir; uniform float uLen, uW, uTaper; varying vec2 vUv;
void main() {
  vUv = uv;
  float u = 1.0 - uv.y;
  vec3 c = uHead - uDir * u * uLen;
  vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  float w = uW * pow(max(1.0 - u, 0.0), uTaper) + 0.004;
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * w, 1.0);
}`;
/** Clean: no noise at all, only a core and a halo fading toward the tail. */
const BEAM_FRAG = /* glsl */ `
uniform float uGain, uFade, uHot, uFlat; varying vec2 vUv;
${HEAD}
void main() {
  float u = 1.0 - vUv.y;
  float a = abs(vUv.x - 0.5) * 2.0;
  float core = exp(-a * a * 23.0), halo = exp(-a * a * 3.5) * 0.42;
  // A tracer fades toward its tail; a wire held between two points (uFlat 1) is as bright its whole length.
  float v = (core * uHot + halo) * mix(pow(1.0 - u, 1.4), 1.0, uFlat);
  gl_FragColor = vec4(palCol(v * 1.17), v * uGain * uFade * (1.0 - smoothstep(0.7, 1.0, a)));
  ${END}`;

export type Beam = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

/** A tracer `width` wide; `hot`: how bright its core line is against the halo. */
export function beam(t: Tones, kind: PalKind, width: number, gain: number, hot = 1, taper = 0.25): Beam {
  const m = new THREE.Mesh(
    BEAM_GEO,
    mat(BEAM_VERT, BEAM_FRAG, { ...palU(t, kind), uHead: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, 0, 1) }, uLen: { value: 0.01 }, uW: { value: width }, uTaper: { value: taper }, uFade: { value: 1 }, uHot: { value: hot }, uFlat: { value: 0 } }, { side: THREE.DoubleSide }),
  );
  m.material.uniforms.uGain!.value = gain;
  m.frustumCulled = false;
  m.renderOrder = 8;
  return m;
}

/** Points a tracer: its head, the unit direction it flies, the length shown. */
export function aimBeam(b: Beam, head: THREE.Vector3, dir: THREE.Vector3, len: number): void {
  const u = b.material.uniforms;
  (u.uHead!.value as THREE.Vector3).copy(head);
  (u.uDir!.value as THREE.Vector3).copy(dir);
  u.uLen!.value = Math.max(0.01, len);
}

// ---------- a thread of powder smoke left along a shot's path ----------

const THREAD_VERT = /* glsl */ `
uniform vec3 uP0, uP1; uniform float uW, uRise; varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 c = mix(uP0, uP1, uv.y) + vec3(0.0, uRise * uv.y, 0.0);
  vec3 d = normalize(uP1 - uP0 + vec3(0.0, 1e-4, 0.0));
  vec3 side = normalize(cross(d, normalize(cameraPosition - c)));
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * uW, 1.0);
}`;
/**
 * Normal blend; its noise pinned to the path (metres from the muzzle) and drifting across it as it ages; hidden ahead
 * of the head's trail (uK, metres from the muzzle), then it widens, rises and thins.
 */
const THREAD_FRAG = /* glsl */ `
uniform float uAge, uLen, uOp, uK, uSeed; uniform vec3 uTint; varying vec2 vUv;
${NOISE}
void main() {
  float s = vUv.y * uLen;
  float a = abs(vUv.x - 0.5) * 2.0;
  float n = fbm(vec3(s * 0.7 + uSeed, (vUv.x - 0.5) * 1.4 - uAge * 0.9, uAge * 0.3));
  float body = exp(-a * a * 2.2) * smoothstep(0.0, 0.6, s) * smoothstep(uK + 0.05, uK - 0.8, s);
  gl_FragColor = vec4(uTint, body * smoothstep(0.3, 0.75, n + 0.1) * uOp);
  ${END}`;

export type Thread = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

export function thread(t: Tones): Thread {
  const m = new THREE.Mesh(
    THREAD_GEO,
    mat(THREAD_VERT, THREAD_FRAG, { uP0: { value: new THREE.Vector3() }, uP1: { value: new THREE.Vector3(0, 0, 0.01) }, uW: { value: 0.1 }, uRise: { value: 0 }, uAge: { value: 0 }, uLen: { value: 0.01 }, uOp: { value: 0 }, uK: { value: 0 }, uTint: { value: t.smoke.clone() } }, { additive: false, side: THREE.DoubleSide }),
  );
  m.frustumCulled = false;
  m.renderOrder = 6;
  return m;
}

// ---------- the drum on the floor ----------

/**
 * The drum around her feet: uCount chambers, uN of them loaded (a fraction: the one going in), turned by uRot; uFlash a
 * ring as it closes. Chambers at 0.6 of its radius.
 */
const DRUM_FRAG = /* glsl */ `
uniform float uA, uN, uCount, uRot, uFlash; varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float r = length(p); float v = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i); if (fi >= uCount) break;
    float ang = fi / uCount * 6.2831853 + uRot; vec2 c = vec2(sin(ang), cos(ang)) * 0.6; float d = length(p - c);
    float lit = clamp(uN - fi, 0.0, 1.0);
    v += exp(-pow((d - 0.12) * 30.0, 2.0)) * 0.22;
    v += smoothstep(0.15, 0.07, d) * lit * 0.42 + exp(-d * d * 260.0) * lit * 0.32;
  }
  float rim = exp(-pow((r - 0.86) * 34.0, 2.0)) * 0.22 + exp(-pow((r - 0.3) * 44.0, 2.0)) * 0.12;
  v = (v + rim) * uA + uFlash * 0.45 * exp(-pow((r - 0.86) * 9.0, 2.0));
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 0.95) * smoothstep(0.02, 0.2, v) * 0.55, 1.0);
  ${END}`;
/** The drum's radius (m): chambers at 0.8 m, clear of the team ring under her. */
export const DRUM_R = 1.35;

export function drum(t: Tones, kind: PalKind, count: number): FloorMesh {
  const m = new THREE.Mesh(SQUARE, mat(LOCAL_VERT, DRUM_FRAG, { ...palU(t, kind), uA: { value: 0 }, uN: { value: 0 }, uCount: { value: count }, uRot: { value: 0 }, uFlash: { value: 0 } }));
  m.renderOrder = 2;
  under(m, 0.6);
  m.scale.setScalar(DRUM_R);
  return m;
}

/** Where chamber `i` of `count` is in the world. */
export function chamberAt(m: FloorMesh, i: number, count: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = (i / count) * TAU + (m.material.uniforms.uRot!.value as number);
  return out.set(m.position.x + Math.sin(a) * 0.6 * DRUM_R, 0.2, m.position.z + Math.cos(a) * 0.6 * DRUM_R);
}

// ---------- the Ticker's fuse ----------

/**
 * A ring of 12 dashes around the mine: uN of them still lit (whole dashes: it burns down a dash a tick), the newest
 * to go out flashing (uTick, falling to 0) and the last lit one hot where the fuse burns. uLit 0: lying, all dim.
 */
const FUSE_FRAG = /* glsl */ `
uniform float uA, uN, uLit, uTick; varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float r = length(p); float f = fract(atan(p.x, -p.y) / 6.2831853 + 1.0);
  float i = floor(f * 12.0);
  float band = exp(-pow((r - 0.8) * 26.0, 2.0));
  float dash = smoothstep(0.44, 0.34, abs(fract(f * 12.0) - 0.5));
  float lit = step(i, uN - 0.5);
  float burning = step(abs(i - (uN - 1.0)), 0.1) * uLit;
  float gone = step(abs(i - uN), 0.1) * uTick;
  float v = (band * dash * (0.16 + 0.7 * lit * uLit + 0.55 * burning + 0.6 * gone)) * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.25) * smoothstep(0.02, 0.2, v) * 0.75, 1.0);
  ${END}`;
export const FUSE_DASHES = 12;

export function fuseRing(t: Tones): FloorMesh {
  const m = new THREE.Mesh(SQUARE, mat(LOCAL_VERT, FUSE_FRAG, { ...palU(t, "patina"), uA: { value: 0 }, uN: { value: FUSE_DASHES }, uLit: { value: 0 }, uTick: { value: 0 } }));
  m.renderOrder = 2;
  return under(m, 0.55);
}

// ---------- a ring of light on the floor ----------

/** A ring at radius uK (share of the square's half size), uWid wide, varying only around itself. */
const RING_FRAG = /* glsl */ `
uniform float uK, uWid, uA, uSeed; varying vec3 vL;
${HEAD}
void main() {
  float l = length(vL.xz); float d = (l - uK) / uWid;
  float n = noise(vec3(vL.xz / max(l, 0.001) * 2.5, uSeed));
  float g = exp(-d * d) * (0.8 + 0.35 * n) * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(g, 0.0, 1.0) * uUnder) : vec4(palCol(g * 1.1) * g * 0.75, 1.0);
  ${END}`;

/** A ring of light from radius r0 to r1 over `dur`, fading out; its dark pass at `dark`. */
export function ring(kit: Kit, t: Tones, kind: PalKind, x: number, z: number, r0: number, r1: number, dur: number, wid = 0.3, a = 0.8, dark = 0.5, y = 0.05): void {
  const m = new THREE.Mesh(SQUARE, mat(LOCAL_VERT, RING_FRAG, { ...palU(t, kind), uK: { value: 0 }, uWid: { value: 0.1 }, uA: { value: 0 } }));
  m.renderOrder = 2;
  under(m, dark);
  m.position.set(x, y, z);
  const u = m.material.uniforms;
  kit.fade(m, mats2(m), dur, (k) => {
    const r = r0 + (r1 - r0) * (1 - (1 - k) ** 2);
    const half = r + wid * 2;
    m.scale.setScalar(half);
    u.uK!.value = r / half;
    u.uWid!.value = wid / half;
    u.uA!.value = a * (1 - k);
  });
}

/** A floor mesh's material and its dark pass's (what kit.fade disposes). */
export const mats2 = (m: THREE.Mesh): THREE.Material[] => {
  const out: THREE.Material[] = [m.material as THREE.Material];
  for (const c of m.children) out.push((c as THREE.Mesh).material as THREE.Material);
  return out;
};

// ---------- the spring (Overwind) ----------

const FRES_VERT = /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec2 vUv; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vUv = uv; gl_Position = projectionMatrix * mv; }`;
/** A tube of light wound round her, kept up to uK of its length, hot where it ends. */
const COIL_FRAG = /* glsl */ `
uniform float uK, uA, uGain; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
${HEAD}
void main() {
  float along = vUv.x; float keep = smoothstep(uK + 0.003, uK - 0.003, along); if (keep <= 0.0) discard;
  float face = abs(dot(normalize(vN), normalize(vV)));
  float tip = exp(-pow((along - uK) * 70.0, 2.0));
  float v = ((0.3 + 0.5 * pow(face, 1.5)) * (0.6 + 0.4 * along) + tip * 0.9) * uA;
  vec3 c = mix(uMid, uYel, tip * 0.7 + 0.15 * pow(face, 4.0));
  gl_FragColor = vec4(c * v * keep * uGain, 1.0);
  ${END}`;

/** The spring: `turns` turns from y0 to y1 at radius r, narrowing a little toward the top. */
class Helix extends THREE.Curve<THREE.Vector3> {
  constructor(
    readonly r: number,
    readonly y0: number,
    readonly y1: number,
    readonly turns: number,
  ) {
    super();
  }
  override getPoint(t: number, o = new THREE.Vector3()): THREE.Vector3 {
    const a = t * this.turns * TAU;
    return o.set(Math.cos(a) * this.r * (1 - 0.12 * t), this.y0 + (this.y1 - this.y0) * t, Math.sin(a) * this.r * (1 - 0.12 * t));
  }
}
/** The spring's shape: six turns round her, from her boots to over her head. */
export const SPRING = new Helix(0.68, 0.15, 1.95, 6);
const SPRING_GEO = new THREE.TubeGeometry(SPRING, 240, 0.03, 6, false);

export type Coil = THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
export function coil(t: Tones): Coil {
  const m = new THREE.Mesh(SPRING_GEO, mat(FRES_VERT, COIL_FRAG, { ...palU(t, "brass"), uK: { value: 1 }, uA: { value: 0 } }));
  m.material.uniforms.uGain!.value = 0.45;
  m.renderOrder = 5;
  return m;
}

// ---------- the net (the Lasso's wire coiled round the legs) ----------

/** A net of brass wire as a tent: diamond mesh along a cone, knots at the crossings, a weighted hem. */
const TENT_FRAG = /* glsl */ `
uniform float uA, uN, uM, uGain; varying vec2 vUv;
${HEAD}
void main() {
  vec2 q = vec2(vUv.x * uN + vUv.y * uM, vUv.x * uN - vUv.y * uM);
  vec2 d = abs(fract(q + 0.5) - 0.5); vec2 fw = fwidth(q) * 0.9;
  vec2 l = 1.0 - smoothstep(vec2(0.045) - fw, vec2(0.045) + fw, d);
  float line = max(l.x, l.y), knot = l.x * l.y;
  float hem = exp(-pow(vUv.y * 22.0, 2.0));
  float v = (line * 0.7 + knot * 0.7 + hem * 0.55) * smoothstep(0.96, 0.72, vUv.y) * uA;
  vec3 c = mix(uMid, uYel, clamp(knot + hem * 0.4, 0.0, 1.0));
  gl_FragColor = vec4(c * v * uGain, 1.0);
  ${END}`;
/** The tent: an open cone 2 m high, radius 1 at its foot (scale it), its foot at y 0. */
const TENT_GEO = new THREE.CylinderGeometry(0.1, 1.0, 2.0, 40, 1, true).translate(0, 1.0, 0);

export type Tent = THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
export function tent(t: Tones): Tent {
  const m = new THREE.Mesh(TENT_GEO, mat(LOCAL_VERT, TENT_FRAG, { ...palU(t, "brass"), uA: { value: 1 }, uN: { value: 9 }, uM: { value: 3.5 } }, { side: THREE.DoubleSide }));
  m.material.uniforms.uGain!.value = 0.4;
  m.renderOrder = 5;
  return m;
}

/** The same net on the floor: spokes and rings with knots, sagging a little between the spokes, open to uOpen. */
const NET_FRAG = /* glsl */ `
uniform float uA, uSpokes, uRings, uOpen; varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz; float r = length(p) / max(uOpen, 0.01); float a = atan(p.y, p.x);
  float sp = abs(fract(a / 6.2831853 * uSpokes + 0.5) - 0.5) * 2.0; float spoke = exp(-sp * sp * r * r * 900.0 / uSpokes);
  float rr = r * uRings; float sag = 0.06 * sin(a * uSpokes);
  float ring = exp(-pow((fract(rr + sag) - 0.5) * 2.0, 2.0) * 60.0) * step(0.5, rr);
  float v = max(spoke, ring) * smoothstep(1.0, 0.9, r) * uA;
  v += exp(-sp * sp * 400.0) * exp(-pow((fract(rr + sag) - 0.5) * 2.0, 2.0) * 30.0) * step(0.5, rr) * uA * 0.6;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.1) * smoothstep(0.03, 0.3, v) * 0.55, 1.0);
  ${END}`;

export function floorNet(t: Tones, r: number): FloorMesh {
  const m = new THREE.Mesh(SQUARE, mat(LOCAL_VERT, NET_FRAG, { ...palU(t, "wire"), uA: { value: 1 }, uSpokes: { value: 10 }, uRings: { value: 4 }, uOpen: { value: 1 } }));
  m.renderOrder = 2;
  under(m, 0.55);
  m.scale.setScalar(r);
  return m;
}

// ---------- marks on the floor (normal blend, the dark tone) ----------

/** Two boot scuffs along a strip (+z, 0 to 1; x ±1 = the half width), broken by noise pinned to the ground, revealed to uK. */
const SCUFF_FRAG = /* glsl */ `
uniform float uK, uA, uL, uSeed; uniform vec3 uDark; varying vec3 vL;
${NOISE}
void main() {
  float s = vL.z; float x = vL.x;
  float boots = exp(-pow((abs(x) - 0.5) * 6.0, 2.0));
  float n = noise(vec3(s * uL * 2.6, x * 2.0, uSeed));
  float rev = smoothstep(uK + 0.02, uK - 0.06, s) * smoothstep(0.0, 0.1, s);
  gl_FragColor = vec4(uDark, boots * smoothstep(0.3, 0.65, n) * rev * uA);
  ${END}`;

export function scuff(t: Tones, len: number, half: number): FloorMesh {
  const m = new THREE.Mesh(STRIP, mat(LOCAL_VERT, SCUFF_FRAG, { uK: { value: 0 }, uA: { value: 0 }, uL: { value: len }, uDark: { value: t.deep.clone().multiplyScalar(0.35) } }, { additive: false }));
  m.scale.set(half, 1, len);
  m.renderOrder = 1;
  return m;
}

/** A ragged stain of the dark tone (normal blend) on a disc of radius 1. */
const STAIN_FRAG = /* glsl */ `
uniform float uA, uSeed; uniform vec3 uDark; varying vec3 vL;
${NOISE}
void main() {
  float l = length(vL.xz); float n = fbm(vec3(vL.xz * 1.3, uSeed));
  gl_FragColor = vec4(uDark, smoothstep(1.0, 0.55, l + (n - 0.5) * 0.5) * uA);
  ${END}`;

/** A stain where something blew up: it holds, then fades over the second half of `dur`. */
export function stain(kit: Kit, t: Tones, x: number, z: number, r: number, dur: number, op: number): void {
  const m = new THREE.Mesh(SQUARE, mat(LOCAL_VERT, STAIN_FRAG, { uA: { value: op }, uDark: { value: t.dark.clone() } }, { additive: false }));
  m.position.set(x, 0.022, z);
  m.scale.setScalar(r);
  m.renderOrder = 1;
  kit.fade(m, [m.material], dur, (k) => (m.material.uniforms.uA!.value = op * (k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5)));
}

// ---------- brass that falls: casings and cogs ----------

/** A spent casing, a cog of the Ticker's clockwork. */
const CASE_GEO = new THREE.CylinderGeometry(0.028, 0.028, 0.1, 8);
const COG_GEO = (() => {
  const s = new THREE.Shape();
  const n = 8;
  for (let i = 0; i < n * 2; i++) {
    const a0 = (i / (n * 2)) * TAU;
    const a1 = ((i + 1) / (n * 2)) * TAU;
    const r = i % 2 ? 0.78 : 1;
    if (i === 0) s.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
    s.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
    s.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.3, 0, TAU, true);
  s.holes.push(hole);
  return new THREE.ExtrudeGeometry(s, { depth: 0.28, bevelEnabled: false }).center();
})();

interface Bit {
  p: THREE.Vector3;
  v: THREE.Vector3;
  r: THREE.Euler;
  w: THREE.Vector3;
  size: number;
  t: number;
  life: number;
}

const O = new THREE.Object3D();
const C = new THREE.Color();
/** Seconds a bit leaving the gun or the blast stays hot (powder-pale), cooling to brass. */
const BIT_HOT = 0.35;

/**
 * A pool of brass bits under gravity, one InstancedMesh (one draw) for all of them: a casing out of the drum, a cog
 * out of a blast. Made once; a new bit takes the oldest slot when the pool is full.
 */
export class BrassPool {
  readonly mesh: THREE.InstancedMesh;
  private readonly bits: (Bit | null)[];
  private next = 0;
  private live = 0;
  private tones: Tones | null = null;

  constructor(
    kit: Kit,
    geo: THREE.BufferGeometry,
    n: number,
    private readonly rest: number,
  ) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.75, roughness: 0.38, emissive: 0x3a2c0c });
    this.mesh = new THREE.InstancedMesh(geo, m, n);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    // Every slot drawn, the idle ones at zero size: the instance colour is set once, so the program never changes.
    O.scale.setScalar(0);
    O.updateMatrix();
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, O.matrix);
      this.mesh.setColorAt(i, C.set(0xffffff));
    }
    this.mesh.visible = false;
    this.bits = new Array<Bit | null>(n).fill(null);
    kit.group.add(this.mesh);
  }

  add(p: THREE.Vector3, v: THREE.Vector3, size: number, life: number, t: Tones): void {
    this.tones = t;
    const i = this.next;
    this.next = (this.next + 1) % this.bits.length;
    if (!this.bits[i]) this.live++;
    this.bits[i] = { p: p.clone(), v: v.clone(), r: new THREE.Euler(rand(0, TAU), rand(0, TAU), 0), w: new THREE.Vector3(rand(-14, 14), rand(-14, 14), rand(-14, 14)), size, t: 0, life };
    this.mesh.visible = true;
  }

  update(dt: number): void {
    const t = this.tones;
    if (!this.live || !t) return;
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i];
      if (!b) continue;
      b.t += dt;
      if (b.t >= b.life) {
        this.bits[i] = null;
        this.live--;
        O.scale.setScalar(0);
        O.updateMatrix();
        this.mesh.setMatrixAt(i, O.matrix);
        continue;
      }
      b.v.y -= 16 * dt;
      b.p.addScaledVector(b.v, dt);
      const floor = this.rest * b.size + 0.02;
      if (b.p.y < floor && b.v.y < 0) {
        b.p.y = floor;
        b.v.set(b.v.x * 0.45, -b.v.y * 0.3, b.v.z * 0.45);
        b.w.multiplyScalar(0.6);
      }
      b.r.x += b.w.x * dt;
      b.r.y += b.w.y * dt;
      b.r.z += b.w.z * dt;
      O.position.copy(b.p);
      O.rotation.copy(b.r);
      O.scale.setScalar(b.size * Math.min(1, ((b.life - b.t) / b.life) * 6));
      O.updateMatrix();
      this.mesh.setMatrixAt(i, O.matrix);
      // Hot as it leaves (pale powder), brass once it has cooled.
      this.mesh.setColorAt(i, C.copy(t.brass).lerp(t.hot, Math.max(0, 1 - b.t / BIT_HOT)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (!this.live) this.mesh.visible = false;
  }

  clear(): void {
    O.scale.setScalar(0);
    O.updateMatrix();
    for (let i = 0; i < this.bits.length; i++) {
      this.bits[i] = null;
      this.mesh.setMatrixAt(i, O.matrix);
    }
    this.live = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }
}

/** The casings and cogs of the whole kit: one pool each. */
export function casingPool(kit: Kit): BrassPool {
  return new BrassPool(kit, CASE_GEO, 40, 0.5);
}
export function cogPool(kit: Kit): BrassPool {
  return new BrassPool(kit, COG_GEO, 24, 0.3);
}

// ---------- small things ----------

/** A puff of powder smoke drifting up and along (dx, dz), lingering. */
export function puff(kit: Kit, t: Tones, x: number, y: number, z: number, dx: number, dz: number, op: number, life: number, s0: number, s1: number, delay = 0): void {
  kit.puff(x + rand(-0.1, 0.1), y, z + rand(-0.1, 0.1), {
    v: new THREE.Vector3(dx * rand(0.6, 1.2), rand(0.35, 0.6), dz * rand(0.6, 1.2)),
    life: life * rand(0.85, 1.15),
    s0,
    s1,
    tint: t.smoke,
    opacity: op,
    delay,
    map: smokeTexture(),
  });
}

/** A short soft flare of light. */
export function flare(kit: Kit, x: number, y: number, z: number, size: number, dur: number, c: THREE.Color): void {
  flareAt(kit, tex().glow, x, y, z, size, dur, c);
}

/** Dust kicked up off the sandstone floor (normal blend). */
export function dustAt(kit: Kit, x: number, z: number, n: number, r: number, speed: number, op: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.3, 0.3);
    kit.puff(x + Math.cos(a) * r, 0.3, z + Math.sin(a) * r, { v: new THREE.Vector3(Math.cos(a) * speed, 0.5, Math.sin(a) * speed), life: rand(0.7, 1), s0: 0.5, s1: 1.4, tint: 0x968b76, opacity: op, delay: rand(0, 0.05), map: smokeTexture() });
  }
}

/** Where the muzzle is: `off` m along the aim from (x, z), at shot height, on the line her shots fly (and her Spine flashes sit). */
export function muzzle(x: number, z: number, dx: number, dz: number, off: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x + dx * off, SHOT_Y, z + dz * off);
}

/** The height shots fly at (Fx draws projectiles there). */
export const SHOT_Y = 1.15;
