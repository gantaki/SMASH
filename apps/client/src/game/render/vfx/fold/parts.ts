// Senba's parts (docs/VFX_GUIDE.md §9; the approved preview tools/vfx-preview/kits/fold.js, take «Дротик»): her
// palette, her paper (two materials, peach outside and cream inside, lit by the arena as an object: no ink hull), the
// dart's three planes, the scraps of paper, the shaders of her light (a crease, a glow, the dark partners on the floor)
// and the instanced quads every light of one kind is drawn with in one call (docs/PERFORMANCE.md §2). Everything is
// made once, when the module is built (and warmed before the fight): nothing is made, compiled or uploaded on a cast.

import * as THREE from "three";
import { share } from "../../gfx.ts";
import { NOISE, type Kit } from "../kit.ts";

// ---------- the palette ----------

/** A palette of her light: white-hot, the step to the main colour, main, deep (where light dies), the ink of a dark pass. */
export interface Pal {
  core: THREE.Color;
  yel: THREE.Color;
  mid: THREE.Color;
  edge: THREE.Color;
  dark: THREE.Color;
}
const WHITE = new THREE.Color(1, 1, 1);
const pal = (hot: string, main: string, deep: string, dark: string): Pal => ({
  core: new THREE.Color(hot).lerp(WHITE, 0.35),
  yel: new THREE.Color(hot).lerp(new THREE.Color(main), 0.45),
  mid: new THREE.Color(main),
  edge: new THREE.Color(deep),
  dark: new THREE.Color(dark),
});
/** Her light (content: fold.ts, ART_STYLE.md §3): the sheet's cream, the paper's peach, the crease's terracotta, the dark ground. */
export const OWN = pal("#fff4ec", "#ffb6a3", "#c9655a", "#5a2a22");
/** The Paper Frog's green (content: fold.ts, the frog status's #3fae5a), for its light. */
export const GREEN = pal("#f1fbe9", "#7fd38a", "#3fae5a", "#10301a");
/** Her paper's two sides: the outside (front faces) and the inside (back faces). */
export const PAPER = { front: "#f7a58f", back: "#fff0e2" };

/** The height shots fly at (Fx draws projectiles there) and the height of a body's chest. */
export const SHOT_Y = 1.15;

// ---------- GLSL ----------

const PALU = /* glsl */ `uniform vec3 uCore, uYel, uMid, uEdge, uDark;`;
const PALCOL = /* glsl */ `
vec3 palCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;
const HEAD = `${PALU}\n${NOISE}\n${PALCOL}`;
const END = /* glsl */ `
  #include <colorspace_fragment>
}`;
const VARY = /* glsl */ `varying vec2 vUv; varying float vA; varying float vT; varying float vS;`;

/** A quad along its instance's z axis (as long as the z column, as wide as the x column), turned about it to face the camera. */
const AX_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec3 ax = M[2].xyz; float L = length(ax); vec3 d = ax / max(L, 1e-5);
  float W = length(M[0].xyz); vec3 side = normalize(cross(d, normalize(cameraPosition - c)));
  vec3 p = c + d * (uv.y - 0.5) * L + side * (uv.x - 0.5) * W;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
/** The same quad lying in the plane of its axis and the horizontal: a crease or a shadow on the floor. */
const FLAT_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec3 ax = M[2].xyz; float L = length(ax); vec3 d = ax / max(L, 1e-5);
  float W = length(M[0].xyz); vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), d));
  vec3 p = c + d * (uv.y - 0.5) * L + side * (uv.x - 0.5) * W;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
/** A quad facing the camera (x and y columns its size), turned on the screen by instanceColor.b. instanceColor: r alpha, g heat, b the turn. */
const BB_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec2 S = vec2(length(M[0].xyz), length(M[1].xyz));
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 q = (uv - 0.5) * S; float cs = cos(vS), sn = sin(vS); q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(c + R * q.x + U * q.y, 1.0);
}`;
/** A soft round glow with a hot heart (vT: how hot). */
const GLOW_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r2 = dot(q, q);
  float v = (exp(-r2 * 4.5) * 0.6 + exp(-r2 * 26.0) * (0.45 + vT)) * smoothstep(1.0, 0.75, sqrt(r2)) * vA;
  gl_FragColor = vec4(palCol(v * 1.2 + vT * 0.35) * v * uGain, 1.0);
${END}`;
/** A crease of light along the quad's length: a hot hairline in a narrow glow, pointed at both ends (a fold, not a beam). */
const CREASE_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
void main() {
  float x = (vUv.x - 0.5) * 2.0; float y = (vUv.y - 0.5) * 2.0;
  float ends = smoothstep(1.0, 0.55, abs(y)); float w = mix(1.0, 0.35, abs(y));
  float core = exp(-pow(x / (0.1 * w), 2.0)), halo = exp(-pow(x / (0.42 * w), 2.0)) * 0.38;
  float v = (core * (0.75 + vT) + halo) * ends * vA;
  gl_FragColor = vec4(palCol(v * 1.3 + vT * 0.4) * v * uGain, 1.0);
${END}`;
/** The dark partner of a crease on the floor (normal blend), so its light does not burn to white on the pale floor. */
const CREASE_UNDER_FRAG = /* glsl */ `
${PALU}
${VARY}
void main() {
  float x = (vUv.x - 0.5) * 2.0; float y = (vUv.y - 0.5) * 2.0;
  float a = exp(-x * x * 3.0) * smoothstep(1.0, 0.5, abs(y)) * vA;
  gl_FragColor = vec4(uDark, a * 0.45);
${END}`;
/** A soft dark spot on the floor (normal blend): the shadow of a paper thing in the air, so its height reads. */
const SHADOW_FRAG = /* glsl */ `
${PALU}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; q.y *= 0.55;
  float a = exp(-dot(q, q) * 3.2) * smoothstep(1.0, 0.6, length(q)) * vA;
  gl_FragColor = vec4(uDark * 0.6, a * 0.5);
${END}`;

/** A soft disc lying on the floor, additive: her light pooled under something (a frog, a hoop). */
const REGION_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r = length(q);
  float v = (exp(-r * r * 1.6) * 0.7 + smoothstep(0.75, 0.98, r) * smoothstep(1.0, 0.98, r) * 0.5) * smoothstep(1.0, 0.97, r) * vA * uGain;
  gl_FragColor = vec4(mix(uEdge, uMid, v) * v, 1.0);
${END}`;
export type QuadKind = "glow" | "crease" | "seam" | "floorCrease" | "floorUnder" | "shadow" | "region";
const QUAD: Record<QuadKind, { vert: string; frag: string; normal?: boolean }> = {
  glow: { vert: BB_VERT, frag: GLOW_FRAG },
  crease: { vert: BB_VERT, frag: CREASE_FRAG },
  seam: { vert: AX_VERT, frag: CREASE_FRAG },
  floorCrease: { vert: FLAT_VERT, frag: CREASE_FRAG },
  floorUnder: { vert: FLAT_VERT, frag: CREASE_UNDER_FRAG, normal: true },
  shadow: { vert: FLAT_VERT, frag: SHADOW_FRAG, normal: true },
  region: { vert: FLAT_VERT, frag: REGION_FRAG },
};

const ZZ = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q0 = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const quad = share(new THREE.PlaneGeometry(1, 1));
const palU = (p: Pal): Record<string, THREE.IUniform> => ({
  uCore: { value: p.core.clone() },
  uYel: { value: p.yel.clone() },
  uMid: { value: p.mid.clone() },
  uEdge: { value: p.edge.clone() },
  uDark: { value: p.dark.clone() },
});

/**
 * Every quad of one kind this frame: begin(), bb(…) or ax(…) for each, end(). One draw call whatever their number,
 * none when there is nothing to draw, and only what was written is uploaded.
 */
export class Quads {
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly tint: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(
    kit: Kit,
    kind: QuadKind,
    private readonly max: number,
    o: { gain?: number; order?: number; pal?: Pal; depthTest?: boolean } = {},
  ) {
    const q = QUAD[kind];
    const mat = new THREE.ShaderMaterial({
      vertexShader: q.vert,
      fragmentShader: q.frag,
      uniforms: { ...palU(o.pal ?? OWN), uGain: { value: o.gain ?? 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: o.depthTest ?? true,
      blending: q.normal ? THREE.NormalBlending : THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(quad, mat, max);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor = this.tint;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.renderOrder = o.order ?? 3;
    kit.group.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  /** Facing the camera: centre, width and height (m), alpha, heat, turn on the screen (rad). */
  bb(c: THREE.Vector3, sx: number, sy: number, a = 1, t = 0, rot = 0): void {
    if (this.n >= this.max || sx < 0.003 || a < 0.004) return;
    _m.compose(c, _q0, _s.set(sx, sy, 1));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, rot);
    this.n++;
  }

  /** Along an axis: centre, direction, length, width (m), alpha, heat. */
  ax(c: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, a = 1, t = 0): void {
    if (this.n >= this.max || len < 0.005 || w < 0.003 || a < 0.004) return;
    if (_d.copy(dir).lengthSq() < 1e-8) _d.copy(ZZ);
    _q.setFromUnitVectors(ZZ, _d.normalize());
    _m.compose(c, _q, _s.set(w, 1, len));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, 0);
    this.n++;
  }

  end(): void {
    const n = this.n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    const m = this.mesh.instanceMatrix;
    m.clearUpdateRanges();
    m.addUpdateRange(0, n * 16);
    m.needsUpdate = true;
    this.tint.clearUpdateRanges();
    this.tint.addUpdateRange(0, n * 3);
    this.tint.needsUpdate = true;
  }
}

// ---------- the crease the dart draws in the air ----------

/** A camera-facing strip from uHead back along uDir for uLen m, uW wide. */
const STRIP_VERT = /* glsl */ `
uniform vec3 uHead, uDir; uniform float uLen, uW;
varying vec2 vUv;
void main() {
  vUv = uv; float u = 1.0 - uv.y; vec3 c = uHead - uDir * u * uLen;
  vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * uW, 1.0);
}`;
/** A hairline, hot at the dart and cooling to her terracotta behind it. */
const THREAD_FRAG = /* glsl */ `uniform float uGain, uFade;
${HEAD}
varying vec2 vUv;
void main() {
  float u = 1.0 - vUv.y; float x = (vUv.x - 0.5) * 2.0;
  float core = exp(-x * x * 90.0), halo = exp(-x * x * 7.0) * 0.22;
  float v = (core * 1.25 + halo) * pow(1.0 - u, 1.6) * smoothstep(0.0, 0.05, u);
  gl_FragColor = vec4(palCol(v * 1.25 + 0.1 * (1.0 - u)) * v * uGain * uFade, 1.0);
${END}`;

export type Strip = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
const stripGeo = share(new THREE.PlaneGeometry(1, 1, 1, 24));
/** The thread's width (m) and gain, from the preview. */
const THREAD = { w: 0.16, gain: 1.15 };

function thread(): Strip {
  const mat = new THREE.ShaderMaterial({
    vertexShader: STRIP_VERT,
    fragmentShader: THREAD_FRAG,
    uniforms: {
      ...palU(OWN),
      uHead: { value: new THREE.Vector3() },
      uDir: { value: new THREE.Vector3(0, 0, 1) },
      uLen: { value: 0.01 },
      uW: { value: THREAD.w },
      uGain: { value: THREAD.gain },
      uFade: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(stripGeo, mat);
  // Its vertices are placed in the shader: the geometry's own bounds mean nothing.
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

/** A pool of threads: one taken for each run of a shot (two when it passes a gate), given back when drawn in. */
export class Threads {
  private readonly free: Strip[] = [];

  constructor(private readonly kit: Kit) {}

  take(): Strip {
    const t = this.free.pop() ?? thread();
    this.kit.group.add(t);
    return t;
  }

  give(t: Strip): void {
    this.kit.group.remove(t);
    this.free.push(t);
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

// ---------- paper ----------

/** Her paper: lit by the arena as an object, flat-shaded so every fold shows as a plane; peach outside, cream inside. */
export function paperMaterials(): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
  return [
    new THREE.MeshStandardMaterial({ color: PAPER.front, roughness: 0.92, flatShading: true, side: THREE.FrontSide }),
    new THREE.MeshStandardMaterial({ color: PAPER.back, roughness: 0.95, flatShading: true, side: THREE.BackSide }),
  ];
}

/**
 * Large sheets of her paper (a wave, a fan, a page): in the shade of the arena's sun a big plane of plain peach reads as
 * cardboard, so it carries a little light of its own, as thin paper with the light behind it does.
 */
export function sheetMaterials(): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
  return [
    new THREE.MeshStandardMaterial({ color: PAPER.front, emissive: PAPER.front, emissiveIntensity: 0.38, roughness: 0.92, flatShading: true, side: THREE.FrontSide }),
    new THREE.MeshStandardMaterial({ color: PAPER.back, emissive: PAPER.back, emissiveIntensity: 0.3, roughness: 0.95, flatShading: true, side: THREE.BackSide }),
  ];
}
/** The frog's green paper, cream inside (wound so the green is what faces out of the frog's model). */
export function greenMaterials(outside: "front" | "back" = "front"): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
  const green = new THREE.MeshStandardMaterial({ color: "#5cbf68", emissive: "#5cbf68", emissiveIntensity: 0.3, roughness: 0.9, flatShading: true });
  const cream = new THREE.MeshStandardMaterial({ color: "#f1f6e4", emissive: "#f1f6e4", emissiveIntensity: 0.25, roughness: 0.95, flatShading: true });
  green.side = outside === "front" ? THREE.FrontSide : THREE.BackSide;
  cream.side = outside === "front" ? THREE.BackSide : THREE.FrontSide;
  return [green, cream];
}

/** The dart's length in the data's look (content: visual.length 0.7 m), and how much larger it is drawn to read as paper. */
export const DART = { len: 0.7, scale: 1.3 };
/** Fixed offsets for crumpling, one per corner of the dart's three planes. */
const JIT = Array.from({ length: 9 }, () => new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1));
const _v = Array.from({ length: 5 }, () => new THREE.Vector3());

export interface DartFold {
  /** 0 a flat sheet, 1 folded. */
  f?: number;
  /** The wings folded down against the keel (going into a gate). */
  shut?: number;
  /** Crumpled against what it struck. */
  squash?: number;
}

/** Sets the dart's three planes (two wings and the keel), nose along +z. */
export function setDart(geo: THREE.BufferGeometry, { f = 1, shut = 0, squash = 0 }: DartFold = {}): void {
  const L = DART.len / 2;
  const span = 0.26 + 0.1 * (1 - f);
  const dih = 0.07 * f;
  const keel = 0.12 * f;
  const [N, S, WL, WR, KB] = _v as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  N.set(0, 0, L);
  S.set(0, 0, -L);
  const wz = -L * (f > 0.5 ? 1 : 0.2 + 1.6 * f);
  WL.set(-span * (1 - 0.88 * shut), dih - 0.12 * shut, wz);
  WR.set(span * (1 - 0.88 * shut), dih - 0.12 * shut, wz);
  KB.set(0, -keel, -L * 0.88);
  const tri = [N, S, WL, N, WR, S, N, KB, S];
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < 9; i++) {
    const v = tri[i]!;
    const j = JIT[i]!;
    // Crumpled toward the nose: the nose stays where it struck, the tail comes forward.
    const z = v.z * (1 - 0.62 * squash) + L * 0.62 * squash;
    p.setXYZ(i, v.x * (1 - 0.35 * squash) + j.x * 0.07 * squash, v.y + j.y * 0.07 * squash, z + j.z * 0.05 * squash);
  }
  p.needsUpdate = true;
  geo.computeVertexNormals();
}

/** One dart: its own geometry (its corners move), the two shared materials. */
export interface DartMesh {
  group: THREE.Group;
  geo: THREE.BufferGeometry;
}
export function dartMesh(mats: readonly THREE.Material[]): DartMesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(27), 3));
  setDart(geo);
  const group = new THREE.Group();
  for (const m of mats) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, geo };
}

/** A dart folded, its corners fixed: for the many drawn as one (the darts running round a hoop). */
export const dartGeo = share(
  (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(27), 3));
    setDart(g);
    return g;
  })(),
);

const SWIRL_VERT = /* glsl */ `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Inside a hoop: a slow swirl of her colours, deep in the middle, lit at the rim; uFlash whitens it when something passes. */
const SWIRL_FRAG = /* glsl */ `uniform float uA, uFlash, uTime;
${PALU}
varying vec2 vUv;
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r = length(q); float a = atan(q.y, q.x);
  float sw = 0.5 + 0.5 * sin(a * 3.0 - r * 7.0 + uTime * 2.4);
  vec3 c = mix(uDark * 0.5, uEdge, smoothstep(0.1, 0.95, r) * 0.7 + sw * 0.3 * r);
  c = mix(c, uMid, smoothstep(0.8, 0.98, r) * 0.8);
  c = mix(c, uCore, uFlash * (1.0 - r * 0.6) * 0.7);
  float al = smoothstep(1.0, 0.94, r) * uA * (0.72 + 0.18 * sw);
  gl_FragColor = vec4(c, al);
${END}`;
/** The swirl inside one hoop: drawn on a unit circle facing +z, its own uniforms (uA, uFlash, uTime). */
export function swirlMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SWIRL_VERT,
    fragmentShader: SWIRL_FRAG,
    uniforms: { ...palU(OWN), uA: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** A scrap of paper: a small triangle, lying in its own xz plane. */
export const scrapGeo = share(
  (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.5, 0, -0.42, 0.5, 0, -0.42, 0.08, 0, 0.58]), 3));
    g.computeVertexNormals();
    return g;
  })(),
);
