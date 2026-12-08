// Tangle (code `haul_tangle`): a bola. In flight, two iron weights on a wet hemp line, whirling flat, shedding drops.
// On the body it hits: the weights run once round its legs, closing in, the line wraps in three coils, and the weights
// thud down on the floor either side of it (dust, dents, drops). While it is grounded they lie there, dragged along
// behind it if it shuffles off; when the ground ends the coils slip down and everything fades. A miss drops the weights
// where the line ended. Iron and hemp are things, lit by the scene, no outline (docs/VFX_GUIDE.md §0).

import * as THREE from "three";
import { rand, shareTexture } from "../../gfx.ts";
import { smokeTexture } from "../light.ts";
import type { Kit } from "../kit.ts";
import { dent } from "./marks.ts";
import { shed, smooth01, type Spray } from "./water.ts";

/** The weights: radius (m), how far each is from the middle of the line in flight (m), how fast it whirls (rad/s). */
const WEIGHT = { r: 0.14, reach: 0.45, spin: 20 };
/** Flight height (the view's, of every shot). */
const FLY_Y = 1.15;
/** The wrap: one turn in this many seconds, closing from 0.9 m to 0.5 m; then the weights fall in this many seconds. */
const WRAP = 0.24;
const DROP = 0.1;
/**
 * The coils on the legs: their heights (m), their radius as built (m) and the least they are drawn at, as a share of the
 * body's radius (a wide body is wrapped wider, so the coils are not lost inside it); how long they take to slip down
 * and fade at the end (s).
 */
const COILS = [0.24, 0.38, 0.52];
const COIL_R = 0.47;
const COIL_BODY = 0.95;
const END = 0.5;
/** Where a weight lies: beside the coils (m) across the throw, a little back; how fast it is dragged after it (1/s). */
const LIE = { side: 0.15, back: 0.25, drag: 3 };
/** Hemp: its tones. Iron: the bola's weights. */
const HEMP = { base: "#b39463", dark: "#6b5232", light: "#ddc797" };
const IRON = "#3b4651";
const DUST = 0xbfae92;

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();

let rope: THREE.Texture | null = null;
/** A twisted hemp strand, drawn once and shared (made during the warm-up). */
function ropeTexture(): THREE.Texture {
  if (rope) return rope;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = HEMP.base;
  g.fillRect(0, 0, 128, 128);
  for (let i = -4; i < 8; i++) {
    const x = i * 32;
    g.strokeStyle = HEMP.dark;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 128, 128);
    g.stroke();
    g.strokeStyle = HEMP.light;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x + 10, 0);
    g.lineTo(x + 138, 128);
    g.stroke();
  }
  for (let k = 0; k < 160; k++) {
    g.fillStyle = `rgba(60,40,20,${rand(0.05, 0.18)})`;
    g.fillRect(rand(0, 128), rand(0, 128), rand(1, 3), rand(4, 10));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (rope = shareTexture(t));
}

/** Shared shapes: a weight, a length of line (1 m along +y, centred), a coil (its strands repeated round it). */
const BALL = new THREE.SphereGeometry(WEIGHT.r, 14, 10);
const LINE = new THREE.CylinderGeometry(0.026, 0.026, 1, 6);
const COIL = (() => {
  const g = new THREE.TorusGeometry(COIL_R, 0.03, 6, 40);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 18);
  return g;
})();

/** Lays a line mesh from a to b. */
function span(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
  _d.copy(b).sub(a);
  const len = _d.length();
  m.position.copy(a).addScaledVector(_d, 0.5);
  if (len > 1e-4) m.quaternion.setFromUnitVectors(UP, _d.divideScalar(len));
  m.scale.set(1, Math.max(0.01, len), 1);
}

/** One bola's meshes and materials (its own, so it can fade). */
class Rig {
  readonly group = new THREE.Group();
  readonly iron = new THREE.MeshStandardMaterial({ color: IRON, roughness: 0.55, metalness: 0.35, transparent: true });
  readonly hemp = new THREE.MeshStandardMaterial({ map: ropeTexture(), color: new THREE.Color(0.82, 0.82, 0.82), roughness: 0.92, transparent: true });
  readonly weights: [THREE.Mesh, THREE.Mesh] = [new THREE.Mesh(BALL, this.iron), new THREE.Mesh(BALL, this.iron)];
  readonly line = new THREE.Mesh(LINE, this.hemp);
  readonly tails = [new THREE.Mesh(LINE, this.hemp), new THREE.Mesh(LINE, this.hemp)];
  readonly coils = COILS.map(() => new THREE.Mesh(COIL, this.hemp));
  readonly tilts = COILS.map(() => [rand(-0.2, 0.2), rand(-0.2, 0.2)] as const);

  constructor(kit: Kit) {
    this.group.add(...this.weights, this.line, ...this.tails, ...this.coils);
    for (const m of [...this.tails, ...this.coils]) m.visible = false;
    kit.group.add(this.group);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.iron.dispose();
    this.hemp.dispose();
  }
}

interface Flying {
  rig: Rig;
  t: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
  seen: boolean;
}

interface Wrapped {
  rig: Rig;
  /** Seconds since it struck; seconds since the ground ended (−1: holding). */
  s: number;
  end: number;
  /** Across the throw (unit): where the weights fall either side of it; and back toward the thrower. */
  ax: number;
  az: number;
  /** The coils' radius (m). */
  r: number;
  dropped: boolean;
  lie: [THREE.Vector3, THREE.Vector3];
}

export class Bola {
  private readonly flying = new Map<number, Flying>();
  private readonly wrapped = new Map<number, Wrapped>();

  constructor(
    private readonly kit: Kit,
    private readonly spray: Spray,
  ) {}

  /** Shot `id` in flight, drawn at (x, z), flying along (dx, dz) (unit). */
  fly(id: number, x: number, z: number, dx: number, dz: number, dt: number): void {
    let f = this.flying.get(id);
    if (!f) this.flying.set(id, (f = { rig: new Rig(this.kit), t: rand(0, 1), x, z, dx, dz, seen: true }));
    f.t += dt;
    f.x = x;
    f.z = z;
    f.dx = dx;
    f.dz = dz;
    f.seen = true;
    const a = f.t * WEIGHT.spin;
    const ox = Math.cos(a) * WEIGHT.reach;
    const oz = Math.sin(a) * WEIGHT.reach;
    const [w0, w1] = f.rig.weights;
    w0.position.set(x + ox, FLY_Y, z + oz);
    w1.position.set(x - ox, FLY_Y, z - oz);
    span(f.rig.line, w0.position, w1.position);
    if (dt > 0 && Math.random() < 0.6) this.spray.drop(x, FLY_Y, z, dx * 8 + rand(-1, 1), rand(0, 1), dz * 8 + rand(-1, 1), rand(0.03, 0.05));
  }

  /**
   * Shot `id` ended at (x, z): it struck (its wrap comes with the ground) or fell short (its weights drop there, across
   * its flight, or across (fx, fz) for a shot never drawn).
   */
  end(id: number, x: number, z: number, struck: boolean, fx = 0, fz = 1): void {
    const f = this.flying.get(id);
    if (f) {
      f.rig.dispose();
      this.flying.delete(id);
    }
    if (struck) return;
    const fl = Math.hypot(fx, fz) || 1;
    const [dx, dz] = f ? [f.dx, f.dz] : [fx / fl, fz / fl];
    for (const s of [-1, 1]) {
      const sx = -dz * s;
      const sz = dx * s;
      const wx = x + sx * WEIGHT.reach;
      const wz = z + sz * WEIGHT.reach;
      dent(this.kit, wx, wz, 0.4, 1.4, 0.6);
      this.spray.burst(wx, wz, 0.1, 0.1, 0.2, 4, [0.8, 1.6], [1, 2], [0.035, 0.05]);
      this.kit.puff(wx, 0.2, wz, { map: smokeTexture(), tint: DUST, opacity: 0.3, s0: 0.4, s1: 0.9, life: 0.5 });
    }
  }

  /** Unit `id` at (x, z), of radius `radius`, was grounded by a bola thrown from (sx, sz). */
  strike(id: number, x: number, z: number, radius: number, sx: number, sz: number): void {
    const old = this.wrapped.get(id);
    old?.rig.dispose();
    const d = Math.hypot(x - sx, z - sz) || 1;
    const rig = new Rig(this.kit);
    rig.line.visible = false;
    this.wrapped.set(id, { rig, s: 0, end: -1, ax: -(z - sz) / d, az: (x - sx) / d, r: Math.max(COIL_R, radius * COIL_BODY), dropped: false, lie: [new THREE.Vector3(), new THREE.Vector3()] });
    shed(this.spray, x, 0.5, z, 10, 0.4, [1, 2], [1, 2.4], [0.04, 0.065]);
  }

  /**
   * Every frame: the shots not drawn this frame are gone; each wrapped body, drawn where `at(id)` says (null: gone or
   * hidden), holds while `held(id)`.
   */
  frame(at: (id: number) => { x: number; z: number } | null, held: (id: number) => boolean, dt: number): void {
    for (const [id, f] of this.flying) {
      if (f.seen) f.seen = false;
      else {
        f.rig.dispose();
        this.flying.delete(id);
      }
    }
    for (const [id, w] of this.wrapped) {
      const p = at(id);
      if (w.end < 0 && !held(id)) w.end = 0;
      if (w.end >= 0) w.end += dt;
      w.s += dt;
      if (w.end >= END) {
        w.rig.dispose();
        this.wrapped.delete(id);
        continue;
      }
      w.rig.group.visible = !!p;
      if (p) this.lay(w, p.x, p.z, dt);
    }
  }

  private lay(w: Wrapped, x: number, z: number, dt: number): void {
    const { rig, s } = w;
    const k = w.end < 0 ? 0 : w.end / END;
    const fade = 1 - smooth01((k - 0.3) / 0.7);
    rig.hemp.opacity = fade;
    rig.iron.opacity = 1 - smooth01((k - 0.4) / 0.6);
    rig.coils.forEach((c, i) => {
      const on = Math.min(1, Math.max(0, (s - (i / COILS.length) * WRAP) / 0.06));
      const [t0, t1] = rig.tilts[i]!;
      c.visible = on > 0;
      c.position.set(x, COILS[i]! * (1 - k) + 0.04 * k, z);
      c.rotation.set(Math.PI / 2 + t0 * (1 - k), 0, t1 * (1 - k));
      c.scale.setScalar(((w.r + 0.2 * (1 - on)) * (1 + 0.3 * k)) / COIL_R);
    });
    const [w0, w1] = rig.weights;
    if (s < WRAP) {
      // Once round the legs, closing in.
      const a = (s / WRAP) * Math.PI * 2 + Math.atan2(w.az, w.ax);
      const r = w.r + 0.43 - 0.4 * (s / WRAP);
      w0.position.set(x + Math.cos(a) * r, 0.5, z + Math.sin(a) * r);
      w1.position.set(x - Math.cos(a) * r, 0.4, z - Math.sin(a) * r);
      return;
    }
    const kd = Math.min(1, (s - WRAP) / DROP);
    const ease = 1 - (1 - kd) ** 3;
    const weights = [w0, w1];
    for (const i of [0, 1] as const) {
      const sg = i === 0 ? 1 : -1;
      // Where it lies: beside the body across the throw, a little back toward the thrower; dragged along after it.
      const side = w.r + LIE.side;
      _a.set(x + w.ax * sg * side - w.az * LIE.back, WEIGHT.r, z + w.az * sg * side + w.ax * LIE.back);
      const lie = w.lie[i];
      if (!w.dropped) lie.copy(_a);
      lie.lerp(_a, 1 - Math.exp(-LIE.drag * dt));
      _b.set(x + w.ax * sg * (w.r + 0.08), 0.45, z + w.az * sg * (w.r + 0.08));
      const m = weights[i]!;
      m.position.copy(_b).lerp(lie, ease);
      const tail = rig.tails[i]!;
      _b.set(x + w.ax * sg * w.r, 0.3 * (1 - k) + 0.04, z + w.az * sg * w.r);
      span(tail, _b, m.position);
      tail.visible = true;
    }
    if (kd >= 1 && !w.dropped) {
      w.dropped = true;
      for (const m of weights) {
        const q = m.position;
        dent(this.kit, q.x, q.z, 0.5, 2.9, 0.8);
        this.kit.puff(q.x, 0.2, q.z, { map: smokeTexture(), tint: DUST, opacity: 0.28, s0: 0.35, s1: 0.8, life: 0.5 });
        this.spray.burst(q.x, q.z, 0.1, 0.1, 0.2, 5, [0.8, 1.8], [1.2, 2.2], [0.035, 0.055]);
      }
    }
  }

  clear(): void {
    for (const f of this.flying.values()) f.rig.dispose();
    for (const w of this.wrapped.values()) w.rig.dispose();
    this.flying.clear();
    this.wrapped.clear();
  }

  /** Every material once (vfx/warm.ts): a bola in flight, a wrap through to its weights down, a miss. */
  warm(): void {
    this.fly(-1, 0, 0, 0, 1, 0.016);
    this.end(-1, 0, 1, false);
    this.strike(-2, 0, 0, 0.5, 0, -4);
    this.frame(() => ({ x: 0, z: 0 }), () => true, WRAP + DROP + 0.01);
    this.frame(() => ({ x: 0, z: 0 }), () => true, 0.016);
  }
}
