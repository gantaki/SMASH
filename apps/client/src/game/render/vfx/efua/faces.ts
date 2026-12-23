// Efua's masks as bodies: carved shells with depth, a lip and an open back, see-through, in a collar of turquoise fire
// (the approved preview tools/vfx-preview/kits/efua.js). `spirit`: the Spirit, after the R icon and the mask in her
// hand: a broad brow, a pointed chin, slanted eyes, an arch of cowrie with a column at the middle. `small`: one of the
// plain masks on her belt. `shell`: a cowrie alone, what she throws. The mesh carries the form, the shader the carving,
// from one relief: it is written twice, in GLSL and in `relief`, and the two must say the same.

import * as THREE from "three";
import { share } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { Batch, INSTANCE, TO_CAMERA, clamp01, material, mix, smooth } from "./parts.ts";

export type FaceKind = "spirit" | "small" | "shell";

/** How far the relief stands out, in half faces. */
const DEEP = 0.8;
const step = (a: number, b: number, x: number): number => smooth(clamp01((x - a) / (b - a)));

const RELIEF = /* glsl */ `
// The outline: a round brow, then jaws drawn in to a narrow chin.
float face(vec2 p) { float y = p.y - 0.18; if (y > 0.0) return (length(vec2(p.x / 0.74, y / 0.80)) - 1.0) * 0.76; float t = -y / 1.18, b = 0.74 * (1.0 - pow(min(t, 1.0), 2.1)), sl = 0.74 * 2.1 * pow(min(t, 1.0), 1.1) / 1.18; return (abs(p.x) - b) / sqrt(1.0 + sl * sl) + max(0.0, t - 1.0); }
vec2 eyeUV(vec2 p) { vec2 a = vec2(abs(p.x) - 0.315, p.y - 0.035); return vec2(a.x * 0.966 + a.y * 0.259, -a.x * 0.259 + a.y * 0.966); }
float slit(vec2 p) { vec2 a = eyeUV(p); float u = a.x / 0.205, top = 0.088 * (1.0 - u * u), low = -0.050 * (1.0 - u * u); return max(a.y - top, low - a.y) + step(1.0, abs(u)) * (abs(u) - 1.0) * 0.205; }
float browL(vec2 p) { float x = abs(p.x), y = 0.285 - 1.75 * (x - 0.36) * (x - 0.36); return abs(p.y - y) + max(0.0, x - 0.66) * 2.0 + max(0.0, 0.075 - x) * 2.0; }
float noseW(float y) { return mix(0.115, 0.052, ss(-0.42, 0.05, y)); }
float hollow(vec2 p) { vec2 a = vec2(abs(p.x), p.y), n = normalize(vec2(0.52, -0.40)); float s = dot(a - vec2(0.17, -0.70), n); return ss(-0.01, 0.03, s) * exp(-max(s, 0.0) * 2.6) * ss(-0.98, -0.62, p.y) * (1.0 - ss(-0.24, -0.10, p.y - (a.x - 0.45) * 0.35)); }
float relief(vec2 p) {
  float h = 0.62 * sqrt(sat(-face(p) * 1.5)) + 0.07 * (1.0 - ss(0.0, 0.075, browL(p))), w = noseW(p.y); h += 0.20 * (1.0 - ss(w * 0.35, w * 1.25, abs(p.x))) * ss(-0.47, -0.40, p.y) * (1.0 - ss(0.10, 0.34, p.y));
  return h - (1.0 - ss(0.0, 0.2, browL(p))) * step(p.y, 0.30) * 0.05 - 0.10 * (1.0 - ss(-0.02, 0.06, slit(p))) - 0.13 * hollow(p);
}`;

function outside(x: number, y0: number): number {
  const y = y0 - 0.18;
  if (y > 0) return (Math.hypot(x / 0.74, y / 0.8) - 1) * 0.76;
  const t = Math.min(-y / 1.18, 1);
  const sl = (0.74 * 2.1 * t ** 1.1) / 1.18;
  return (Math.abs(x) - 0.74 * (1 - t ** 2.1)) / Math.sqrt(1 + sl * sl) + Math.max(0, -y / 1.18 - 1);
}
function relief(x: number, y: number): number {
  const ax = Math.abs(x);
  const brow = Math.abs(y - (0.285 - 1.75 * (ax - 0.36) ** 2)) + Math.max(0, ax - 0.66) * 2 + Math.max(0, 0.075 - ax) * 2;
  const w = mix(0.115, 0.052, step(-0.42, 0.05, y));
  const u = ((ax - 0.315) * 0.966 + (y - 0.035) * 0.259) / 0.205;
  const ey = -(ax - 0.315) * 0.259 + (y - 0.035) * 0.966;
  const slit = Math.max(ey - 0.088 * (1 - u * u), -0.05 * (1 - u * u) - ey) + Math.max(0, Math.abs(u) - 1) * 0.205;
  const s = ((ax - 0.17) * 0.52 - (y + 0.7) * 0.4) / Math.hypot(0.52, 0.4);
  const hollow = step(-0.01, 0.03, s) * Math.exp(-Math.max(s, 0) * 2.6) * step(-0.98, -0.62, y) * (1 - step(-0.24, -0.1, y - (ax - 0.45) * 0.35));
  return (
    0.62 * Math.sqrt(clamp01(-outside(x, y) * 1.5)) + 0.07 * (1 - step(0, 0.075, brow)) + 0.2 * (1 - step(w * 0.35, w * 1.25, ax)) * step(-0.47, -0.4, y) * (1 - step(0.1, 0.34, y)) -
    (y < 0.3 ? (1 - step(0, 0.2, brow)) * 0.05 : 0) - 0.1 * (1 - step(-0.02, 0.06, slit)) - 0.13 * hollow
  );
}

type P2 = readonly [number, number];
/** The outline from the crown down one cheek to the chin and up the other, `top` and `jaw` points a side. */
function outline(top: number, jaw: number): P2[] {
  const h: P2[] = [];
  for (let i = 0; i <= top; i++) h.push([0.74 * Math.cos((Math.PI / 2) * (1 - i / top)), 0.18 + 0.8 * Math.sin((Math.PI / 2) * (1 - i / top))]);
  for (let i = 1; i <= jaw; i++) h.push([0.74 * (1 - (i / jaw) ** 2.1), 0.18 - (1.18 * i) / jaw]);
  return [...h, ...h.slice(1, -1).reverse().map(([x, y]): P2 => [-x, y])];
}

/** Cowrie: x, y, angle, half length, half width. A column of three (the first over the crown), an arch of three a side. */
const ARCH = [[0.66, 0.385, -0.95, 0.115, 0.082], [0.475, 0.525, -0.5, 0.135, 0.092], [0.235, 0.605, -0.18, 0.135, 0.095]] as const;
const SHELLS: readonly (readonly [number, number, number, number, number])[] = [
  [0, 0.385, 1.5708, 0.135, 0.092], [0, 0.655, 1.5708, 0.16, 0.108], [0, 0.965, 1.5708, 0.165, 0.112],
  ...ARCH, ...ARCH.map(([x, y, a, l, w]) => [-x, y, -a, l, w] as const),
];

class Shape {
  readonly pos: number[] = [];
  readonly q: number[] = [];
  readonly part: number[] = [];
  readonly tris: [number, number, number][] = [];

  add(x: number, y: number, z: number, qx: number, qy: number, part: number): number {
    this.pos.push(x, y, z);
    this.q.push(qx, qy);
    return this.part.push(part) - 1;
  }

  shell(x: number, y: number, z: number, a: number, l: number, w: number): void {
    const g = new THREE.SphereGeometry(1, 10, 6);
    const p = g.attributes.position as THREE.BufferAttribute;
    const base = this.part.length;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    for (let i = 0; i < p.count; i++) {
      const [u, v] = [p.getX(i), p.getY(i)];
      this.add(x + c * u * l - s * v * w, y + s * u * l + c * v * w, z + p.getZ(i) * w * 0.85, u, v, 2);
    }
    const ix = g.index!.array;
    for (let i = 0; i < ix.length; i += 3) this.tris.push([base + ix[i]!, base + ix[i + 1]!, base + ix[i + 2]!]);
    g.dispose();
  }

  /** Nearest first: with depth written, what is behind is not laid over what is in front. */
  build(): THREE.BufferGeometry {
    const z = (t: readonly number[]): number => t.reduce((s, i) => s + this.pos[i * 3 + 2]!, 0);
    this.tris.sort((a, b) => z(b) - z(a));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("aQ", new THREE.Float32BufferAttribute(this.q, 2));
    g.setAttribute("aPart", new THREE.Float32BufferAttribute(this.part, 1));
    g.setIndex(this.tris.flat());
    g.computeVertexNormals();
    return share(g);
  }
}

function maskShape(line: readonly P2[], rings: number, shells: boolean): THREE.BufferGeometry {
  const s = new Shape();
  const n = line.length;
  const cy = 0.02;
  const centre = s.add(0, cy, relief(0, cy) * DEEP, 0, cy, 0);
  let prev: number[] | null = null;
  const ring = (scale: number, part: number, z?: number): void => {
    const r = line.map(([lx, ly]) => {
      const x = lx * scale;
      const y = cy + (ly - cy) * scale;
      return s.add(x, y, z ?? relief(x, y) * DEEP, x, y, part);
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (prev) s.tris.push([prev[i]!, prev[j]!, r[i]!], [prev[j]!, r[j]!, r[i]!]);
      else s.tris.push([centre, r[j]!, r[i]!]);
    }
    prev = r;
  };
  for (let k = 1; k <= rings; k++) ring(Math.sin((Math.PI / 2) * (k / rings)), 0);
  // The lip: a rounded border, then the edge of the wood going back.
  ring(1, 1, 0);
  ring(1.03, 1, 0.05);
  ring(1.06, 1, 0);
  ring(1.03, 1, -0.2);
  if (shells) for (const [x, y, a, l, w] of SHELLS) s.shell(x, y, Math.max(0.02, relief(x, y) * DEEP) + 0.035, a, l, w);
  return s.build();
}

/** The fire behind the face: a collar leaving the lip outward, back and up. */
function mane(line: readonly P2[]): THREE.BufferGeometry {
  const n = line.length;
  const rows = 4;
  const pos: number[] = [], out: number[] = [], uv: number[] = [], ix: number[] = [];
  let arc = 0;
  for (let i = 0; i <= n; i++) {
    const [x, y] = line[i % n]!;
    const a = line[(i + n - 1) % n]!;
    const b = line[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = (a[1] - b[1]) / l;
    let ny = (b[0] - a[0]) / l;
    if (nx * x + ny * (y - 0.02) < 0) [nx, ny] = [-nx, -ny];
    if (i) arc += Math.hypot(x - a[0], y - a[1]);
    for (let j = 0; j <= rows; j++) {
      pos.push(x * 0.97, y * 0.97, -0.1);
      out.push(nx, ny);
      uv.push(arc, j / rows);
      if (i < n && j < rows) {
        const p = i * (rows + 1) + j;
        ix.push(p, p + rows + 1, p + 1, p + 1, p + rows + 1, p + rows + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aOut", new THREE.Float32BufferAttribute(out, 2));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  return share(g);
}

// Made with the first Efua view (the warm-up's), not with the page: nobody else needs them.
let shapes: { faces: Record<FaceKind, THREE.BufferGeometry>; mane: THREE.BufferGeometry } | null = null;
function geometry(): NonNullable<typeof shapes> {
  if (shapes) return shapes;
  const line = outline(8, 10);
  const lone = new Shape();
  lone.shell(0, 0, 0, 0, 1, 0.7);
  return (shapes = { faces: { spirit: maskShape(line, 13, true), small: maskShape(line, 11, false), shell: lone.build() }, mane: mane(line) });
}

// How a mask is held: rolled (tilt), turned on its own axis (yaw: a full turn shows its back), leaned back to the
// camera by part of the camera's height, so that a face is read from above and still shows its depth.
// iA: where, size (m). iB: yaw, tilt, eyes, heat. iC: alpha, seed, how much of what is behind the wood covers, flame.
const POSE = /* glsl */ `
${INSTANCE}
varying vec3 vT, vB, vF, vW; varying vec4 vI;
vec3 spin(vec3 p, vec2 l, vec2 c) {
  float a = cos(iB.y), b = sin(iB.y); p.xy = vec2(a * p.x - b * p.y, b * p.x + a * p.y); a = cos(iB.x); b = sin(iB.x); p.xz = vec2(a * p.x + b * p.z, -b * p.x + a * p.z);
  p.yz = vec2(l.x * p.y + l.y * p.z, -l.y * p.y + l.x * p.z); p.xz = vec2(c.x * p.x + c.y * p.z, -c.y * p.x + c.x * p.z); return p;
}
vec4 pose(vec3 p) {
  vec3 d = cameraPosition - iA.xyz; float w = atan(d.x, d.z), t = atan(d.y, length(d.xz)) * 0.62; vec2 l = vec2(cos(t), sin(t)), c = vec2(cos(w), sin(w));
  vI = vec4(iB.zw, iC.xz); vT = spin(vec3(1.0, 0.0, 0.0), l, c); vB = spin(vec3(0.0, 1.0, 0.0), l, c); vF = spin(vec3(0.0, 0.0, 1.0), l, c);
  p *= iA.w * 0.5; vW = iA.xyz + vT * p.x + vB * p.y + vF * p.z; return projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const FACE_VERT = /* glsl */ `
attribute vec2 aQ; attribute float aPart; varying vec2 q; varying float vPart; varying vec3 vN;
${POSE}
void main() { q = aQ; vPart = aPart; vN = normal; gl_Position = pose(position); }`;
const FACE_FRAG = /* glsl */ `
varying vec2 q; varying float vPart; varying vec3 vN, vT, vB, vF, vW; varying vec4 vI;
${RELIEF}
const vec3 LIT = vec3(1.0, 0.275, 0.0116), SHADE = vec3(0.205, 0.0232, 0.0012); // #ff8f1c, #7d2a04: the wood of her masks
void main() {
  float eyes = vI.x, heat = vI.y;
  vec3 V = normalize(cameraPosition - vW), n = normalize(vN); float s = 9.0, dark = 0.0, line = 0.0, eye = 0.0;
  // No line thinner than a pixel, or a small mask loses its face; the wider it has to be, the fainter.
  float lw = max(fwidth(q.y) * 1.1, 0.016), fine = pow(0.016 / lw, 0.7);
  if (vPart < 0.5) {
    float d = face(q); s = slit(q); float sa = max(fwidth(s), 0.002) * 1.2; eye = 1.0 - ss(-sa, sa, s); vec2 h = vec2(0.012, 0.0);
    n = normalize(vec3((relief(q - h) - relief(q + h)) * ${DEEP.toFixed(2)}, (relief(q - h.yx) - relief(q + h.yx)) * ${DEEP.toFixed(2)}, 0.024));
    float w = noseW(q.y), inY = ss(-0.44, -0.38, q.y) * (1.0 - ss(0.02, 0.16, q.y)); line = max(exp(-pow((abs(q.x) - w) / lw, 2.0)) * inY * 0.5, (1.0 - ss(lw * 0.6, lw * 1.8, browL(q))) * 0.8);
    float nostril = (1.0 - ss(0.0, 0.02, abs(q.x) - 0.115 * sat((q.y + 0.50) / 0.10))) * ss(-0.50, -0.47, q.y) * (1.0 - ss(-0.41, -0.39, q.y));
    dark = sat(hollow(q) * 0.95 + nostril + exp(-max(s, 0.0) * 16.0) * 0.8 * (1.0 - eye) + exp(d * 16.0) * 0.35);
  }
  vec3 N = normalize(vT * n.x + vB * n.y + vF * n.z); float back = gl_FrontFacing ? 0.0 : 1.0; if (back > 0.5) N = -N;
  vec3 L = normalize(vec3(-0.55, 0.72, 0.42)); float dif = sat(dot(N, L)), sky = 0.5 + 0.5 * N.y, fr = pow(1.0 - sat(dot(N, V)), 2.5), spec = pow(sat(dot(reflect(-L, N), V)), 22.0);
  vec3 lit = LIT, sh = SHADE; float cut = 9.0; if (vPart > 1.5) { lit = uIvory * 1.12; sh = vec3(0.42, 0.27, 0.16); cut = max(abs(q.y + 0.07 * sin(q.x * 13.0)), (abs(q.x) - 0.80) * 1.4); }
  vec3 c = mix(sh, lit, sat(0.12 + 0.86 * dif + 0.16 * sky)); c = mix(c, SHADE * 0.28, dark * (1.0 - 0.3 * heat)); if (vPart > 1.5) c = mix(c, vec3(0.09, 0.04, 0.02), (1.0 - ss(0.12, 0.26, cut)) * (0.45 + 0.55 * fine));
  c = mix(c, lit * 1.12, line * 0.55 * fine * (1.0 - dark)); c = mix(c, SHADE * 0.3, back * 0.65);
  // The spirit in it: turquoise on what turns away from us, and more of it as it charges.
  c = mix(c, uTeal * 1.15, sat(fr * (0.45 + 0.35 * heat) + heat * 0.06));
  float op = vI.w + 0.42 * fr + 0.34 * dark + 0.22 * heat + (vPart > 0.5 ? 0.28 : 0.0), gain = spec * 0.34 * (1.0 - dark) + fr * (0.08 + 0.45 * heat), e = sat(eyes);
  c = mix(c, mix(vec3(0.02, 0.012, 0.02), mix(uTeal * 1.3, uHot, ss(0.0, 0.04, -s)), e), eye); op = mix(op, 0.95, eye); gain = mix(gain, 0.75 * eyes * (1.0 + 0.6 * heat), eye);
  paint(c, op, gain, vI.z); float halo = exp(-max(s, 0.0) * max(s, 0.0) * mix(150.0, 34.0, heat)); gl_FragColor.rgb += uTeal * halo * (1.0 - eye) * (0.45 + 0.5 * heat) * eyes * vI.z;
}`;
const MANE_VERT = /* glsl */ `
attribute vec2 aOut; varying vec2 vUv; varying vec2 vM;
${POSE}
void main() {
  vUv = uv; float v = uv.y, up = position.y + 0.95, r = iC.w * (0.24 + 0.34 * smoothstep(0.0, 0.9, up)) * (1.0 + 0.9 * iB.w); vM = vec2(up, iC.y);
  vec3 p = position; p.xy += aOut * r * v; p.y += r * v * v * 0.8; p.z -= r * v * 0.75; gl_Position = pose(p);
}`;
const MANE_FRAG = /* glsl */ `
varying vec2 vUv; varying vec2 vM; varying vec4 vI;
void main() {
  float v = vUv.y, heat = vI.y, n = fbm(vec3(vUv.x * 2.3, v * 1.5 - uTime * 1.9, vM.y)), m = noise(vec3(vUv.x * 4.6, v * 2.6 - uTime * 3.0, vM.y + 9.0));
  float f = ss(0.0, 0.34, (0.62 * n + 0.38 * m) * 1.55 - 0.16 - v) * ss(-0.2, 0.3, vM.x), core = ss(0.5, 1.0, f) * ss(0.40, 0.72, m);
  vec3 c = mix(uDeep * 0.7, uTeal, ss(0.1, 0.85, f)); c = mix(c, uHot, core * (0.28 + 0.35 * heat)); paint(c, f * 0.78, f * (0.04 + 0.08 * heat) + 0.10 * core * (1.0 + heat), vI.z);
}`;

/** The most masks of a kind in one frame: a Terror's two dozen, a ward, marks, and another Efua's. */
const MOST: Record<FaceKind, number> = { spirit: 12, small: 72, shell: 12 };

export interface FacePose {
  a?: number;
  eyes?: number;
  /** 0 to 1: how far it has charged (its fire, its eyes, the turquoise in the wood). */
  heat?: number;
  /** Turned on its own axis (rad): 0 looks at the camera, PI/2 to the right of the screen. */
  yaw?: number;
  tilt?: number;
  seed?: number;
}

interface Row extends Required<FacePose> {
  x: number;
  y: number;
  z: number;
  size: number;
}

/** Every mask of the frame, far ones first: each kind is two draws (its face, its fire), a shell one. */
export class Faces {
  private readonly kinds: Record<FaceKind, { b: Batch; rows: Row[]; n: number }>;

  constructor(kit: Kit) {
    const g = geometry();
    const make = (kind: FaceKind): { b: Batch; rows: Row[]; n: number } => {
      const b = new Batch(kit, MOST[kind]).draw(g.faces[kind], material(FACE_VERT, FACE_FRAG, true), 8);
      if (kind !== "shell") b.draw(g.mane, material(MANE_VERT, MANE_FRAG), 7);
      return { b, rows: [], n: 0 };
    };
    this.kinds = { spirit: make("spirit"), small: make("small"), shell: make("shell") };
  }

  /** `size`: the face's height in metres (a shell's length). */
  add(kind: FaceKind, x: number, y: number, z: number, size: number, o: FacePose = {}): void {
    const k = this.kinds[kind];
    const a = o.a ?? 1;
    if (a < 0.01 || size < 0.01 || k.n >= MOST[kind]) return;
    const r = (k.rows[k.n++] ??= { x: 0, y: 0, z: 0, size: 0, a: 0, eyes: 0, heat: 0, yaw: 0, tilt: 0, seed: 0 });
    r.x = x; r.y = y; r.z = z; r.size = size; r.a = a;
    r.eyes = o.eyes ?? 1; r.heat = o.heat ?? 0; r.yaw = o.yaw ?? 0; r.tilt = o.tilt ?? 0; r.seed = o.seed ?? 0;
  }

  flush(time: number): void {
    const near = (r: Row): number => r.x * TO_CAMERA.x + r.y * TO_CAMERA.y + r.z * TO_CAMERA.z;
    for (const [kind, k] of Object.entries(this.kinds)) {
      const rows = k.rows.slice(0, k.n).sort((a, b) => near(a) - near(b));
      const op = kind === "shell" ? 1 : 0.52;
      for (const r of rows) k.b.add(r.x, r.y, r.z, r.size, r.yaw, r.tilt, r.eyes, r.heat, r.a, r.seed % 31, op, 1);
      k.n = 0;
      k.b.flush(time);
    }
  }
}
