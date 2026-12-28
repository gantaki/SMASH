// Phalena's Vigil (code effect `hush_vigil`). She raises her lantern: huge wings of lantern light with their eye-spots
// open on the floor round her and breathe slowly as a whole, a soft column of light rises from her, and the circle is
// a pool of light with shadows of dust drifting over it. Pollen rises all over the circle. Every tick, a quiet ring
// breathed out from her to its edge; an ally inside gets motes (their regen is drawn in her palette by the module), an
// enemy gets ash settling on it; slowed, ash and olive dust drag at its feet. The end: the wings fold, the light dies,
// the pollen goes up.

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { count, easeOut3, lightPool, mats, motes, pillar, setU, wave, wingFloor, type Dust, type FloorMesh, type Pal, type Pools, type Wings } from "./parts.ts";

/** The wings on the floor: their span as a share of the circle's diameter, how far up-screen (−z, m) they sit. */
const WINGS = { span: 0.94, back: 0.6, open: 0.3, fold: 0.35, breath: 0.04 };
/** Seconds the light takes to come on and to die. */
const LIGHT = { on: 0.25, off: 0.45 };
/** The column of light: radius, height (m), how fast its wisps rise. */
const COLUMN = { r: 0.45, h: 3.2, rise: 0.5, a: 0.32 };
/** The pool: how strong, its body (the wings carry most of the light). */
const POOL = { a: 0.85, k: 0.6, body: 0.35 };
/** Pollen rising over the circle (a second); ash settling on a slowed foe every this many seconds. */
const POLLEN = 70;
const SLOWED = { ash: 0.12, fall: 24 };

interface View {
  pool: FloorMesh;
  wings: ReturnType<typeof wingFloor>;
  column: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  x: number;
  z: number;
  r: number;
  /** Seconds since the channel began; seconds since it ended (−1 while it holds). */
  s: number;
  span: number;
  end: number;
  frame: number;
  p: Pal;
}

export class Vigil {
  private readonly views = new Map<number, View>();
  private readonly ash = new Map<number, number>();

  constructor(
    private readonly kit: Kit,
    private readonly pools: Pools,
  ) {}

  /** The channel began at (x, z), her lantern raised at (hx, hy, hz). */
  open(x: number, z: number, r: number, hx: number, hy: number, hz: number, p: Pal): void {
    this.pools.glow.flare(hx, hy + 0.3, hz, 2.4, 0.25, p.hot);
    wave(this.kit, p, x, z, 0.5, r, 0.55, 0.3, 0.6);
  }

  /** Channelling at (x, z) over a circle of radius `r`: every frame. */
  hold(unit: number, x: number, z: number, r: number, p: Pal, w: Wings, frame: number, dt: number, left = Infinity): void {
    let v = this.views.get(unit);
    if (!v) {
      const pool = lightPool(p, r, { body: POOL.body });
      setU(pool, "uFill", 1);
      setU(pool, "uK", POOL.k);
      const wings = wingFloor(w);
      const column = pillar(p, COLUMN.rise);
      column.scale.set(COLUMN.r, COLUMN.h, COLUMN.r);
      this.kit.group.add(pool, wings.group, column);
      this.views.set(unit, (v = { pool, wings, column, x, z, r, s: 0, span: 0, end: -1, frame, p }));
    } else v.s += dt;
    Object.assign(v, { x, z, r, frame, end: -1 });
    // Fold towards sleep before the last pulse. Retain the last span on an interruption.
    const closing = 1 - Math.min(1, Math.max(0, left / 0.4));
    v.span = easeOut3(v.s / WINGS.open) * (1 - 0.78 * closing * closing);
  }

  /** A tick at (x, z): a quiet ring breathed out to the edge; `allies` and `foes` inside, where each is drawn. */
  tick(x: number, z: number, r: number, allies: { x: number; z: number }[], foes: { x: number; z: number }[], p: Pal, d: Dust): void {
    wave(this.kit, p, x, z, 0.8, r, 0.5, 0.2, 0.28);
    for (const a of allies) motes(this.kit, p, a.x, 1, a.z, { n: 8, spd: 0.6, vy: 1, col2: p.fox, life: 0.8, size: 0.15, jit: 0.5 });
    for (const f of foes) this.pools.ash.puff(f.x, 1.7, f.z, 0, -0.5, 0, 0.8, 0.5, 1, 0.3, d.dust);
  }

  /** A foe slowed by her Vigil at (x, z): ash settles on it, olive dust drags at its feet. Every frame. */
  slowed(unit: number, x: number, z: number, p: Pal, d: Dust, dt: number): void {
    const t = (this.ash.get(unit) ?? 0) + dt;
    this.ash.set(unit, t >= SLOWED.ash ? 0 : t);
    if (t >= SLOWED.ash) this.pools.ash.puff(x + rand(-0.4, 0.4), 0.25, z + rand(-0.2, 0.5), 0, 0.1, 0.3, 0.7, 0.3, 0.7, 0.28, d.dust);
    for (let i = count(SLOWED.fall, dt); i > 0; i--) this.kit.particles.emit(x + rand(-0.4, 0.4), rand(1.2, 2), z + rand(-0.3, 0.3), { spd: 0, vy: -0.8, grav: 1, col: d.ash, col2: p.olive, life: 0.6, size: 0.13 });
  }

  /** Forgets the ash timers of units no longer slowed. */
  retain(slowed: ReadonlySet<number>): void {
    for (const id of this.ash.keys()) if (!slowed.has(id)) this.ash.delete(id);
  }

  /** Every frame, after the holds: draws each Vigil, folds those not held this frame. `hidden`: units the fog hides. */
  frame(frame: number, hidden: ReadonlySet<number>, time: number, dt: number): void {
    for (const [id, v] of this.views) {
      if (v.frame !== frame && v.end < 0) {
        v.end = 0;
        // The end: the pollen goes up.
        if (!hidden.has(id)) motes(this.kit, v.p, v.x, 1.5, v.z, { n: 30, spd: 1.2, vy: 1.6, drag: 1, life: 1.1, size: 0.15, jit: 2 });
      } else if (v.end >= 0) v.end += dt;
      const on = v.end < 0;
      const life = on ? Math.min(1, v.s / LIGHT.on) : Math.max(0, 1 - v.end / LIGHT.off);
      if (life <= 0 && !on) {
        this.drop(id, v);
        continue;
      }
      const seen = !hidden.has(id);
      v.pool.visible = v.column.visible = v.wings.group.visible = seen;
      if (!seen) continue;
      v.pool.position.set(v.x, 0.04, v.z);
      setU(v.pool, "uA", POOL.a * life);
      setU(v.pool, "uTime", time);
      v.column.position.set(v.x, 0, v.z);
      setU(v.column, "uA", COLUMN.a * life);
      setU(v.column, "uTime", time);
      // The wings: opened over a moment, breathing slowly as a whole; folded at the end.
      const open = v.span * (on ? 1 : Math.max(0, 1 - v.end / WINGS.fold));
      const breath = 1 + WINGS.breath * Math.sin(v.s * 2.4);
      const span = v.r * 2 * WINGS.span;
      v.wings.group.position.set(v.x, 0.05, v.z - WINGS.back);
      v.wings.group.scale.set(Math.max(0.01, span * open * breath), 1, span * (0.75 + 0.25 * open));
      v.wings.ash.opacity = 0.8 * life;
      v.wings.light.opacity = 0.5 * life;
      if (on) {
        for (let i = count(POLLEN, dt); i > 0; i--) {
          const a = rand(0, TAU);
          const q = Math.sqrt(Math.random()) * v.r;
          motes(this.kit, v.p, v.x + Math.cos(a) * q, 0.15, v.z + Math.sin(a) * q, { spd: 0.05, vy: rand(0.5, 0.9), life: 1.4, size: rand(0.1, 0.16), drag: 0.3, col2: v.p.fox });
        }
      }
    }
  }

  private drop(id: number, v: View): void {
    this.kit.group.remove(v.pool, v.wings.group, v.column);
    for (const m of [...mats(v.pool), v.wings.ash, v.wings.light, v.column.material]) m.dispose();
    this.views.delete(id);
  }

  clear(): void {
    for (const [id, v] of this.views) this.drop(id, v);
    this.ash.clear();
  }

  warm(p: Pal, d: Dust, w: Wings): void {
    this.open(0, 0, 5, 0, 1.5, 0.5, p);
    this.hold(-1, 0, 0, 5, p, w, 0, 0);
    this.frame(0, new Set(), 0, 0.1);
    this.tick(0, 0, 5, [{ x: 1, z: 0 }], [{ x: -1, z: 0 }], p, d);
  }
}
