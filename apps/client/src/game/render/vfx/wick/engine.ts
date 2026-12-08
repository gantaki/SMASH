// What every effect of Tenebra's is made of (the approved preview tools/vfx-preview/kits/wick.js, its `engine`): the
// instanced quads (her flame's glows, rings, embers and flames; wax drops in flight, spots of wax setting on the floor)
// and what lives a moment: flashes, rings, embers, drops that fall and set, drops thrown in an arc to a body (a feed
// into the candle, the drain back to her), a flame flaring, wax running down a body, a pool spreading round the feet.
// Shots and wind-ups put their quads in before frame(), which steps the rest, draws the frame's quads and starts the
// next frame's lists. Everything fades out softly (`tail`), never cut at the end of its life.

import * as THREE from "three";
import { onField, type MatchState, type Unit } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { EmitOptions } from "../../Particles.ts";
import type { Kit } from "../kit.ts";
import type { FxCtx } from "../kits.ts";
import { FLAME, POOL_R, Quads, RGBS, WAX, pool, type Pool } from "./parts.ts";

export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0);
const DOWN = V(0, -1, 0);

export const clamp01 = (k: number): number => (k < 0 ? 0 : k > 1 ? 1 : k);
export const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
/** 1 until `from`, then easing out to 0 at 1: how everything here fades (no linear cut at the end of a life). */
export const tail = (k: number, from = 0.5): number => {
  const x = clamp01((k - from) / (1 - from));
  return 1 - x * x * (3 - 2 * x);
};

/** The most of each part drawn in one frame (two of her on the field, a drip every 0.7 s each, a burst's dozen drops). */
const MAX = { glows: 160, rings: 48, embers: 160, flames: 48, drops: 160, spots: 128 };
/** Pools of wax made once: more bursts at once than this and the oldest is not drawn. */
const POOLS = 3;
/** A drop's fall (m/s²), and the height it sets at when it meets the floor (m). */
const FALL = 11;
const FLOOR = 0.04;
/** A flame of hers drawn `size` 1 is this tall (m): candleFlames' height. */
const FLAME_H = 0.4;
/** A run of wax down a body: where it starts (m above the floor), how far out from the centre at a radius of 0.7, how long it lives (s). */
const RUN = { top: 1.95, out: 0.43, life: 1.15 };

/** Somewhere a drop is thrown to: a point, or a place on a unit (followed while it flies). */
export type Target = THREE.Vector3 | { unit: number; y: number; side?: number; fwd?: number };

interface Pop {
  p: THREE.Vector3;
  size: number;
  life: number;
  age: number;
  hot: number;
  a: number;
}
interface Ring {
  p: THREE.Vector3;
  r0: number;
  r1: number;
  life: number;
  age: number;
  w: number;
  a: number;
  hot: number;
}
interface Ember {
  p: THREE.Vector3;
  v: THREE.Vector3;
  len: number;
  w: number;
  life: number;
  age: number;
  hot: number;
}
interface Drop {
  p: THREE.Vector3;
  v: THREE.Vector3;
  size: number;
  hot: number;
  set: number;
  age: number;
}
interface Spot {
  p: THREE.Vector3;
  size: number;
  life: number;
  age: number;
  hot: number;
  rot: number;
}
interface Arc {
  a: THREE.Vector3;
  p: THREE.Vector3;
  to: Target;
  /** Where the target was last seen (it may leave the field while the drop flies). */
  last: THREE.Vector3;
  dur: number;
  lift: number;
  age: number;
  size: number;
  hot: number;
  glow: number;
  /** The unit the drop is seen on (fog of war): hidden with it. */
  on: number;
  arrive: ((c: FxCtx) => void) | null;
}
interface Flare {
  p: THREE.Vector3;
  size: number;
  peak: number;
  life: number;
  age: number;
  seed: number;
  flare: number;
}
interface Run {
  unit: number;
  at: THREE.Vector3;
  ang: number;
  y1: number;
  w: number;
  sp: number;
  out: number;
  age: number;
}
interface Pooled {
  m: Pool;
  life: number;
  age: number;
  r: number;
  unit: number;
}

export interface ArcOpts {
  size?: number;
  hot?: number;
  /** A glow round the drop (m; 0 none). */
  glow?: number;
  delay?: number;
  /** The unit it is seen on (hidden with it), else the target's. */
  on?: number;
  /** When it gets there, with this frame's context. */
  arrive?: (c: FxCtx) => void;
}

const _a = V();
const _b = V();
const _c = V();

export class Engine {
  readonly glow: Quads;
  readonly rings: Quads;
  readonly embersSet: Quads;
  readonly flames: Quads;
  readonly flamesAx: Quads;
  readonly drops: Quads;
  readonly spots: Quads;
  private readonly sets: readonly Quads[];
  private readonly poolList: Pool[];
  private readonly pops: Pop[] = [];
  private readonly ringList: Ring[] = [];
  private readonly embers: Ember[] = [];
  private readonly dropList: Drop[] = [];
  private readonly spotList: Spot[] = [];
  private readonly arcs: Arc[] = [];
  private readonly flares: Flare[] = [];
  private readonly runs: Run[] = [];
  private readonly pooled: Pooled[] = [];
  private state: MatchState | null = null;
  private ctx: FxCtx | null = null;

  constructor(readonly kit: Kit) {
    this.glow = new Quads(kit, "glow", MAX.glows, FLAME, { gain: 1.3, order: 6 });
    this.rings = new Quads(kit, "ring", MAX.rings, FLAME, { gain: 1.2, order: 5 });
    this.embersSet = new Quads(kit, "streak", MAX.embers, FLAME, { gain: 1.4, order: 7 });
    this.flames = new Quads(kit, "flame", MAX.flames, FLAME, { order: 9 });
    this.flamesAx = new Quads(kit, "flameAx", MAX.flames, FLAME, { order: 9 });
    this.drops = new Quads(kit, "drop", MAX.drops, WAX, { order: 8 });
    this.spots = new Quads(kit, "spot", MAX.spots, WAX, { order: 1 });
    this.sets = [this.glow, this.rings, this.embersSet, this.flames, this.flamesAx, this.drops, this.spots];
    this.poolList = Array.from({ length: POOLS }, () => pool(kit));
  }

  // ---------- this frame's quads ----------

  /** A flame of hers standing on p (`size` as candleFlames' size: 1 is 0.4 m tall), `flare` above 1 wider and hotter. */
  flame(p: THREE.Vector3, size: number, a = 1, seed = 0, flare = 1): void {
    this.flames.bb(p, (FLAME_H * size) / 0.74, a, seed, 0, flare);
  }

  /** Her flame laid along a flight (wick at the back, point trailing behind `dir`), L long. */
  flameAlong(head: THREE.Vector3, dir: THREE.Vector3, L: number, seed = 2.1): void {
    _c.copy(dir).negate();
    this.flamesAx.ax(_b.copy(head).addScaledVector(dir, -(0.5 - 0.22) * L), _c, L, L, 1, seed);
  }

  /** A drop of wax along `dir` this frame: head at p, `size` wide, `hot` its amber edge. */
  drop(p: THREE.Vector3, dir: THREE.Vector3, size: number, a = 1, hot = 0.8): void {
    this.drops.ax(p, dir, size * 1.6, size, a, hot);
  }

  // ---------- what lives a moment ----------

  /** A glow that blooms and goes. */
  pop(p: THREE.Vector3, size: number, life: number, o: { hot?: number; a?: number; delay?: number } = {}): void {
    this.pops.push({ p: p.clone(), size, life, age: -(o.delay ?? 0), hot: o.hot ?? 1, a: o.a ?? 1 });
  }

  /** A thin ring in the air, facing the camera: from r0 to r1 (m) in `life` s, its line `w` m wide. */
  ring(p: THREE.Vector3, r0: number, r1: number, life: number, o: { w?: number; a?: number; hot?: number } = {}): void {
    this.ringList.push({ p: p.clone(), r0, r1, life, age: 0, w: o.w ?? 0.05, a: o.a ?? 0.9, hot: o.hot ?? 0.2 });
  }

  /** Embers: quick sparks streaking out that slow, lift a little and fade. */
  ember(p: THREE.Vector3, n: number, o: { spd?: readonly [number, number]; up?: number; away?: THREE.Vector3 } = {}): void {
    const spd = o.spd ?? [3, 7];
    for (let i = 0; i < n; i++) {
      const v = V(rand(-1, 1), rand(-0.3, 1) + (o.up ?? 0.4), rand(-1, 1)).normalize().multiplyScalar(rand(spd[0], spd[1]));
      if (o.away) v.addScaledVector(o.away, rand(1, 3));
      this.embers.push({ p: p.clone(), v, len: rand(0.16, 0.28), w: 0.09, life: rand(0.3, 0.5), age: 0, hot: rand(0.2, 0.9) });
    }
  }

  /** A drop of wax flung from p with v: it falls, and where it meets the floor it sets as a spot that cools and goes in `set` s. */
  fling(p: THREE.Vector3, v: THREE.Vector3, size: number, o: { hot?: number; set?: number; delay?: number } = {}): void {
    this.dropList.push({ p: p.clone(), v, size, hot: o.hot ?? 0.8, set: o.set ?? 1.4, age: -(o.delay ?? 0) });
  }

  /** A drop thrown from `a` to `to` in `dur` s, rising `lift` m in its middle; `arrive` when it gets there. */
  arc(a: THREE.Vector3, to: Target, dur: number, lift: number, o: ArcOpts = {}): void {
    // Where the target is now: a drop thrown at a unit already gone flies to where it was last seen, not nowhere.
    const last = to instanceof THREE.Vector3 ? to.clone() : this.at(to, a.clone());
    const on = o.on ?? (to instanceof THREE.Vector3 ? -1 : to.unit);
    this.arcs.push({ a: a.clone(), p: a.clone(), to, last, dur, lift, age: -(o.delay ?? 0), size: o.size ?? 0.08, hot: o.hot ?? 0.9, glow: o.glow ?? 0, on, arrive: o.arrive ?? null });
  }

  /** Her flame at p flaring: from `size` up to `size` × (1 + `peak`) and gone in `life` s, `flare` wider and hotter. */
  flareAt(p: THREE.Vector3, size: number, peak: number, life: number, seed = 0, flare = 2.2): void {
    this.flares.push({ p: p.clone(), size, peak, life, age: 0, seed, flare });
  }

  /** A run of molten wax down unit `u`'s body on side `ang` (rad, facing convention) to `y1` m, `w` wide, slowing to a stop by `sp` of its life. */
  run(u: Unit, at: { x: number; z: number }, ang: number, y1: number, w: number, sp: number, delay = 0): void {
    this.runs.push({ unit: u.id, at: V(at.x, 0, at.z), ang, y1, w, sp, out: RUN.out * (u.radius / 0.7), age: -delay });
  }

  /** A pool of wax spreading round (x, z) to `r` m on unit `unit`'s floor (hidden with it), setting over `life` s, after `delay`. */
  spill(x: number, z: number, r: number, life: number, unit: number, delay = 0): void {
    const free = this.poolList.find((m) => !m.visible) ?? this.pooled.shift()?.m;
    if (!free) return;
    free.position.set(x, 0.025, z);
    free.material.uniforms.uSeed!.value = rand(0, 40);
    free.material.uniforms.uA!.value = 0;
    free.visible = true;
    this.pooled.push({ m: free, life, age: -delay, r: r / POOL_R, unit });
  }

  /** Motes of her flame (the particle cloud). */
  motes(p: THREE.Vector3, o: Omit<EmitOptions, "col">): void {
    this.kit.particles.emit(p.x, p.y, p.z, { col: RGBS.hot, col2: RGBS.deep, size: 0.13, life: 0.4, drag: 3, ...o });
  }

  /** Where a unit is drawn this frame (its last place once it has left the field), with height y and an offset turned with its aim. */
  at(t: Target, out: THREE.Vector3, last?: THREE.Vector3): THREE.Vector3 {
    if (t instanceof THREE.Vector3) return out.copy(t);
    const u = this.state?.units.find((x) => x.id === t.unit);
    if (!u || !onField(u) || !this.ctx) return out.copy(last ?? out);
    const p = this.ctx.pos(u);
    out.set(p.x, t.y, p.z);
    if (t.side || t.fwd) {
      const aim = "aim" in u ? (u.aim as { x: number; z: number }) : null;
      const f = aim ? Math.atan2(aim.x - u.x, aim.z - u.z) : 0;
      const fx = Math.sin(f);
      const fz = Math.cos(f);
      out.x += fx * (t.fwd ?? 0) + fz * (t.side ?? 0);
      out.z += fz * (t.fwd ?? 0) - fx * (t.side ?? 0);
    }
    if (last) last.copy(out);
    return out;
  }

  // ---------- every frame ----------

  /** Steps what lives, draws this frame's quads, and starts the next frame's lists. */
  frame(c: FxCtx, dt: number): void {
    this.state = c.state;
    this.ctx = c;
    this.flames.time = c.time;
    this.flamesAx.time = c.time;
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const r = this.arcs[i]!;
      r.age += dt;
      if (r.age < 0) continue;
      const k = r.age / r.dur;
      if (k >= 1) {
        this.arcs.splice(i, 1);
        r.arrive?.(c);
        continue;
      }
      const to = this.at(r.to, _a, r.last);
      const x = easeOut(k) * 0.4 + k * 0.6;
      _b.copy(r.p);
      r.p.copy(r.a).lerp(to, x);
      r.p.y += Math.sin(Math.PI * x) * r.lift;
      if (r.on >= 0 && c.hidden.has(r.on)) continue;
      _b.subVectors(r.p, _b);
      if (_b.lengthSq() < 1e-10) _b.copy(UP);
      this.drop(r.p, _b, r.size, 1, r.hot);
      if (r.glow > 0) this.glow.bb(r.p, r.glow, 0.6, 0.6);
    }
    for (let i = this.dropList.length - 1; i >= 0; i--) {
      const d = this.dropList[i]!;
      d.age += dt;
      if (d.age < 0) continue;
      d.v.y -= FALL * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y <= FLOOR) {
        this.dropList.splice(i, 1);
        this.spotList.push({ p: d.p.clone().setY(0.03), size: d.size * rand(1.8, 2.6), life: d.set, age: 0, hot: d.hot, rot: rand(0, TAU) });
        continue;
      }
      this.drop(d.p, d.v, d.size, 1, d.hot);
    }
    for (let i = this.spotList.length - 1; i >= 0; i--) {
      const s = this.spotList[i]!;
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) {
        this.spotList.splice(i, 1);
        continue;
      }
      this.spots.bb(s.p, s.size * (0.7 + 0.3 * easeOut(Math.min(1, k * 6))), tail(k, 0.45), s.hot * (1 - k) ** 1.5, s.rot);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i]!;
      p.age += dt;
      if (p.age < 0) continue;
      const k = p.age / p.life;
      if (k >= 1) {
        this.pops.splice(i, 1);
        continue;
      }
      this.glow.bb(p.p, p.size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))), p.a * tail(k, 0) ** 1.2, p.hot * (1 - k));
    }
    for (let i = this.ringList.length - 1; i >= 0; i--) {
      const r = this.ringList[i]!;
      r.age += dt;
      const k = r.age / r.life;
      if (k >= 1) {
        this.ringList.splice(i, 1);
        continue;
      }
      const rad = r.r0 + (r.r1 - r.r0) * easeOut(k);
      this.rings.bb(r.p, (rad * 2) / 0.86, r.a * (k < 0.12 ? 0.4 + 5 * k : tail(k, 0.12) ** 1.2), r.hot, 0, r.w / rad);
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const s = this.embers[i]!;
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) {
        this.embers.splice(i, 1);
        continue;
      }
      s.v.multiplyScalar(Math.exp(-5 * dt));
      s.v.y += 1.2 * dt;
      s.p.addScaledVector(s.v, dt);
      this.embersSet.ax(s.p, s.v, s.len * (1 - 0.6 * k), s.w, tail(k, 0.15) ** 1.5, s.hot);
    }
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i]!;
      f.age += dt;
      const k = f.age / f.life;
      if (k >= 1) {
        this.flares.splice(i, 1);
        continue;
      }
      this.flame(f.p, f.size * (1 + f.peak * Math.sin(Math.PI * Math.min(1, k * 1.4))), tail(k, 0.5), f.seed, f.flare);
    }
    this.stepRuns(c, dt);
    for (let i = this.pooled.length - 1; i >= 0; i--) {
      const x = this.pooled[i]!;
      x.age += dt;
      if (x.age < 0) continue;
      const k = x.age / x.life;
      if (k >= 1) {
        x.m.visible = false;
        this.pooled.splice(i, 1);
        continue;
      }
      const u = x.m.material.uniforms;
      u.uR!.value = x.r * easeOut(Math.min(1, k * 3));
      u.uHeat!.value = (1 - k) ** 1.5;
      u.uA!.value = c.hidden.has(x.unit) ? 0 : tail(k, 0.6);
    }
    for (const s of this.sets) s.end();
    // The next frame's shots and wind-ups are drawn before its frame(): the lists start again here.
    for (const s of this.sets) s.begin();
  }

  /** Runs of wax follow the body they run down, and are hidden with it (fog of war). */
  private stepRuns(c: FxCtx, dt: number): void {
    for (let i = this.runs.length - 1; i >= 0; i--) {
      const r = this.runs[i]!;
      r.age += dt;
      if (r.age < 0) continue;
      const k = r.age / RUN.life;
      if (k >= 1) {
        this.runs.splice(i, 1);
        continue;
      }
      const u = c.state.units.find((x) => x.id === r.unit);
      if (u && onField(u)) {
        const p = c.pos(u);
        r.at.set(p.x, 0, p.z);
      }
      if (c.hidden.has(r.unit)) continue;
      const q = easeOut(Math.min(1, k / r.sp));
      const y = RUN.top - (RUN.top - r.y1) * q;
      const len = 0.12 + (RUN.top - y) * 0.55;
      _a.set(r.at.x + Math.sin(r.ang) * r.out, y + len * 0.5, r.at.z + Math.cos(r.ang) * r.out);
      this.drops.ax(_a, DOWN, len, r.w, tail(k, 0.6), 0.9 * (1 - q));
    }
  }

  clear(): void {
    this.pops.length = 0;
    this.ringList.length = 0;
    this.embers.length = 0;
    this.dropList.length = 0;
    this.spotList.length = 0;
    this.arcs.length = 0;
    this.flares.length = 0;
    this.runs.length = 0;
    for (const x of this.pooled) x.m.visible = false;
    this.pooled.length = 0;
    for (const s of this.sets) {
      s.begin();
      s.end();
    }
  }

  /** Every part once, drawn, so each program compiles on the warm-up's kit (vfx/warm.ts makes all of it visible). */
  warm(): void {
    const at = V(0, 1.2, 0);
    const dir = V(0, 0, 1);
    this.flame(at, 1);
    this.flameAlong(at, dir, 0.4);
    this.drop(at, dir, 0.1);
    this.spots.bb(V(0, 0.03, 0), 0.3);
    this.glow.bb(at, 1);
    this.rings.bb(at, 1, 1, 0, 0, 0.05);
    this.embersSet.ax(at, dir, 0.2, 0.09);
    for (const s of this.sets) s.end();
    for (const m of this.poolList) {
      m.visible = true;
      m.material.uniforms.uA!.value = 1;
      m.material.uniforms.uR!.value = 0.5;
    }
  }
}
