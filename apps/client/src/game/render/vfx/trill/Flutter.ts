// Flutter, his Space, and Sforzando, its EX (the approved preview tools/vfx-preview/kits/trill_kit.js, take «Крылья»).
// A cricket's two pairs of wings drawn in light snap open at the take-off and beat in the air (the hind pair a beat
// behind, left and right as one), two lines of light trailing off them and a soft streak along the arc, motes falling,
// a note shed every quarter of the leap; folded and gone 0.3 s after he lands. Taking off: a flash, a small ring of sound
// on the floor. Landing: a flash and haste on him and his friends within its reach; no rings on the floor.
// Sforzando winds up: the wings snap open over an accent (›) at his chest, rings of sound closing in at his feet; as he
// leaves, a sound wave: three wavy rings run out over the floor to its reach in 0.26 s and are gone, a short flash, a
// small burst; each enemy struck flashes.

import * as THREE from "three";
import { abilityById } from "@smash/content";
import { abilityOf, onField, type ChampionUnit, type SimEvent } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, MOTES, V, chestAt, easeOut, easeOut3, tail, takeFrom, type Pooled } from "./engine.ts";
import type { Disc, Wings } from "./parts.ts";
import { trillCode } from "./codes.ts";

/** How high a leap carries the body over its middle (m), as Units.ts draws it. */
const LEAP_HEIGHT = 2;
/** The wings: how fast they beat (rad over the leap), how far behind the hind pair is, how long they take to fold (s). */
const WINGS = { beat: 26, lag: 0.9, fold: 0.3, a: 0.95 };
/** The trail off the wings: how long it lives (s), the spacing of its dots (m), the tips over his shoulders (m). */
const TRAIL = { life: 0.32, step: 0.07, side: 0.95, back: -0.45, y: 1.6, mid: 1.15 };
/** Sforzando's sound wave: how long (s), its rings (m), the waves round them. */
const PUSH = { life: 0.26, r0: 0.4, r1: 3, gap: 0.45, lobes: 7 };

interface Sample {
  t: number;
  a: THREE.Vector3;
  b: THREE.Vector3;
  c: THREE.Vector3;
}
/** One champion's wings: in the air, winding up (EX) or folding after the landing. */
interface Flight {
  wings: Pooled<Wings> | null;
  trail: Sample[];
  /** View time, for the trail. */
  clock: number;
  /** Since the landing (s), folding; -1 while flying or winding up. */
  folding: number;
  shed: number;
  acc: number;
  /** Seen this frame (in the air or winding up). */
  seen: boolean;
  /** The last pose, to fold from. */
  x: number;
  y: number;
  z: number;
  face: number;
}

const _a = V();
const _b = V();

export class Flutter {
  private readonly flights = new Map<number, Flight>();
  /** Sforzando winding up this frame: the floor's closing rings are drawn on its first. */
  private readonly winding = new Set<number>();

  constructor(private readonly e: Engine) {}

  private flight(unit: number): Flight {
    let f = this.flights.get(unit);
    if (!f) this.flights.set(unit, (f = { wings: null, trail: [], clock: 0, folding: -1, shed: -1, acc: 0, seen: true, x: 0, y: 0, z: 0, face: 0 }));
    return f;
  }

  // ---------- Sforzando's wind-up ----------

  cast(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, k: number): void {
    const f = this.flight(unit);
    f.seen = true;
    f.folding = -1;
    const first = !this.winding.has(unit);
    this.winding.add(unit);
    if (c.hidden.has(unit)) {
      f.wings?.o.hide();
      return;
    }
    const { e } = this;
    if (first) e.floor(x, z, { r0: 0.4, r1: 2.6, n: 2, gap: 0.4, w: 0.08, dur: 0.12, a: 1.1, inward: true });
    const face = Math.atan2(dx, dz);
    this.pose(f, x, 0, z, face, easeOut(k), -0.3 * k, -0.3 * k, WINGS.a * k);
    const ch = _a.set(x, 1.0, z);
    const ee = easeOut(k);
    e.chev.ax(_b.copy(ch).add(V(dx * 0.45, 0, dz * 0.45)), V(dx, 0, dz), 0.6 * ee, 0.8 * ee, 1, 1);
    e.glow.own.bb(ch, 2.2 * k, 0.6, 0.5 * k);
    e.rosin.bb(ch, 0.8 * k, 1, k);
  }

  private pose(f: Flight, x: number, y: number, z: number, face: number, open: number, flap: number, flap2: number, a: number): void {
    f.wings ??= takeFrom(this.e.wings);
    f.wings?.o.pose(x, y, z, face, open, flap, flap2, a);
    f.x = x;
    f.y = y;
    f.z = z;
    f.face = face;
  }

  // ---------- events ----------

  /** Taking off (its abilityFire): a flash, a small ring of sound on the floor. */
  fire(ev: Extract<SimEvent, { t: "abilityFire" }>, c: FxCtx): void {
    if (c.hidden.has(ev.unit)) return;
    // Sforzando already draws the shove on its nova in this same frame.
    const leap = abilityById(ev.abilityId);
    if (leap?.kind === "leap" && leap.takeoff) return;
    this.e.pop(_a.set(ev.x, 0.6, ev.z), 1.8, 0.2, { rosin: true });
    this.e.floor(ev.x, ev.z, { r0: 0.2, r1: 1.4, n: 1, w: 0.08, dur: 0.35, a: 1.1 });
  }

  /** Sforzando's push as he leaves (its nova): always drawn, it is a shove. */
  push(ev: Extract<SimEvent, { t: "nova" }>, c: FxCtx): void {
    const { e } = this;
    const C = V(ev.x, 0.6, ev.z);
    e.pop(C, 2.2, 0.14, { rosin: true });
    e.pop(C, 3.0, 0.22, { hot: 0, a: 0.25 });
    e.blast(C, 0.9);
    this.wave(ev.x, ev.z, ev.radius);
    const team = c.state.units.find((u) => u.id === ev.unit)?.team;
    for (const u of c.state.units) {
      if (u.team === team || !onField(u) || c.hidden.has(u.id) || Math.hypot(u.x - ev.x, u.z - ev.z) > ev.radius + u.radius) continue;
      const at = c.pos(u);
      const ch = chestAt(at.x, at.z);
      const away = V(at.x - ev.x, 0, at.z - ev.z).normalize();
      e.pop(ch, 1.6, 0.16, { rosin: true });
      e.blast(ch, 0.8, away);
    }
  }

  /** The sound wave: three wavy rings out to `radius` (PUSH is drawn for 3 m), fast, almost no tail. */
  private wave(x: number, z: number, radius: number): void {
    const { e } = this;
    const s = radius / 3;
    let w: Pooled<Disc> | null = null;
    e.live(
      PUSH.life,
      (k) => {
        w ??= takeFrom(e.wavies);
        if (!w) return;
        const g = w.o.group;
        const u = w.o.u;
        // A disc as wide as the wave reaches (with room for its glow).
        const S = PUSH.r1 * s + 0.6;
        g.visible = true;
        g.position.set(x, 0.05, z);
        g.scale.setScalar(S);
        u.uK!.value = ((PUSH.r0 + (PUSH.r1 - PUSH.r0) * easeOut3(k)) * s) / S;
        u.uGap!.value = (PUSH.gap * s) / S;
        u.uN!.value = 3;
        u.uW!.value = (0.05 + 0.03 * k) / S;
        u.uAmp!.value = 0.05 * (1 - 0.4 * k);
        u.uLobes!.value = PUSH.lobes;
        u.uPh!.value = k * 5;
        u.uA!.value = 1.5 * (k < 0.08 ? k / 0.08 : (1 - (k - 0.08) / 0.92) ** 2);
      },
      0,
      () => {
        if (!w) return;
        w.o.group.visible = false;
        w.busy = false;
      },
    );
  }

  /** Landing: a flash, haste on him and on his friends within its reach. */
  land(ev: Extract<SimEvent, { t: "leapLand" }>, c: FxCtx): void {
    const { e } = this;
    const f = this.flights.get(ev.unit);
    if (f) f.folding = 0;
    if (c.hidden.has(ev.unit)) return;
    e.pop(_a.set(ev.x, 0.9, ev.z), 1.6, 0.16, { hot: 0.25 });
    const me = c.state.units.find((u) => u.id === ev.unit);
    if (!me) return;
    e.haste(me.id, 0.04);
    for (const u of c.state.units) {
      if (u.id === me.id || u.team !== me.team || u.kind !== "champion" || !onField(u) || Math.hypot(u.x - ev.x, u.z - ev.z) > ev.radius + u.radius) continue;
      e.haste(u.id, 0.1);
    }
  }

  // ---------- every frame ----------

  frame(c: FxCtx, dt: number): void {
    for (const u of c.state.units) {
      if (u.kind !== "champion" || !u.leap || u.dead) continue;
      const a = abilityOf(u, u.leap.slot);
      if (a?.kind !== "leap" || trillCode(a.id) !== "trill_flutter") continue;
      this.fly(c, u, dt);
    }
    for (const [id, f] of this.flights) {
      f.clock += dt;
      if (f.seen) {
        f.seen = false;
        this.drawTrail(f);
        continue;
      }
      // Folding after the landing (or cut short): the wings close and go, the trail fades.
      if (f.folding < 0) f.folding = 0;
      f.folding += dt;
      const k = f.folding / WINGS.fold;
      if (k < 1 && !c.hidden.has(id)) f.wings?.o.pose(f.x, f.y, f.z, f.face, 1 - easeOut(k), 0, 0, 0.9 * (1 - k));
      else f.wings?.o.hide();
      this.drawTrail(f);
      if (k >= 1 && !f.trail.length) {
        if (f.wings) {
          f.wings.o.hide();
          f.wings.busy = false;
        }
        this.flights.delete(id);
      }
    }
    this.winding.clear();
  }

  private fly(c: FxCtx, u: ChampionUnit, dt: number): void {
    const leap = u.leap!;
    const f = this.flight(u.id);
    f.seen = true;
    f.folding = -1;
    if (c.hidden.has(u.id)) {
      f.wings?.o.hide();
      f.trail.length = 0;
      return;
    }
    const { e } = this;
    const k = Math.min(1, leap.t / leap.duration);
    const at = c.pos(u);
    const y = Math.sin(k * Math.PI) * LEAP_HEIGHT;
    const face = u.face;
    this.pose(f, at.x, y, at.z, face, 1, Math.sin(k * WINGS.beat), Math.sin(k * WINGS.beat - WINGS.lag), WINGS.a);
    // Where the trails leave from: out over each shoulder, behind him, steady (the beat would zigzag them).
    const cs = Math.cos(face);
    const sn = Math.sin(face);
    const tip = (sg: number): THREE.Vector3 => {
      const x = sg * TRAIL.side;
      return V(at.x + x * cs + TRAIL.back * sn, y + TRAIL.y, at.z - x * sn + TRAIL.back * cs);
    };
    f.trail.push({ t: f.clock, a: tip(1), b: tip(-1), c: V(at.x, y + TRAIL.mid, at.z) });
    const p = _a.set(at.x, y + 1.1, at.z);
    e.glow.own.bb(p, 1.8, 0.45, 0.15);
    f.acc += 60 * dt;
    while (f.acc >= 1) {
      f.acc -= 1;
      e.motes(_b.copy(p).add(V(rand(-0.4, 0.4), rand(-0.3, 0.3), rand(-0.4, 0.4))), { n: 1, spd: 0.3, vy: -0.6, life: 0.7, size: 0.12, ...MOTES.lilac });
    }
    const q = Math.floor(k * 4);
    if (q !== f.shed) {
      f.shed = q;
      e.loosen(p, V(rand(-0.5, 0.5), 0.6, rand(-0.5, 0.5)), rand(0.18, 0.26), 0.9, { g: 0.5, sway: 0.15, alpha: 0.6 });
    }
  }

  /** The two lines of light off the wings and the soft streak along the arc, laid where he was, fading. */
  private drawTrail(f: Flight): void {
    const { e } = this;
    while (f.trail.length && f.clock - f.trail[0]!.t >= TRAIL.life) f.trail.shift();
    for (let i = 1; i < f.trail.length; i++) {
      const q0 = f.trail[i - 1]!;
      const q1 = f.trail[i]!;
      const f0 = tail((f.clock - q1.t) / TRAIL.life, 0.05);
      for (const key of ["a", "b"] as const) {
        const n = Math.max(1, Math.round(q0[key].distanceTo(q1[key]) / TRAIL.step));
        for (let j = 0; j < n; j++) e.dots.bb(_a.copy(q0[key]).lerp(q1[key], j / n), 0.22, 0.6 * f0, 0.3 * f0);
      }
      const d = _b.copy(q1.c).sub(q0.c);
      if (d.lengthSq() > 1e-6) e.sparkSet.ax(_a.copy(q0.c).add(q1.c).multiplyScalar(0.5), d, d.length() * 1.3, 0.55, 0.7 * f0, 0.3 * f0);
    }
  }

  clear(): void {
    for (const f of this.flights.values()) {
      if (!f.wings) continue;
      f.wings.o.hide();
      f.wings.busy = false;
    }
    this.flights.clear();
    this.winding.clear();
  }

  /** Every part once: the wave, the trail's dots and streak, an accent. */
  warm(): void {
    this.wave(0, 0, 3);
    const f: Flight = { wings: null, trail: [], clock: 0, folding: -1, shed: -1, acc: 0, seen: true, x: 0, y: 0, z: 0, face: 0 };
    f.trail.push({ t: 0, a: V(0, 1, 0), b: V(1, 1, 0), c: V(0, 1, 1) }, { t: 0.01, a: V(0, 1, 1), b: V(1, 1, 1), c: V(0, 1, 2) });
    f.clock = 0.02;
    this.drawTrail(f);
    this.e.chev.ax(V(0, 1, 0), V(0, 0, 1), 0.6, 0.8, 1, 1);
  }
}
