// Grakk's own parts (docs/VFX_GUIDE.md §9): his palette as uniforms (gold light, steel-white edges, navy darks), and the
// shaders his effects share: a crescent and a gust on the floor, a streak of air (a noise-flow trail, straight or along a
// jump's arc), a beam that is a clean cut or a chain of gold links, a ward of gold plates, a star of cracks on a wall,
// a collar on the floor, a column of light and a low wall of wind (ray-marched). Built from earth.ts and light.ts.
// Effects are light (docs/VFX_GUIDE.md §0): additive glow with a navy dark pass under what lies on the pale floor, no ink,
// no bands; nothing varies in brightness frame to frame, noise only flows.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import { rand } from "../../gfx.ts";
import { NOISE } from "../kit.ts";
import { LOCAL_VERT, marchMain, marched } from "../light.ts";
import { earthPalette, under, type FloorMesh } from "../earth.ts";

/** His dark tone (docs/ART_STYLE.md §3, dark slate-navy): the dark passes under his light, his smoke. */
export const NAVY = "#141d33";
/** Navy smoke, a little lighter than the dark tone so it reads as smoke on the pale floor. */
export const SMOKE = 0x2a3352;

export type Pal = Record<string, THREE.IUniform>;

/** His palette as uniforms (earth.ts's tones: a near-white, his two particle colours, his signature) with the navy dark. */
export function grakkPal(col: [RGB, RGB], hex: THREE.ColorRepresentation): Pal {
  const p = earthPalette(col, hex);
  p.uDark!.value = new THREE.Color(NAVY);
  return p;
}

/** A colour dimmed to `k` of itself: an additive glow sprite in it does not burn to white on the pale floor. */
export const dim = (c: THREE.ColorRepresentation, k = 0.55): THREE.Color => new THREE.Color(c).multiplyScalar(k);

/** White-hot steel: the head of a spark, his light particle colour lifted toward white. */
export const steel = (col: [RGB, RGB]): RGB => [col[0][0] * 0.3 + 0.7, col[0][1] * 0.3 + 0.7, col[0][2] * 0.3 + 0.7];

/** The palette uniforms, noise, and `palCol(v)`: the colour of light `v` deep (0 at its edge, about 1.3 at its heart). */
export const HEAD = /* glsl */ `
uniform vec3 uCore, uYel, uMid, uEdge, uDark;
uniform float uUnder;
${NOISE}
vec3 palCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;

/** A flat square on the floor, 2 × 2 (−1 to 1): scaled to the radius. Shared, never disposed. */
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
/** A strip along its length (uv.y), placed in the vertex shader. Shared, never disposed. */
const STRIP = new THREE.PlaneGeometry(1, 1, 2, 32);
const BEAM_STRIP = new THREE.PlaneGeometry(1, 1, 2, 6);

function shaderMat(vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, o: { additive?: boolean; side?: THREE.Side } = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { uTime: { value: 0 }, uSeed: { value: rand(0, 40) }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: o.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    side: o.side ?? THREE.FrontSide,
  });
}

/** Sets a uniform by name. */
export const setU = (m: THREE.Mesh, name: string, v: number): void => {
  (m.material as THREE.ShaderMaterial).uniforms[name]!.value = v;
};

// ---------- a crescent on the floor ----------

/**
 * A crescent swept on the floor around the mesh's origin, the blow along local +z (the mesh scaled to its outer radius,
 * so lengths are shares of it). uIn: inner radius; uArc: half angle; uSweep 0 to 1: its leading edge from −uArc to
 * +uArc; uTrail: how far behind the edge its body lasts (radians); uA: alpha. Steel streaks run along it.
 */
const CRESCENT_FRAG = /* glsl */ `
uniform float uIn, uArc, uSweep, uTrail, uA, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz;
  float r = length(p);
  float a = atan(p.x, p.y);
  float edge = mix(-uArc, uArc, uSweep);
  float behind = edge - a;
  float body = (behind < 0.0 ? exp(-behind * behind * 400.0) : exp(-behind / uTrail)) * smoothstep(-uArc - 0.25, -uArc + 0.05, a) * (1.0 - smoothstep(uArc, uArc + 0.25, a));
  float mid = (1.0 + uIn) * 0.5, hw = (1.0 - uIn) * 0.5;
  float th = hw * (0.45 + 0.55 * exp(-behind * behind * 6.0));
  float band = 1.0 - smoothstep(0.0, 1.0, abs(r - mid) / max(th, 0.01));
  float streak = 0.75 + 0.5 * noise(vec3(r * 14.0, a * 1.5, uSeed));
  float lead = exp(-behind * behind * 120.0) * smoothstep(0.0, 0.6, band);
  // A bright cutting edge with a cooler, translucent wake.
  float v = (band * body * streak * 0.88 + lead * 0.82) * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(v, 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(v * 1.16), smoothstep(0.01, 0.54, v));
  #include <colorspace_fragment>
}`;

/** A crescent of outer radius `r` (m), `inner` its inner radius as a share, `arc` its half angle: set uSweep and uA. */
export function crescent(pal: Pal, r: number, inner: number, arc: number, trail: number, darkPass: number): FloorMesh {
  const m = new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, CRESCENT_FRAG, { ...pal, uIn: { value: inner }, uArc: { value: arc }, uSweep: { value: 0 }, uTrail: { value: trail }, uA: { value: 0 } }));
  m.scale.setScalar(r);
  m.renderOrder = 2;
  return under(m, darkPass);
}

// ---------- a gust on the floor ----------

/**
 * A gust in a cone along local +z (the mesh scaled to its radius): streaks of air rushing out with the front at uK,
 * uLen how far its body trails behind the front (a share), uArc its half angle.
 */
const GUST_FRAG = /* glsl */ `
uniform float uArc, uK, uA, uLen, uR, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz;
  float r = length(p);
  float a = atan(p.x, p.y);
  float inCone = 1.0 - smoothstep(uArc * 0.75, uArc, abs(a));
  float d = uK - r;
  float tail = d < 0.0 ? exp(-d * d * 300.0) : exp(-d / uLen);
  float st = smoothstep(0.42, 0.85, noise(vec3(a * 9.0 / uArc, (r - uK) * uR * 0.9, uSeed)));
  float v = inCone * tail * (0.25 + st * 1.1) * smoothstep(0.03, 0.15, r) * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(v, 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(v * 1.2) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;

/** A gust of radius `r` (m) and half angle `arc`: set uK (its front, a share of r) and uA. */
export function gust(pal: Pal, r: number, arc: number, len: number, darkPass: number): FloorMesh {
  const m = new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, GUST_FRAG, { ...pal, uArc: { value: arc }, uK: { value: 0 }, uA: { value: 0 }, uLen: { value: len }, uR: { value: r } }));
  m.scale.setScalar(r * 1.05);
  m.renderOrder = 2;
  return under(m, darkPass);
}

// ---------- a streak of air: the trail of a body or a thrown axe ----------

/** A camera-facing strip from uHead back along uDir for uLen metres, uW wide, narrowing toward its tail by uTaper. */
const LINE_VERT = /* glsl */ `
uniform vec3 uHead, uDir; uniform float uLen, uW, uTaper;
varying vec2 vUv;
void main() {
  vUv = uv;
  float u = 1.0 - uv.y;
  vec3 c = uHead - uDir * u * uLen;
  vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  float w = uW * pow(max(1.0 - u, 0.0), uTaper) + 0.01;
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * w, 1.0);
}`;

/**
 * The same strip along a jump's arc: from (uA) to (uB), uH high at its middle (a sine, as the body is drawn), uLift above
 * the ground; its head at the share uK1 of the jump, its tail at uK0.
 */
const ARC_VERT = /* glsl */ `
uniform vec3 uA, uB; uniform float uH, uLift, uK0, uK1, uW, uTaper;
varying vec2 vUv;
vec3 arcAt(float s) { vec3 p = mix(uA, uB, s); p.y += uLift + uH * sin(3.14159265 * clamp(s, 0.0, 1.0)); return p; }
void main() {
  vUv = uv;
  float u = 1.0 - uv.y;
  float s = mix(uK1, uK0, u);
  vec3 c = arcAt(s);
  vec3 t = arcAt(s + 0.01) - arcAt(s - 0.01);
  vec3 side = normalize(cross(normalize(t + vec3(0.0, 1e-4, 0.0)), normalize(cameraPosition - c)));
  float w = uW * pow(max(1.0 - u, 0.0), uTaper) + 0.01;
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * w, 1.0);
}`;

/**
 * A near-transparent flow of air (VFX_GUIDE "Trails"): streaks stretched along the path, their noise pinned to the
 * distance travelled (uDist) and flowing slowly (uFlow), faint at the head (uHeadSoft metres fading in), fading softly to
 * nothing along its length and over its life (uFade). uGain keeps it low.
 */
const STREAK_FRAG = /* glsl */ `
uniform float uTime, uSeed, uGain, uFade, uDist, uLen, uHeadSoft, uFlow;
varying vec2 vUv;
${HEAD}
void main() {
  float u = 1.0 - vUv.y;
  float a = abs(vUv.x - 0.5) * 2.0;
  float s = uDist - u * uLen;
  float n = fbm(vec3(s * 0.8, vUv.x * 5.0, uTime * uFlow + uSeed));
  float body = pow(1.0 - u, 1.3) * (1.0 - a * a);
  float v = body * (0.3 + 1.0 * smoothstep(0.38, 0.78, n));
  if (uHeadSoft > 0.0) v *= smoothstep(0.0, uHeadSoft / max(uLen, 0.01), u);
  v *= uFade;
  gl_FragColor = vec4(palCol(v * 1.2) * v * uGain, 1.0);
  #include <colorspace_fragment>
}`;

export type Strip = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

function strip(vert: string, frag: string, pal: Pal, uniforms: Record<string, THREE.IUniform>, geo: THREE.PlaneGeometry): Strip {
  const m = new THREE.Mesh(geo, shaderMat(vert, frag, { ...pal, uW: { value: 1 }, uTaper: { value: 0.6 }, uLen: { value: 0.01 }, uFade: { value: 1 }, uGain: { value: 1 }, ...uniforms }, { side: THREE.DoubleSide }));
  // Its vertices are placed in the shader: the geometry's own bounds mean nothing.
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

/** A straight streak `width` m wide: aim it with aimLine. */
export function streak(pal: Pal, width: number, o: { taper?: number; gain?: number; headSoft?: number; flow?: number } = {}): Strip {
  return strip(
    LINE_VERT,
    STREAK_FRAG,
    pal,
    { uHead: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, 0, -1) }, uDist: { value: 0 }, uHeadSoft: { value: o.headSoft ?? 0 }, uFlow: { value: o.flow ?? 0.6 }, uW: { value: width }, uTaper: { value: o.taper ?? 0.6 }, uGain: { value: o.gain ?? 0.3 } },
    STRIP,
  );
}

/** A streak along a jump's arc from (ax, az) to (bx, bz), `h` m high: set its head and tail with setArc. */
export function arcStreak(pal: Pal, width: number, h: number, lift: number, o: { taper?: number; gain?: number; headSoft?: number } = {}): Strip {
  return strip(
    ARC_VERT,
    STREAK_FRAG,
    pal,
    { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uH: { value: h }, uLift: { value: lift }, uK0: { value: 0 }, uK1: { value: 0 }, uDist: { value: 0 }, uHeadSoft: { value: o.headSoft ?? 0 }, uFlow: { value: 0.6 }, uW: { value: width }, uTaper: { value: o.taper ?? 0.6 }, uGain: { value: o.gain ?? 0.3 } },
    STRIP,
  );
}

/** Points a straight streak or beam: head, direction it travels (unit), length shown, distance travelled. */
export function aimLine(s: Strip, head: THREE.Vector3, dir: THREE.Vector3, len: number, dist: number, time: number): void {
  const u = s.material.uniforms;
  (u.uHead!.value as THREE.Vector3).copy(head);
  (u.uDir!.value as THREE.Vector3).copy(dir);
  u.uLen!.value = Math.max(0.01, len);
  if (u.uDist) u.uDist.value = dist;
  u.uTime!.value = time;
}

/** Sets an arc streak's jump (ends, the share reached by its head and its tail). */
export function setArc(s: Strip, ax: number, az: number, bx: number, bz: number, k0: number, k1: number, time: number): void {
  const u = s.material.uniforms;
  (u.uA!.value as THREE.Vector3).set(ax, 0, az);
  (u.uB!.value as THREE.Vector3).set(bx, 0, bz);
  u.uK0!.value = k0;
  u.uK1!.value = k1;
  const L = Math.hypot(bx - ax, bz - az);
  u.uLen!.value = Math.max(0.01, (k1 - k0) * L);
  u.uDist!.value = k1 * L;
  u.uTime!.value = time;
}

// ---------- a beam: a clean cut, or a chain of gold links ----------

/**
 * From the head (u = 0) back to the tail. uChain 0: a clean cut, a hot line in a soft glow, brightest at its head.
 * uChain 1: a chain, links uLink metres long alternately face-on (an oval ring) and edge-on (a bar), counted from the
 * tail (uScroll slides them toward it as the chain is hauled in), in a faint glow.
 */
const BEAM_FRAG = /* glsl */ `
uniform float uGain, uFade, uChain, uLink, uScroll, uLen;
varying vec2 vUv;
${HEAD}
void main() {
  float u = 1.0 - vUv.y;
  float x = (vUv.x - 0.5) * 2.0;
  float a = abs(x);
  float halo = exp(-a * a * 3.0) * 0.45;
  float v;
  if (uChain > 0.5) {
    float s = (1.0 - u) * uLen + uScroll;
    float k = s / uLink;
    float f = fract(k) - 0.5;
    float aa = max(fwidth(k), 1e-4) * 1.5;
    float link;
    if (mod(floor(k), 2.0) < 1.0) {
      float d = length(vec2(f / 0.62, x / 0.8));
      link = 1.0 - smoothstep(0.16 - aa, 0.16 + aa, abs(d - 0.66));
    } else {
      link = (1.0 - smoothstep(0.14, 0.26, a)) * (1.0 - smoothstep(0.62 - aa, 0.62 + aa, abs(f) * 1.6));
    }
    v = link * 1.05 + halo * 0.3;
  } else {
    float core = exp(-a * a * 18.0);
    v = (core + halo) * pow(max(1.0 - u, 0.0), 1.4);
  }
  gl_FragColor = vec4(palCol(v * 1.3) * v * uGain * uFade, 1.0);
  #include <colorspace_fragment>
}`;

/** A beam `width` m wide; `chain`: a chain of links `link` m long. Aim it with aimLine. */
export function beam(pal: Pal, width: number, o: { taper?: number; gain?: number; chain?: boolean; link?: number } = {}): Strip {
  return strip(
    LINE_VERT,
    BEAM_FRAG,
    pal,
    { uHead: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, 0, -1) }, uW: { value: width }, uTaper: { value: o.taper ?? 0.2 }, uGain: { value: o.gain ?? 1 }, uChain: { value: o.chain ? 1 : 0 }, uLink: { value: o.link ?? 0.3 }, uScroll: { value: 0 } },
    o.chain ? STRIP : BEAM_STRIP,
  );
}

// ---------- a ward of gold plates ----------

const FRES_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main() {
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mv.xyz);
  vUv = uv;
  gl_Position = projectionMatrix * mv;
}`;

/**
 * A dome of hexagonal plates of gold, bright at their seams and at the rim, fading at its foot; a soft highlight goes
 * slowly round it (uTime); uHit lights every plate at once when a blow lands on it.
 */
const WARD_FRAG = /* glsl */ `
uniform float uA, uHit, uSeed, uTime;
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
${HEAD}
vec2 hexd(vec2 p) { p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; vec2 f = abs(fract(p) - 0.5); return vec2(abs(max(f.x * 1.5 + f.y, f.y * 2.0) - 1.0), floor(p.x) + floor(p.y) * 7.0); }
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  vec2 h = hexd(vec2(vUv.x * 44.0, vUv.y * 9.0));
  float seam = exp(-h.x * h.x * 90.0);
  float plate = 0.25 + 0.35 * noise(vec3(h.y * 1.7, uSeed, 0.0));
  float foot = smoothstep(0.0, 0.14, vUv.y);
  float sweep = exp(-pow(fract(vUv.x - uTime * 0.12) - 0.5, 2.0) * 40.0) * 0.35;
  float g = (pow(rim, 3.0) * 0.7 + seam * (0.22 + 0.5 * rim) * (1.0 + sweep) + plate * 0.03 + uHit * (0.35 + seam)) * uA * foot;
  gl_FragColor = vec4(palCol(g * 1.1) * g, 1.0);
  #include <colorspace_fragment>
}`;

/** A dome of radius 1, just past the equator so that its foot meets the floor. Shared, never disposed. */
const DOME = new THREE.SphereGeometry(1, 48, 18, 0, Math.PI * 2, 0, Math.PI * 0.55);

/** A ward of radius 1 round a body (scale it), its foot at y = 0: set uA, uHit, uTime. */
export function ward(pal: Pal): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(DOME, shaderMat(FRES_VERT, WARD_FRAG, { ...pal, uA: { value: 0 }, uHit: { value: 0 } }, { side: THREE.DoubleSide }));
  m.renderOrder = 5;
  return m;
}

// ---------- cracks on a wall ----------

/** A star of cracks on a wall (a vertical square), with a hot heart; uA fades it. */
const WALLCRACK_FRAG = /* glsl */ `
uniform float uA, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xy;
  float r = length(p);
  float a = atan(p.y, p.x);
  float n = fbm(vec3(a * 2.0, r * 1.5, uSeed));
  float aa = max(fwidth(n), 1e-4);
  float c = (1.0 - smoothstep(0.02, 0.02 + aa * 1.5, abs(n - 0.5))) * smoothstep(1.0, 0.1, r);
  float v = (c + exp(-r * r * 8.0) * 0.6) * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(c * 1.3 * min(uA, 1.0), 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(v * 1.2) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;

/** A vertical square of cracks, `size` m across, facing +z: set uA. */
const WALL_SQUARE = new THREE.PlaneGeometry(2, 2);
export function wallCrack(pal: Pal, size: number): FloorMesh {
  const m = new THREE.Mesh(WALL_SQUARE, shaderMat(LOCAL_VERT, WALLCRACK_FRAG, { ...pal, uA: { value: 0 } }));
  m.scale.setScalar(size / 2);
  m.renderOrder = 3;
  under(m, 0.7);
  // The dark pass sits a hair behind, not under (the square stands up).
  m.children[0]!.position.set(0, 0, -0.004);
  return m;
}

// ---------- a collar on the floor ----------

/** A ring at uR0 m (the mesh scaled to uS): two thin rims and uN studs between them, turned by uRot. */
const COLLAR_FRAG = /* glsl */ `
uniform float uA, uN, uRot, uR0, uS, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  vec2 p = vL.xz * uS;
  float r = length(p);
  float mpp = max(fwidth(r), 1e-4);
  float rims = (1.0 - smoothstep(0.02 - mpp, 0.02 + mpp, abs(r - uR0 - 0.13))) + (1.0 - smoothstep(0.02 - mpp, 0.02 + mpp, abs(r - uR0 + 0.13)));
  float q = fract((atan(p.y, p.x) + uRot) / 6.2831853) * uN;
  vec2 c = vec2((fract(q) - 0.5) * 6.2831853 * uR0 / uN, r - uR0);
  float stud = 1.0 - smoothstep(0.06 - mpp, 0.06 + mpp, length(c * vec2(0.8, 1.0)));
  float glow = exp(-pow((r - uR0) * 7.0, 2.0)) * 0.1;
  float v = (rims * 0.55 + stud * 0.75 + glow) * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(v, 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(v) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;

/** A collar of radius `r0` (m) with `n` studs: set uA, uRot. */
export function collar(pal: Pal, r0: number, n: number): FloorMesh {
  const s = r0 + 0.3;
  const m = new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, COLLAR_FRAG, { ...pal, uA: { value: 1 }, uN: { value: n }, uRot: { value: 0 }, uR0: { value: r0 }, uS: { value: s } }));
  m.scale.setScalar(s);
  m.renderOrder = 2;
  m.position.y = 0.05;
  return under(m, 0.6);
}

// ---------- a column of light ----------

/** An open column from the floor up: brighter at its rim and its foot, wisps rising, gone toward its top. */
const PILLAR_FRAG = /* glsl */ `
uniform float uTime, uA, uSeed, uRise;
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
${HEAD}
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float h = vUv.y;
  float ang = vUv.x * 6.2831853;
  float n = fbm(vec3(cos(ang) * 1.5 + uSeed, sin(ang) * 1.5, h * 3.0 - uTime * uRise));
  float v = (pow(rim, 1.6) * 0.7 + 0.25) * (0.55 + 0.8 * n) * pow(1.0 - h, 1.6) * uA;
  v += exp(-h * h * 60.0) * 0.5 * uA;
  gl_FragColor = vec4(palCol(v * 1.2) * v, 1.0);
  #include <colorspace_fragment>
}`;

/** An open column of radius 1 and height 1, its foot at y = 0. Shared, never disposed. */
const COLUMN = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, 0.5, 0);

/** A column `r` m wide and `h` m tall, its foot at y = 0: set uA, uTime. */
export function pillar(pal: Pal, r: number, h: number): THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(COLUMN, shaderMat(FRES_VERT, PILLAR_FRAG, { ...pal, uA: { value: 0 }, uRise: { value: 0.8 } }, { side: THREE.DoubleSide }));
  m.scale.set(r, h, r);
  m.renderOrder = 6;
  return m;
}

// ---------- a low wall of wind ----------

/** Steps of the wall's march: its look is smooth (no flames), so few do. */
const WALL_STEPS = 28;

/**
 * A low wall of wind round a circle, ray-marched: uH high around radius uR (m), uW thick, under uLife (0 to 1), its
 * noise flowing up (uRise). Smooth: a low roughness. Samples far from the ring are skipped before any noise.
 */
const WINDWALL_FRAG = /* glsl */ `
uniform float uTime, uR, uW, uH, uLife, uSeed, uRough, uRise;
${HEAD}
float field(vec3 p) {
  float r = length(p.xz);
  if (abs(r - uR) > uW * 1.4) return -1.0;
  vec2 d = p.xz / max(r, 0.001);
  // Three moving gaps in the additive wall leave the precise team rim and crossing bodies readable.
  float blade = d.x * (4. * d.x * d.x - 3.) * cos(7. * uTime) + d.y * (3. - 4. * d.y * d.y) * sin(7. * uTime);
  float H = uH * (0.55 + 0.6 * noise(vec3(d * 3.0, uTime * 1.5 + uSeed))) * uLife * smoothstep(-.8, .3, blade);
  if (H < 0.03) return -1.0;
  float y = p.y / H;
  float w = abs(r - uR) / (uW * (1.15 - 0.75 * clamp(y, 0.0, 1.0)));
  float n = fbm(vec3(d.x * uR * 1.4 + uSeed, p.y * 1.15 - uTime * uRise, d.y * uR * 1.4));
  // Thin at its foot: where it meets the pale floor its light would only burn white.
  return (1.0 - y) + (n - 0.5) * uRough * (0.8 + 1.3 * clamp(y, 0.0, 1.2)) - w * w * 0.85 - 0.08 - (1.0 - smoothstep(0.0, 0.35, p.y)) * 0.7;
}
// Kept below white-hot: a wall seen edge-on sums a long path, and additive light burns white on the pale floor.
vec3 shade(float v) { return palCol(min(v, 1.0) * 0.85) * 0.7; }
${marchMain(WALL_STEPS)}`;

export type WindWall = THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;

/** The floor under the wall of wind, darkened in a soft band (normal blend): its gold reads on the pale floor. */
const WALL_SHADE_FRAG = /* glsl */ `
uniform float uR, uW, uA, uS, uSeed, uTime;
varying vec3 vL;
${HEAD}
void main() {
  float r = length(vL.xz) * uS;
  float d = (r - uR) / uW;
  gl_FragColor = vec4(uDark, exp(-d * d) * uA);
  #include <colorspace_fragment>
}`;

/** The dark band under a wall of wind, out to `rmax` m: set uR, uW, uA. */
export function wallShade(pal: Pal, rmax: number): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(SQUARE, shaderMat(LOCAL_VERT, WALL_SHADE_FRAG, { ...pal, uR: { value: 1 }, uW: { value: 0.4 }, uA: { value: 0 }, uS: { value: rmax } }, { additive: false }));
  m.scale.setScalar(rmax);
  m.renderOrder = 1;
  return m;
}

/** A wall of wind up to `rmax` m out and `h` m high: set uR, uW, uLife, uGain, uTime. Its box is its own: dispose it. */
export function windWall(pal: Pal, rmax: number, h: number): WindWall {
  return marched(
    WINDWALL_FRAG,
    { ...pal, uTime: { value: 0 }, uR: { value: 0.5 }, uW: { value: 0.4 }, uH: { value: h }, uLife: { value: 0 }, uSeed: { value: rand(0, 40) }, uRough: { value: 0.45 }, uRise: { value: 1.4 } },
    new THREE.Vector3(-rmax, 0, -rmax),
    new THREE.Vector3(rmax, h * 2.2, rmax),
  );
}
