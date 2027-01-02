// What goes in and out of his mouth, and what he does with his body (the approved previews tools/vfx-preview/kits/
// gulp.js, take «Слюна», and gulp_kit.js).
// Swallowed: whatever goes in (a friend off his tongue or onto Hitchhiker's leap, his Tadpole, a crate, the orb, a shot
// caught in Open Wide) is drawn into his mouth in a glob of his jelly, shrinking, with a ring at his lips as it goes down.
// Spat: a glob swells at his lips through Spit Out's wind-up; a friend flies out in a glob in an arc, lands with a small
// crown of spit (nothing on the floor) and stands up out of it, in his shell (Shells.ts).
// Open Wide: air and spit drawn into the open mouth from all its arc, strings of spit across his lips; a blow from in
// front gets a glob in the face for its root.
// Belly Flop: spit off his feet as he pushes off, drops off his belly in the air; the landing throws a crown of jelly up
// all round him out to its radius, torn into drops that are gone at the floor (the owner's call: no marks where he
// lands), and an enemy it shoves away carries a glob of it off.

import { abilityOf, type ChampionUnit, type SimEvent } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, SHOT_Y, UP, V, easeOut, fwdOf, tail } from "./engine.ts";
import { STYLE, lay, type Strip } from "./parts.ts";
import type { Shells } from "./Shells.ts";

/** A glob carried in: how long (s) and how big it starts round a body of each kind (m). */
const IN = { dur: 0.24, shot: 0.12, champion: 1.5, companion: 0.8, crate: 1.1, shotSize: 0.5 };
/** A friend's landing out of a glob: the crown (m, s, its height). */
const OUT = { crown: 0.9, life: 0.24, h: 0.7 };
/** Open Wide: streaks of air drawn in (a second), how far beyond its reach they start (m), the share that are spit. */
const MAW = { rate: 44, beyond: [0.3, 1.1] as const, goo: 0.4 };
/** Belly Flop: a drop off his belly every this many s in the air; the crown (s, its height), the flecks. */
const FLOP = { drip: 0.09, life: 0.34, h: 1.0, drops: 18, flecks: 10 };
/** A friend spat out flies in a glob this big (m). */
const GLOB = 0.95;

type THREE_V = ReturnType<typeof V>;

/** A friend in flight out of his mouth, drawn as a glob (its body hidden: `presence`). */
interface Flight {
  unit: number;
  seed: number;
}
/** Spits this frame, to tell a friend thrown out of his mouth from one thrown by a jump pad. */
interface Spat {
  x: number;
  z: number;
}

const _a = V();
const _b = V();

export class Mouth {
  private readonly flights = new Map<number, Flight>();
  private readonly spat: Spat[] = [];
  private readonly lips = new Map<number, (Strip | null)[]>();
  private readonly airAcc = new Map<number, number>();
  private readonly drips = new Map<number, number>();
  /** Friends riding a Hitchhiker leap, by the toad they ride. */
  private readonly riders = new Map<number, number[]>();

  constructor(
    private readonly e: Engine,
    private readonly shells: Shells,
  ) {}

  /** Champion `unit`'s body: hidden while it flies out of his mouth in a glob. */
  presence(unit: number): number | undefined {
    return this.flights.has(unit) ? 0 : undefined;
  }

  // ---------- in ----------

  /** Something goes into his mouth (SimEvent swallow): drawn in from where it was in a glob, shrinking. */
  swallow(ev: Extract<SimEvent, { t: "swallow" }>, c: FxCtx): void {
    const { e } = this;
    const id = ev.unit;
    if (!e.unit(id)) return;
    if (ev.what === "gulp") return;
    if (ev.what === "ally") {
      const toad = c.state.units.find((u) => u.id === id);
      if (toad?.kind === "champion" && toad.leap) this.riders.set(id, [...(this.riders.get(id) ?? []), ev.target]);
    }
    const shot = ev.what === "shots";
    const size = shot ? IN.shotSize : ev.what === "ally" ? IN.champion : ev.what === "companion" ? IN.companion : IN.crate;
    const y = shot ? SHOT_Y : ev.what === "ally" ? 0.9 : 0.6;
    this.carry(id, V(ev.x, y, ev.z), size, shot ? IN.shot : IN.dur);
  }

  /** A glob drawn from p0 into toad `id`'s mouth over `dur`, shrinking; a ring at his lips as it goes down. */
  carry(id: number, p0: THREE_V, size: number, dur: number): void {
    const { e } = this;
    const seed = rand(0, 9);
    const p = V();
    e.live(
      dur,
      (k) => {
        const u = e.unit(id);
        if (!u || u.kind !== "champion") return;
        const q = easeOut(k);
        const m = e.mouth(u, _a);
        p.copy(p0).lerp(m, q);
        const s = 1 - 0.9 * q;
        e.goo.bb(p, size * s + 0.12, 0.9, seed, 1);
      },
      0,
      () => {
        const u = e.unit(id);
        if (u && u.kind === "champion") e.ring(e.mouth(u, _a), 0.15, 0.55, 0.18, { w: 0.04, a: 0.4 });
      },
    );
  }

  // ---------- out ----------

  /** A wind-up of Spit Out: a glob swelling at his lips, as big as what he holds. */
  spitCast(u: ChampionUnit, k: number): void {
    const held = u.mouth?.content.kind;
    const big = held === "ally" ? 0.6 : held === "crate" || held === "orb" ? 0.5 : 0.3;
    const m = this.e.mouth(u, _a).addScaledVector(fwdOf(u.face, _b), 0.15 * k);
    this.e.goo.bb(m, 0.15 + big * easeOut(k), Math.min(1, k * 5), 3.3, 1);
  }

  /** Something leaves his mouth (SimEvent spit): flecks at his lips; a friend thrown out flies in a glob. */
  spit(ev: Extract<SimEvent, { t: "spit" }>, c: FxCtx): void {
    const { e } = this;
    const u = e.unit(ev.unit);
    if (!u || u.kind !== "champion") return;
    const m = e.mouth(u);
    const fwd = fwdOf(u.face);
    if (ev.how === "out") {
      // Hitchhiker's riders step out beside him: each bursts out of a glob, a small crown round it.
      for (const id of this.riders.get(u.id) ?? []) {
        const r = e.unit(id);
        if (!r) continue;
        const at = c.pos(r);
        e.crown(at, OUT.crown, OUT.life, { h: OUT.h, drops: 8 });
        e.flecks(V(at.x, 0.9, at.z), 6, { spd: [1.5, 3] });
      }
      this.riders.delete(u.id);
      return;
    }
    if (ev.how === "drop") {
      e.flecks(m, 5, { spd: [0.6, 1.4], up: [-0.5, 0.2] });
      return;
    }
    if (ev.how === "cough") {
      e.flecks(m, 8, { away: fwd.clone().multiplyScalar(0.8), spd: [1.5, 3] });
      return;
    }
    e.flecks(m, ev.what === "gulp" ? 0 : 6, { away: fwd.clone().multiplyScalar(1.2), spd: [1.5, 3] });
    if (ev.what === "ally" || ev.what === "gulp") this.spat.push({ x: ev.x, z: ev.z });
  }

  // ---------- Open Wide ----------

  /** A blow from in front into the open mouth: a glob in its dealer's face for the root. */
  mawBlock(ev: Extract<SimEvent, { t: "mawBlock" }>): void {
    const { e } = this;
    const t = e.unit(ev.attacker);
    const u = e.unit(ev.unit);
    if (!t || !u) return;
    const at = e.at(t, 1.1);
    const p = e.at(u, 0);
    at.addScaledVector(V(p.x - at.x, 0, p.z - at.z).normalize(), 0.4);
    e.pop(at, 0.8, 0.14, { a: 0.55 });
    e.stick(t.id, at, 0.7, 0.55);
    e.flecks(at, 6, { blot: [0.22, 0.34] });
  }

  // ---------- Belly Flop ----------

  /** He pushes off: spit thrown back off his feet. */
  takeOff(u: ChampionUnit, aimX: number, aimZ: number): void {
    const p = this.e.at(u, 0.3);
    const away = V(p.x - aimX, 0, p.z - aimZ);
    if (away.lengthSq() > 1e-6) away.normalize().multiplyScalar(0.5);
    this.e.flecks(p, 6, { away, up: [0.6, 1.4] });
  }

  /** He comes down: a crown of jelly thrown up out to the landing's radius, flecks; enemies in it carry a glob off. */
  land(ev: Extract<SimEvent, { t: "leapLand" }>, c: FxCtx): void {
    const { e } = this;
    const me = c.state.units.find((u) => u.id === ev.unit);
    if (!me || !c.seen(ev.unit, ev.x, ev.z)) return;
    e.crown(ev, ev.radius, FLOP.life, { h: FLOP.h, drops: FLOP.drops });
    e.flecks(V(ev.x, 0.5, ev.z), FLOP.flecks, { spd: [3, 5], up: [0.8, 1.6] });
    for (const u of c.state.units) {
      if (u.team === me.team || !e.unit(u.id)) continue;
      const p = c.pos(u);
      const d = Math.hypot(p.x - ev.x, p.z - ev.z);
      if (d > ev.radius + u.radius) continue;
      const at = V(p.x, 1.0, p.z);
      if (d > 1e-3) at.add(V(ev.x - p.x, 0, ev.z - p.z).multiplyScalar(0.42 / d));
      e.stick(u.id, at, 0.6);
    }
  }

  // ---------- every frame ----------

  frame(c: FxCtx, dt: number): void {
    const { e } = this;
    const state = c.state;
    // A friend thrown out this frame: the leap that starts where he spat is his (a jump pad's starts on the pad).
    if (this.spat.length) {
      for (const u of state.units) {
        if (u.kind !== "champion" || !u.leap?.pad || this.flights.has(u.id) || u.leap.t > 0.1) continue;
        if (this.spat.some((s) => Math.hypot(s.x - u.leap!.x0, s.z - u.leap!.z0) < 0.5)) this.fly(u);
      }
      this.spat.length = 0;
    }
    for (const [id, f] of this.flights) {
      const u = state.units.find((x) => x.id === id);
      if (!u || u.kind !== "champion" || !u.leap?.pad || u.dead) {
        this.flights.delete(id);
        this.shells.held.delete(id);
        if (u?.kind === "champion" && !u.dead && e.unit(id)) this.landed(u);
        continue;
      }
      if (!e.unit(id)) continue;
      const k = Math.min(1, u.leap.t / u.leap.duration);
      const p = e.at(u, 0.9, _a);
      e.goo.bb(p, GLOB, 1, f.seed, 1);
      if (Math.random() < 0.4 && k < 0.9) e.fling(p, V(rand(-0.5, 0.5), -1, rand(-0.5, 0.5)), 0.06);
    }
    for (const u of state.units) {
      if (u.kind !== "champion" || u.champion !== "gulp") continue;
      const seen = !!e.unit(u.id);
      this.maw(u, seen, dt);
      // Drops off his belly in the air.
      const leap = u.leap && !u.leap.pad && seen ? abilityOf(u, u.leap.slot) : undefined;
      if (leap?.kind === "leap") {
        const t = (this.drips.get(u.id) ?? 0) + dt;
        if (t > FLOP.drip) {
          e.fling(e.at(u, 0.25), V(rand(-0.4, 0.4), -1.5, rand(-0.4, 0.4)), rand(0.05, 0.08));
          this.drips.set(u.id, 0);
        } else this.drips.set(u.id, t);
      }
    }
  }

  /** A friend thrown out of his mouth: drawn as a glob until it lands, its shell waiting for the landing. */
  private fly(u: ChampionUnit): void {
    this.flights.set(u.id, { unit: u.id, seed: rand(0, 9) });
    this.shells.held.add(u.id);
  }

  /** Out of the glob: it bursts off the body as it lands, a small crown, drops that are gone at the floor. */
  private landed(u: ChampionUnit): void {
    const at = this.e.at(u, 0);
    this.e.crown(at, OUT.crown, OUT.life, { h: OUT.h, drops: 8 });
  }

  /** Open Wide, every frame while it is open: air and spit drawn in from the arc, strings across his lips. */
  private maw(u: ChampionUnit, seen: boolean, dt: number): void {
    const { e } = this;
    const open = seen && !!u.maw;
    let lips = this.lips.get(u.id);
    if (!open) {
      if (lips) {
        for (const s of lips) e.strands.give(s);
        this.lips.delete(u.id);
      }
      this.airAcc.delete(u.id);
      return;
    }
    const a = abilityOf(u, u.maw!.slot);
    if (a?.kind !== "maw") return;
    const half = (a.halfAngleDeg * Math.PI) / 180;
    const m = e.mouth(u, V());
    const p0 = e.at(u, 0);
    const f = u.face;
    let acc = (this.airAcc.get(u.id) ?? 0) + MAW.rate * dt;
    while (acc >= 1) {
      acc -= 1;
      const ang = f + rand(-half, half);
      const r = a.reach + rand(MAW.beyond[0], MAW.beyond[1]);
      const p = V(p0.x + Math.sin(ang) * r, rand(0.6, 1.5), p0.z + Math.cos(ang) * r);
      const v = m.clone().sub(p);
      const L = v.length();
      v.normalize();
      const dur = rand(0.2, 0.3);
      const q = V();
      const goo = Math.random() < MAW.goo;
      const sz = rand(0.07, 0.12);
      e.live(dur, (kk) => {
        q.copy(p).addScaledVector(v, L * easeOut(kk));
        if (goo) e.goo.ax(q, v, sz * 2.2, sz, Math.min(1, kk * 6), 3, 0.3);
        else e.streaks.ax(q, v, 0.75 * (1 - kk * 0.5), 0.13, 0.9 * Math.sin(Math.PI * kk), 0.3);
      });
    }
    this.airAcc.set(u.id, acc);
    const left = u.maw!.time / a.duration;
    const fade = Math.min(1, (1 - left) * 8) * tail(1 - left, 0.85);
    if (!lips) {
      lips = [e.strands.take(), e.strands.take()];
      this.lips.set(u.id, lips);
    }
    const side = V(Math.cos(f), 0, -Math.sin(f));
    lips.forEach((st, i) => {
      if (!st) return;
      const s = side.clone().multiplyScalar(i ? 0.14 : -0.12);
      lay(st, _a.copy(m).add(s).addScaledVector(UP, 0.14), _b.copy(m).add(s).addScaledVector(UP, -0.14), { w: 0.045 * STYLE.strand, wave: 0.02, ph: (1 - left) * 9 + i, alpha: fade });
    });
  }

  clear(): void {
    for (const l of this.lips.values()) for (const s of l) this.e.strands.give(s);
    this.lips.clear();
    this.flights.clear();
    this.spat.length = 0;
    this.airAcc.clear();
    this.drips.clear();
    this.riders.clear();
  }
}
