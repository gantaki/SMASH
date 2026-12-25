// What every effect of Senba's draws with (docs/VFX_GUIDE.md §9; the approved preview tools/vfx-preview/kits/fold.js and
// fold_kit.js): one set of each light (a glow, a crease facing the camera, a standing crease, a crease on the floor and
// its dark partner, a shadow, a pool of light on the floor; her terracotta, and the frog's green), the short lives that
// draw them, and the scraps of torn paper (hers and the frog's). Each kind is one draw call for all her effects together,
// begun and ended once a frame (frame(), after every effect has drawn). Also the paper things more than one effect
// folds: a sheet whose corners are placed each frame, and a flock of small paper things on one instanced pair.
// Everything is made when the module is built and warmed before the fight (docs/PERFORMANCE.md).

import * as THREE from "three";
import { share, TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { GREEN, Quads, greenMaterials, paperMaterials, scrapGeo, sheetMaterials } from "./parts.ts";

export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0);
export const ZZ = V(0, 0, 1);
export const clamp01 = (k: number): number => (k < 0 ? 0 : k > 1 ? 1 : k);
export const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
export const easeIn = (k: number): number => clamp01(k) ** 2;
export const smooth = (k: number): number => {
  const x = clamp01(k);
  return x * x * (3 - 2 * x);
};
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** Where t is between a and b, 0 to 1. */
export const seg = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));
/** 1 until `from`, then easing out to 0 at 1: how everything here fades. */
export const tail = (k: number, from = 0.5): number => 1 - smooth((k - from) / (1 - from));
/** The horizontal at a right angle to `d`. */
export const sideOf = (d: THREE.Vector3): THREE.Vector3 => V(-d.z, 0, d.x);
/** A point between a and b, lifted on an arc h high at its middle. */
export const arc = (a: THREE.Vector3, b: THREE.Vector3, k: number, h: number): THREE.Vector3 => a.clone().lerp(b, k).add(V(0, 4 * h * k * (1 - k), 0));

/** Scraps of paper: the most at once (each paper), size (m), life (s), how paper falls (m/s², drag), sway (m/s), spin (rad/s). */
// Larger and freer than on the preview's near stage: from the fight's camera a scrap of 0.2 m is a few pixels.
const SCRAP = { max: 160, size: [0.22, 0.34], life: [1.0, 1.4], grav: 3.2, drag: 3.0, sway: 0.9, spin: 14, side: 6, up: [2, 5] } as const;
/** The most of each light at once, for all her effects together. */
const MAX = { glows: 160, creases: 48, seams: 64, floor: 64, shadows: 24, green: 24, region: 8 };

interface Life {
  life: number;
  age: number;
  f: (k: number, age: number, dt: number) => void;
  done?: () => void;
}
interface Scrap {
  p: THREE.Vector3;
  v: THREE.Vector3;
  rot: THREE.Euler;
  w: THREE.Vector3;
  size: number;
  life: number;
  age: number;
  ph: number;
  down: boolean;
}
export interface TearOpts {
  side?: number;
  up?: readonly [number, number];
  size?: readonly [number, number];
  life?: readonly [number, number];
  green?: boolean;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = V();
const _a = V();
const _b = V();
const _c = V();

/** Scraps of one paper: an instanced pair (outside, inside). */
class ScrapSet {
  private list: Scrap[] = [];
  private readonly meshes: THREE.InstancedMesh[];

  constructor(kit: Kit, mats: readonly THREE.Material[]) {
    this.meshes = mats.map((m) => {
      const x = new THREE.InstancedMesh(scrapGeo, m, SCRAP.max);
      x.frustumCulled = false;
      x.count = 0;
      x.visible = false;
      kit.group.add(x);
      return x;
    });
  }

  add(p: THREE.Vector3, v: THREE.Vector3, o: TearOpts): void {
    if (this.list.length >= SCRAP.max) return;
    const size = o.size ?? SCRAP.size;
    const life = o.life ?? SCRAP.life;
    this.list.push({
      p: p.clone(),
      v,
      rot: new THREE.Euler(rand(0, TAU), rand(0, TAU), rand(0, TAU)),
      w: V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(SCRAP.spin),
      size: rand(size[0], size[1]),
      life: rand(life[0], life[1]),
      age: 0,
      ph: rand(0, TAU),
      down: false,
    });
  }

  /** Paper falls as paper does: slow, with drag, a sway and a spin; it lies flat where it lands and shrinks away. */
  step(dt: number): void {
    let n = 0;
    for (const s of this.list) {
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) continue;
      if (!s.down) {
        s.v.multiplyScalar(Math.exp(-SCRAP.drag * dt));
        s.v.y -= SCRAP.grav * dt;
        const sway = Math.sin(s.age * 9 + s.ph) * SCRAP.sway * dt;
        s.p.x += sway;
        s.p.z += sway * 0.6;
        s.p.addScaledVector(s.v, dt);
        s.rot.set(s.rot.x + s.w.x * dt, s.rot.y + s.w.y * dt, s.rot.z + s.w.z * dt);
        if (s.p.y < 0.03) {
          s.p.y = 0.03;
          s.down = true;
          s.rot.set(0, s.rot.y, 0);
        }
      }
      _q.setFromEuler(s.rot);
      _m.compose(s.p, _q, _s.setScalar(s.size * (k < 0.06 ? 0.5 + k / 0.12 : 1) * tail(k, 0.55)));
      for (const m of this.meshes) m.setMatrixAt(n, _m);
      n++;
    }
    if (n < this.list.length) this.list = this.list.filter((s) => s.age < s.life);
    for (const m of this.meshes) {
      m.count = n;
      m.visible = n > 0;
      if (n) m.instanceMatrix.needsUpdate = true;
    }
  }

  clear(): void {
    this.list = [];
    this.step(0);
  }
}

export class Paper {
  private readonly quiet = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  get sparse(): boolean {
    return this.quiet || this.kit.particles.crowded;
  }

  /** Small things of her paper (darts, cranes), plain: lit by the arena as objects. */
  readonly mats = paperMaterials();
  /** Large sheets of it, a little lit from within. */
  readonly sheetMats = sheetMaterials();
  readonly glow: Quads;
  readonly crease: Quads;
  readonly seam: Quads;
  readonly floor: Quads;
  readonly under: Quads;
  readonly shadow: Quads;
  readonly region: Quads;
  readonly greenGlow: Quads;
  readonly greenFloor: Quads;
  readonly greenUnder: Quads;
  readonly greenRegion: Quads;
  private readonly sets: Quads[];
  private readonly scraps: ScrapSet;
  private readonly greenScraps: ScrapSet;
  private readonly lives: Life[] = [];

  constructor(readonly kit: Kit) {
    this.glow = new Quads(kit, "glow", MAX.glows, { gain: 1.25, order: 7 });
    this.crease = new Quads(kit, "crease", MAX.creases, { gain: 1.2, order: 8 });
    this.seam = new Quads(kit, "seam", MAX.seams, { gain: 1.15, order: 8 });
    this.floor = new Quads(kit, "floorCrease", MAX.floor, { gain: 0.9, order: 3 });
    this.under = new Quads(kit, "floorUnder", MAX.floor, { order: 2 });
    this.shadow = new Quads(kit, "shadow", MAX.shadows, { order: 1 });
    this.region = new Quads(kit, "region", MAX.region, { order: 2 });
    this.greenGlow = new Quads(kit, "glow", MAX.green, { gain: 1.2, order: 7, pal: GREEN });
    this.greenFloor = new Quads(kit, "floorCrease", MAX.green, { gain: 0.95, order: 3, pal: GREEN });
    this.greenUnder = new Quads(kit, "floorUnder", MAX.green, { order: 2, pal: GREEN });
    this.greenRegion = new Quads(kit, "region", MAX.region, { order: 2, pal: GREEN });
    this.sets = [this.glow, this.crease, this.seam, this.floor, this.under, this.shadow, this.region, this.greenGlow, this.greenFloor, this.greenUnder, this.greenRegion];
    this.scraps = new ScrapSet(kit, this.mats);
    this.greenScraps = new ScrapSet(kit, greenMaterials());
  }

  /** Something that lives `life` seconds, drawn each frame by f(k, age, dt); `delay` before it starts. */
  live(life: number, f: Life["f"], done?: () => void, delay = 0): void {
    this.lives.push({ life, age: -delay, f, done });
  }

  /** A glow that blooms and goes. */
  pop(p: THREE.Vector3, size: number, life: number, hot: number, a: number, green = false): void {
    const at = p.clone();
    const q = green ? this.greenGlow : this.glow;
    this.live(life, (k) => {
      const s = size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5)));
      q.bb(at, s, s, a * tail(k, 0) ** 1.2, hot * (1 - k));
    });
  }

  /** Torn paper: n scraps from p, thrown along `dir` at up to `speed` and wide to the sides and up. */
  tear(p: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number, o: TearOpts = {}): void {
    const side = o.side ?? SCRAP.side;
    const up = o.up ?? SCRAP.up;
    const set = o.green ? this.greenScraps : this.scraps;
    for (let i = 0; i < n; i++) set.add(p, dir.clone().multiplyScalar(rand(0.3, 1) * speed).add(V(rand(-1, 1) * side, rand(up[0], up[1]), rand(-1, 1) * side)), o);
  }

  /** One scrap at p, thrown at v. */
  scrap(p: THREE.Vector3, v: THREE.Vector3, o: TearOpts = {}): void {
    (o.green ? this.greenScraps : this.scraps).add(p, v, o);
  }

  /** Where a thing goes in or comes out, the air opens along a standing crease and shuts again. */
  seamAt(p: THREE.Vector3, o: { life?: number; h?: number; w?: number; a?: number } = {}): void {
    const h = o.h ?? 1.9;
    const w = o.w ?? 0.5;
    const a = o.a ?? 1;
    const at = V(p.x, h / 2, p.z);
    this.live(o.life ?? 0.26, (k) => {
      const open = Math.sin(Math.PI * Math.min(1, k / 0.75));
      this.seam.ax(at, UP, h * (0.75 + 0.25 * easeOut(k * 3)), w * open, a * tail(k, 0.4), 0.5 * (1 - k));
    });
  }

  /** A crease on the floor across a ring, flashing as a thing is folded through it. */
  creaseAcross(x: number, z: number, side: THREE.Vector3, len: number, life = 0.3, w = 0.22): void {
    const at = V(x, 0.05, z);
    const dir = side.clone();
    this.live(life, (k) => {
      const L = len * (0.4 + 0.6 * easeOut(k * 4));
      this.under.ax(at, dir, L, w * 2.2, 0.5 * tail(k, 0.3));
      this.floor.ax(at, dir, L, w, tail(k, 0.3), 0.4 * (1 - k));
    });
  }

  /** A crease drawn on the floor from a to b, with its dark partner under it (green: the frog's). */
  floorLine(a: THREE.Vector3, b: THREE.Vector3, w: number, al: number, heat: number, green = false): void {
    _a.copy(b).sub(a).setY(0);
    const len = _a.length();
    if (len < 0.01 || al < 0.004) return;
    _b.copy(a).add(b).multiplyScalar(0.5).setY(0.05);
    _a.divideScalar(len);
    (green ? this.greenUnder : this.under).ax(_b, _a, len, w * 2.2, 0.5 * al);
    (green ? this.greenFloor : this.floor).ax(_b, _a, len, w, al, heat);
  }

  /** After every effect has drawn: what lives, the scraps, then the frame's lights are sent and begun again. */
  frame(dt: number): void {
    for (let i = this.lives.length - 1; i >= 0; i--) {
      const l = this.lives[i]!;
      l.age += dt;
      if (l.age < 0) continue;
      const k = l.age / l.life;
      if (k >= 1) {
        this.lives.splice(i, 1);
        l.done?.();
        continue;
      }
      l.f(k, l.age, dt);
    }
    this.scraps.step(dt);
    this.greenScraps.step(dt);
    for (const s of this.sets) s.end();
    for (const s of this.sets) s.begin();
  }

  clear(): void {
    const lives = this.lives.splice(0);
    for (const l of lives) l.done?.();
    this.scraps.clear();
    this.greenScraps.clear();
    for (const s of this.sets) {
      s.begin();
      s.end();
    }
  }

  /** Every light and both scraps once on the warm-up's kit. */
  warm(): void {
    const at = V(0, 1, 0);
    this.tear(at, ZZ, 2, 1);
    this.tear(at, ZZ, 2, 1, { green: true });
    this.scraps.step(0.016);
    this.greenScraps.step(0.016);
    for (const s of this.sets) {
      s.begin();
      s.bb(at, 1, 1);
      s.end();
    }
  }
}

// ---------- paper things ----------

/** A sheet of nx × ny facets with both sides, placed corner by corner each frame: set(f(u, v, out)) in world space. */
export class Sheet {
  readonly group = new THREE.Group();
  private readonly geo: THREE.PlaneGeometry;

  constructor(nx: number, ny: number, mats: readonly THREE.Material[]) {
    this.geo = new THREE.PlaneGeometry(1, 1, nx, ny);
    for (const m of mats) {
      const x = new THREE.Mesh(this.geo, m);
      x.frustumCulled = false;
      this.group.add(x);
    }
  }

  set(f: (u: number, v: number, out: THREE.Vector3) => void): void {
    const uv = this.geo.attributes.uv as THREE.BufferAttribute;
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      f(uv.getX(i), uv.getY(i), _c);
      pos.setXYZ(i, _c.x, _c.y, _c.z);
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

/** A pool of sheets of one size: taken for an effect, given back when it is done; made only when none is free. */
export class Sheets {
  private readonly free: Sheet[] = [];

  constructor(
    private readonly kit: Kit,
    private readonly nx: number,
    private readonly ny: number,
    private readonly mats: readonly THREE.Material[],
    prewarm = 1,
  ) {
    for (let i = 0; i < prewarm; i++) this.free.push(new Sheet(nx, ny, mats));
  }

  take(): Sheet {
    const s = this.free.pop() ?? new Sheet(this.nx, this.ny, this.mats);
    this.kit.group.add(s.group);
    return s;
  }

  give(s: Sheet): void {
    this.kit.group.remove(s.group);
    this.free.push(s);
  }
}

const _x = V();
const _y = V();
const _z = V();
const _r = new THREE.Quaternion();

/** A flock of small paper things on one instanced pair: begin(), put(p, dir, { roll, up, s }) each, end(). */
export class Flock {
  private readonly meshes: THREE.InstancedMesh[];
  private n = 0;

  constructor(
    kit: Kit,
    geo: THREE.BufferGeometry,
    mats: readonly THREE.Material[],
    private readonly max: number,
  ) {
    this.meshes = mats.map((m) => {
      const x = new THREE.InstancedMesh(geo, m, max);
      x.frustumCulled = false;
      x.count = 0;
      x.visible = false;
      kit.group.add(x);
      return x;
    });
  }

  begin(): void {
    this.n = 0;
  }

  /** Nose along `dir`; `up`, when given, is where the top of its wings faces; `roll` about its nose; `s` its scale, times `sy` up and `sxz` across and along (a squash). */
  put(p: THREE.Vector3, dir: THREE.Vector3, o: { roll?: number; up?: THREE.Vector3; s?: number; sy?: number; sxz?: number } = {}): void {
    const s = o.s ?? 1;
    if (this.n >= this.max || s < 0.01) return;
    _z.copy(dir);
    if (_z.lengthSq() < 1e-8) _z.copy(ZZ);
    _z.normalize();
    if (o.up) {
      _x.crossVectors(o.up, _z);
      if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0);
      _x.normalize();
      _y.crossVectors(_z, _x);
      _m.makeBasis(_x, _y, _z);
      _q.setFromRotationMatrix(_m);
    } else _q.setFromUnitVectors(ZZ, _z);
    if (o.roll) _q.multiply(_r.setFromAxisAngle(ZZ, o.roll));
    const w = s * (o.sxz ?? 1);
    _m.compose(p, _q, _s.set(w, s * (o.sy ?? 1), w));
    for (const m of this.meshes) m.setMatrixAt(this.n, _m);
    this.n++;
  }

  end(): void {
    const n = this.n;
    for (const m of this.meshes) {
      m.count = n;
      m.visible = n > 0;
      if (n) m.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Loose triangles as one geometry, from a flat list of corners. */
export const triGeo = (a: readonly number[]): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(a), 3));
  g.computeVertexNormals();
  return g;
};

/** A small crane with its wings raised `a` radians (up > 0), nose along +z, 1.46 m long before scaling (the Crane's own shape). */
export function craneGeo(a: number): THREE.BufferGeometry {
  const body = [
    0, 0.05, 0.2, 0, 0.5, 0.62, -0.07, -0.1, 0.02, 0, 0.05, 0.2, 0.07, -0.1, 0.02, 0, 0.5, 0.62,
    0, 0.05, -0.2, -0.07, -0.1, -0.02, 0, 0.42, -0.66, 0, 0.05, -0.2, 0, 0.42, -0.66, 0.07, -0.1, -0.02,
    -0.07, -0.1, 0.02, 0, 0.05, 0.2, 0, 0.05, -0.2, -0.07, -0.1, 0.02, 0, 0.05, -0.2, -0.07, -0.1, -0.02,
    0.07, -0.1, 0.02, 0, 0.05, -0.2, 0, 0.05, 0.2, 0.07, -0.1, 0.02, 0.07, -0.1, -0.02, 0, 0.05, -0.2,
    0, 0.5, 0.62, 0.025, 0.44, 0.6, 0, 0.42, 0.8,
  ];
  for (const sg of [-1, 1]) {
    const w = [0, 0, 0.24, 0, 0, -0.2, sg * 0.5, 0.02, 0.16, sg * 0.5, 0.02, 0.16, 0, 0, -0.2, sg * 0.95, 0.06, -0.22];
    const c = Math.cos(sg * a);
    const sn = Math.sin(sg * a);
    for (let i = 0; i < w.length; i += 3) body.push(w[i]! * c - w[i + 1]! * sn, w[i]! * sn + w[i + 1]! * c + 0.05, w[i + 2]!);
  }
  return share(triGeo(body));
}

/** The frog: a folded pyramid of a body, two long back legs, two short front ones; 0.64 m long, nose along +z. */
export const frogGeo = share(
  triGeo([
    0, 0.2, 0, 0, 0.04, 0.24, -0.17, 0.04, -0.12, 0, 0.2, 0, 0.17, 0.04, -0.12, 0, 0.04, 0.24, 0, 0.2, 0, -0.17, 0.04, -0.12, 0.17, 0.04, -0.12,
    -0.17, 0.04, -0.12, -0.32, 0, -0.02, -0.24, 0.13, -0.28, 0.17, 0.04, -0.12, 0.24, 0.13, -0.28, 0.32, 0, -0.02,
    -0.05, 0.04, 0.17, -0.17, 0, 0.3, -0.1, 0.1, 0.1, 0.05, 0.04, 0.17, 0.1, 0.1, 0.1, 0.17, 0, 0.3,
  ]),
);

/** n loose paper triangles with both sides, placed corner by corner each frame (a flat list of 3n points). */
export class Tris {
  readonly group = new THREE.Group();
  private readonly geo = new THREE.BufferGeometry();

  constructor(
    private readonly n: number,
    mats: readonly THREE.Material[],
  ) {
    this.geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 9), 3));
    for (const m of mats) {
      const x = new THREE.Mesh(this.geo, m);
      x.frustumCulled = false;
      this.group.add(x);
    }
    this.group.visible = false;
  }

  set(list: readonly THREE.Vector3[]): void {
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.n * 3; i++) {
      const v = list[i] ?? list[0]!;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}
