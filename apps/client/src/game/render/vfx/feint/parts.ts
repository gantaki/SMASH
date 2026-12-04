// Feint's parts (docs/VFX_GUIDE.md §9; the approved preview tools/vfx-preview/kits/feint.js, take «Хромовый росчерк»):
// her palette, the feather (a drawing, assets/vfx/feint_fx/feather.webp) and the parts drawn as light round it, every
// one of the same kind drawn as one instanced quad (docs/PERFORMANCE.md §2): feathers, their halos, diamond sparks.
// A white-hot streak and a violet ribbon behind each feather in flight; the star of a glint; a diamond and a thin ring
// on the floor, with a dark pass under them so they keep their violet on the pale floor.
// Light, not ink: additive glow, no bands, nothing that flickers.

import * as THREE from "three";
import { loadImage } from "../imageLoads.ts";
import { TAU, rand, type RGB } from "../../gfx.ts";
import { NOISE, type Kit } from "../kit.ts";
import { mats, under, type FloorMesh } from "../earth.ts";

// ---------- the palette ----------

/**
 * Her light, as approved in the preview: a white with violet in it, violet, a deep blue-violet where light dies, the
 * ink of her dark passes, and the magenta of her pin for the second glint of a hit. (Her content colours, white and
 * ink, are placeholders that would read as nothing on the floor.)
 */
const HOT = new THREE.Color("#f6f2ff");
const MAIN = new THREE.Color("#9a7cff");
const DEEP = new THREE.Color("#4630c4");
const DARK = new THREE.Color("#120f24");
export const MAGENTA = new THREE.Color("#f76cff");

const toRgb = (c: THREE.Color): RGB => [c.r, c.g, c.b];
/** Particle colours: hot, main, deep. */
export const P_HOT = toRgb(HOT);
export const P_MAIN = toRgb(MAIN);
export const P_DEEP = toRgb(DEEP);
export const MAIN_HEX = MAIN;

/** The palette as uniforms for palCol (a material owns its uniforms; the colours are never changed). */
const palU = (): Record<string, THREE.IUniform> => ({
  uCore: { value: HOT.clone().lerp(new THREE.Color(1, 1, 1), 0.35) },
  uYel: { value: HOT.clone().lerp(MAIN, 0.45) },
  uMid: { value: MAIN.clone() },
  uEdge: { value: DEEP.clone() },
  uDark: { value: DARK.clone() },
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
 * face the camera. instanceColor: r alpha, g a tint (a feather's sheen, a spark's heat).
 */
const AX_VERT = /* glsl */ `
varying vec2 vUv; varying float vA; varying float vT;
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec3 ax = M[2].xyz; float L = length(ax); vec3 d = ax / max(L, 1e-5);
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
  float v = (smoothstep(1.0, 0.75, d) * 0.6 + exp(-d * d * 9.0) * 1.1) * vA;
  gl_FragColor = vec4(palCol(v * 1.3 + vT * 0.5) * v * uGain, 1.0);
${END}`;

// ---------- the feather's drawing ----------

/** Feint's feather (gpt-image, 512 × 128, the quill's root at the left, the white tip at the right). */
const FEATHER_URL = "/vfx/feint_fx/feather.webp";
let featherTex: THREE.Texture | null = null;
/** Loaded once, when the warm-up first builds the module; the warm-up waits for it and uploads it (imageLoads.ts). */
export function featherTexture(): THREE.Texture {
  if (featherTex) return featherTex;
  const t = loadImage(FEATHER_URL);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return (featherTex = t);
}

// ---------- instanced quads ----------

const ZZ = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const quad = new THREE.PlaneGeometry(1, 1);

export type AxKind = "feather" | "glow" | "diamond";

/** Every quad of one kind this frame: begin(), put(…) for each, end(). One draw call whatever their number. */
export class AxSet {
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly tint: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(
    kit: Kit,
    kind: AxKind,
    private readonly max: number,
  ) {
    const frag = kind === "feather" ? FEATHER_FRAG : kind === "glow" ? GLOW_FRAG : DIA_FRAG;
    const mat = new THREE.ShaderMaterial({
      vertexShader: AX_VERT,
      fragmentShader: frag,
      uniforms: { ...palU(), uMap: { value: kind === "feather" ? featherTexture() : null }, uBright: { value: 1.3 }, uGain: { value: kind === "glow" ? 1.7 : 2.0 } },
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
    this.mesh.renderOrder = kind === "feather" ? 5 : kind === "glow" ? 3 : 6;
    kit.group.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  /** A quad centred at c along dir, len long and w wide, at alpha a, tinted t. */
  put(c: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, a = 1, t = 0): void {
    if (this.n >= this.max || len < 0.005 || a < 0.005) return;
    if (_d.copy(dir).lengthSq() < 1e-8) _d.copy(ZZ);
    _q.setFromUnitVectors(ZZ, _d.normalize());
    _m.compose(c, _q, _s.set(w, 1, len));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, 0);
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

function strip(frag: string, geo: THREE.PlaneGeometry, width: number, taper: number, gain: number, extra: Record<string, THREE.IUniform>): Strip {
  const mat = new THREE.ShaderMaterial({
    vertexShader: STRIP_VERT,
    fragmentShader: frag,
    uniforms: {
      ...palU(),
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

  constructor(private readonly kit: Kit) {}

  take(): Streak {
    const s = this.free.pop() ?? {
      core: strip(CORE_FRAG, coreGeo, CORE.w, CORE.taper, CORE.gain, { uHot: { value: CORE.hot } }),
      halo: strip(HALO_FRAG, haloGeo, HALO.w, HALO.taper, HALO.gain, { uDist: { value: 0 }, uSeed: { value: rand(0, 40) }, uTime: { value: 0 }, uHeadSoft: { value: HALO.headSoft } }),
    };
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
  starTex = new THREE.CanvasTexture(cv);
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
/** A diamond opening along the shot (local +z) on a square uR m to its edge: its outline at uK m, a soft fill inside. */
const DIAMOND_FRAG = /* glsl */ `
uniform float uK, uA, uR;
${HEAD}
varying vec3 vL;
void main() {
  vec2 p = vL.xz * uR; float d = abs(p.x) / 0.62 + abs(p.y);
  float v = (exp(-pow((d - uK) * 7.0, 2.0)) * 1.1 + smoothstep(uK, uK * 0.2, d) * 0.3) * uA;
${OUT}`;
/** A thin ring on the unit disc at radius uK, uWid wide: the slow drawing in at the feet. */
const RING_FRAG = /* glsl */ `
uniform float uK, uWid, uA;
${HEAD}
varying vec3 vL;
void main() {
  float d = (length(vL.xz) - uK) / uWid;
  float v = exp(-d * d) * uA;
${OUT}`;

const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

function floorMesh(frag: string, uniforms: Record<string, THREE.IUniform>, dark: number): FloorMesh {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: frag,
    uniforms: { ...palU(), ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(SQUARE, mat) as FloorMesh;
  m.renderOrder = 2;
  return under(m, dark);
}

/** How the floor's diamond opens: half-size of its square (m), seconds, dark pass, how bright. */
const DIAMOND = { r: 1.7, dur: 0.34, dark: 0.5, a: 1.5 };

/** The diamond where a feather lands, opening along `angle` (radians, 0 = +z). */
export function floorDiamond(kit: Kit, x: number, z: number, angle: number): void {
  const m = floorMesh(DIAMOND_FRAG, { uK: { value: 0.25 }, uA: { value: 0 }, uR: { value: DIAMOND.r } }, DIAMOND.dark);
  m.position.set(x, 0.05, z);
  m.rotation.y = angle;
  m.scale.setScalar(DIAMOND.r);
  const u = m.material.uniforms;
  kit.fade(m, mats(m), DIAMOND.dur, (k) => {
    u.uK!.value = 0.25 + 1.2 * (1 - (1 - k) ** 2);
    u.uA!.value = DIAMOND.a * (1 - k) ** 1.3;
  });
}

/** A thin ring on the floor, its look; `set` draws it at radius r (m) and alpha a. */
export interface FloorRing {
  mesh: FloorMesh;
  set(x: number, z: number, r: number, a: number): void;
}
/** Width of the slow's ring (m), its dark pass. */
const RING = { w: 0.12, dark: 0.45 };
export function floorRing(): FloorRing {
  const m = floorMesh(RING_FRAG, { uK: { value: 0.5 }, uWid: { value: 0.1 }, uA: { value: 0 } }, RING.dark);
  const u = m.material.uniforms;
  return {
    mesh: m,
    set(x, z, r, a) {
      const half = r + RING.w * 2;
      m.position.set(x, 0.05, z);
      m.scale.setScalar(half);
      u.uK!.value = r / half;
      u.uWid!.value = RING.w / half;
      u.uA!.value = a;
    },
  };
}
