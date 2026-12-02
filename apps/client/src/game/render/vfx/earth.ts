// Building blocks for earth effects drawn as light (GAME_DESIGN §6), the counterpart of light.ts for Cairn's kit:
// the ground splitting in cracks of his light (from a point or along a line), rings with a dark partner, carved runes,
// a furrow, a charge's bow wave and scrape, his stone as a texture (strata, cracks, moss) on plain boxes, and stone
// pieces that heave out of the ground or fly, each set one InstancedMesh.
// Earth and stone are objects lit by the scene; his magic is light that lives in their seams (additive). Every floor
// layer has a dark pass under it (normal blend, the palette's dark tone): additive light alone burns to white on the
// arena's pale floor, and the dark pass keeps a crack a dark line once its light has gone.
// Crack widths are in metres and antialiased to a pixel (fwidth), so they stay thin at any zoom.

import * as THREE from "three";
import { ORB_DAIS, TAU, floorHeight, rand, type RGB } from "../gfx.ts";
import { toon } from "../toon.ts";
import { NOISE, color, rockGeometry, type Kit } from "./kit.ts";
import { smokeTexture } from "./light.ts";

/** The earth palette as uniforms: a near-white tinted with the champion, its light particle colour, its signature, its dark particle colour, and the dark tone of the dark passes. */
export function earthPalette(col: [RGB, RGB], hex: THREE.ColorRepresentation): Record<string, THREE.IUniform> {
  const light = color(col[0]);
  const deep = color(col[1]);
  return {
    uCore: { value: light.clone().lerp(new THREE.Color(1, 1, 1), 0.5) },
    uYel: { value: light },
    uMid: { value: color(hex) },
    uEdge: { value: deep },
    uDark: { value: deep.clone().multiplyScalar(0.28) },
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

const LOCAL_VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** A flat square on the floor, 2 × 2 (−1 to 1 in x and z): scale it to the radius. Shared, never disposed. */
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
/**
 * A strip along +z from 0 to 1, −1 to 1 across: scale x to the half width, z to the length. Shared. Cut finely along
 * its length so that it can climb over the orb's dais (STRIP_VERT).
 */
const STRIP = new THREE.PlaneGeometry(2, 1, 6, 120).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
/** A strip's vertices lifted by the floor's height under them (the orb's dais): a crack runs over it, not under it. */
const STRIP_VERT = /* glsl */ `
uniform vec4 uDais;
uniform float uDaisH;
varying vec3 vL;
void main() {
  vL = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  float r = length(w.xz - uDais.xy);
  w.y += uDaisH * (1.0 - smoothstep(uDais.z, uDais.w, r));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const DAIS_U = (): Record<string, THREE.IUniform> => ({ uDais: { value: new THREE.Vector4(ORB_DAIS.x, ORB_DAIS.z, ORB_DAIS.top, ORB_DAIS.bottom) }, uDaisH: { value: ORB_DAIS.height } });
/** How high the floor stands at (x, z) (the orb's dais), for pieces set on it. */
export { floorHeight };

export type FloorMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

function floorMat(frag: string, uniforms: Record<string, THREE.IUniform>, additive = true, vert = LOCAL_VERT): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

/**
 * Adds the dark pass under an additive floor mesh: the same shader in normal blend with uUnder at `op`, drawn first.
 * It shares the mesh's uniforms (so it follows every change) and its material is disposed with the mesh's (mats()).
 */
export function under(m: FloorMesh, op: number): FloorMesh {
  const mat = m.material.clone();
  mat.uniforms = m.material.uniforms;
  mat.blending = THREE.NormalBlending;
  const d = new THREE.Mesh(m.geometry, mat);
  d.renderOrder = m.renderOrder - 1;
  d.position.y = -0.004;
  d.onBeforeRender = () => (mat.uniforms.uUnder!.value = op);
  d.onAfterRender = () => (mat.uniforms.uUnder!.value = 0);
  m.add(d);
  return m;
}

/** Every material of a floor mesh and its dark pass: what kit.fade disposes. */
export const mats = (m: THREE.Object3D): THREE.Material[] => {
  const out: THREE.Material[] = [];
  m.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (mat) out.push(...(Array.isArray(mat) ? mat : [mat]));
  });
  return out;
};

const setU = (m: FloorMesh, name: string, v: number): void => {
  m.material.uniforms[name]!.value = v;
};

// ---------- the ground splitting from a point ----------

/**
 * Radial cracks of light out to uK (a share of uR), with a bright front, cooling to dark (uCool); the dark pass keeps
 * them as dark lines once the light has gone. Seven cracks, each with one branch; their angle wanders piecewise with
 * the distance, so they run straight and kink sharply, like stone breaking. uWid scales their width.
 */
const SPLIT_FRAG = /* glsl */ `
uniform float uR, uS, uK, uCool, uA, uSeed, uTime, uWid;
varying vec3 vL;
${HEAD}
float hsh(float a, float b) { return hash(vec3(a * 1.17 + 0.31, b * 0.73 + 1.91, uSeed + 0.57)); }
float jag(float i, float l) { float s = uR * 0.2; float k = floor(l / s), f = fract(l / s); return mix(hsh(i, k), hsh(i, k + 1.0), f) - 0.5; }
float wrapA(float d) { return d - 6.2831853 * floor((d + 3.14159265) / 6.2831853); }
void main() {
  vec2 p = vL.xz * uS;
  float l = length(p);
  float r = l / uR;
  float a = atan(p.y, p.x);
  float mpp = max(fwidth(l), 1e-4);
  float crack = 0.0, edge = 0.0;
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float th = (fi + 0.3 + 0.4 * hsh(fi, 91.0)) * 6.2831853 / 7.0, len = uR * (0.72 + 0.28 * hsh(fi, 17.0));
    float dm = abs(wrapA(a - th - jag(fi, l) * 0.5)) * l, in1 = step(l, len);
    float w = uWid * mix(0.033, 0.007, clamp(l / len, 0.0, 1.0));
    crack = max(crack, (1.0 - smoothstep(w - mpp, w + mpp, dm)) * in1);
    edge = max(edge, (1.0 - smoothstep(w, w * 3.0 + mpp, dm)) * in1);
    float b = uR * (0.28 + 0.25 * hsh(fi, 33.0)), sg = hsh(fi, 47.0) > 0.5 ? 1.0 : -1.0, bl = uR * (0.18 + 0.2 * hsh(fi, 59.0));
    float db = abs(wrapA(a - th - jag(fi, b) * 0.5 - sg * 0.85 * (l - b) / max(l, 0.01) - jag(fi + 20.0, l) * 0.3)) * l;
    float on = step(b, l) * step(l, b + bl), wb = uWid * 0.013 * (1.0 - clamp((l - b) / bl, 0.0, 1.0));
    crack = max(crack, (1.0 - smoothstep(wb - mpp, wb + mpp, db)) * on * 0.8);
    edge = max(edge, (1.0 - smoothstep(wb, wb * 3.0 + mpp, db)) * on * 0.8);
  }
  float mask = smoothstep(0.03, 0.18, r);
  crack *= mask; edge *= mask;
  float rev = smoothstep(uK + 0.02, uK - 0.07, r);
  float front = exp(-pow((r - uK) * uR * 2.6, 2.0)) * step(r, uK + 0.05) * (1.0 - uCool);
  float heart = exp(-r * r * 9.0) * rev;
  if (uUnder > 0.0) {
    gl_FragColor = vec4(uDark, clamp((edge * rev * 0.85 + heart * 0.3) * uA, 0.0, 1.0) * uUnder);
  } else {
    float v = (crack * rev * (1.0 - 0.85 * uCool) * 0.7 + crack * front * 0.45 + heart * 0.2 * (1.0 - uCool)) * uA;
    gl_FragColor = vec4(palCol(v) * smoothstep(0.02, 0.2, v), 1.0);
  }
  #include <colorspace_fragment>
}`;

/** Cracks from a point out to radius `r` (m), closed: set its reveal with setSplit. `wid` scales their width. */
export function splitMesh(pal: Record<string, THREE.IUniform>, r: number, darkPass = 0.6, wid = 1): FloorMesh {
  const m = new THREE.Mesh(SQUARE, floorMat(SPLIT_FRAG, { ...pal, uR: { value: r * 0.95 }, uS: { value: r }, uK: { value: 0 }, uCool: { value: 0 }, uA: { value: 1 }, uWid: { value: wid } }));
  m.scale.setScalar(r);
  m.renderOrder = 2;
  m.position.y = 0.045;
  return darkPass > 0 ? under(m, darkPass) : m;
}

/** `open`: the share of the radius the cracks reach; `cool`: 0 lit to 1 dark; `a`: the whole fades. */
export function setSplit(m: FloorMesh, open: number, cool: number, a: number, time = 0): void {
  setU(m, "uK", Math.min(1.05, open));
  setU(m, "uCool", Math.min(1, Math.max(0, cool)));
  setU(m, "uA", Math.max(0, a));
  setU(m, "uTime", time);
}

/** A one-shot split: opens in `open` s, cools over `cool` s; the dark cracks fade in the last 30 % of `dur`. */
export function split(kit: Kit, x: number, z: number, r: number, pal: Record<string, THREE.IUniform>, o: { dur?: number; open?: number; cool?: number; a?: number; darkPass?: number } = {}): void {
  const dur = o.dur ?? 0.9;
  const open = o.open ?? 0.08;
  const cool = o.cool ?? 0.45;
  const a = o.a ?? 1;
  const m = splitMesh(pal, r, o.darkPass ?? 0.6);
  m.position.set(x, 0.045, z);
  m.rotation.y = rand(0, TAU);
  kit.fade(m, mats(m), dur, (k) => {
    const s = k * dur;
    setSplit(m, s / open, (s - open) / cool, a * (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3), kit.time);
  });
}

// ---------- a crack along a line ----------

/**
 * One jagged crack along the strip (+z, uL m) and a thinner one in some stretches, revealed to uK (a share) with a
 * bright front, cooling (uCool). uW scales the width. The strip's own x runs −1 to 1: uHalf is its half width in m.
 */
const CRACKLINE_FRAG = /* glsl */ `
uniform float uL, uW, uHalf, uK, uCool, uA, uSeed, uTime;
varying vec3 vL;
${HEAD}
float hsh(float a, float b) { return hash(vec3(a * 1.17 + 0.31, b * 0.73 + 1.91, uSeed + 0.57)); }
float jagl(float i, float z, float s) { float k = floor(z / s), f = fract(z / s); return mix(hsh(i, k), hsh(i, k + 1.0), f) - 0.5; }
void main() {
  float z = vL.z * uL, x = vL.x * uHalf, s = vL.z;
  float mpp = max(fwidth(z), 1e-4);
  float d0 = abs(x - jagl(0.0, z, 0.7) * 0.5), d1 = abs(x - jagl(1.0, z, 0.45) * 0.9);
  float on1 = step(0.5, hsh(2.0, floor(z / 1.3)));
  float w0 = 0.036 * uW * (0.7 + 0.3 * hsh(3.0, floor(z / 0.7))), w1 = 0.015 * uW;
  float tip = smoothstep(0.0, 0.03, s) * smoothstep(1.0, 0.95, s);
  float crack = max(1.0 - smoothstep(w0 - mpp, w0 + mpp, d0), (1.0 - smoothstep(w1 - mpp, w1 + mpp, d1)) * on1 * 0.7) * tip;
  float edge = max(1.0 - smoothstep(w0, w0 * 3.0 + mpp, d0), (1.0 - smoothstep(w1, w1 * 3.0 + mpp, d1)) * on1 * 0.7) * tip;
  float rev = smoothstep(uK + 0.01, uK - 0.03, s);
  float front = exp(-pow((s - uK) * uL * 1.2, 2.0)) * (1.0 - uCool) * exp(-x * x * 40.0) * smoothstep(1.0, 0.9, s);
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(edge * rev * 0.85 * uA + front * 0.3 * uA, 0.0, 1.0) * uUnder);
  else {
    float v = (crack * rev * (1.0 - 0.8 * uCool) * 0.75 + front * 0.25) * uA;
    gl_FragColor = vec4(palCol(v) * smoothstep(0.02, 0.2, v), 1.0);
  }
  #include <colorspace_fragment>
}`;

/** A crack along +z from the mesh's origin, `len` m long: set uK (reveal), uCool, uA. */
export function crackLine(pal: Record<string, THREE.IUniform>, len: number, wid = 1, darkPass = 0.6): FloorMesh {
  const half = 1.1;
  const m = new THREE.Mesh(STRIP, floorMat(CRACKLINE_FRAG, { ...pal, ...DAIS_U(), uL: { value: len }, uW: { value: wid }, uHalf: { value: half }, uK: { value: 0 }, uCool: { value: 0 }, uA: { value: 1 } }, true, STRIP_VERT));
  m.scale.set(half, 1, len);
  m.renderOrder = 2;
  m.position.y = 0.05;
  return under(m, darkPass);
}

// ---------- rings, runes, a furrow, a charge ----------

/** A ring growing on the floor, with a dark partner so it stays coloured on the pale floor (on a unit square). */
const RING_FRAG = /* glsl */ `
uniform float uK, uWid, uA, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  float l = length(vL.xz);
  float d = (l - uK) / uWid;
  float n = noise(vec3(vL.xz / max(l, 0.001) * 2.5, uSeed));
  float g = exp(-d * d) * (0.8 + 0.3 * n) * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(g, 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(g * 0.75) * g, 1.0);
  #include <colorspace_fragment>
}`;

/** A ring from radius r0 to r1 (m) over `dur`, `wid` m wide, at alpha `a`. */
export function earthRing(kit: Kit, x: number, z: number, r0: number, r1: number, dur: number, pal: Record<string, THREE.IUniform>, wid = 0.3, a = 0.8, darkPass = 0.55): void {
  const m = under(new THREE.Mesh(SQUARE, floorMat(RING_FRAG, { ...pal, uK: { value: 0 }, uWid: { value: 0.1 }, uA: { value: 0 } })), darkPass);
  m.renderOrder = 2;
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

/**
 * A ring of carved runes at uR0 m (the mesh is scaled to uR0 + 0.45): three strokes a cell, lit in turn up to uOn
 * (0 to 1), turned by uRot; the dark pass engraves them.
 */
const RUNES_FRAG = /* glsl */ `
uniform float uA, uN, uOn, uRot, uR0, uS, uSeed, uTime;
varying vec3 vL;
${HEAD}
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
void main() {
  vec2 p = vL.xz * uS;
  float r = length(p);
  float q = fract((atan(p.y, p.x) + uRot) / 6.2831853) * uN;
  float cell = floor(q);
  float cw = 6.2831853 * uR0 / uN;
  vec2 c = vec2((fract(q) - 0.5) * cw, r - uR0);
  float d = 1e3;
  for (int k = 0; k < 3; k++) {
    float fk = float(k) + 1.13, cc = cell + 0.37;
    vec2 A = (vec2(hash(vec3(cc, fk, uSeed + 2.1)), hash(vec3(cc, fk + 7.0, uSeed + 2.1))) - 0.5) * vec2(cw * 0.5, 0.34);
    vec2 B = (vec2(hash(vec3(cc, fk + 3.0, uSeed + 2.1)), hash(vec3(cc, fk + 11.0, uSeed + 2.1))) - 0.5) * vec2(cw * 0.5, 0.34);
    d = min(d, seg(c, A, B));
  }
  float glyph = 1.0 - smoothstep(0.022, 0.05, d);
  float rims = exp(-pow((r - uR0 - 0.3) * 36.0, 2.0)) + exp(-pow((r - uR0 + 0.3) * 36.0, 2.0));
  float lit = smoothstep(cell, cell + 1.0, uOn * uN);
  float v = (glyph * 0.7 + rims * 0.22) * lit * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(v * 1.3, 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(v) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;

/** A ring of `n` runes at radius `r0` (m): set uOn, uRot, uA. */
export function runeRing(pal: Record<string, THREE.IUniform>, r0: number, n: number, darkPass = 0.75): FloorMesh {
  const s = r0 + 0.45;
  const m = new THREE.Mesh(SQUARE, floorMat(RUNES_FRAG, { ...pal, uA: { value: 1 }, uN: { value: n }, uOn: { value: 1 }, uRot: { value: 0 }, uR0: { value: r0 }, uS: { value: s } }));
  m.scale.setScalar(s);
  m.renderOrder = 2;
  m.position.y = 0.05;
  return under(m, darkPass);
}

/**
 * A furrow along the strip (+z, uL m), uW m half wide: a dark trench (the dark pass) whose ragged edges hold, with a
 * thin line of his light flowing slowly along its floor and a faint light on its lips; opens to uK (a share), fades with uA.
 */
const FURROW_FRAG = /* glsl */ `
uniform float uL, uW, uHalf, uK, uA, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  float s = vL.z, zm = vL.z * uL;
  float x = vL.x * uHalf / uW;
  float ax = abs(x);
  float tip = smoothstep(0.0, 0.07, s) * smoothstep(1.0, 0.93, s);
  float w = (1.0 + (noise(vec3(zm * 1.6, uSeed, 0.0)) - 0.5) * 0.45) * mix(0.25, 1.0, tip) * uA;
  float rev = smoothstep(uK + 0.02, uK - 0.03, s);
  float inside = smoothstep(w + 0.06, w - 0.14, ax) * rev;
  if (uUnder > 0.0) {
    float depth = inside * (0.55 + 0.45 * smoothstep(w, 0.0, ax));
    gl_FragColor = vec4(uDark * 0.6, clamp(depth * 1.15, 0.0, 1.0) * uUnder);
  } else {
    float flow = 0.55 + 0.45 * fbm(vec3(zm * 0.9 - uTime * 0.3, uSeed, uTime * 0.12));
    float bed = exp(-x * x * 60.0) * inside * flow;
    float lips = exp(-pow((ax - w) * 7.0, 2.0)) * rev * (0.6 + 0.4 * noise(vec3(zm * 1.3, uSeed + 5.0, 0.0)));
    float v = (bed * 0.22 + lips * 0.16) * uA;
    gl_FragColor = vec4(palCol(v) * smoothstep(0.02, 0.2, v), 1.0);
  }
  #include <colorspace_fragment>
}`;

/** A furrow along +z from the origin, `len` m long and `half` m half wide: set uK, uA, uTime. */
export function furrowMesh(pal: Record<string, THREE.IUniform>, len: number, half: number): FloorMesh {
  const gw = half * 2.1;
  const m = new THREE.Mesh(STRIP, floorMat(FURROW_FRAG, { ...pal, ...DAIS_U(), uL: { value: len }, uW: { value: half }, uHalf: { value: gw }, uK: { value: 1 }, uA: { value: 1 } }, true, STRIP_VERT));
  m.scale.set(gw, 1, len);
  m.renderOrder = 2;
  m.position.y = 0.045;
  return under(m, 0.9);
}

/** A scrape pressed into the ground along the strip, revealed to uK: dark earth (normal blend). */
const TRACK_FRAG = /* glsl */ `
uniform float uL, uK, uA, uSeed;
varying vec3 vL;
${HEAD}
void main() {
  float s = vL.z, zm = vL.z * uL;
  float e = 1.0 + (noise(vec3(zm * 1.8, uSeed, 0.0)) - 0.5) * 0.5;
  float body = smoothstep(e, e * 0.45, abs(vL.x));
  float streak = 0.55 + 0.6 * noise(vec3(vL.x * 3.5, zm * 0.7, uSeed + 3.0));
  float rev = smoothstep(uK + 0.01, uK - 0.03, s) * smoothstep(-0.01, 0.03, s);
  gl_FragColor = vec4(uDark, clamp(body * streak * rev * uA * 0.22, 0.0, 1.0));
  #include <colorspace_fragment>
}`;

/** A scrape along +z, `len` m long and `half` m half wide: set uK (a share) and uA. */
export function trackMesh(pal: Record<string, THREE.IUniform>, len: number, half: number): FloorMesh {
  const m = new THREE.Mesh(STRIP, floorMat(TRACK_FRAG, { ...pal, ...DAIS_U(), uL: { value: len }, uK: { value: 0 }, uA: { value: 1 } }, false, STRIP_VERT));
  m.scale.set(half, 1, len);
  m.renderOrder = 1;
  m.position.y = 0.03;
  return m;
}

/**
 * The bow wave of a charge, heading +z: an arc of ground light ahead and two wake arms trailing back, its noise pinned
 * to the ground (uDist, metres run). On a square of half size uWide·2.6.
 */
const PLOW_FRAG = /* glsl */ `
uniform float uA, uDist, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz * 2.6;
  float d = length(p - vec2(0.0, -0.1));
  float fw = smoothstep(-0.25, 0.45, (p.y + 0.1) / max(d, 0.001));
  float arc = exp(-pow((d - 0.95) * 5.5, 2.0)) * fw;
  float wx = 0.9 + max(0.0, 0.2 - p.y) * 0.42;
  float wake = exp(-pow((abs(p.x) - wx) * 4.5, 2.0)) * smoothstep(0.35, -0.1, p.y) * smoothstep(-2.5, -0.6, p.y);
  float n = noise(vec3(p.x * 3.0, (p.y + uDist) * 1.3, uSeed));
  float v = (arc * (0.7 + 0.45 * n) + wake * (0.25 + 0.7 * n) * 0.75) * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(v, 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(v * 0.85) * smoothstep(0.03, 0.25, v), 1.0);
  #include <colorspace_fragment>
}`;

/** A bow wave heading +z, `wide` scaling it: set uA and uDist. */
export function plowMesh(pal: Record<string, THREE.IUniform>, wide = 1): FloorMesh {
  const m = new THREE.Mesh(SQUARE, floorMat(PLOW_FRAG, { ...pal, uA: { value: 0 }, uDist: { value: 0 } }));
  m.scale.setScalar(2.6 * wide);
  m.renderOrder = 2;
  m.position.y = 0.05;
  return under(m, 0.6);
}

// ---------- his stone: a texture, not geometry ----------

/** One tile of the stone texture covers this many metres and repeats: a long wall and a thin slab show the stone at one scale. */
export const STONE_TILE = 2;
const STONE_BASE = "#a39a86";

let stone: { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } | null = null;

/**
 * Weathered sandstone-grey stone (the map): mottling, faint strata, a few forking cracks, and moss along the foot (the
 * bottom of the tile) with a few patches higher up. The glow map is the same cracks, white: his light in the stone.
 * Both repeat seamlessly; drawn once, shared, never disposed.
 */
export function stoneTextures(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  if (stone) return stone;
  const S = 256;
  const mk = (): HTMLCanvasElement => {
    const c = document.createElement("canvas");
    c.width = c.height = S;
    return c;
  };
  const base = mk();
  const glow = mk();
  const g = base.getContext("2d")!;
  const e = glow.getContext("2d")!;
  let seed = 7;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Draws everything nine times so the tile repeats without a seam.
  const wrap = (f: (dx: number, dy: number) => void): void => {
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) f(dx, dy);
  };
  const blob = (x: number, y: number, r: number, c: string, a: number): void =>
    wrap((dx, dy) => {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      gr.addColorStop(0, `rgba(${c},${a})`);
      gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr;
      g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    });
  g.fillStyle = STONE_BASE;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const light = rnd() < 0.5;
    blob(rnd() * S, rnd() * S, 6 + rnd() * 26, light ? "214,205,184" : "92,84,70", light ? 0.22 : 0.2);
  }
  for (let i = 0; i < 6; i++) {
    const y0 = rnd() * S;
    g.strokeStyle = `rgba(80,72,60,${0.08 + rnd() * 0.08})`;
    g.lineWidth = 1 + rnd() * 2;
    wrap((dx, dy) => {
      g.beginPath();
      for (let x = -4; x <= S + 4; x += 8) g.lineTo(x + dx, y0 + dy + Math.sin(x * 0.05 + i) * 3);
      g.stroke();
    });
  }
  e.fillStyle = "#000";
  e.fillRect(0, 0, S, S);
  g.lineCap = e.lineCap = "round";
  g.lineJoin = e.lineJoin = "round";
  const line = (ctx: CanvasRenderingContext2D, pts: [number, number][], dx: number, dy: number, lw: number, col: string): void => {
    ctx.lineWidth = lw;
    ctx.strokeStyle = col;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + dx, py + dy) : ctx.moveTo(px + dx, py + dy)));
    ctx.stroke();
  };
  const crack = (x: number, y: number, a: number, n: number, w: number, depth: number): void => {
    const pts: [number, number][] = [[x, y]];
    for (let k = 0; k < n; k++) {
      a += (rnd() - 0.5) * 0.7;
      x += Math.cos(a) * 7;
      y += Math.sin(a) * 7;
      pts.push([x, y]);
      if (depth < 2 && rnd() < 0.14) crack(x, y, a + (0.6 + rnd() * 0.5) * (rnd() < 0.5 ? -1 : 1), Math.round(n * 0.4), w * 0.6, depth + 1);
    }
    wrap((dx, dy) => {
      line(g, pts, dx, dy, w * 2.2, "rgba(235,228,210,.25)");
      line(g, pts, dx, dy, w, "rgba(52,48,40,.85)");
      line(e, pts, dx, dy, w * 3, "rgba(255,255,255,.25)");
      line(e, pts, dx, dy, w * 0.9, "rgba(255,255,255,1)");
    });
  };
  for (let i = 0; i < 4; i++) crack(rnd() * S, rnd() * S, rnd() * TAU, 9 + Math.round(rnd() * 8), 1 + rnd() * 0.9, 0);
  // Moss: a soft mat with small tufts on it, so it reads as moss and not as dots.
  const clump = (cx: number, cy: number, r: number, n: number): void => {
    blob(cx, cy, r * 1.1, "84,112,62", 0.38);
    for (let k = 0; k < n; k++) {
      const a = rnd() * TAU;
      const q = Math.sqrt(rnd()) * r;
      blob(cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.55, 2 + rnd() * 3.5, rnd() < 0.6 ? "98,128,72" : "122,148,88", 0.45);
    }
  };
  for (let i = 0; i < 9; i++) clump(rnd() * S, S - 8 - rnd() * 26, 12 + rnd() * 14, 22);
  for (let i = 0; i < 3; i++) clump(rnd() * S, rnd() * S * 0.7, 6 + rnd() * 8, 10);
  const tex = (c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  return (stone = { map: tex(base, true), glow: tex(glow, false) });
}

/**
 * His stone as a toon material (it stands in the world beside the arena's own): the texture, tinted by `tint` (white
 * for none), its cracks glowing in `glow` at `intensity` (emissiveIntensity, which an effect may animate).
 */
export function stoneMaterial(tint: THREE.ColorRepresentation, glow: THREE.ColorRepresentation, intensity: number): THREE.MeshToonMaterial {
  const t = stoneTextures();
  const m = toon(tint, t.map);
  m.emissive.set(glow);
  m.emissiveMap = t.glow;
  m.emissiveIntensity = intensity;
  return m;
}

/** A plain box with its foot at y = 0 and UVs in metres (one tile = STONE_TILE m), the foot at the bottom of the tile. */
export function stoneBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  const uv = g.attributes.uv!;
  for (let i = 0; i < p.count; i++) {
    const side = Math.abs(n.getX(i)) > 0.5;
    const top = Math.abs(n.getY(i)) > 0.5;
    const u = side ? p.getZ(i) : p.getX(i);
    const v = top ? p.getZ(i) : p.getY(i);
    // The end faces start elsewhere in the tile, so a corner does not show the same crack twice.
    uv.setXY(i, u / STONE_TILE + (side ? 0.37 : 0), v / STONE_TILE);
  }
  return g;
}

// ---------- stone pieces ----------

const O = new THREE.Object3D();
/** Rock chips and shards: lumpy, shared, never disposed. */
export const ROCK = rockGeometry(1, 0.22, 0.7);

export interface HeaveItem {
  x: number;
  z: number;
  /** Height and width of the piece (the geometry spans −1 to 1 in y, scaled by h). */
  h: number;
  w: number;
  yaw: number;
  /** Lean outward, radians. */
  tilt: number;
  /** Seconds after the call it starts to rise. */
  t0: number;
}

/** Pieces that heave out of the floor, hold and sink back: one InstancedMesh, one draw. */
export function heave(kit: Kit, items: HeaveItem[], geo: THREE.BufferGeometry, mat: THREE.Material, o: { rise?: number; hold?: number; sink?: number } = {}): void {
  if (!items.length) return;
  const rise = o.rise ?? 0.07;
  const hold = o.hold ?? 0.12;
  const sink = o.sink ?? 0.3;
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  im.frustumCulled = false;
  const life = rise + hold + sink;
  const total = Math.max(...items.map((i) => i.t0)) + life;
  kit.fade(im, [], total, (k) => {
    const time = k * total;
    items.forEach((it, i) => {
      const q = time - it.t0;
      const up = q <= 0 || q >= life ? 0 : q < rise ? 1 - (1 - q / rise) ** 3 : q < rise + hold ? 1 : 1 - ((q - rise - hold) / sink) ** 2;
      O.position.set(it.x, -1.1 * it.h + up * it.h * 0.95, it.z);
      O.rotation.set(it.tilt, it.yaw, 0, "YXZ");
      O.scale.set(it.w, it.h, it.w * 0.8);
      O.updateMatrix();
      im.setMatrixAt(i, O.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    if (k >= 1) im.dispose();
  });
}

export interface FlingItem {
  p: THREE.Vector3;
  v: THREE.Vector3;
  /** Size: a number for a chip (scaled the same every way), a vector for a slab. */
  s: number | THREE.Vector3;
  life: number;
  /** Height of its centre when it lies on the ground (default: 0.7 of its height). */
  floor?: number;
}

/** Chips and slabs thrown, tumbling and bouncing once under gravity: one InstancedMesh. `trail`: chance a frame of a mote behind each. */
export function fling(kit: Kit, items: FlingItem[], geo: THREE.BufferGeometry, mat: THREE.Material, trail: [RGB, RGB] | null = null): void {
  if (!items.length) return;
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  im.frustumCulled = false;
  const total = Math.max(...items.map((i) => i.life));
  const st = items.map((it) => {
    const sv = typeof it.s === "number" ? new THREE.Vector3(it.s, it.s, it.s) : it.s;
    return { sv, r: new THREE.Euler(rand(0, TAU), rand(0, TAU), 0), w: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), floor: it.floor ?? sv.y * 0.7 };
  });
  let last = 0;
  kit.fade(im, [], total, (k) => {
    const now = k * total;
    const dt = now - last;
    last = now;
    items.forEach((it, i) => {
      const s = st[i]!;
      const kk = now / it.life;
      if (dt > 0 && kk < 1) {
        it.v.y -= 20 * dt;
        it.p.addScaledVector(it.v, dt);
        if (it.p.y < s.floor && it.v.y < 0) {
          it.p.y = s.floor;
          it.v.set(it.v.x * 0.45, -it.v.y * 0.25, it.v.z * 0.45);
          s.w.multiplyScalar(0.5);
        }
        s.r.x += s.w.x * dt;
        s.r.y += s.w.y * dt;
        s.r.z += s.w.z * dt;
        if (trail && kk < 0.4 && Math.random() < 0.3) kit.particles.emit(it.p.x, it.p.y, it.p.z, { spd: 0.2, col: trail[0], col2: trail[1], life: 0.22, size: 0.18 });
      }
      O.position.copy(it.p);
      O.rotation.copy(s.r);
      O.scale.copy(s.sv).multiplyScalar(kk >= 1 ? 0 : Math.min(1, (1 - kk) * 5));
      O.updateMatrix();
      im.setMatrixAt(i, O.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    if (k >= 1) im.dispose();
  });
}

/** Flying chips at this share of the sizes their callers give: small grit, not boulders. */
const CHIP_SCALE = 0.55;

/** `n` chips burst up from a point (around a circle of radius `r`), outward, or along `dir` (with `cone` of spread). */
export function chips(kit: Kit, x: number, y: number, z: number, n: number, mat: THREE.Material, o: { r?: number; speed?: [number, number]; up?: [number, number]; size?: [number, number]; life?: [number, number]; dir?: THREE.Vector3; cone?: number; trail?: [RGB, RGB] | null } = {}): void {
  const items: FlingItem[] = [];
  const r = o.r ?? 0.3;
  const [s0, s1] = o.speed ?? [2, 5];
  const [u0, u1] = o.up ?? [4, 8];
  const [z0, z1] = o.size ?? [0.08, 0.18];
  const [l0, l1] = o.life ?? [0.7, 1];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.3, 0.3);
    let dx = Math.cos(a);
    let dz = Math.sin(a);
    if (o.dir) {
      const c = o.cone ?? 1;
      dx = o.dir.x + dx * c;
      dz = o.dir.z + dz * c;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }
    const sp = rand(s0, s1);
    items.push({ p: new THREE.Vector3(x + Math.cos(a) * r, y, z + Math.sin(a) * r), v: new THREE.Vector3(dx * sp, rand(u0, u1), dz * sp), s: rand(z0, z1) * CHIP_SCALE, life: rand(l0, l1) });
  }
  fling(kit, items, ROCK, mat, o.trail ?? null);
}

/** Dust of weathered sandstone: soft smoke, normal blend. */
export const DUST = 0x968b76;

/** A soft puff of sandstone dust. */
export function dust(kit: Kit, x: number, y: number, z: number, v: THREE.Vector3, life: number, s0: number, s1: number, opacity = 0.38, delay = 0): void {
  kit.puff(x, y, z, { v, life, s0, s1, tint: DUST, opacity, delay, map: smokeTexture() });
}

/** A ring of dust pushed out along the floor from radius `r`. */
export function dustRing(kit: Kit, x: number, z: number, r: number, n: number, o: { speed?: number; life?: number; size?: [number, number]; opacity?: number } = {}): void {
  const speed = o.speed ?? 3;
  const [s0, s1] = o.size ?? [0.7, 1.7];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.2, 0.2);
    dust(kit, x + Math.cos(a) * r, 0.35, z + Math.sin(a) * r, new THREE.Vector3(Math.cos(a) * speed, 0.5, Math.sin(a) * speed), (o.life ?? 0.9) * rand(0.85, 1.15), s0, s1, o.opacity ?? 0.38, rand(0, 0.06));
  }
}

/** Dust along a segment (a wall's foot), pushed out to one side (`out` ±1) or both in turn (0). */
export function dustLine(kit: Kit, ax: number, az: number, bx: number, bz: number, n: number, o: { out?: number; speed?: number; opacity?: number; life?: number; size?: [number, number] } = {}): void {
  const dx = bx - ax;
  const dz = bz - az;
  const l = Math.hypot(dx, dz) || 1;
  const sx = -dz / l;
  const sz = dx / l;
  const speed = o.speed ?? 2.2;
  const [s0, s1] = o.size ?? [0.7, 1.7];
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const s = o.out || (i % 2 ? 1 : -1);
    dust(kit, ax + dx * k + sx * s * 0.3, 0.35, az + dz * k + sz * s * 0.3, new THREE.Vector3(sx * s * speed * rand(0.7, 1.2), rand(0.4, 1), sz * s * speed * rand(0.7, 1.2)), (o.life ?? 0.9) * rand(0.85, 1.15), s0, s1, o.opacity ?? 0.38, rand(0, 0.05));
  }
}

let chipMat: THREE.MeshToonMaterial | null = null;
/** Grey stone chips and grit, lit as objects. Shared, never disposed. */
export function chipMaterial(): THREE.MeshToonMaterial {
  return (chipMat ??= toon(0x7a7262));
}

/** Pebbles that heave or fly with a little of his light in their cracks: the stone texture on rock, glowing at `intensity`. */
const shardMats = new Map<string, THREE.MeshToonMaterial>();
export function shardMaterial(glow: THREE.ColorRepresentation, intensity = 0.7): THREE.MeshToonMaterial {
  const key = `${new THREE.Color(glow).getHexString()}:${intensity}`;
  let m = shardMats.get(key);
  if (!m) shardMats.set(key, (m = stoneMaterial(0xffffff, glow, intensity)));
  return m;
}

/** Motes of his light thrown from a point. */
export function motes(kit: Kit, x: number, y: number, z: number, n: number, col: [RGB, RGB], o: { spd?: number; up?: number; vy?: number; life?: number; dx?: number; dz?: number; cone?: number; jit?: number } = {}): void {
  kit.particles.emit(x, y, z, { n, spd: o.spd ?? 3, up: o.up ?? 0.4, vy: o.vy ?? 0, col: col[0], col2: col[1], life: o.life ?? 0.4, size: 0.22, drag: 3, dx: o.dx, dz: o.dz, cone: o.cone, jit: o.jit ?? 0 });
}
