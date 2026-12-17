// Lune's own parts (moonlight and tide: calm, clean light; crescents, crests of a wave, silver motes that hang in the
// air, pulls drawn by noise flowing inward). Ported from the approved preview (tools/vfx-preview/kits/lune.js): its
// palettes, its shaders, its numbers of look. Nothing burns, nothing is ragged, nothing flickers: noise moves only by
// scrolling or slowly evolving, never multiplied into brightness frame by frame.
// Light is additive; every floor layer that can burn white on the pale warm floor has a dark pass (`under`), and trails
// and floor light use the bluer SAT palette (additive violet over sandstone drifts to pink).
// Geometry here is shared and never disposed; materials made per use are disposed by `kit.fade` or the effect.

import * as THREE from "three";
import { TAU, rand, rgb, type RGB } from "../../gfx.ts";
import { NOISE, tex, type Kit } from "../kit.ts";
import { marched, marchMain } from "../light.ts";

// ---------- palettes (the preview's, approved) ----------

/** A palette: hot (near white tinted), main (the body of the light), deep (where it dies), dark (the dark passes), yel (between hot and main), core (the heart). */
export interface Pal {
  hot: string;
  main: string;
  deep: string;
  dark: string;
  yel: string;
  core: string;
}

/** Ice-blue cores with a turquoise band. Keep the additive layers darker at the edges. */
export const LUNE: Pal = { hot: "#ecfbff", main: "#77caff", deep: "#4353bf", dark: "#151d42", yel: "#89fff5", core: "#f1fcff" };
export const GLOW: Pal = { hot: "#dcfaff", main: "#5abaff", deep: "#394bb6", dark: "#151d42", yel: "#96fffc", core: "#f8ffff" };
export const SAT: Pal = { hot: "#d7faff", main: "#3ca6ff", deep: "#293ba7", dark: "#121d42", yel: "#59f4ee", core: "#ccf4ff" };
export const GLOWS: Pal = { hot: "#d4faff", main: "#429bff", deep: "#293ba7", dark: "#121d42", yel: "#61eae8", core: "#b2edff" };

export const WHITE: RGB = rgb(LUNE.hot);
export const P0: RGB = rgb(LUNE.main);
export const P1: RGB = rgb(LUNE.deep);
export const SILVER: RGB = [0.86, 0.88, 0.97];
/** The ability glow as a particle colour. */
export const PG: RGB = rgb(GLOW.main);
/** Her mist (Collapse): pale blue, normal blend. */
export const MIST = 0xc7eaff;

export function palU(p: Pal): Record<string, THREE.IUniform> {
  return {
    uCore: { value: new THREE.Color(p.core) },
    uYel: { value: new THREE.Color(p.yel) },
    uMid: { value: new THREE.Color(p.main) },
    uEdge: { value: new THREE.Color(p.deep) },
    uDark: { value: new THREE.Color(p.dark) },
    uUnder: { value: 0 },
  };
}

// ---------- GLSL ----------

/** The palette uniforms, noise, and `palCol(v)`: the colour of light `v` deep (0 at its edge, about 1.3 at its heart). */
export const HEAD = /* glsl */ `
uniform vec3 uCore, uYel, uMid, uEdge, uDark; uniform float uUnder;
${NOISE}
vec3 palCol(float v) { vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v)); c = mix(c, uYel, smoothstep(0.5, 0.85, v)); return mix(c, uCore, smoothstep(1.0, 1.35, v)); }`;
const END = /* glsl */ `#include <colorspace_fragment>
}`;
const LOCAL_VERT = /* glsl */ `varying vec3 vL; varying vec2 vUv; void main(){ vL = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRES_VERT = /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv;
void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vW = position; vUv = uv; gl_Position = projectionMatrix * mv; }`;

export type Fm = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

/** A ShaderMaterial on her palette: transparent, no depth write, additive unless asked. */
export function mat(vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, o: { pal?: Pal; additive?: boolean; side?: THREE.Side } = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: o.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    side: o.side ?? THREE.FrontSide,
    uniforms: { ...palU(o.pal ?? LUNE), uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, uGain: { value: 1 }, ...uniforms },
  });
}

/** Sets a uniform. */
export const set = (m: { material: THREE.ShaderMaterial }, name: string, v: number): void => {
  m.material.uniforms[name]!.value = v;
};

/** Every material under `o` (a mesh and its dark pass): what kit.fade disposes. */
export const mats = (o: THREE.Object3D): THREE.Material[] => {
  const out: THREE.Material[] = [];
  o.traverse((c) => {
    const m = (c as THREE.Mesh).material;
    if (m) out.push(...(Array.isArray(m) ? m : [m]));
  });
  return out;
};

/** Removes `o` and disposes its materials (not the shared geometry). */
export function drop(o: THREE.Object3D): void {
  o.removeFromParent();
  for (const m of mats(o)) m.dispose();
}

/**
 * The dark pass under an additive mesh: the same shader in normal blend with uUnder at `op`, drawn first. It shares the
 * mesh's uniforms (so it follows every change) and is disposed with it (mats()).
 */
export function under<T extends Fm>(m: T, op: number): T {
  const dm = m.material.clone();
  dm.uniforms = m.material.uniforms;
  dm.blending = THREE.NormalBlending;
  const d = new THREE.Mesh(m.geometry, dm);
  d.renderOrder = m.renderOrder - 1;
  d.position.y = -0.006;
  d.frustumCulled = m.frustumCulled;
  d.onBeforeRender = () => (dm.uniforms.uUnder!.value = op);
  d.onAfterRender = () => (dm.uniforms.uUnder!.value = 0);
  m.add(d);
  return m;
}

// ---------- shared geometry ----------

/** A flat square on the floor, −1 to 1: scale it to the radius. */
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
/** A ribbon's plane (its vertices are placed in the shader). */
const RIBBON = new THREE.PlaneGeometry(1, 1, 2, 28);
const BEAM = new THREE.PlaneGeometry(1, 1, 2, 6);
const SPHERE = new THREE.SphereGeometry(1, 40, 24);
const MOON_SPHERE = new THREE.SphereGeometry(1, 32, 20);
/** An open column, radius 1, from the floor up to 1. */
const COLUMN = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0);

function floorMesh(frag: string, uniforms: Record<string, THREE.IUniform>, o: { pal?: Pal; additive?: boolean; order?: number } = {}): Fm {
  const m = new THREE.Mesh(SQUARE, mat(LOCAL_VERT, frag, uniforms, o));
  m.renderOrder = o.order ?? 2;
  m.position.y = 0.04;
  return m;
}

// ---------- floor layers ----------

/** A ring of light on the floor (unit square; uK its radius, uWid its width, both as shares). Varies only around itself. */
const RING_FRAG = /* glsl */ `uniform float uK, uWid, uA, uSeed; ${HEAD} varying vec3 vL;
void main(){ float l = length(vL.xz); float d = (l - uK) / uWid; float n = noise(vec3(vL.xz / max(l, 0.001) * 2.5, uSeed));
  float g = exp(-d * d) * (0.85 + 0.27 * n) * uA;
  float silver = 1.0 - smoothstep(0.0, 0.48, abs(d));
  vec3 c = mix(uEdge, uMid, smoothstep(0.16, 0.9, g));
  c = mix(c, uYel, silver * 0.66);
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, min(g, 1.0) * uUnder) : vec4(c, g * (0.76 + 0.36 * silver));
  ${END}`;

/** A ring's dark pass: additive lilac alone drifts to pink on the warm floor. */
const RING_UNDER = 0.5;

/** A ring of light growing (or closing, r1 < r0) on the floor over `dur`, fading out. */
export function wave(kit: Kit, x: number, z: number, r0: number, r1: number, dur: number, wid = 0.35, a = 1.1, pal: Pal = SAT): void {
  const m = under(floorMesh(RING_FRAG, { uK: { value: 0 }, uWid: { value: 0.1 }, uA: { value: 0 } }, { pal }), RING_UNDER);
  m.position.set(x, 0.05, z);
  kit.fade(m, mats(m), dur, (k) => {
    const r = r0 + (r1 - r0) * (1 - (1 - k) ** 2);
    const half = r + wid * 2;
    m.scale.setScalar(half);
    set(m, "uK", r / half);
    set(m, "uWid", wid / half);
    set(m, "uA", a * (1 - k));
  });
}

/** A stain in the dark tone under a blast (normal blend): unit disc, ragged by noise. */
const CHAR_FRAG = /* glsl */ `uniform float uA, uOp, uSeed; ${HEAD} varying vec3 vL;
void main(){ float l = length(vL.xz); float n = fbm(vec3(vL.xz * 1.3, uSeed)); float a = smoothstep(1.0, 0.55, l + (n - 0.5) * 0.5) * uA;
  gl_FragColor = vec4(uDark, a * uOp);
  ${END}`;

export function stain(kit: Kit, x: number, z: number, r: number, dur: number, op = 0.5): void {
  const m = floorMesh(CHAR_FRAG, { uA: { value: 1 }, uOp: { value: op } }, { additive: false, order: 1 });
  m.position.set(x, 0.02, z);
  m.scale.setScalar(r);
  kit.fade(m, mats(m), dur, (k) => set(m, "uA", k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5));
}

/**
 * A crescent swept on the floor around its origin, the blow along local +z: uR its outer radius (m), uIn its inner
 * radius (share), uArc its half angle, uSweep (0 to 1) its leading edge, uTrail how long the body lasts behind it.
 */
const SLASH_FRAG = /* glsl */ `uniform float uR, uIn, uArc, uSweep, uTrail, uA, uSeed; ${HEAD} varying vec3 vL;
void main(){ vec2 p = vL.xz * uR; float r = length(p) / uR; float a = atan(p.x, p.y);
  float edge = mix(-uArc, uArc, uSweep); float behind = edge - a;
  float body = (behind < 0.0 ? exp(-behind * behind * 400.0) : exp(-behind / uTrail)) * smoothstep(-uArc - 0.25, -uArc + 0.05, a) * (1.0 - smoothstep(uArc, uArc + 0.25, a));
  float mid = (1.0 + uIn) * 0.5, hw = (1.0 - uIn) * 0.5;
  float th = hw * (0.45 + 0.55 * exp(-behind * behind * 6.0));
  float band = 1.0 - smoothstep(0.0, 1.0, abs(r - mid) / max(th, 0.01));
  float streak = 0.75 + 0.5 * noise(vec3(r * 14.0, a * 1.5, uSeed));
  float lead = exp(-behind * behind * 120.0) * smoothstep(0.0, 0.6, band);
  float v = (band * body * streak * 1.1 + lead * 0.6) * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.25) * smoothstep(0.02, 0.25, v), 1.0);
  ${END}`;

export function slash(kit: Kit, x: number, z: number, angle: number, o: { r: number; inner: number; arc: number; dur: number; trail: number; a: number; under: number }): void {
  const m = under(floorMesh(SLASH_FRAG, { uR: { value: o.r }, uIn: { value: o.inner }, uArc: { value: o.arc }, uSweep: { value: 0 }, uTrail: { value: o.trail }, uA: { value: 0 } }), o.under);
  m.position.set(x, 0.06, z);
  m.rotation.y = angle;
  m.scale.setScalar(o.r);
  kit.fade(m, mats(m), o.dur, (k) => {
    set(m, "uSweep", 1 - (1 - Math.min(1, k * 1.6)) ** 3);
    set(m, "uA", o.a * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4));
  });
}

// A tide strip follows the positions the wave has actually visited. Each row carries the
// centre and the perpendicular across the path. The texture still uses metres along the strip.
const ROWS = 32;
const STRIP = new THREE.PlaneGeometry(2, 1, 1, ROWS).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
const TIDE_VERT = /* glsl */ `uniform vec4 uPath[${ROWS + 1}]; uniform float uW;
varying vec3 vL;
void main(){
  vL = position;
  vec4 row = uPath[int(position.z * ${ROWS}. + .5)];
  vec2 p = row.xy + row.zw * position.x * uW;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, 0., p.y, 1.);
}`;
const TIDE_FRAG = /* glsl */ `uniform float uL, uK0, uK1, uA, uOff, uSeed; ${HEAD} varying vec3 vL;
void main(){ float s = vL.z; float x = vL.x; float zm = vL.z * uL;
  float reveal = smoothstep(uK0 - 0.02, uK0 + 0.08, s) * (1.0 - smoothstep(uK1 - 0.03, uK1 + 0.005, s));
  float n = fbm(vec3(x * 2.4 + uSeed, (zm - uOff) * 0.5, uSeed * 0.7));
  float streak = smoothstep(0.42, 0.8, n);
  float soft = exp(-x * x * 2.8);
  float lane = 0.46 + 0.17*sin(2.8*zm - uOff);
  float silk = exp(-abs(abs(x)-lane)*22.0);
  float v = (soft*(0.25+0.85*streak) + silk*1.32) * reveal * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.3) * smoothstep(0.0, 0.5, v), 1.0);
  ${END}`;

export function tideStrip(len: number, halfWidth: number): Fm {
  const m = new THREE.Mesh(STRIP, mat(TIDE_VERT, TIDE_FRAG, {
    uL: { value: len }, uW: { value: halfWidth }, uK0: { value: 0 }, uK1: { value: 0 }, uA: { value: 1 }, uOff: { value: 0 },
    uPath: { value: new Float32Array(4 * (ROWS + 1)) },
  }, { pal: SAT }));
  m.frustumCulled = false;
  m.renderOrder = 2;
  m.position.y = 0.04;
  return m;
}

/** Keep the rows behind the head fixed. The next rows extend along the current tangent. */
export function traceTide(m: Fm, x: number, z: number, dx: number, dz: number, dist: number, previous: number): void {
  const u = m.material.uniforms;
  const path = u.uPath!.value as Float32Array;
  const spacing = u.uL!.value / ROWS;
  for (let i = Math.floor(previous / spacing); i <= ROWS; i++) {
    const along = i * spacing - dist;
    path[4 * i] = x + dx * along;
    path[4 * i + 1] = z + dz * along;
    path[4 * i + 2] = dz;
    path[4 * i + 3] = -dx;
  }
}

/** A pull on the floor (unit square scaled to uR): radial streaks of noise flowing inward as uOff grows, brighter toward the middle, a faint rim. */
const PULL_FRAG = /* glsl */ `uniform float uA, uR, uOff, uSeed, uLobes; ${HEAD} varying vec3 vL;
void main(){ vec2 p = vL.xz * uR; float r = length(p); vec2 d = p / max(r, 0.001); float rr = r / uR;
  float a = atan(d.y, d.x) + r * 0.3; vec2 q = vec2(cos(a), sin(a));
  float n = fbm(vec3(q * 2.6 + uSeed, (r + uOff) * 0.5));
  float streak = smoothstep(0.38, 0.78, n);
  float body = (1.0 - smoothstep(0.8, 1.0, rr)) * smoothstep(0.04, 0.2, rr);
  // Moonring opens outward, gravity draws three hooks inward.
  float phase = uLobes*a + uOff*2.1;
  float lane = 0.805 + 0.085*sin(phase);
  float arc = 0.5 + 0.5*cos(phase);
  float rim = exp(-abs(rr-0.96)*64.0)*0.8;
  rim += exp(-abs(rr-lane)*58.0)*(0.38+2.25*arc);
  rim += exp(-abs(rr-lane+0.045)*20.0)*arc*0.6;
  float v = (streak * (0.35 + 0.4 * (1.0 - rr)) + 0.06) * body * uA + rim * 0.5 * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.3) * smoothstep(0.0, 0.5, v), 1.0);
  ${END}`;

export function pullDisc(r: number, lobes: 2 | 3 = 2): Fm {
  const m = floorMesh(PULL_FRAG, { uLobes: { value: lobes }, uA: { value: 0 }, uR: { value: r }, uOff: { value: 0 } }, { pal: SAT });
  m.scale.setScalar(r);
  return m;
}

/** A halo on the floor under a body (unit square): a soft ring with one brighter crescent turning slowly around it. */
const HALO_FRAG = /* glsl */ `uniform float uA, uRot, uSeed; ${HEAD} varying vec3 vL;
void main(){ vec2 p = vL.xz; float r = length(p); float a = atan(p.y, p.x) + uRot;
  float ring = exp(-pow((r - 0.78) * 16.0, 2.0));
  float cres = exp(-pow((r - 0.74) * 8.0, 2.0)) * pow(0.5 + 0.5 * cos(a), 3.0);
  float v = (ring * 0.5 + cres * 0.9 + exp(-r * r * 5.0) * 0.18) * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.3) * smoothstep(0.0, 0.5, v), 1.0);
  ${END}`;

export function halo(r: number): Fm {
  const m = floorMesh(HALO_FRAG, { uA: { value: 0 }, uRot: { value: 0 } }, { pal: SAT });
  m.scale.setScalar(r);
  return m;
}

/** A disc turning on the floor (unit square): soft spiral arms drawn inward, an eye in the middle. */
const VORTEX_FRAG = /* glsl */ `uniform float uA, uSeed, uArms, uTwist, uEye; ${HEAD} varying vec3 vL;
void main(){ vec2 p = vL.xz; float r = length(p); float a = atan(p.y, p.x);
  float s = a * uArms + log(max(r, 0.02)) * uTwist;
  float arm = 0.5 + 0.5 * sin(s); arm = arm * arm;
  float n = fbm(vec3(cos(s / uArms) * 2.0, r * 3.0, uSeed));
  float rim = (1.0 - smoothstep(0.75, 1.0, r)) * smoothstep(uEye * 0.6, uEye + 0.12, r);
  float filament = exp(-abs(sin(0.5*s + 0.35*sin(9.0*r)))*10.0);
  float v = (arm*0.8 + n*0.4 + 1.05*filament) * rim * uA;
  v += exp(-pow((r - uEye) * 14.0, 2.0)) * uA * 0.6;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.1) * smoothstep(0.03, 0.3, v), 1.0);
  ${END}`;

/** The spiral turns by the mesh's rotation (the pattern itself stands still in it: no bands run across it). */
export function vortex(arms: number, twist: number, eye: number, pal: Pal): Fm {
  return floorMesh(VORTEX_FRAG, { uA: { value: 0 }, uArms: { value: arms }, uTwist: { value: twist }, uEye: { value: eye } }, { pal });
}

// ---------- in the air ----------

/** A camera-facing strip from uHead back along uDir for uLen m; uWave bends it like a tail in water. */
const RIBBON_VERT = /* glsl */ `uniform vec3 uHead, uDir; uniform float uLen, uW, uTaper, uWave, uWaveF; varying vec2 vUv;
void main(){ vUv = uv; float u = 1.0 - uv.y; vec3 c = uHead - uDir * u * uLen; vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  c += side * sin(u * uLen * uWaveF) * uWave * u;
  float w = uW * pow(max(1.0 - u, 0.0), uTaper) + 0.01; gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * w, 1.0); }`;

/** A straight tracer with a narrow helix around its bright core. */
const BEAM_FRAG = /* glsl */ `uniform float uGain, uFade, uHot, uTime; ${HEAD} varying vec2 vUv;
void main(){ float u = 1.0 - vUv.y; float a = abs(vUv.x - 0.5) * 2.0;
  float core = exp(-a * a * 18.0), glow = exp(-a * a * 3.0) * 0.45; float along = pow(1.0 - u, 1.4);
  float ribbon = exp(-abs(a - 0.62*abs(sin(u*8.0-uTime*9.0)))*13.0);
  float v = (core*uHot + glow + 0.72*ribbon) * along;
  gl_FragColor = vec4(palCol(v * 1.35) * v * uGain * uFade, 1.0);
  ${END}`;

/**
 * A trail that follows something moving (VFX_GUIDE "Trails"): no shape of its own, only wisps of noise pinned to the
 * path travelled (uDist) that drift slowly and change slowly, nearly transparent (uGain about 0.2), fading in over its
 * head (uHeadSoft m) and softly out toward its tail and over its life (uFade).
 */
const FLOW_FRAG = /* glsl */ `uniform float uGain, uFade, uDist, uLen, uHeadSoft, uTailPow, uTime, uSeed; ${HEAD} varying vec2 vUv;
void main(){ float u = 1.0 - vUv.y; float a = abs(vUv.x - 0.5) * 2.0;
  float s = uDist - u * uLen;
  float n = fbm(vec3(s * 1.1 + uTime * 0.35, (vUv.x - 0.5) * 2.2, uTime * 0.45 + uSeed));
  float wisp = smoothstep(0.38, 0.78, n);
  float across = exp(-a * a * 3.5);
  float along = smoothstep(0.0, uHeadSoft / max(uLen, 0.01), u) * pow(1.0 - u, uTailPow);
  float v = wisp * across * along * uGain * uFade;
  gl_FragColor = vec4(palCol(0.35 + 0.7 * wisp) * v, 1.0);
  ${END}`;

export type Strip = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

function strip(frag: string, geo: THREE.PlaneGeometry, width: number, taper: number, gain: number, pal: Pal): Strip {
  const m = new THREE.Mesh(
    geo,
    mat(RIBBON_VERT, frag, { uHead: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, 0, -1) }, uLen: { value: 0.01 }, uW: { value: width }, uTaper: { value: taper }, uFade: { value: 1 }, uDist: { value: 0 }, uHeadSoft: { value: 0 }, uHot: { value: 1 }, uWave: { value: 0 }, uWaveF: { value: 3 }, uTailPow: { value: 1.6 } }, { side: THREE.DoubleSide, pal }),
  );
  m.material.uniforms.uGain!.value = gain;
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

export const beam = (width: number, taper: number, gain: number, hot: number, pal: Pal = LUNE): Strip => {
  const b = strip(BEAM_FRAG, BEAM, width, taper, gain, pal);
  b.material.uniforms.uHot!.value = hot;
  return b;
};

/** A near-transparent trail of noise (FLOW_FRAG). */
export const flowTrail = (width: number, gain: number, headSoft: number, pal: Pal = SAT): Strip => {
  const r = strip(FLOW_FRAG, RIBBON, width, 0.4, gain, pal);
  r.material.uniforms.uHeadSoft!.value = headSoft;
  return r;
};

/** Points a strip: head, unit direction it travels, length shown, distance travelled. */
export function aim(r: Strip, head: THREE.Vector3, dir: THREE.Vector3, len: number, dist: number, time: number): void {
  const u = r.material.uniforms;
  (u.uHead!.value as THREE.Vector3).copy(head);
  (u.uDir!.value as THREE.Vector3).copy(dir).normalize();
  u.uLen!.value = Math.max(0.01, len);
  u.uDist!.value = dist;
  u.uTime!.value = time;
}

/** A tracer from a to b that fades out over `dur`: a beam that has already arrived. */
export function tracer(kit: Kit, a: THREE.Vector3, b: THREE.Vector3, width: number, dur: number, gain: number): void {
  const r = beam(width, 0.15, gain, 1);
  const d = b.clone().sub(a);
  aim(r, b, d, d.length(), 0, 0);
  kit.fade(r, [r.material], dur, (k) => {
    set(r, "uFade", (1 - k) ** 1.5);
    set(r, "uW", width * (1 - 0.6 * k));
  });
}

/** The crest of a moon wave: a curved sheet standing up, its top a bright lip sagging toward the horns (a crescent), foam running down its face. */
const CREST_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const CREST_FRAG = /* glsl */ `uniform float uA, uSeed, uOff; ${HEAD} varying vec2 vUv;
void main(){ float x = abs(vUv.x - 0.5) * 2.0; float y = vUv.y;
  float top = 0.95 - 0.6 * x * x; float d = y - top;
  float lip = exp(-d * d * 120.0);
  float face = smoothstep(top + 0.03, top - 0.45, y) * smoothstep(0.0, 0.35, y);
  float n = fbm(vec3(vUv.x * 5.0 + uSeed, y * 2.6 + uOff, uSeed * 0.3));
  float horn = smoothstep(1.0, 0.78, x);
  float v = (lip + face * (0.15 + 0.45 * n)) * horn * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.3) * smoothstep(0.02, 0.25, v), 1.0);
  ${END}`;
/** The crest's shape: radius, span (rad) and height of the sheet. Local +z is the way it travels. */
const CREST = { r: 1.3, span: 1.55, h: 1.1 };
const CREST_GEO = (() => {
  const g = new THREE.PlaneGeometry(1, 1, 24, 8);
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const a = (uv.getX(i) - 0.5) * CREST.span;
    p.setXYZ(i, Math.sin(a) * CREST.r, uv.getY(i) * CREST.h, Math.cos(a) * CREST.r - CREST.r);
  }
  g.computeBoundingSphere();
  return g;
})();
/** Half the crest's width between its horns (m), where spray leaves it. */
export const CREST_HALF = Math.sin(CREST.span / 2) * CREST.r;

export function crest(): Fm {
  const m = new THREE.Mesh(CREST_GEO, mat(CREST_VERT, CREST_FRAG, { uA: { value: 0 }, uOff: { value: 0 } }, { side: THREE.DoubleSide, pal: SAT }));
  m.renderOrder = 5;
  m.frustumCulled = false;
  return m;
}

/** A shell of moonlight (unit sphere): bright at its rim, almost nothing across its face. */
const SHELL_FRAG = /* glsl */ `uniform float uA; ${HEAD} varying vec3 vN; varying vec3 vV;
void main(){ float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float g = (pow(rim, 2.6) * 0.9 + 0.05) * uA;
  vec3 c = mix(uEdge, uMid, smoothstep(0.1, 0.5, g)); c = mix(c, uYel, smoothstep(0.55, 0.95, g));
  gl_FragColor = vec4(c * g, 1.0);
  ${END}`;

export function shell(pal: Pal = LUNE): Fm {
  const m = new THREE.Mesh(SPHERE, mat(FRES_VERT, SHELL_FRAG, { uA: { value: 0 } }, { pal }));
  m.renderOrder = 5;
  return m;
}

/** An open column of light from the floor up (unit column): brighter at its rim and foot, wisps rising. */
const PILLAR_FRAG = /* glsl */ `uniform float uTime, uA, uSeed, uRise; ${HEAD} varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv;
void main(){ float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float a = atan(vW.z, vW.x); float h = vUv.y;
  float n = fbm(vec3(cos(a) * 1.5 + uSeed, sin(a) * 1.5, h * 3.0 - uTime * uRise));
  float v = (pow(rim, 1.6) * 0.7 + 0.25) * (0.55 + 0.8 * n) * pow(1.0 - h, 1.6) * uA;
  float bend = a + 0.48*sin(4.0*h + uTime) - uTime*0.85;
  float curtain = pow(0.5+0.5*cos(9.0*bend), 8.0);
  v += (exp(-h*h*60.0)*0.5 + curtain*(1.0-h)*0.9) * uA;
  gl_FragColor = vec4(palCol(v * 1.2) * v, 1.0);
  ${END}`;

export function pillar(rise: number, pal: Pal = LUNE): Fm {
  const m = new THREE.Mesh(COLUMN, mat(FRES_VERT, PILLAR_FRAG, { uA: { value: 1 }, uRise: { value: rise } }, { pal, side: THREE.DoubleSide }));
  m.renderOrder = 5;
  return m;
}

/**
 * A ring curtain of light, ray-marched (Repulse's tide, Collapse's wall): low smooth light at radius uR (m), uW thick,
 * up to uH high, standing by uLife; its noise rises slowly (uRise). The box is its own space around its middle.
 */
const RINGWALL_FRAG = /* glsl */ `uniform float uTime, uR, uW, uH, uLife, uSeed, uRough, uRise; ${HEAD}
float field(vec3 p){ float r = length(p.xz); vec2 d = p.xz / max(r, 0.001);
  float H = uH * (0.55 + 0.6 * noise(vec3(d * 3.0, uTime * 1.5 + uSeed))) * uLife; if (H < 0.03) return -1.0;
  float y = p.y / H; float w = abs(r - uR) / (uW * (1.15 - 0.75 * clamp(y, 0.0, 1.0)));
  float n = fbm(vec3(d.x * uR * 1.4 + uSeed, p.y * 1.15 - uTime * uRise, d.y * uR * 1.4));
  return (1.0 - y) + (n - 0.5) * uRough * (0.8 + 1.3 * clamp(y, 0.0, 1.2)) - w * w * 0.85 - 0.08; }
vec3 shade(float v){ return palCol(v); }
`;

export type RingWall = THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;

/** Out to `rmax` (m), `h` high, `steps` marched (each step count is its own program: warm every one used). */
export function ringWall(rmax: number, h: number, steps: number, o: { rough: number; rise: number; pal: Pal }): RingWall {
  const m = marched(
    RINGWALL_FRAG + marchMain(steps),
    { ...palU(o.pal), uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, uR: { value: 0.5 }, uW: { value: 0.45 }, uH: { value: h }, uLife: { value: 0 }, uRough: { value: o.rough }, uRise: { value: o.rise } },
    new THREE.Vector3(-rmax, 0, -rmax),
    new THREE.Vector3(rmax, h * 2.2, rmax),
  );
  return m;
}

export function setRing(m: RingWall, r: number, life: number, w: number, gain: number, time: number): void {
  const u = m.material.uniforms;
  u.uR!.value = r;
  u.uLife!.value = life;
  u.uW!.value = w;
  u.uGain!.value = gain;
  u.uTime!.value = time;
}

/** The Moon's body: a pale ball lit from one side (a half moon from the camera), soft maria, a lilac rim. */
const MOON_VERT = /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec3 vWN;
void main(){ vO = position; vN = normalize(normalMatrix * normal); vWN = normalize(mat3(modelMatrix) * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const MOON_FRAG = /* glsl */ `uniform float uA, uSeed; uniform vec3 uSun; ${HEAD} varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec3 vWN;
void main(){ vec3 n = normalize(vWN); float lit = smoothstep(-0.2, 0.5, dot(n, normalize(uSun)));
  float m = fbm(vO * 2.4 + uSeed); float cr = smoothstep(0.56, 0.7, fbm(vO * 5.5 + uSeed * 1.7));
  vec3 surf = mix(uCore, uYel, smoothstep(0.42, 0.62, m)); surf = mix(surf, uMid, cr * 0.45);
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
  vec3 c = mix(uDark * 1.6 + uEdge * 0.3, surf, lit) + uMid * rim * 0.8;
  gl_FragColor = vec4(c, uA);
  ${END}`;
/** Where the Moon is lit from (world): a half moon from the game's camera. */
const SUN = new THREE.Vector3(0.85, 0.5, 0.15);

export function moonBall(): Fm {
  const m = mat(MOON_VERT, MOON_FRAG, { uA: { value: 1 }, uSun: { value: SUN.clone() } }, { additive: false });
  m.depthWrite = true;
  const ball = new THREE.Mesh(MOON_SPHERE, m);
  ball.renderOrder = 6;
  return ball;
}

// ---------- sprites ----------

/** A soft sprite of the shared glow texture. */
export function sprite(c: THREE.ColorRepresentation, additive = true): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex().glow, color: c, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, transparent: true }));
  s.renderOrder = 8;
  return s;
}

/** A soft glow that swells and fades over `dur`. */
export function flare(kit: Kit, x: number, y: number, z: number, size: number, dur: number, c: THREE.ColorRepresentation = SAT.main): void {
  const s = sprite(c);
  s.position.set(x, y, z);
  s.renderOrder = 9;
  kit.fade(s, [s.material], dur, (k) => {
    s.scale.setScalar(size * (0.5 + 0.8 * k));
    s.material.opacity = 1 - k;
  });
}

/**
 * A moonlit point in the air: a faint dark halo (normal blend) so the lilac reads on the pale floor, the lilac glow,
 * a small moon-white heart. Made once and reused.
 */
export class MoonGlow {
  readonly group = new THREE.Group();
  private readonly dark: THREE.Sprite;
  private readonly glow: THREE.Sprite;
  private readonly heart: THREE.Sprite;

  constructor(
    size: number,
    private readonly core = 0.3,
    private readonly op = 0.9,
    private readonly shade = 0.5,
  ) {
    this.dark = sprite(LUNE.dark, false);
    this.dark.renderOrder = 7;
    this.glow = sprite(SAT.main);
    this.heart = sprite(LUNE.hot);
    this.heart.renderOrder = 9;
    this.group.add(this.dark, this.glow, this.heart);
    this.size(size);
    this.alpha(1);
  }

  size(s: number): void {
    this.dark.scale.setScalar(s * 1.25);
    this.glow.scale.setScalar(s);
    this.heart.scale.setScalar(s * this.core);
  }

  alpha(a: number): void {
    this.dark.material.opacity = this.shade * a;
    this.glow.material.opacity = this.op * a;
    this.heart.material.opacity = a;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const s of [this.dark, this.glow, this.heart]) s.material.dispose();
  }
}

// ---------- particles ----------

type Emit = Parameters<Kit["particles"]["emit"]>[3];

/** Moon dust: silver motes that hang and rise a little (weightless), not sparks that fall. */
export function dust(kit: Kit, x: number, y: number, z: number, o: Partial<Emit> = {}): void {
  kit.particles.emit(x, y, z, { spd: 0.3, vy: 0.35, drag: 2, col: WHITE, col2: P0, life: 0.7, size: 0.15, jit: 0.2, ...o });
}

/** A spray of light thrown along (dx, dz). */
export function spray(kit: Kit, x: number, y: number, z: number, n: number, dx: number, dz: number, o: Partial<Emit> = {}): void {
  kit.particles.emit(x, y, z, { n, spd: 6, dx, dz, cone: 0.7, up: 0.5, vy: 1.5, col: WHITE, col2: P1, life: 0.45, size: 0.22, drag: 2.5, grav: 5, ...o });
}

/** One mote drawn into (x, z) from a ring of radius r around it (light gathering in a hand). */
export function gather(kit: Kit, x: number, y: number, z: number, r: number, life: number, size: number): void {
  const a = rand(0, TAU);
  kit.particles.emit(x + Math.cos(a) * r, y + rand(-0.2, 0.3), z + Math.sin(a) * r, { n: 1, spd: r / life, dx: -Math.cos(a), dz: -Math.sin(a), cone: 0, drag: 1, col: WHITE, col2: P0, life, size });
}

/** Easing. */
export const easeOut = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;
export const easeOut3 = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
export const clamp01 = (k: number): number => Math.min(1, Math.max(0, k));
