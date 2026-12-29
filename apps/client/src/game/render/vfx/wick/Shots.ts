// Her shots, Drip (LMB) and Hex Candle (RMB, and its EX, Short Wick) (the approved preview tools/vfx-preview/kits/wick.js,
// take «Воск»): hot wax. Through the wind-up a drop of wax swells in her hand (the Hex Candle's with a wick already
// burning on it), heat drawn in. On the release a flash and a couple of drops flung off. In flight a glossy ivory drop
// with an amber edge (this module draws the projectile's head: no core), a thread of tallow heat behind it, dripping as
// it flies: drops fall and set as spots on the floor along its way. Where it strikes, a splash of hot wax: a flash, a
// ring, drops thrown back that set round the feet. A drip that feeds a burning candle splashes less: its wax flies up
// into the candle (Doom.ts draws that from where it struck).

import * as THREE from "three";
import { onField, type MatchState, type Projectile, type SimEvent, type Unit } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, UP, V, easeOut } from "./engine.ts";
import { Heat, SHOT_Y, aimStrip, type Strip } from "./parts.ts";

export type ShotKind = "drip" | "hex";

/** Her hand the wax swells in: to her right and in front (m), at this height. */
const HAND = { side: 0.35, fwd: 0.5, y: 1.3 };
/**
 * Each shot's look: the drop in the hand (m), heat drawn in (a second), the flash on release (m), drops flung off;
 * in flight the drop (length, width, m), its glow (m, alpha), the heat thread's longest (m), a drip every `every` m
 * (largest m); where it strikes the flash (m), ring (m), drops thrown back.
 */
const LOOK = {
  drip: { hand: 0.2, handGlow: 0.7, gather: 14, flash: 0.8, flung: 2, len: 0.4, w: 0.26, hot: 0.7, glow: 0.8, glowA: 0.35, heat: 1.4, every: 0.7, drip: 0.07, hit: 1.0, ring: 0.6, splash: 7 },
  hex: { hand: 0.34, handGlow: 1.2, gather: 26, flash: 1.3, flung: 4, len: 0.62, w: 0.42, hot: 1, glow: 1.4, glowA: 0.55, heat: 2.2, every: 0.5, drip: 0.09, hit: 1.5, ring: 0.9, splash: 6 },
} as const;
/** The wick burning on the Hex Candle's drop: its size in the hand and in flight (candleFlames' size), where it stands on the drop (m up, m back). */
const WICK = { hand: 0.55, fly: 0.75, up: 0.14, back: 0.12 };
/** How far behind the head the heat thread starts (m), and how long it takes to draw back in (s). */
const TRAIL = { back: 0.1, retract: 0.13 };
/** A fed drip's small splash: the flash (m), drops thrown back. */
const FED = { flash: 0.9, splash: 3 } as const;
/** How far beyond its radius a unit counts as what a shot struck (m): the shot's radius (0.4) and a little more. */
const REACH = 0.5;

interface Flying {
  kind: ShotKind;
  heat: Strip;
  dir: THREE.Vector3;
  dist: number;
  last: number;
  seen: boolean;
}
interface Ending {
  heat: Strip;
  head: THREE.Vector3;
  dir: THREE.Vector3;
  dist: number;
  cap: number;
  t: number;
}

/** A drip that struck an enemy: drawn at the frame's end, once it is known whether it fed a candle. */
export interface Struck {
  foe: number;
  at: THREE.Vector3;
  dir: THREE.Vector3;
}

const _a = V();
const _b = V();

export class Shots {
  private readonly heat: Heat;
  private readonly flying = new Map<number, Flying>();
  private readonly ending: Ending[] = [];
  private readonly gather = new Map<number, { acc: number; seen: boolean }>();

  constructor(private readonly e: Engine) {
    this.heat = new Heat(e.kit);
  }

  // ---------- the wind-up ----------

  /** Every frame of a wind-up (k 0..1): the drop swells in her hand. */
  cast(c: FxCtx, kind: ShotKind, unit: number, x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    if (c.hidden.has(unit)) return;
    const L = LOOK[kind];
    const { e } = this;
    const hand = _a.set(x - dz * HAND.side + dx * HAND.fwd, HAND.y, z + dx * HAND.side + dz * HAND.fwd);
    const focus = c.focus?.(unit);
    if (focus) hand.copy(focus);
    const ee = easeOut(k);
    const sz = L.hand * (0.3 + 0.7 * ee);
    e.drops.ax(hand, _b.set(dx, 0, dz), sz * 1.5, sz, Math.min(1, k * 4), 0.4 + 0.6 * ee);
    e.glow.bb(hand, L.handGlow * ee, 0.45, 0.2);
    if (kind === "hex") e.flame(_b.copy(hand).addScaledVector(UP, sz * 0.45), WICK.hand * ee, Math.min(1, k * 3), 3.3);
    let g = this.gather.get(unit);
    if (!g) this.gather.set(unit, (g = { acc: 0, seen: true }));
    g.seen = true;
    g.acc += L.gather * dt;
    while (g.acc >= 1) {
      g.acc -= 1;
      const o = V(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.5, 0.8));
      const v = o.clone().multiplyScalar(-1 / 0.2);
      const s = v.length();
      e.motes(_b.copy(hand).add(o), { spd: s, dx: v.x / s, dz: v.z / s, cone: 0, vy: v.y, life: 0.2, drag: 0, size: 0.1 });
    }
  }

  // ---------- in flight ----------

  /** Every frame of a shot in flight: its head at (x, z), flying (dx, dz). */
  fly(kind: ShotKind, p: Projectile, x: number, z: number, dx: number, dz: number, dt: number, distance?: number): void {
    const L = LOOK[kind];
    const head = _a.set(x, SHOT_Y, z);
    let f = this.flying.get(p.id);
    if (!f) {
      const dist = Math.max(0, p.dist);
      f = { kind, heat: this.heat.take(), dir: V(dx, 0, dz), dist, last: dist, seen: true };
      this.flying.set(p.id, f);
      this.release(kind, head, f.dir);
    }
    f.seen = true;
    f.dir.set(dx, 0, dz);
    f.dist = distance ?? f.dist + p.speed * dt;
    f.last = Math.min(f.last, f.dist);
    const d = f.dist;
    const { e } = this;
    e.drops.ax(head, f.dir, L.len, L.w, 1, L.hot);
    e.glow.bb(head, L.glow, L.glowA, 0.15);
    if (kind === "hex") e.flame(_b.copy(head).addScaledVector(UP, WICK.up).addScaledVector(f.dir, -WICK.back), WICK.fly, 1, 5.1, 1.2);
    aimStrip(f.heat, _b.copy(head).addScaledVector(f.dir, -TRAIL.back), f.dir, Math.min(d, L.heat), d, 1);
    // It drips as it flies: drops left behind along its way fall and set.
    while (f.last + L.every < d) {
      f.last += L.every;
      const at = _b.copy(head).addScaledVector(f.dir, -(d - f.last));
      e.fling(at, V(rand(-0.4, 0.4), rand(-0.5, 0.4), rand(-0.4, 0.4)).addScaledVector(f.dir, 2), rand(0.05, L.drip), { hot: 0.9 });
    }
  }

  /** The release, on a shot's first frame. */
  private release(kind: ShotKind, at: THREE.Vector3, dir: THREE.Vector3): void {
    const L = LOOK[kind];
    const { e } = this;
    e.pop(at, L.flash, 0.18, { a: 0.8 });
    for (let i = 0; i < L.flung; i++) e.fling(at, V(rand(-1.5, 1.5), rand(1, 2.5), rand(-1.5, 1.5)).addScaledVector(dir, rand(0.5, 2)), rand(0.06, 0.09));
  }

  // ---------- where it lands ----------

  /** A shot stopped at (x, z). A drip on an enemy is handed back, to be drawn once it is known whether it fed a candle. */
  end(kind: ShotKind, ev: Extract<SimEvent, { t: "projectileEnd" }>, c: FxCtx): Struck | null {
    const f = this.flying.get(ev.id);
    const h = V(ev.x, SHOT_Y, ev.z);
    // A shot that ended in the tick it was let go (point-blank) was never flown: its way is from her, and its release is drawn now.
    const dir = f ? f.dir.clone() : fromShooter(c, h, ev.team);
    if (!f) {
      const from = shooter(c, h, ev.team);
      if (from && !c.hidden.has(from.id)) this.release(kind, V(from.x + dir.x * HAND.fwd, SHOT_Y, from.z + dir.z * HAND.fwd), dir);
    }
    if (f) {
      this.flying.delete(ev.id);
      this.ending.push({ heat: f.heat, head: h.clone(), dir: dir.clone(), dist: f.dist, cap: LOOK[kind].heat, t: 0 });
    }
    // Taken in by a mouth or a well: it is gone, not broken on anything.
    if (ev.reason === "swallowed") return null;
    const foe = ev.reason === "hit" ? struck(c.state, ev.x, ev.z, ev.team) : undefined;
    if (foe && c.hidden.has(foe.id)) return null;
    if (foe && kind === "drip") return { foe: foe.id, at: h, dir };
    if (ev.reason === "hit" || ev.reason === "blocked") this.splash(kind, h, dir);
    else {
      // Out of range: the drop falls where it is.
      this.e.fling(h, V(dir.x * 2, 0.5, dir.z * 2), LOOK[kind].w * 0.4, { hot: 0.6 });
    }
    return null;
  }

  /** A splash of hot wax at h: drops thrown back and to the sides fall and set on the floor round the feet. */
  splash(kind: ShotKind, h: THREE.Vector3, dir: THREE.Vector3): void {
    const L = LOOK[kind];
    const { e } = this;
    e.pop(h, L.hit, 0.2, { a: 0.85 });
    e.ring(h, 0.15, L.ring, 0.2, { w: 0.04, a: 0.7 });
    for (let i = 0; i < L.splash; i++) e.fling(h, V(rand(-1, 1), rand(0.3, 1.6), rand(-1, 1)).normalize().multiplyScalar(rand(2, 4)).addScaledVector(dir, -rand(0.5, 1.5)), rand(0.06, 0.1));
    e.motes(h, { n: 8, spd: 4, vy: 0.8, up: 0.4, life: 0.35, grav: 3 });
  }

  /** A drip that fed a candle: a small splash; the rest of its wax flies up into the candle (Doom.feed). */
  fedSplash(h: THREE.Vector3, dir: THREE.Vector3): void {
    const { e } = this;
    e.pop(h, FED.flash, 0.18, { a: 0.7 });
    for (let i = 0; i < FED.splash; i++) e.fling(h, V(rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5)).addScaledVector(dir, -1), rand(0.05, 0.08));
  }

  // ---------- every frame ----------

  /** Before the engine draws: shots gone, heat threads drawing back in. */
  frame(c: FxCtx, dt: number): void {
    this.heat.time = c.time;
    // A shot nobody drew this frame is gone (a round over, a rewind): its thread goes back to the pool.
    for (const [id, f] of this.flying) {
      if (!f.seen) {
        this.heat.give(f.heat);
        this.flying.delete(id);
      } else f.seen = false;
    }
    for (let i = this.ending.length - 1; i >= 0; i--) {
      const x = this.ending[i]!;
      x.t += dt;
      const k = x.t / TRAIL.retract;
      if (k >= 1) {
        this.heat.give(x.heat);
        this.ending.splice(i, 1);
        continue;
      }
      aimStrip(x.heat, _a.copy(x.head).addScaledVector(x.dir, -TRAIL.back), x.dir, Math.min(x.dist, x.cap) * (1 - k), x.dist, (1 - k) ** 1.3);
    }
    for (const [id, g] of this.gather) {
      if (!g.seen) this.gather.delete(id);
      else g.seen = false;
    }
  }

  clear(): void {
    for (const f of this.flying.values()) this.heat.give(f.heat);
    this.flying.clear();
    for (const x of this.ending) this.heat.give(x.heat);
    this.ending.length = 0;
    this.gather.clear();
  }

  /** Every part once on the warm-up's kit: both wind-ups, a heat thread, a release and a splash. */
  warm(c: FxCtx): void {
    const at = V(0, SHOT_Y, 0);
    const dir = V(0, 0, 1);
    this.cast(c, "drip", -1, 0, 0, 0, 1, 0.5, 0.016);
    this.cast(c, "hex", -2, 0, 0, 0, 1, 0.5, 0.016);
    const s = this.heat.take();
    aimStrip(s, at, dir, 2, 2, 1);
    this.release("hex", at, dir);
    this.splash("hex", at, dir);
  }
}

/** The enemy of team `team` a shot ending at (x, z) struck: the nearest on the field within reach. */
function struck(state: MatchState, x: number, z: number, team: 0 | 1): Unit | undefined {
  let best: Unit | undefined;
  let bd = Infinity;
  for (const u of state.units) {
    if (u.team === team || !onField(u)) continue;
    const d = Math.hypot(u.x - x, u.z - z) - u.radius;
    if (d < REACH && d < bd) {
      bd = d;
      best = u;
    }
  }
  return best;
}

/** The champion of team `team` nearest to where a shot ended: who let it go. */
function shooter(c: FxCtx, h: THREE.Vector3, team: 0 | 1): Unit | undefined {
  let best: Unit | undefined;
  let bd = Infinity;
  for (const u of c.state.units) {
    if (u.team !== team || u.kind !== "champion" || !onField(u)) continue;
    const d = Math.hypot(h.x - u.x, h.z - u.z);
    if (d < bd) {
      bd = d;
      best = u;
    }
  }
  return best;
}

/** The way a shot that was never flown went: from who let it go to where it ended (+z when they stand on it). */
function fromShooter(c: FxCtx, h: THREE.Vector3, team: 0 | 1): THREE.Vector3 {
  const u = shooter(c, h, team);
  const d = V(0, 0, 1);
  if (!u) return d;
  const dx = h.x - u.x;
  const dz = h.z - u.z;
  const m = Math.hypot(dx, dz);
  return m > 1e-3 ? d.set(dx / m, 0, dz / m) : d;
}
