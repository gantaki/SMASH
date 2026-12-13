// Jana's parts (docs/VFX_GUIDE.md §9; the approved preview tools/vfx-preview/kits/feint.js, take «Хромовый росчерк»):
// her palette, the feather (a drawing, assets/vfx/feint_fx/feather.webp) and the parts drawn as light round it, every
// one of the same kind drawn as one instanced quad (docs/PERFORMANCE.md §2): feathers, their halos, diamond sparks.
// A white-hot streak and a violet ribbon behind each feather in flight; the star of a glint; an upright diamond drawn in
// front of a hit; a thin ring on the floor, with a dark pass under it so it keeps its violet on the pale floor.
// Light, not ink: additive glow, no bands, nothing that flickers.

import * as THREE from "three";
import { loadImage } from "../imageLoads.ts";
import { TAU, rand, shareTexture, type RGB } from "../../gfx.ts";
import { NOISE, type Kit } from "../kit.ts";
import { mats, under, type FloorMesh } from "../earth.ts";
import { asset } from "../../../../asset.ts";

// ---------- the palettes ----------

/** A palette of her light: white-hot, main, deep (where light dies), the ink of the dark passes, a hit's second glint. */
export interface Pal {
  hot: THREE.Color;
  main: THREE.Color;
  deep: THREE.Color;
  dark: THREE.Color;
  accent: THREE.Color;
}
const pal = (hot: string, main: string, deep: string, dark: string, accent: string): Pal => ({
  hot: new THREE.Color(hot),
  main: new THREE.Color(main),
  deep: new THREE.Color(deep),
  dark: new THREE.Color(dark),
  accent: new THREE.Color(accent),
});

/**
 * Her light, as approved in the preview: a white with violet in it, violet, a deep blue-violet where light dies, the
 * ink of her dark passes, and the magenta of her pin for the second glint of a hit. (Her content colours, white and
 * ink, are placeholders that would read as nothing on the floor.)
 */
export const VIOLET = pal("#f6f2ff", "#9a7cff", "#4630c4", "#120f24", "#f76cff");
/** Lure's light: the same parts in the magenta of the lure, a white second glint. */
export const LURE = pal("#fff0fd", "#f76cff", "#9c2cc9", "#1d0d22", "#ffffff");
export const MAGENTA = VIOLET.accent;

const toRgb = (c: THREE.Color): RGB => [c.r, c.g, c.b];
/** Particle colours of a palette: hot, main, deep. */
/** A palette as particle colours; `lit` is halfway from white-hot to main, a bright violet. */
export const rgbOf = (p: Pal): { hot: RGB; lit: RGB; main: RGB; deep: RGB } => ({ hot: toRgb(p.hot), lit: toRgb(p.hot.clone().lerp(p.main, 0.5)), main: toRgb(p.main), deep: toRgb(p.deep) });

/** A palette as uniforms for palCol (a material owns its uniforms; the colours are never changed). */
const palU = (p: Pal): Record<string, THREE.IUniform> => ({
  uCore: { value: p.hot.clone().lerp(new THREE.Color(1, 1, 1), 0.35) },
  uYel: { value: p.hot.clone().lerp(p.main, 0.45) },
  uMid: { value: p.main.clone() },
  uEdge: { value: p.deep.clone() },
  uDark: { value: p.dark.clone() },
  uUnder: { value: 0 },
});

/** The height shots fly at (Fx draws projectiles there). */
export const SHOT_Y = 1.15;

// ---------- GLSL ----------

const HEAD = /* glsl */ `
uniform vec3 uCore, uYel, uMid, uEdge, uDark;
uniform float uUnder;
${NOISE}
vec3 palCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;
const END = /* glsl */ `
  #include <colorspace_fragment>
}`;

/**
 * A quad along its instance's z axis (as long as the z column), as wide as its x column, turned about that axis to
 * face the camera; pushed as far as its y column is long straight away from the camera over the floor (a pane that
 * stands behind a figure as the eye sees it, whichever way the camera looks). instanceColor: r alpha, g a tint (a
 * feather's sheen, a spark's heat), b a phase (the sheen sweeping across a pane).
 */
const AX_VERT = /* glsl */ `
varying vec2 vUv; varying float vA; varying float vT; varying float vS;
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec3 ax = M[2].xyz; float L = length(ax); vec3 d = ax / max(L, 1e-5);
  vec3 away = c - cameraPosition; away.y = 0.0; c += away / max(length(away), 1e-4) * length(M[1].xyz);
  float W = length(M[0].xyz); vec3 side = normalize(cross(d, normalize(cameraPosition - c)));
  vec3 p = c + d * (uv.y - 0.5) * L + side * (uv.x - 0.5) * W;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
/** The feather as drawn (its quill's root forward), normal blend, its sheen lifting toward her violet. */
const FEATHER_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform float uBright;
${HEAD}
varying vec2 vUv; varying float vA; varying float vT;
void main() {
  vec4 tx = texture2D(uMap, vec2(1.0 - vUv.y, vUv.x));
  if (tx.a * vA < 0.01) discard;
  vec3 c = tx.rgb * uBright + uMid * vT * tx.a * 0.6;
  gl_FragColor = vec4(c, tx.a * vA);
${END}`;
/** A halo along the axis with a hot thread through it. */
const GLOW_FRAG = /* glsl */ `
uniform float uGain;
${HEAD}
varying vec2 vUv; varying float vA; varying float vT;
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r2 = dot(q, q);
  float halo = exp(-r2 * 3.2) * smoothstep(1.0, 0.6, sqrt(r2)); float thread = exp(-(q.x * q.x * 60.0 + q.y * q.y * 2.5));
  float v = (halo * 0.45 + thread * (0.9 + vT)) * vA;
  gl_FragColor = vec4(palCol(v * 1.5 + vT * 0.4) * v * uGain, 1.0);
${END}`;
/** A diamond spark: a rhombus with a white-hot heart. */
const DIA_FRAG = /* glsl */ `
uniform float uGain;
${HEAD}
varying vec2 vUv; varying float vA; varying float vT;
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float d = abs(q.x) + abs(q.y);
  float cut = 1.0 - smoothstep(0.0, 0.16, abs(d - 0.76));
  float v = ((1.0 - smoothstep(0.65, 1.0, d)) * 0.32 + cut * 0.38 + exp(-d * d * 10.0)) * vA;
  gl_FragColor = vec4(palCol(v * 1.18 + vT * 0.4), v * uGain);
${END}`;
/** A pane of mirror light: a tall rhombus, a bright rim, a faint fill and a band of sheen sweeping across it (vS). */
const PANE_FRAG = /* glsl */ `
uniform float uGain;
${HEAD}
varying vec2 vUv; varying float vA; varying float vT; varying float vS;
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float d = abs(q.x) + abs(q.y);
  float inside = smoothstep(1.0, 0.94, d);
  float rim = exp(-pow((d - 0.9) * 13.0, 2.0));
  float sweep = exp(-pow((q.y - q.x * 0.7 - (vS * 3.2 - 1.6)) * 4.0, 2.0)) * inside;
  float v = (rim * 0.8 + inside * 0.1 + sweep * 0.7) * vA;
  gl_FragColor = vec4(palCol(v * 0.9 + sweep * 0.35) * v * uGain, 1.0);
${END}`;

// ---------- the feather's drawing ----------

/** Jana's feather (gpt-image, 512 × 128, the quill's root at the left, the white tip at the right). */
const FEATHER_URL = asset("/vfx/feint_fx/feather.webp");
let featherTex: THREE.Texture | null = null;
/** Loaded once, when the warm-up first builds the module; the warm-up waits for it and uploads it (imageLoads.ts). */
export function featherTexture(): THREE.Texture {
  if (featherTex) return featherTex;
  const t = loadImage(FEATHER_URL);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return (featherTex = shareTexture(t));
}

// ---------- instanced quads ----------

const ZZ = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const quad = new THREE.PlaneGeometry(1, 1);

export type AxKind = "feather" | "glow" | "diamond" | "pane";

/** Per kind: its fragment, gain, draw order. */
const AX: Record<AxKind, { frag: string; gain: number; order: number }> = {
  feather: { frag: FEATHER_FRAG, gain: 1, order: 5 },
  glow: { frag: GLOW_FRAG, gain: 1.7, order: 3 },
  diamond: { frag: DIA_FRAG, gain: 2.0, order: 6 },
  pane: { frag: PANE_FRAG, gain: 0.85, order: 4 },
};

/** Every quad of one kind this frame: begin(), put(…) for each, end(). One draw call whatever their number. */
export class AxSet {
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly tint: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(
    kit: Kit,
    kind: AxKind,
    private readonly max: number,
    p: Pal = VIOLET,
  ) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: AX_VERT,
      fragmentShader: AX[kind].frag,
      uniforms: { ...palU(p), uMap: { value: kind === "feather" ? featherTexture() : null }, uBright: { value: 1.3 }, uGain: { value: AX[kind].gain } },
      transparent: true,
      depthWrite: false,
      blending: kind === "feather" ? THREE.NormalBlending : THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(quad, mat, max);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor = this.tint;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = AX[kind].order;
    kit.group.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  /** A quad centred at c along dir, len long and w wide, at alpha a, tinted t, phase ph, pushed `push` m from the eye. */
  put(c: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, a = 1, t = 0, ph = 0, push = 0): void {
    if (this.n >= this.max || len < 0.005 || a < 0.005) return;
    if (_d.copy(dir).lengthSq() < 1e-8) _d.copy(ZZ);
    _q.setFromUnitVectors(ZZ, _d.normalize());
    _m.compose(c, _q, _s.set(w, push, len));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, ph);
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tint.needsUpdate = true;
  }
}

// ---------- the streak behind a feather ----------

/** A camera-facing strip from uHead back along uDir for uLen m. */
const STRIP_VERT = /* glsl */ `
uniform vec3 uHead, uDir; uniform float uLen, uW, uTaper;
varying vec2 vUv;
void main() {
  vUv = uv; float u = 1.0 - uv.y; vec3 c = uHead - uDir * u * uLen;
  vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  float w = uW * pow(max(1.0 - u, 0.0), uTaper) + 0.01;
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * w, 1.0);
}`;
/** The white-hot core: a clean line with a soft glow, fading toward its tail. No noise at all. */
const CORE_FRAG = /* glsl */ `
uniform float uGain, uFade, uHot;
${HEAD}
varying vec2 vUv;
void main() {
  float u = 1.0 - vUv.y; float a = abs(vUv.x - 0.5) * 2.0;
  float v = (exp(-a * a * 18.0) * uHot + exp(-a * a * 3.0) * 0.45) * pow(1.0 - u, 1.4);
  gl_FragColor = vec4(palCol(v * 1.35) * v * uGain * uFade, 1.0);
${END}`;
/** The violet ribbon round it: its noise pinned to the path travelled (uDist), so it stays where it was left. */
const HALO_FRAG = /* glsl */ `
uniform float uGain, uFade, uDist, uLen, uSeed, uTime, uHeadSoft;
${HEAD}
varying vec2 vUv;
void main() {
  float u = 1.0 - vUv.y; float a = abs(vUv.x - 0.5) * 2.0;
  float n = fbm(vec3((uDist - u * uLen) * 1.6, vUv.x * 2.5, uTime * 2.2 + uSeed));
  float v = (1.0 - u) * (1.0 - a * a) * 1.4 + (n - 0.5) * 0.6;
  v *= smoothstep(0.0, uHeadSoft, u * uLen);
  gl_FragColor = vec4(palCol(v) * smoothstep(0.05, 0.35, v) * uGain * uFade, 1.0);
${END}`;

export type Strip = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
const coreGeo = new THREE.PlaneGeometry(1, 1, 2, 6);
const haloGeo = new THREE.PlaneGeometry(1, 1, 2, 28);

function strip(frag: string, geo: THREE.PlaneGeometry, width: number, taper: number, gain: number, extra: Record<string, THREE.IUniform>, p: Pal): Strip {
  const mat = new THREE.ShaderMaterial({
    vertexShader: STRIP_VERT,
    fragmentShader: frag,
    uniforms: {
      ...palU(p),
      uHead: { value: new THREE.Vector3() },
      uDir: { value: new THREE.Vector3(0, 0, 1) },
      uLen: { value: 0.01 },
      uW: { value: width },
      uTaper: { value: taper },
      uGain: { value: gain },
      uFade: { value: 1 },
      ...extra,
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  // Its vertices are placed in the shader: the geometry's own bounds mean nothing.
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

/** The streak behind one feather: the white-hot core and the violet ribbon round it. Pooled (Streaks). */
export interface Streak {
  core: Strip;
  halo: Strip;
}

/** Look of the streak (preview «Хромовый росчерк»): widths (m), tapers, gains; the core's heat; the ribbon's soft head (m). */
const CORE = { w: 0.1, taper: 0.25, gain: 2.4, hot: 1.7 };
const HALO = { w: 0.42, taper: 0.55, gain: 1.2, headSoft: 0.25 };

/** A pool of streaks: one is taken for a feather in flight and given back when it has faded (no material per shot). */
export class Streaks {
  private readonly free: Streak[] = [];

  constructor(
    private readonly kit: Kit,
    private readonly p: Pal = VIOLET,
  ) {}

  /** A streak `core` and `halo` m wide (the Quick Feather's widths unless given). */
  take(core = CORE.w, halo = HALO.w): Streak {
    const s = this.free.pop() ?? {
      core: strip(CORE_FRAG, coreGeo, CORE.w, CORE.taper, CORE.gain, { uHot: { value: CORE.hot } }, this.p),
      halo: strip(HALO_FRAG, haloGeo, HALO.w, HALO.taper, HALO.gain, { uDist: { value: 0 }, uSeed: { value: rand(0, 40) }, uTime: { value: 0 }, uHeadSoft: { value: HALO.headSoft } }, this.p),
    };
    s.core.material.uniforms.uW!.value = core;
    s.halo.material.uniforms.uW!.value = halo;
    this.kit.group.add(s.core, s.halo);
    return s;
  }

  give(s: Streak): void {
    this.kit.group.remove(s.core, s.halo);
    this.free.push(s);
  }
}

/** Points a strip: head, unit direction of flight, length shown, how bright (0..1). */
export function aimStrip(s: Strip, head: THREE.Vector3, dir: THREE.Vector3, len: number, fade: number): void {
  const u = s.material.uniforms;
  (u.uHead!.value as THREE.Vector3).copy(head);
  (u.uDir!.value as THREE.Vector3).copy(dir);
  u.uLen!.value = Math.max(0.01, len);
  u.uFade!.value = fade;
}

// ---------- the glint ----------

let starTex: THREE.CanvasTexture | null = null;
/** A four-pointed star, 256² (made once): the glint of a mirror catching the light. */
export function starTexture(): THREE.Texture {
  if (starTex) return starTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const g = cv.getContext("2d")!;
  const c = 128;
  const spike = (ang: number, len: number, thin: number): void => {
    g.save();
    g.translate(c, c);
    g.rotate(ang);
    g.scale(1, thin);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, len);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.25, "rgba(255,255,255,.55)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.beginPath();
    g.arc(0, 0, len, 0, TAU);
    g.fill();
    g.restore();
  };
  spike(0, c, 0.07);
  spike(Math.PI / 2, c, 0.07);
  spike(Math.PI / 4, c * 0.5, 0.06);
  spike(-Math.PI / 4, c * 0.5, 0.06);
  const r = g.createRadialGradient(c, c, 0, c, c, c * 0.32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.3, "rgba(255,255,255,.5)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  starTex = shareTexture(new THREE.CanvasTexture(cv));
  starTex.colorSpace = THREE.SRGBColorSpace;
  return starTex;
}

/** A star that pops and turns a little as it goes, `size` m across at its widest. */
export function glint(kit: Kit, at: THREE.Vector3, size: number, dur: number, c: THREE.ColorRepresentation = 0xffffff): void {
  const mat = new THREE.SpriteMaterial({ map: starTexture(), color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  const s = new THREE.Sprite(mat);
  s.position.copy(at);
  s.renderOrder = 11;
  const rot = rand(-0.3, 0.3);
  kit.fade(s, [mat], dur, (k) => {
    const g = k < 0.2 ? 1 - (1 - k / 0.2) ** 2 : 1 - (0.35 * (k - 0.2)) / 0.8;
    s.scale.setScalar(Math.max(0.001, size * g));
    mat.opacity = 1 - k * k;
    mat.rotation = rot + k * 0.5;
  });
}

// ---------- the floor ----------

const LOCAL_VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const OUT = /* glsl */ `
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.3) * smoothstep(0.02, 0.2, v), 1.0);
${END}`;
/**
 * A quad turned to face the camera and drawn uPush m nearer the eye than where it stands: what stands at a hit is
 * drawn in front of the figure hit, not inside it.
 */
const STAND_VERT = /* glsl */ `
uniform float uPush;
varying vec3 vL;
void main() {
  vL = position;
  vec3 c = modelMatrix[3].xyz; float s = length(modelMatrix[0].xyz);
  c += normalize(cameraPosition - c) * uPush;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  gl_Position = projectionMatrix * viewMatrix * vec4(c + (right * position.x + up * position.y) * s, 1.0);
}`;
/** An upright diamond on a square uR m to its edge, taller than wide: its outline at uK m, a soft fill inside. */
const DIAMOND_FRAG = /* glsl */ `
uniform float uK, uA, uR;
${HEAD}
varying vec3 vL;
void main() {
  vec2 p = vL.xy * uR; float d = abs(p.x) / 0.62 + abs(p.y);
  float v = (exp(-pow((d - uK) * 7.0, 2.0)) * 1.1 + smoothstep(uK, uK * 0.2, d) * 0.18) * uA;
${OUT}`;
/** A thin ring on the unit disc at radius uK, uWid wide: a shock ring. */
const RING_FRAG = /* glsl */ `
uniform float uK, uWid, uA;
${HEAD}
varying vec3 vL;
void main() {
  float d = (length(vL.xz) - uK) / uWid;
  float v = exp(-d * d) * uA;
${OUT}`;
/**
 * A thin skid of light along local +z, from the centre out to the square's edge: drawn out to uK of its length,
 * fading in from nothing at its start and out to nothing at its tip and sides (no edge anywhere), ragged along them.
 */
const SKID_FRAG = /* glsl */ `
uniform float uK, uA;
${HEAD}
varying vec3 vL;
void main() {
  float u = vL.z; float w = abs(vL.x) / 0.075;
  if (u < -0.02 || u > uK || w > 3.0) discard;
  float n = noise(vec3(u * 9.0, vL.x * 14.0, 0.0));
  float v = exp(-w * w * (2.2 + n)) * smoothstep(-0.02, 0.22, u) * (1.0 - u * 0.55) * smoothstep(uK, uK - 0.2, u) * uA;
${OUT}`;
/**
 * The Hall of Mirrors on the floor, on a square uS m to its edge: a circle of radius uR, a pentagon joining the five
 * places (not a five-pointed star: in a circle that reads as an occult sign), a diamond at each place. uOn fades the
 * whole drawing in at once (it is never drawn round along the circle); uA fades it all.
 */
const HALL_FRAG = /* glsl */ `
uniform float uR, uS, uA, uOn;
${HEAD}
varying vec3 vL;
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
void main() {
  vec2 p = vL.xz * uS; float r = length(p);
  float ring = exp(-pow((r - uR) * 8.0, 2.0)) + exp(-pow((r - uR * 0.96) * 30.0, 2.0)) * 0.35;
  float lines = 0.0, dots = 0.0;
  for (int i = 0; i < 5; i++) {
    float a = 6.2831853 * float(i) / 5.0, b = 6.2831853 * float(i + 1) / 5.0;
    vec2 A = vec2(sin(a), cos(a)) * uR, B = vec2(sin(b), cos(b)) * uR;
    lines = max(lines, exp(-pow(seg(p, A, B) * 14.0, 2.0)));
    vec2 q = p - A; float dd = (abs(q.x) + abs(q.y)) / 0.75;
    dots = max(dots, exp(-pow((dd - 1.0) * 9.0, 2.0)) + smoothstep(1.0, 0.3, dd) * 0.25);
  }
  float v = (ring * 0.6 + lines * 0.32 + dots * 0.75) * uOn * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v) * smoothstep(0.02, 0.2, v), 1.0);
${END}`;

const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

function floorMesh(frag: string, uniforms: Record<string, THREE.IUniform>, dark: number, p: Pal = VIOLET): FloorMesh {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: frag,
    uniforms: { ...palU(p), ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(SQUARE, mat) as FloorMesh;
  m.renderOrder = 2;
  return under(m, dark);
}

/** How the diamond at a hit opens: half-size of its square (m), seconds, how bright, how far in front of the hit (m). */
const DIAMOND = { r: 0.85, dur: 0.34, a: 1.5, push: 0.7 };
const UPRIGHT = new THREE.PlaneGeometry(2, 2);

/**
 * The diamond where a feather lands or something of hers pops: upright at `at`, facing the camera and drawn in front of
 * whoever stands there; `size` times the Quick Feather's, as bright as `a`, over `dur` s.
 */
export function standDiamond(kit: Kit, at: THREE.Vector3, o: { size?: number; a?: number; dur?: number; pal?: Pal } = {}): void {
  const mat = new THREE.ShaderMaterial({
    vertexShader: STAND_VERT,
    fragmentShader: DIAMOND_FRAG,
    uniforms: { ...palU(o.pal ?? VIOLET), uK: { value: 0.25 }, uA: { value: 0 }, uR: { value: 1.7 }, uPush: { value: DIAMOND.push } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(UPRIGHT, mat);
  m.renderOrder = 10;
  m.frustumCulled = false;
  m.position.copy(at);
  m.scale.setScalar(DIAMOND.r * (o.size ?? 1));
  const u = mat.uniforms;
  const a = o.a ?? DIAMOND.a;
  kit.fade(m, [mat], o.dur ?? DIAMOND.dur, (k) => {
    u.uK!.value = 0.25 + 1.2 * (1 - (1 - k) ** 2);
    u.uA!.value = a * (1 - k) ** 1.3;
  });
}

/** A thin ring on the floor, its look; `set` draws it at radius r (m) and alpha a. */
export interface FloorRing {
  mesh: FloorMesh;
  set(x: number, z: number, r: number, a: number): void;
}
/** Width of a floor ring (m), its dark pass. */
const RING = { w: 0.12, dark: 0.45 };
export function floorRing(p: Pal = VIOLET, w = RING.w): FloorRing {
  const m = floorMesh(RING_FRAG, { uK: { value: 0.5 }, uWid: { value: 0.1 }, uA: { value: 0 } }, RING.dark, p);
  const u = m.material.uniforms;
  return {
    mesh: m,
    set(x, z, r, a) {
      const half = r + w * 2;
      m.position.set(x, 0.05, z);
      m.scale.setScalar(half);
      u.uK!.value = r / half;
      u.uWid!.value = w / half;
      u.uA!.value = a;
    },
  };
}

/** A ring on the floor going from r0 to r1 (m) over `dur` s, `w` m wide, fading from `a`. */
export function ringWave(kit: Kit, x: number, z: number, r0: number, r1: number, dur: number, w: number, a: number, p: Pal = VIOLET): void {
  const ring = floorRing(p, w);
  kit.fade(ring.mesh, mats(ring.mesh), dur, (k) => ring.set(x, z, r0 + (r1 - r0) * (1 - (1 - k) ** 2), a * (1 - k)));
}

/** A skid of light `len` m long along `angle` from (x, z), drawn out over a quarter of `dur`, fading after 0.3 of it. */
export function skid(kit: Kit, x: number, z: number, angle: number, len: number, a: number, dur: number): void {
  const m = floorMesh(SKID_FRAG, { uK: { value: 0 }, uA: { value: 0 } }, 0.4);
  m.position.set(x, 0.045, z);
  m.rotation.y = angle;
  m.scale.setScalar(len);
  const u = m.material.uniforms;
  kit.fade(m, mats(m), dur, (k) => {
    u.uK!.value = Math.min(1, k / 0.27);
    u.uA!.value = a * (1 - Math.max(0, k - 0.3) / 0.7);
  });
}

/** The Hall's drawing on the floor (HALL_FRAG): set its place, its circle's radius, how far it is drawn and how bright. */
export interface HallFloor {
  mesh: FloorMesh;
  set(x: number, z: number, r: number, on: number, a: number): void;
}
/** Room the hall's square leaves round its circle (m): the diamonds on it. */
const HALL_PAD = 0.9;
export function hallFloor(): HallFloor {
  const m = floorMesh(HALL_FRAG, { uR: { value: 5 }, uS: { value: 6 }, uA: { value: 0 }, uOn: { value: 0 } }, 0.4);
  const u = m.material.uniforms;
  return {
    mesh: m,
    set(x, z, r, on, a) {
      m.position.set(x, 0.045, z);
      m.scale.setScalar(r + HALL_PAD);
      u.uR!.value = r;
      u.uS!.value = r + HALL_PAD;
      u.uOn!.value = on;
      u.uA!.value = a;
    },
  };
}

/** Disposes a floor mesh made for one effect (and its dark pass) that was not handed to kit.fade. */
export function dropFloor(kit: Kit, m: FloorMesh): void {
  kit.group.remove(m);
  for (const mat of mats(m)) mat.dispose();
}

// ---------- hearts (Lure's charm) ----------

/** A heart's outline in a 128² square. */
function heartPath(g: CanvasRenderingContext2D, s: number): void {
  const k = s / 128;
  g.beginPath();
  g.moveTo(64 * k, 112 * k);
  g.bezierCurveTo(20 * k, 84 * k, 6 * k, 56 * k, 18 * k, 34 * k);
  g.bezierCurveTo(30 * k, 12 * k, 58 * k, 14 * k, 64 * k, 38 * k);
  g.bezierCurveTo(70 * k, 14 * k, 98 * k, 12 * k, 110 * k, 34 * k);
  g.bezierCurveTo(122 * k, 56 * k, 108 * k, 84 * k, 64 * k, 112 * k);
  g.closePath();
}

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  draw(cv.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let heartTex: { body: THREE.Texture; glow: THREE.Texture } | null = null;
/** The heart (pinks with a white highlight, no outline: effects are light) and a soft white copy for its glow. */
function heartTextures(): { body: THREE.Texture; glow: THREE.Texture } {
  if (heartTex) return heartTex;
  const body = canvasTexture(128, (g, s) => {
    g.save();
    g.translate(s * 0.1, s * 0.1);
    g.scale(0.8, 0.8);
    heartPath(g, s);
    const r = g.createRadialGradient(s * 0.38, s * 0.36, 2, s * 0.5, s * 0.55, s * 0.62);
    r.addColorStop(0, "#fff4fd");
    r.addColorStop(0.25, "#ffa8f2");
    r.addColorStop(0.6, "#f76cff");
    r.addColorStop(1, "#b43bd6");
    g.fillStyle = r;
    g.fill();
    g.globalAlpha = 0.85;
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.ellipse(s * 0.33, s * 0.32, s * 0.09, s * 0.05, -0.6, 0, TAU);
    g.fill();
    g.restore();
  });
  const glow = canvasTexture(128, (g, s) => {
    g.filter = "blur(9px)";
    g.save();
    g.translate(s * 0.15, s * 0.17);
    g.scale(0.7, 0.7);
    heartPath(g, s);
    g.fillStyle = "#ffffff";
    g.fill();
    g.restore();
  });
  return (heartTex = { body: shareTexture(body), glow: shareTexture(glow) });
}

/** A camera-facing quad at its instance's position, as wide as its x column, turned by instanceColor.g. */
const BILL_VERT = /* glsl */ `
varying vec2 vUv; varying float vA;
void main() {
  vUv = uv; vA = instanceColor.r;
  mat4 M = modelMatrix * instanceMatrix; float s = length(M[0].xyz); float r = instanceColor.g;
  vec4 mv = viewMatrix * vec4(M[3].xyz, 1.0);
  vec2 q = (uv - 0.5) * s; mv.xy += vec2(q.x * cos(r) - q.y * sin(r), q.x * sin(r) + q.y * cos(r));
  gl_Position = projectionMatrix * mv;
}`;
const HEART_FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv; varying float vA;
void main() {
  vec4 t = texture2D(uMap, vUv);
  if (t.a * vA < 0.01) discard;
  gl_FragColor = vec4(t.rgb, t.a * vA);
  #include <colorspace_fragment>
}`;
const HEART_GLOW_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform vec3 uTint;
varying vec2 vUv; varying float vA;
void main() {
  float a = texture2D(uMap, vUv).a * vA * 0.8;
  gl_FragColor = vec4(uTint * a, 1.0);
  #include <colorspace_fragment>
}`;

/** Every heart this frame, a body over its glow: begin(), put(…) for each, end(). Two draw calls whatever their number. */
export class HeartSet {
  private readonly body: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly glow: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private n = 0;

  constructor(
    kit: Kit,
    private readonly max: number,
  ) {
    const t = heartTextures();
    const make = (frag: string, map: THREE.Texture, additive: boolean, order: number): THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial> => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: BILL_VERT,
        fragmentShader: frag,
        uniforms: { uMap: { value: map }, uTint: { value: LURE.main.clone() } },
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const m = new THREE.InstancedMesh(quad, mat, max);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      m.frustumCulled = false;
      m.count = 0;
      m.renderOrder = order;
      kit.group.add(m);
      return m;
    };
    this.glow = make(HEART_GLOW_FRAG, t.glow, true, 10);
    this.body = make(HEART_FRAG, t.body, false, 12);
  }

  begin(): void {
    this.n = 0;
  }

  /** A heart at p, `size` m across, at alpha a, turned by `rot` radians. */
  put(p: THREE.Vector3, size: number, a: number, rot: number): void {
    if (this.n >= this.max || a < 0.005 || size < 0.005) return;
    _m.compose(p, _q.identity(), _s.setScalar(size));
    this.body.setMatrixAt(this.n, _m);
    this.body.instanceColor!.setXYZ(this.n, a, rot, 0);
    _m.compose(p, _q, _s.setScalar(size * 2.1));
    this.glow.setMatrixAt(this.n, _m);
    this.glow.instanceColor!.setXYZ(this.n, a, rot, 0);
    this.n++;
  }

  end(): void {
    for (const m of [this.body, this.glow]) {
      m.count = this.n;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
  }
}
