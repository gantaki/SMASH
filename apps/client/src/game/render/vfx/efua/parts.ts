// What Efua's effects are drawn with (docs/VFX_GUIDE.md §9; the approved preview tools/vfx-preview/kits/efua.js,
// «Духи»): smoke, floors of mist, a wall of spirit fire round an area, the ring that closes on whatever is charging.
// Each part is one draw however many of it there are: its instances are written afresh every frame and only what was
// written is uploaded. The masks are faces.ts.

import * as THREE from "three";
import { share } from "../../gfx.ts";
import { NOISE, type Kit } from "../kit.ts";

export const clamp01 = (k: number): number => (k < 0 ? 0 : k > 1 ? 1 : k);
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (k: number): number => k * k * (3 - 2 * k);
/** 0 at `a`, 1 at `b`, eased at both ends. */
export const ss = (a: number, b: number, x: number): number => smooth(clamp01((x - a) / (b - a)));
export const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
export const easeOut3 = (k: number): number => 1 - (1 - clamp01(k)) ** 3;
export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Toward the game's camera (it never turns in a fight): what smoke is turned to, and what is in front of what. */
export const TO_CAMERA = V(0, 26, 12.5).normalize();
/** Where the camera was the last time any of her effects was drawn. */
export const EYE = V(0, 26, 12.5);

/** Turquoise is hers and a blow; sunflower (`gold` 1) a friend, a gain. White only at the very middle of a light. */
export const HEAD = /* glsl */ `
uniform float uTime;
uniform vec3 uTeal, uSun, uInk, uIvory, uHot, uDeep, uUmber, uRed;
${NOISE}
float sat(float x) { return clamp(x, 0.0, 1.0); }
float ss(float a, float b, float x) { return smoothstep(a, b, x); }
// Opacity covers the floor; gain over it is pure light (layer.ts).
void paint(vec3 c, float op, float gain, float a) {
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= (sat(op) + gain) * a;
  gl_FragColor.a = sat(op) * a;
}
`;

export function material(vert: string, frag: string, depthWrite = false): THREE.ShaderMaterial {
  const c = (hex: string): THREE.IUniform => ({ value: new THREE.Color(hex) });
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: HEAD + frag,
    uniforms: { uTime: { value: 0 }, uTeal: c("#14b8bd"), uSun: c("#f7bd1e"), uInk: c("#14121c"), uIvory: c("#f6efe0"), uHot: c("#effffc"), uDeep: c("#0b6f78"), uUmber: c("#8a5a08"), uRed: c("#ff3524") },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite,
    side: THREE.DoubleSide,
  });
}

/** Three vec4 an instance: iA, iB, iC. */
const STRIDE = 12;
export const INSTANCE = "attribute vec4 iA, iB, iC;";

/** Instances of one geometry (or of several drawn from the same list), written every frame. */
export class Batch {
  private readonly data: THREE.InstancedInterleavedBuffer;
  private readonly meshes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>[] = [];
  private n = 0;

  constructor(private readonly kit: Kit, private readonly max: number) {
    this.data = new THREE.InstancedInterleavedBuffer(new Float32Array(max * STRIDE), STRIDE);
    this.data.setUsage(THREE.DynamicDrawUsage);
  }

  /** Draws `base` once for every instance of this list. */
  draw(base: THREE.BufferGeometry, mat: THREE.ShaderMaterial, order: number): this {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const [name, a] of Object.entries(base.attributes)) g.setAttribute(name, a);
    ["iA", "iB", "iC"].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.data, 4, i * 4)));
    g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    m.visible = false;
    m.renderOrder = order;
    m.onBeforeRender = (_r, _s, camera) => void EYE.setFromMatrixPosition(camera.matrixWorld);
    this.meshes.push(m);
    this.kit.group.add(m);
    return this;
  }

  get count(): number {
    return this.n;
  }

  add(a0: number, a1: number, a2: number, a3: number, b0 = 0, b1 = 0, b2 = 0, b3 = 0, c0 = 0, c1 = 0, c2 = 0, c3 = 0): void {
    if (this.n >= this.max) return;
    const d = this.data.array as Float32Array;
    const o = this.n++ * STRIDE;
    d[o] = a0; d[o + 1] = a1; d[o + 2] = a2; d[o + 3] = a3;
    d[o + 4] = b0; d[o + 5] = b1; d[o + 6] = b2; d[o + 7] = b3;
    d[o + 8] = c0; d[o + 9] = c1; d[o + 10] = c2; d[o + 11] = c3;
  }

  /** Shows what was written since the last flush, and starts the next list. */
  flush(time: number): void {
    const n = this.n;
    this.n = 0;
    for (const m of this.meshes) {
      m.visible = n > 0;
      m.geometry.instanceCount = n;
      m.material.uniforms.uTime!.value = time;
    }
    if (!n) return;
    this.data.clearUpdateRanges();
    this.data.addUpdateRange(0, n * STRIDE);
    this.data.needsUpdate = true;
  }
}

// ---------- floors of mist ----------

/** What a patch of floor is: mist under a host, an area about to go off, a front running out, how near an enemy may come to the Spirit, how far
 * something will reach (told quietly: a thin edge, a breath of light inside it). */
export const FLOOR = { mist: 0, warn: 1, front: 2, sight: 3, hush: 4 } as const;
const FLOOR_VERT = /* glsl */ `
${INSTANCE}
varying vec2 vL; varying vec4 vI; varying vec2 vG;
void main() {
  vL = uv * 3.0 - 1.5; vI = iB; vG = vec2(iA.w, iC.x);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(iA.x + vL.x * iA.w, iA.y, iA.z + vL.y * iA.w, 1.0);
}`;
const FLOOR_FRAG = /* glsl */ `
varying vec2 vL; varying vec4 vI; varying vec2 vG;
void main() {
  float k = vI.x, al = vI.y, seed = vI.z, R = vG.x, r = length(vL), a = atan(vL.y, vL.x);
  if (r > 1.45) discard;
  vec3 teal = mix(uTeal, uSun, vG.y), deep = mix(uDeep, uUmber, vG.y);
  if (vI.w > 3.5) {
    float line = exp(-pow((r - 0.99) * R * 10.0, 2.0)), breath = r < 1.0 ? exp((r - 1.0) * R * 0.75) : 0.0;
    paint(mix(teal, uHot, 0.2 * line), line * 0.62 + breath * 0.16, line * 0.1, al);
    return;
  }
  if (vI.w > 2.5) {
    float dash = ss(-0.15, 0.2, sin(a * 12.0 + uTime * 0.9)), w = exp(-pow((r - 0.985) * R * 11.0, 2.0)) * dash;
    paint(mix(teal, uHot, 0.25), w * 0.7, w * 0.25, al);
    return;
  }
  if (vI.w > 1.5) {
    vec2 d = vL / max(r, 0.001);
    float n = fbm(vec3(d * 3.2, uTime * 1.2 + seed)), x = r - k - (n - 0.5) * 0.1;
    float lead = exp(-pow(x * mix(9.0, 20.0, k), 2.0)), wake = x < 0.0 ? exp(x * mix(3.0, 7.0, k)) * ss(0.0, 0.2, r) * (0.4 + n) : 0.0, f = 1.0 - k * k * k;
    vec3 c = mix(deep, teal, sat(wake + lead)); c = mix(c, uHot, lead * lead * 0.75);
    paint(c, (wake * 0.55 + lead * 0.8) * f, (lead * 0.4 + wake * 0.15) * f, al);
    return;
  }
  // Mist turning as its ring closes. A warning has a bright edge that holds still, a zigzag inside it from her cloth,
  // and burns up as its time runs out: the closing ring is its one clock.
  float warn = vI.w, tw = a + (1.0 - r) * 2.6 * k + uTime * 0.5; vec2 s = vec2(cos(tw), sin(tw)) * r;
  float n = fbm(vec3(s * 2.6, uTime * 0.35 + seed)), m = fbm(vec3(s * 5.5 + 4.0, uTime * 0.5));
  float inside = 1.0 - ss(0.86, 1.0, r + (n - 0.5) * 0.12), ridge = pow(1.0 - abs(n * 2.0 - 1.0), 5.0), rim = exp(-pow((r - 1.0) * R * 9.0, 2.0)), closing = exp(-pow((r - mix(1.0, 0.12, k)) * R * 5.5, 2.0));
  float up = 0.35 + 0.65 * k, N = floor(R * 6.2831853 / 0.62), z = abs(fract(a / 6.2831853 * N) - 0.5) * 2.0, zig = (1.0 - ss(0.045, 0.075, abs((1.0 - r) * R - mix(0.16, 0.46, z)))) * warn, edge = exp(-pow((r - 1.0) * R * 6.5, 2.0)) * warn;
  vec3 c = mix(uInk * 0.6 + deep * 0.25, deep, m); c = mix(c, teal, sat(ridge * 0.8 + warn * k * (0.15 + 0.5 * n))); c = mix(c, teal * 1.2, zig); c = mix(c, uHot, sat(edge * edge * edge * 0.7 + closing * closing * 0.7 + zig * 0.35 * k));
  paint(c, max(inside * (0.62 + 0.25 * k), zig * 0.95) + rim * 0.8 + edge * 0.6, rim * 0.3 * (1.0 - warn) + closing * (0.3 + 0.2 * warn * k) * inside + ridge * inside * (0.25 + 0.35 * warn * k) + zig * 0.35 * up + edge * edge * 0.22 * up, al);
}`;
const floorGeo = share(new THREE.PlaneGeometry(1, 1));

export class Floors {
  private readonly b: Batch;

  constructor(kit: Kit) {
    this.b = new Batch(kit, 48).draw(floorGeo, material(FLOOR_VERT, FLOOR_FRAG), 3);
  }

  /** `r` metres to the edge; `k`: how far its ring has closed (a front: how far it has run). */
  add(kind: number, x: number, z: number, r: number, k: number, a: number, seed = 0, gold = 0): void {
    if (a > 0.004) this.b.add(x, kind === FLOOR.front ? 0.085 : 0.06, z, r, k, a, seed % 31, kind, gold);
  }

  flush(time: number): void {
    this.b.flush(time);
  }
}

// ---------- the wall of fire round an area ----------

const wallGeo = share(new THREE.CylinderGeometry(1, 1, 1, 72, 4, true).translate(0, 0.5, 0));
const WALL_VERT = /* glsl */ `
${INSTANCE}
varying vec3 vP; varying vec4 vI; varying vec4 vJ;
void main() {
  vP = position; vI = iA; vJ = iB; vec3 p = position; p.xz *= iA.z * (1.0 + 0.02 * p.y); p.y *= iA.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p + vec3(iA.x, 0.05, iA.y), 1.0);
}`;
const WALL_FRAG = /* glsl */ `
varying vec3 vP; varying vec4 vI; varying vec4 vJ;
void main() {
  vec2 d = vP.xz * vI.z; float y = vP.y, H = vI.w, k = vJ.x;
  float n = fbm(vec3(d.x * 1.5, y * H * 1.6 - uTime * 1.7, d.y * 1.5 + vJ.z)), m = noise(vec3(d.x * 3.4, y * H * 3.0 - uTime * 3.0, d.y * 3.4));
  float f = ss(0.0, 0.36, (0.62 * n + 0.38 * m) * 1.5 - 0.05 - y / max(k, 0.02)), foot = exp(-y * H * 9.0), core = ss(0.55, 1.0, f) * ss(0.45, 0.75, m);
  vec3 c = mix(uDeep * 0.7, uTeal, ss(0.1, 0.8, f)); c = mix(c, uHot, sat(core * 0.45 + foot * 0.7));
  paint(c, f * (0.62 - 0.25 * y) + foot * 0.5, (f * 0.14 + foot * 0.35) * (0.5 + k), vJ.y);
}`;

/** Low, so that nobody is hidden behind it; its foot is the area's edge and holds still. */
export class Walls {
  private readonly b: Batch;

  constructor(kit: Kit) {
    this.b = new Batch(kit, 12).draw(wallGeo, material(WALL_VERT, WALL_FRAG), 4);
  }

  add(x: number, z: number, r: number, h: number, k: number, a: number, seed = 0): void {
    if (a > 0.004 && k > 0) this.b.add(x, z, r, h, k, a, seed % 31);
  }

  flush(time: number): void {
    this.b.flush(time);
  }
}

// ---------- the ring that closes on what is charging ----------

const HALO_VERT = /* glsl */ `
${INSTANCE}
varying vec2 vQ; varying float vY; varying vec4 vI;
void main() {
  vQ = (uv * 2.0 - 1.0) * 1.2; vI = vec4(iB.xyz, iA.w); vec3 off = vec3(vQ * iA.w, -0.4);
  vY = iA.y + dot(vec3(viewMatrix[1][0], viewMatrix[1][1], viewMatrix[1][2]), off);
  gl_Position = projectionMatrix * (modelViewMatrix * vec4(iA.xyz, 1.0) + vec4(off, 0.0));
}`;
const HALO_FRAG = /* glsl */ `
varying vec2 vQ; varying float vY; varying vec4 vI;
void main() {
  float k = vI.x, R = vI.w, r = length(vQ); vec2 d = vQ / max(r, 0.001);
  float n = fbm(vec3(d * 2.6, r * 2.0 + uTime * 1.6 + vI.z)), x = (r - mix(1.0, 0.40, k) - (n - 0.5) * 0.10) * R, w = mix(9.0, 5.5, k);
  float ring = exp(-x * x * w * w), back = exp(-x * x * w * w * 0.22), wake = x > 0.0 ? exp(-x * 3.2 / R) * (0.25 + 0.9 * n) * (1.0 - ss(0.92, 1.12, r)) : 0.0, core = exp(-r * r * mix(16.0, 6.5, k)) * k;
  vec3 c = mix(uDeep * 0.7, uTeal, sat(ring * 1.4 + core + wake * 0.5)); c = mix(c, uHot, sat(ring * ring * ring * 0.75 + core * core * 0.8));
  float on = ss(0.0, 0.12, k) * ss(0.03, 0.5, vY); // fades out before the floor would cut it
  paint(c, on * (ring * 0.95 + back * 0.42 + wake * 0.42 * k + core * 0.75), on * (ring * ring * (0.12 + 0.38 * k) + core * 0.5 * k), vI.y);
}`;

export class Halos {
  private readonly b: Batch;

  constructor(kit: Kit) {
    this.b = new Batch(kit, 24).draw(floorGeo, material(HALO_VERT, HALO_FRAG), 6);
  }

  add(p: THREE.Vector3, r: number, k: number, a = 1, seed = 0): void {
    this.b.add(p.x, p.y, p.z, r, k, a, seed % 31);
  }

  flush(time: number): void {
    this.b.flush(time);
  }
}

// ---------- smoke ----------

const SMOKE_VERT = /* glsl */ `
attribute vec4 aS; attribute float aG; varying vec2 vUv; varying vec4 vS; varying float vG;
void main() { vUv = uv; vS = aS; vG = aG; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SMOKE_FRAG = /* glsl */ `
varying vec2 vUv; varying vec4 vS; varying float vG;
void main() {
  float a = abs(vUv.x - 0.5) * 2.0, u = vS.x, n = fbm(vec3(vUv.x * 3.0, vUv.y * 2.2 - uTime * 2.4, vS.w)), w = fbm(vec3(vUv.x * 6.0 + 7.0, vUv.y * 4.0 - uTime * 3.0, vS.w));
  float v = (1.0 - a * a) * (1.05 - u) + (n - 0.55) * 1.3, op = ss(0.05, 0.75, v) * ss(0.0, 0.06, u), core = exp(-a * a * 14.0) * (1.0 - u) * (0.55 + 0.6 * w);
  float gold = max(vG, 0.0), red = max(-vG, 0.0); vec3 deep = mix(mix(uDeep, uUmber, gold), uRed * 0.35, red), body = mix(mix(uTeal, uSun, gold), uRed, red);
  vec3 c = mix(deep, body, ss(0.1, 0.8, v)); c = mix(c, mix(uHot, uRed, red), core);
  paint(c, op * 0.72, (core * 0.9 + op * 0.22) * vS.z, vS.y);
}`;

/** The most rows of points in one frame: Terror's two dozen faces with a stream each, her wind-ups, the tails. */
const ROWS = 1400;
const FLOATS = 10;
const LONGEST = 48;
const _t = V();
const _s = V();

export interface SmokeOpts {
  a?: number;
  gain?: number;
  /** 1 sunflower, 0 turquoise, down to -1 red (the leash about to snap). */
  gold?: number;
  seed?: number;
}

/** Ribbons of smoke through points, turned to the camera: every one of the frame in a single draw. */
export class Smoke {
  private readonly data = new THREE.InterleavedBuffer(new Float32Array(ROWS * 2 * FLOATS), FLOATS).setUsage(THREE.DynamicDrawUsage);
  private readonly index = new THREE.BufferAttribute(new Uint16Array(ROWS * 6), 1).setUsage(THREE.DynamicDrawUsage);
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pts = Array.from({ length: LONGEST + 1 }, () => V());
  private rows = 0;
  private ids = 0;

  constructor(kit: Kit) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.InterleavedBufferAttribute(this.data, 3, 0));
    g.setAttribute("uv", new THREE.InterleavedBufferAttribute(this.data, 2, 3));
    g.setAttribute("aS", new THREE.InterleavedBufferAttribute(this.data, 4, 5));
    g.setAttribute("aG", new THREE.InterleavedBufferAttribute(this.data, 1, 9));
    g.setIndex(this.index);
    this.mesh = new THREE.Mesh(g, material(SMOKE_VERT, SMOKE_FRAG));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    kit.group.add(this.mesh);
  }

  /** `n` lengths from the head (u 0) to the end (u 1): `at` writes the point, `width` is in metres. */
  add(n: number, at: (u: number, out: THREE.Vector3) => void, width: (u: number) => number, o: SmokeOpts = {}): void {
    const alpha = o.a ?? 1;
    if (alpha < 0.01 || n > LONGEST || this.rows + n + 1 > ROWS) return;
    const { pts } = this;
    for (let i = 0; i <= n; i++) at(i / n, pts[i]!);
    const d = this.data.array as Float32Array;
    const ix = this.index.array as Uint16Array;
    let along = 0;
    for (let i = 0; i <= n; i++) {
      _t.copy(pts[Math.min(i + 1, n)]!).sub(pts[Math.max(i - 1, 0)]!);
      _s.crossVectors(_t, TO_CAMERA);
      if (_s.lengthSq() < 1e-8) _s.set(1, 0, 0);
      _s.normalize();
      const p = pts[i]!;
      if (i) along += p.distanceTo(pts[i - 1]!);
      const w = width(i / n) / 2;
      const row = this.rows + i;
      for (let j = 0; j < 2; j++) {
        const q = (row * 2 + j) * FLOATS;
        const e = j ? w : -w;
        d[q] = p.x + _s.x * e; d[q + 1] = p.y + _s.y * e; d[q + 2] = p.z + _s.z * e;
        d[q + 3] = j; d[q + 4] = along;
        d[q + 5] = i / n; d[q + 6] = alpha; d[q + 7] = o.gain ?? 1; d[q + 8] = (o.seed ?? 0) % 31;
        d[q + 9] = o.gold ?? 0;
      }
      if (i < n) {
        const v = row * 2;
        ix[this.ids++] = v; ix[this.ids++] = v + 1; ix[this.ids++] = v + 2;
        ix[this.ids++] = v + 1; ix[this.ids++] = v + 3; ix[this.ids++] = v + 2;
      }
    }
    this.rows += n + 1;
  }

  flush(time: number): void {
    const { mesh, rows, ids } = this;
    mesh.visible = ids > 0;
    mesh.material.uniforms.uTime!.value = time;
    this.rows = this.ids = 0;
    if (!ids) return;
    mesh.geometry.setDrawRange(0, ids);
    for (const [b, n] of [[this.data, rows * 2 * FLOATS], [this.index, ids]] as const) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, n);
      b.needsUpdate = true;
    }
  }
}
