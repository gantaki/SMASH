// Gochu's parts (docs/VFX_GUIDE.md §9): food made magical. Chili heat is pink light with a cream-white core; broth,
// sauce and brine are a glossy liquid on the floor (normal blend: it never burns the pale floor white); steam is soft
// normal-blend smoke in cream with a breath of pink. The pot, the rice cake and the jar's shards are objects lit by the
// scene (no ink hull, no cel bands). Every floor light has a dark pass under it in his plum.
// Shaders are made here once each; their materials are made per use (kit.fade disposes them) and their programs are
// kept by the warm-up. Geometries and the lit materials are shared and never disposed.

import * as THREE from "three";
import { TAU, rand, shareTexture, type RGB } from "../../gfx.ts";
import { NOISE, color, tex, type Kit } from "../kit.ts";
import { LOCAL_VERT, cracks, flareAt, smokeTexture } from "../light.ts";
import { under, type FloorMesh } from "../earth.ts";

// ---------- palette ----------

/** His deep plum (docs/ART_STYLE.md §3): the dark passes, the char of a sear, the blind's haze. */
export const PLUM = "#2b1020";
/** Creamy noodle-white: what is food (noodles, the rice cake). */
export const NOODLE = "#ffe6c4";
/** Steam: cream with a breath of pink. */
export const STEAM = "#fbeef0";
/** Black cast iron (the pot). */
export const IRON = "#2a2024";
/** Glazed onggi earthenware (the jar's shards). */
export const CLAY = "#6b4433";

/** The five tones of a light layer: near-white core, light tone, signature, deep tone, plum. */
export interface Pal {
  core: THREE.Color;
  yel: THREE.Color;
  mid: THREE.Color;
  edge: THREE.Color;
  dark: THREE.Color;
}

/** His palette from his particle colours and his signature colour: a cream-white core tinted with his light tone. */
export function gochuPal(col: [RGB, RGB], hex: THREE.ColorRepresentation): Pal {
  const light = color(col[0]);
  return { core: light.clone().lerp(new THREE.Color(1, 1, 1), 0.86), yel: light, mid: color(hex), edge: color(col[1]), dark: new THREE.Color(PLUM) };
}

/** A trail of heat: the same tones with a pink core instead of near-white, so a long ribbon reads chili, not white. */
export function trailPal(p: Pal): Pal {
  return { ...p, core: p.yel.clone().lerp(new THREE.Color(1, 1, 1), 0.3) };
}

/** The broth of Crab Ramen, from its own colour (redder than his signature pink). */
export function brothPal(p: Pal, broth: THREE.ColorRepresentation): Pal {
  const b = new THREE.Color(broth);
  return { core: b.clone().lerp(new THREE.Color(1, 1, 1), 0.9), yel: b.clone().lerp(new THREE.Color(1, 1, 1), 0.38), mid: b, edge: b.clone().multiplyScalar(0.42), dark: p.dark };
}

export const palU = (p: Pal): Record<string, THREE.IUniform> => ({
  uCore: { value: p.core.clone() },
  uYel: { value: p.yel.clone() },
  uMid: { value: p.mid.clone() },
  uEdge: { value: p.edge.clone() },
  uDark: { value: p.dark.clone() },
  uUnder: { value: 0 },
});

/** Sets a material's palette uniforms (a part of light.ts made with the fire palette, or a shared material). */
export function setPal(m: THREE.ShaderMaterial, p: Pal): void {
  const u = m.uniforms;
  for (const [k, c] of [["uCore", p.core], ["uYel", p.yel], ["uMid", p.mid], ["uEdge", p.edge], ["uDark", p.dark]] as const) if (u[k]) (u[k].value as THREE.Color).copy(c);
}

export const rgbOf = (c: THREE.Color): RGB => [c.r, c.g, c.b];

const HEAD = /* glsl */ `
uniform vec3 uCore, uYel, uMid, uEdge, uDark;
uniform float uUnder;
${NOISE}
vec3 palCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;

function floorMat(frag: string, p: Pal, uniforms: Record<string, THREE.IUniform>, additive: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: frag,
    uniforms: { ...palU(p), uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

/** A flat square on the floor, 2 × 2 (−1 to 1): scale it to the radius. Shared, never disposed. */
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

// ---------- liquids: sauce, broth, brine ----------

/**
 * A glossy liquid on the floor (normal blend): a capsule of half-length uLen along local z and radius 1 (the mesh is
 * scaled by the radius), swirling slowly as a whole, deep to signature with cream sheen on its ridges, a lit meniscus,
 * and optional noodles (wavy contour lines), chili flecks, and a reveal along +z (a trail laid down as he runs).
 */
const SAUCE_FRAG = /* glsl */ `
uniform float uTime, uSeed, uA, uLen, uNoodle, uNoodleF, uFleck, uStretch, uGlow, uWob, uFlow, uReveal, uOp, uSheen;
uniform vec3 uNoodleCol;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz;
  float wv = 1.0 - 0.28 * uWob * noise(vec3(p.y * 0.9 / uStretch, uSeed, 4.0));
  float d = length(vec2(p.x / wv, max(abs(p.y) - uLen, 0.0)));
  float e = (fbm(vec3(p.x * 1.4, p.y * 1.4 / uStretch, uSeed)) - 0.5) * uWob;
  float de = d + e;
  float s = (p.y + uLen + 1.0) / (2.0 * uLen + 2.0);
  float body = smoothstep(1.0, 0.78, de) * smoothstep(uReveal + 0.03, uReveal - 0.05, s) * uA;
  if (body < 0.003) discard;
  float ang = uTime * uFlow;
  vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p;
  q *= vec2(1.3, 1.3 / uStretch);
  float n = fbm(vec3(q, uSeed + uTime * 0.08));
  float depth = 1.0 - smoothstep(0.25, 1.0, de);
  vec3 c = mix(uEdge * 0.55, uEdge, smoothstep(0.25, 0.6, n));
  c = mix(c, uMid, smoothstep(0.45, 0.75, n) * 0.92);
  c = mix(c * 0.85, c, depth);
  float ridge = pow(1.0 - abs(n * 2.0 - 1.0), 16.0);
  c = mix(c, uCore, ridge * 0.68 * depth * uSheen);
  float fl = smoothstep(0.8, 0.86, noise(vec3(q * 4.5, uSeed + 5.0))) * uFleck;
  c = mix(c, uDark, fl * 0.7);
  float noodle = 0.0;
  if (uNoodle > 0.0) {
    float taken = 0.0;
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      float an = fk * 1.9 + uSeed;
      vec2 r = mat2(cos(an), -sin(an), sin(an), cos(an)) * q;
      float y = r.y * uNoodleF + 0.35 * sin(r.x * uNoodleF * 0.8 + fk * 3.0) + 0.18 * sin(r.x * uNoodleF * 1.9 + fk * 5.0) + 1.6 * noise(vec3(r * 1.1, uSeed + fk * 7.0));
      float f = abs(fract(y) - 0.5), w = fwidth(y);
      float line = 1.0 - smoothstep(0.15 - w, 0.15 + w, f);
      float mk = smoothstep(0.58, 0.7, noise(vec3(q * 1.4 + fk * 11.0, uSeed + 2.0))) * (1.0 - taken);
      taken = max(taken, smoothstep(0.46, 0.56, noise(vec3(q * 1.4, uSeed + 2.0))));
      noodle = max(noodle, line * mk * (0.75 + 0.25 * (1.0 - f / 0.15)));
    }
    noodle *= uNoodle * smoothstep(0.9, 0.65, de);
  }
  c = mix(c, uNoodleCol, noodle * 0.92);
  float rim = exp(-pow((de - 0.84) * 12.0, 2.0));
  c = mix(c, uYel, rim * 0.45 * uGlow);
  c += uMid * 0.18 * uGlow * depth;
  gl_FragColor = vec4(c, body * uOp * mix(0.75, 1.0, depth));
  #include <colorspace_fragment>
}`;

export interface SauceOpts {
  /** Half-length of the capsule's straight part, in metres (0: a round puddle). */
  len?: number;
  noodle?: number;
  noodleF?: number;
  fleck?: number;
  stretch?: number;
  glow?: number;
  wob?: number;
  flow?: number;
  op?: number;
  sheen?: number;
}

export type Sauce = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

/** The plane of a round puddle (no straight part): shared, never disposed. */
const ROUND = new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2);
/** The geometry a liquid made for itself (a long one), to dispose with it. */
export const sauceGeos = (m: Sauce): THREE.BufferGeometry[] => (m.geometry === ROUND ? [] : [m.geometry]);

/**
 * A liquid of radius `r` (m) on the floor. A long one has a plane made for its length (sauceGeos: dispose it with
 * the mesh); `uA` fades it, `uReveal` (0 to 1.1) lays it down along +z.
 */
export function sauce(r: number, p: Pal, o: SauceOpts = {}): Sauce {
  const L = (o.len ?? 0) / r;
  const m = new THREE.Mesh(
    L > 0 ? new THREE.PlaneGeometry(2.3, 2.3 + 2 * L).rotateX(-Math.PI / 2) : ROUND,
    floorMat(SAUCE_FRAG, p, {
      uA: { value: 1 },
      uLen: { value: L },
      uNoodle: { value: o.noodle ?? 0 },
      uNoodleF: { value: o.noodleF ?? 1.6 },
      uFleck: { value: o.fleck ?? 0 },
      uStretch: { value: o.stretch ?? 1 },
      uGlow: { value: o.glow ?? 1 },
      uWob: { value: o.wob ?? 0.35 },
      uFlow: { value: o.flow ?? 0.06 },
      uReveal: { value: 1.1 },
      uOp: { value: o.op ?? 0.94 },
      uSheen: { value: o.sheen ?? 1 },
      uNoodleCol: { value: new THREE.Color(NOODLE) },
    }, false),
  );
  m.scale.setScalar(r);
  m.renderOrder = 1;
  m.position.y = 0.035;
  return m;
}

// ---------- light on the floor ----------

/**
 * A crescent swept on the floor around the mesh's origin, the blow along local +z: uR outer radius (m), uIn inner
 * radius (share of uR), uArc half-angle, uSweep the leading edge from −uArc to +uArc, uTrail how long the body lasts
 * behind it (radians). One jaw of a pinch.
 */
const SLASH_FRAG = /* glsl */ `
uniform float uR, uIn, uArc, uSweep, uTrail, uA, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz * uR;
  float r = length(p) / uR;
  float a = atan(p.x, p.y);
  float edge = mix(-uArc, uArc, uSweep);
  float behind = edge - a;
  float body = (behind < 0.0 ? exp(-behind * behind * 400.0) : exp(-behind / uTrail)) * smoothstep(-uArc - 0.25, -uArc + 0.05, a) * (1.0 - smoothstep(uArc, uArc + 0.25, a));
  float mid = (1.0 + uIn) * 0.5, hw = (1.0 - uIn) * 0.5;
  float th = hw * (0.45 + 0.55 * exp(-behind * behind * 6.0));
  float band = 1.0 - smoothstep(0.0, 1.0, abs(r - mid) / max(th, 0.01));
  float streak = 0.75 + 0.5 * noise(vec3(r * 14.0, a * 1.5, uSeed));
  float lead = exp(-behind * behind * 120.0) * smoothstep(0.0, 0.6, band);
  float v = (band * body * streak * 1.1 + lead * 0.6) * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(v, 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(v * 1.25) * smoothstep(0.02, 0.25, v), 1.0);
  #include <colorspace_fragment>
}`;

const easeOut3 = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
const easeOut = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;
export { easeOut, easeOut3 };

export interface SlashOpts {
  r: number;
  inner: number;
  arc: number;
  dur: number;
  trail: number;
  a: number;
  flip?: boolean;
  under?: number;
}

/** One jaw sweeping round (x, z) from `angle` − arc to `angle` + arc (mirrored with `flip`), over `dur`. */
export function slash(kit: Kit, x: number, z: number, angle: number, p: Pal, o: SlashOpts): void {
  const m = new THREE.Mesh(SQUARE, floorMat(SLASH_FRAG, p, { uR: { value: o.r }, uIn: { value: o.inner }, uArc: { value: o.arc }, uSweep: { value: 0 }, uTrail: { value: o.trail }, uA: { value: 0 } }, true)) as FloorMesh;
  m.renderOrder = 2;
  if (o.under) under(m, o.under);
  m.position.set(x, 0.06, z);
  m.rotation.y = angle;
  m.scale.set(o.flip ? -o.r : o.r, 1, o.r);
  const u = m.material.uniforms;
  kit.fade(m, allMats(m), o.dur, (k) => {
    u.uSweep!.value = easeOut3(k * 1.6);
    u.uA!.value = o.a * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
  });
}

/** A ring of light at radius uK (share of the square's half size), uWid wide; it varies only around itself. */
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
  else {
    vec3 c = mix(uEdge, uMid, smoothstep(0.15, 0.6, g));
    c = mix(c, uYel, smoothstep(0.8, 1.2, g));
    gl_FragColor = vec4(c, g);
  }
  #include <colorspace_fragment>
}`;

/** A ring of light on the floor (with its dark pass at `dark`), held: set it with setRing. */
export function ringMesh(p: Pal, dark = 0.35): FloorMesh {
  const m = new THREE.Mesh(SQUARE, floorMat(RING_FRAG, p, { uK: { value: 0.5 }, uWid: { value: 0.1 }, uA: { value: 0 } }, true)) as FloorMesh;
  m.renderOrder = 2;
  m.position.y = 0.05;
  return dark > 0 ? under(m, dark) : m;
}

/** Puts a ring at radius `r` (m), `w` wide, at strength `a`. */
export function setRing(m: FloorMesh, r: number, w: number, a: number): void {
  const half = r + w * 2.5;
  m.scale.setScalar(half);
  const u = m.material.uniforms;
  u.uK!.value = r / half;
  u.uWid!.value = w / half;
  u.uA!.value = a;
}

/** A ring of light going from r0 to r1 (m) over `dur`, fading out. */
export function wave(kit: Kit, x: number, z: number, r0: number, r1: number, dur: number, p: Pal, w = 0.3, a = 0.9, dark = 0.3): void {
  const m = ringMesh(p, dark);
  m.position.set(x, 0.05, z);
  kit.fade(m, allMats(m), dur, (k) => setRing(m, r0 + (r1 - r0) * easeOut(k), w, a * (1 - k)));
}

/** A soft dark disc in his plum (normal blend): a shadow (uRag 0) or the char of a sear (uRag 1, ragged). */
const STAIN_FRAG = /* glsl */ `
uniform float uA, uSeed, uRag, uTime;
varying vec3 vL;
${HEAD}
void main() {
  float l = length(vL.xz);
  float n = fbm(vec3(vL.xz * 1.3, uSeed));
  float a = smoothstep(1.0, mix(0.15, 0.55, uRag), l + (n - 0.5) * 0.5 * uRag) * uA;
  gl_FragColor = vec4(uDark, a);
  #include <colorspace_fragment>
}`;

export type Stain = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

/** A dark disc of radius 1 (scale it): `rag` 0 a soft shadow, 1 a ragged char. */
export function stainMesh(p: Pal, rag: number): Stain {
  const m = new THREE.Mesh(SQUARE, floorMat(STAIN_FRAG, p, { uA: { value: 1 }, uRag: { value: rag } }, false));
  m.renderOrder = 1;
  m.position.y = 0.025;
  return m;
}

/** A sear on the floor: a hot heart (and cracks when `crack` > 0) that cools, over a plum char that outlasts it. */
export function sear(kit: Kit, x: number, z: number, r: number, dur: number, p: Pal, o: { crack?: number; char?: number } = {}): void {
  const c = cracks([rgbOf(p.yel), rgbOf(p.edge)], r, 1.1);
  setPal(c.material, p);
  c.position.set(x, 0.03, z);
  const u = c.material.uniforms;
  u.uCrack!.value = o.crack ?? 0;
  kit.fade(c, [c.material], dur, (k) => {
    u.uTime!.value = kit.time;
    u.uWarm!.value = 1 - 0.6 * k;
    u.uCool!.value = Math.max(0, (k - 0.2) / 0.8);
  });
  const ch = stainMesh(p, 1);
  ch.position.set(x, 0.02, z);
  ch.scale.setScalar(r * 1.1);
  const a = o.char ?? 0.25;
  kit.fade(ch, [ch.material], dur * 1.3, (k) => (ch.material.uniforms.uA!.value = a * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4)));
}

/** Every material of an object and its children (a floor mesh and its dark pass): what kit.fade disposes. */
export function allMats(o: THREE.Object3D): THREE.Material[] {
  const out: THREE.Material[] = [];
  o.traverse((c) => {
    const m = (c as THREE.Mesh).material;
    if (m) out.push(...(Array.isArray(m) ? m : [m]));
  });
  return out;
}

// ---------- in the air ----------

/** A soft swell of light (additive sprite). */
export const flare = (kit: Kit, x: number, y: number, z: number, size: number, dur: number, c: THREE.ColorRepresentation): void => flareAt(kit, tex().glow, x, y, z, size, dur, c);

/** A puff of steam (soft smoke, normal blend), rising faster as it goes. */
export function steam(kit: Kit, x: number, y: number, z: number, s0: number, s1: number, o: { life?: number; op?: number; v?: THREE.Vector3; tint?: THREE.ColorRepresentation; delay?: number; lift?: number } = {}): void {
  kit.puff(x, y, z, { v: o.v ?? new THREE.Vector3(rand(-0.3, 0.3), rand(0.7, 1.3), rand(-0.3, 0.3)), life: o.life ?? 1.3, s0, s1, tint: o.tint ?? STEAM, opacity: o.op ?? 0.4, delay: o.delay, lift: o.lift ?? 0.6, map: smokeTexture() });
}

/** How many to emit this frame for `p` a frame at 60 fps: the same density at any frame rate. */
export const per = (dt: number, p: number): number => {
  if (dt <= 0) return 0;
  const x = p * dt * 60;
  return Math.floor(x) + (Math.random() < x - Math.floor(x) ? 1 : 0);
};

/** A fan of chili sparks (hot core to his deep tone) thrown along (dx, dz). */
export function chiliSparks(kit: Kit, x: number, y: number, z: number, n: number, dx: number, dz: number, p: Pal, spd = 7, cone = 0.7): void {
  kit.particles.emit(x, y, z, { n, spd, dx, dz, cone, up: 0.4, vy: 1.2, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.32, size: 0.24, drag: 3, grav: 5 });
}

/** Chili heat licking up a body standing at (x, z): small flames rising. `rate` about one a frame at 60 fps. */
export function burnOn(kit: Kit, x: number, z: number, dt: number, p: Pal, rate = 1): void {
  const pt = kit.particles;
  for (let i = per(dt, 0.75 * rate); i-- > 0; ) {
    const a = rand(0, TAU);
    const r = rand(0.42, 0.58);
    pt.emit(x + Math.cos(a) * r, rand(0.3, 1.5), z + Math.sin(a) * r, { spd: 0.2, vy: 1.7, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.45, size: 0.3, size1: 0.05, drag: 1 });
  }
  for (let i = per(dt, 0.08 * rate); i-- > 0; ) steam(kit, x + rand(-0.3, 0.3), 1.7, z + rand(-0.3, 0.3), 0.35, 1.1, { life: 0.9, op: 0.25 });
}

let bubbleTex: THREE.CanvasTexture | null = null;
/** A bubble: a soft cream ring with a highlight. Made once, shared. */
export function bubbleTexture(): THREE.CanvasTexture {
  if (bubbleTex) return bubbleTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const s = 64;
  const r = g.createRadialGradient(s / 2, s / 2, s * 0.2, s / 2, s / 2, s / 2);
  r.addColorStop(0, "rgba(255,255,255,0)");
  r.addColorStop(0.7, "rgba(255,255,255,.75)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, s, s);
  g.fillStyle = "rgba(255,255,255,.9)";
  g.beginPath();
  g.arc(s * 0.38, s * 0.36, s * 0.07, 0, TAU);
  g.fill();
  bubbleTex = shareTexture(new THREE.CanvasTexture(c));
  bubbleTex.colorSpace = THREE.SRGBColorSpace;
  return bubbleTex;
}

/** A bubble that swells in a liquid and pops with a few drops. `tint`: the liquid's light tone. */
export function bubble(kit: Kit, x: number, z: number, size: number, p: Pal, y = 0.12): void {
  const m = new THREE.SpriteMaterial({ map: bubbleTexture(), color: p.core.clone().lerp(p.yel, 0.35), transparent: true, depthWrite: false });
  const s = new THREE.Sprite(m);
  s.position.set(x, y, z);
  s.renderOrder = 7;
  let popped = false;
  kit.fade(s, [m], rand(0.5, 0.8), (k) => {
    s.scale.setScalar(size * (0.25 + 0.75 * Math.sqrt(k)));
    m.opacity = 0.8 * (k < 0.82 ? 1 : (1 - k) / 0.18);
    s.position.y = y - 0.02 + 0.12 * k;
    if (k >= 1 && !popped) {
      popped = true;
      kit.particles.emit(x, y + 0.13, z, { n: 3, spd: 1.2, vy: 1.6, col: rgbOf(p.core), col2: rgbOf(p.yel), life: 0.25, size: 0.12, grav: 5 });
    }
  });
}

// ---------- objects lit by the scene ----------

/** The lit materials, one set per signature colour: shared, never disposed. */
export interface LitMats {
  iron: THREE.MeshStandardMaterial;
  noodle: THREE.MeshStandardMaterial;
  tteok: THREE.MeshStandardMaterial;
  clay: THREE.MeshStandardMaterial;
  band: THREE.MeshStandardMaterial;
}
const lit = new Map<string, LitMats>();
export function litMats(p: Pal): LitMats {
  const key = p.mid.getHexString();
  let m = lit.get(key);
  if (!m) {
    m = {
      iron: new THREE.MeshStandardMaterial({ color: IRON, metalness: 0.6, roughness: 0.42, side: THREE.DoubleSide }),
      noodle: new THREE.MeshStandardMaterial({ color: NOODLE, roughness: 0.5, emissive: p.yel, emissiveIntensity: 0.15 }),
      // The rice cake: cream glazed in sauce, the glaze glowing coral.
      tteok: new THREE.MeshStandardMaterial({ color: new THREE.Color(NOODLE).lerp(p.yel, 0.15), roughness: 0.3, emissive: p.mid, emissiveIntensity: 0.55 }),
      clay: new THREE.MeshStandardMaterial({ color: CLAY, roughness: 0.3, metalness: 0.08 }),
      band: new THREE.MeshStandardMaterial({ color: p.edge, roughness: 0.4, emissive: p.mid, emissiveIntensity: 0.6 }),
    };
    lit.set(key, m);
  }
  return m;
}

/** The rice cake: a capsule lying along x. Shared. */
export const TTEOK = new THREE.CapsuleGeometry(0.14, 0.36, 4, 10).rotateZ(Math.PI / 2);
/** A shard of the jar: a thin box, scaled per piece. Shared. */
export const SHARD = new THREE.BoxGeometry(1, 0.2, 1);

/** The pot's shapes: black cast iron, a lip, two handles, noodles hanging over the rim. Shared. */
const POT_BODY = new THREE.LatheGeometry(
  [[0, 0], [0.62, 0], [0.86, 0.14], [0.96, 0.44], [0.93, 0.78], [1.02, 0.86], [0.95, 0.94], [0.86, 0.9]].map(([x, y]) => new THREE.Vector2(x, y)),
  32,
);
const POT_HANDLE = new THREE.TorusGeometry(0.17, 0.05, 8, 16).rotateX(Math.PI / 2);
const NOODLES = Array.from({ length: 4 }, (_, i) => {
  const pts = [new THREE.Vector3(0.72, 0.82, 0.1), new THREE.Vector3(0.95, 1.0, 0.05), new THREE.Vector3(1.1, 0.75, -0.04), new THREE.Vector3(1.12, 0.4 + 0.1 * i, 0.03)];
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.045, 5);
});

/** A ramen pot (origin at the middle of its foot, `scale` times 1 m across the belly) with `broth` laid in it. */
export function potMesh(m: LitMats, broth: Sauce, scale: number): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(POT_BODY, m.iron));
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(POT_HANDLE, m.iron);
    h.position.set(s * 1.08, 0.74, 0);
    g.add(h);
  }
  broth.position.y = 0.8;
  g.add(broth);
  NOODLES.forEach((geo, i) => {
    const t = new THREE.Mesh(geo, m.noodle);
    t.rotation.y = i * 1.7 + 0.4;
    g.add(t);
  });
  g.scale.setScalar(scale);
  return g;
}
