// Slip, her Space (the approved preview tools/vfx-preview/kits/fold_kit.js, take «Стая журавликов»).
// Through the 0.3 s wind-up she comes apart from the head down into a flock of sixteen small paper cranes that swirl
// round her, wings beating; by the end of it she is gone, there is only the flock (her body is hidden through
// `presence`). At the blink the flock streams to the spot in two curving arms, a short crease of light behind each
// crane, circles it and folds back into her from the feet up, over about the 0.3 s she is Immaterial after; the last
// crane in, a soft flash. Called off before the blink, the flock folds back into her where she stands.

import * as THREE from "three";
import { abilityById } from "@smash/content";
import type { SimEvent } from "@smash/sim";
import { rand, TAU } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Flock, V, clamp01, craneGeo, easeIn, lerp, sideOf, smooth, type Paper } from "./engine.ts";

/** The flock: cranes, the height of her body (m), the swirl's radius at first and full (m), its spin (rad/s), each crane's scale. */
const FLOCK = { n: 16, h: 1.75, r0: 0.45, r1: 0.95, spin: 9, scale: 0.55 };
/** Her wind-up (s, the ability's castTime) and the share of it she takes to come apart. */
// The wind-up is Slip's own (content); she is gone by `apart` of it.
const CAST = { time: abilityById("fold.slip")?.castTime ?? 0, apart: 0.85 };
/** After the blink: the spread of the cranes' leaving (s), the flight to the spot (s), the circling in (s), the arc (m). */
const FLY = { spread: 0.1, go: 0.14, gather: 0.13, lift: 0.9, swing: 0.7 };
/** A crane's wing beat (rad/s). Two poses, wings up and down: each crane shows one by its own beat. */
const BEAT = 24;

interface Bird {
  i: number;
  ang: number;
  side: number;
  ph: number;
  r: number;
}
interface Slipping {
  /** Seconds since the wind-up began. */
  t: number;
  /** When the blink came (s since the wind-up began), and from where to where; null before it. */
  blink: { t: number; from: THREE.Vector3; to: THREE.Vector3 } | null;
  /** Where she is while winding up (follows her: she can walk). */
  at: THREE.Vector3;
  seen: boolean;
  popped: boolean;
}

const _w = V();
const _w2 = V();

export class Slip {
  private readonly up: Flock;
  private readonly down: Flock;
  private readonly birds: Bird[];
  private readonly on = new Map<number, Slipping>();

  constructor(private readonly p: Paper) {
    this.up = new Flock(p.kit, craneGeo(0.75), p.mats, FLOCK.n * 2);
    this.down = new Flock(p.kit, craneGeo(-0.25), p.mats, FLOCK.n * 2);
    this.birds = Array.from({ length: FLOCK.n }, (_, i) => ({ i, ang: i * 2.4, side: i % 2 ? 1 : -1, ph: rand(0, TAU), r: rand(0.85, 1.15) }));
  }

  /** Bird i's times (s since the wind-up began): out of her (top first), off to the spot, there, inside her again (feet first). */
  private times(s: Slipping, b: Bird): { out: number; go: number; at: number; enter: number } {
    const q = b.i / FLOCK.n;
    const out = CAST.time * CAST.apart * q;
    const tb = s.blink?.t ?? Infinity;
    const go = Math.max(tb, out + 0.02) + FLY.spread * q;
    return { out, go, at: go + FLY.go, enter: go + FLY.go + FLY.gather };
  }

  private orbit(c: THREE.Vector3, b: Bird, tt: number, r: number, y: number, out: THREE.Vector3): THREE.Vector3 {
    const a = b.ang + FLOCK.spin * tt;
    return out.set(c.x + Math.cos(a) * r * b.r, y, c.z + Math.sin(a) * r * b.r);
  }

  /** Where bird b is at t (s since the wind-up began), and how large; null while it is inside her. */
  private where(s: Slipping, b: Bird, t: number, out: THREE.Vector3): { s: number; fly: boolean } | null {
    const T = this.times(s, b);
    const q = b.i / FLOCK.n;
    const yOut = FLOCK.h * (1 - q) * 0.95 + 0.05;
    const yIn = 0.15 + (FLOCK.h - 0.25) * q;
    const from = s.blink?.from ?? s.at;
    const pA = (tt: number, o: THREE.Vector3): THREE.Vector3 =>
      this.orbit(from, b, tt - T.out, lerp(FLOCK.r0, FLOCK.r1, clamp01((tt - T.out) / 0.2)), yOut + 0.35 * clamp01((tt - T.out) / 0.25), o);
    const pC = (tt: number, o: THREE.Vector3): THREE.Vector3 => {
      const k = clamp01((tt - T.at) / FLY.gather);
      return this.orbit(s.blink!.to, b, tt - T.at + 0.4, lerp(FLOCK.r1, 0.12, easeIn(k)), lerp(yOut + 0.2, yIn, k), o);
    };
    if (t < T.out) return null;
    if (t < T.go || !s.blink) {
      pA(t, out);
      return { s: Math.min(1, (t - T.out) / 0.06), fly: false };
    }
    if (t < T.at) {
      const k = (t - T.go) / FLY.go;
      const a = pA(T.go, V());
      const z = pC(T.at, V());
      const d = z.clone().sub(a).setY(0);
      const sw = d.lengthSq() > 1e-6 ? sideOf(d.normalize()).multiplyScalar(b.side * FLY.swing * Math.sin(Math.PI * k)) : V();
      out.copy(a).lerp(z, smooth(k)).add(sw);
      out.y += FLY.lift * Math.sin(Math.PI * k);
      return { s: 1, fly: true };
    }
    if (t < T.enter) {
      pC(t, out);
      return { s: 1 - 0.7 * easeIn((t - T.at) / FLY.gather), fly: false };
    }
    return null;
  }

  /** Every frame of her wind-up. */
  cast(c: FxCtx, unit: number, x: number, z: number, dt: number): void {
    let s = this.on.get(unit);
    if (!s || s.blink) {
      if (!s) this.p.pop(V(x, FLOCK.h, z), 0.8, 0.18, 0.8, 0.6);
      this.on.set(unit, (s = { t: 0, blink: null, at: V(x, 0, z), seen: true, popped: false }));
    } else s.t += dt;
    s.at.set(x, 0, z);
    s.seen = true;
    void c;
  }

  /** The blink: she is at (toX, toZ) now. */
  blink(e: Extract<SimEvent, { t: "blink" }>): void {
    const s = this.on.get(e.unit) ?? { t: CAST.time, blink: null, at: V(e.fromX, 0, e.fromZ), seen: true, popped: false };
    s.t = Math.max(s.t, CAST.time);
    s.blink = { t: s.t, from: V(e.fromX, 0, e.fromZ), to: V(e.toX, 0, e.toZ) };
    this.on.set(e.unit, s);
  }

  /** Her wind-up called off: the flock folds back into her where she stands. */
  cancel(unit: number): void {
    const s = this.on.get(unit);
    if (!s || s.blink) return;
    s.blink = { t: s.t, from: s.at.clone(), to: s.at.clone() };
  }

  /** How much of her body is shown while the flock stands in for it. */
  presence(unit: number): number | undefined {
    const s = this.on.get(unit);
    if (!s) return undefined;
    if (!s.blink) return 1 - clamp01(s.t / (CAST.time * CAST.apart));
    let inside = 0;
    for (const b of this.birds) if (s.t >= this.times(s, b).enter) inside++;
    return smooth(inside / FLOCK.n);
  }

  frame(c: FxCtx, dt: number): void {
    this.up.begin();
    this.down.begin();
    for (const [unit, s] of this.on) {
      // A wind-up nobody reported this frame, with no blink: called off without word (a rewind); let it go.
      if (!s.blink && !s.seen) {
        this.on.delete(unit);
        continue;
      }
      s.seen = false;
      if (s.blink) s.t += dt;
      const shown = !c.hidden.has(unit);
      let inside = 0;
      for (const b of this.birds) {
        const T = this.times(s, b);
        if (s.t >= T.enter) inside++;
        if (!shown) continue;
        const w = this.where(s, b, s.t, _w);
        if (!w) continue;
        const w2 = this.where(s, b, s.t + 0.012, _w2);
        const dir = w2 ? _w2.sub(_w) : V(0, 0, 1);
        const roll = Math.sin(s.t * 11 + b.ph) * 0.35 - b.side * 0.5;
        (Math.sin(s.t * BEAT + b.ph) > 0 ? this.up : this.down).put(_w, dir, { roll, s: FLOCK.scale * w.s });
        if (w.fly && dir.lengthSq() > 1e-8) {
          dir.normalize();
          this.p.seam.ax(_w.clone().addScaledVector(dir, -0.45), dir, 0.9, 0.06, 0.55, 0.35);
        }
      }
      if (s.blink && inside >= FLOCK.n) {
        if (!s.popped && shown) this.p.pop(s.blink.to.clone().setY(1.0), 1.2, 0.22, 1.1, 0.85);
        this.on.delete(unit);
      }
    }
    this.up.end();
    this.down.end();
  }

  clear(): void {
    this.on.clear();
    this.up.begin();
    this.up.end();
    this.down.begin();
    this.down.end();
  }

  /** A crane of each pose once on the warm-up's kit. */
  warm(): void {
    for (const f of [this.up, this.down]) {
      f.begin();
      f.put(V(0, 1, 0), V(0, 0, 1));
      f.end();
    }
  }
}
