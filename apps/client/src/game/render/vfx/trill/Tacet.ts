// Tacet, his E (the approved preview tools/vfx-preview/kits/trill_kit.js, take «Пауза»): the heavier Note, all lento's.
// The wind-up is the conductor's cut-off: a rest forms in the hand in lento's colours, slate rings closing on it three
// times, a white heart, a bar of light across the aim (the hand's cut). The release: a flash, a ring, slate motes ahead.
// In flight the rest (this module draws the projectile's head), lento's stave and halo fading behind it. Struck: the
// sound shut off, a ring closes into the enemy's chest and opens again; a flash, a burst, lento's band sliding down
// and held, six notes hanging still round it (time stopped on its buttons) that drop after 0.6 s, heavy motes settling
// round its feet (the slow). On a wall or out of range: a flash and a ring.

import * as THREE from "three";
import type { Projectile, SimEvent } from "@smash/sim";
import type { FxCtx } from "../kits.ts";
import { Engine, MOTES, V, easeOut, handAt } from "./engine.ts";
import { GLYPH, LENTO, SHOT_Y, TACET_TRAIL, Trails, aimStrip, type Trail } from "./parts.ts";
import { fromShooter, normalAt, struck } from "./Note.ts";

/** The trail: the halo's and the stave's longest (m), how far behind the head the stave starts, how long it draws back (s). */
const TRAIL = { halo: 2.6, staff: 2.6, back: 0.15, retract: 0.13 };
/** Motes drawn into the hand, a second; from how far (m). */
const GATHER = { rate: 44, r: [0.6, 1.0] as const };

interface Flying {
  trail: Trail;
  dir: THREE.Vector3;
  dist: number;
  seen: boolean;
}
interface Ending {
  trail: Trail;
  head: THREE.Vector3;
  dir: THREE.Vector3;
  dist: number;
  t: number;
}

const _a = V();
const _b = V();

export class Tacet {
  private readonly trails: Trails;
  private readonly flying = new Map<number, Flying>();
  private readonly ending: Ending[] = [];
  /** Each hand winding up: the rings closed so far, the motes owed, whether it wound up this frame. */
  private readonly hands = new Map<number, { tick: number; acc: number; seen: boolean }>();

  constructor(private readonly e: Engine) {
    this.trails = new Trails(e.kit, LENTO, TACET_TRAIL);
  }

  cast(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    let s = this.hands.get(unit);
    if (!s) this.hands.set(unit, (s = { tick: -1, acc: 0, seen: true }));
    s.seen = true;
    if (c.hidden.has(unit)) return;
    const { e } = this;
    const h = handAt(x, z, dx, dz, _a);
    const focus = c.focus?.(unit);
    if (focus) h.copy(focus);
    const ee = easeOut(k);
    e.note(_b.copy(h).add(V(dx * 0.3, 0.4 + 0.15 * (1 - ee), dz * 0.3)), 1.15 * (0.4 + 0.6 * ee), Math.min(1, k * 3), 0.8 * (1 - ee), 0, GLYPH.rest, "lento");
    e.glow.lento.bb(h, 2.0 * ee, 0.7, 0.2);
    e.rosin.bb(h, 0.55 * ee, 0.9, ee);
    e.sparkSet.ax(_b.copy(h).add(V(dx * 0.3, 0, dz * 0.3)), V(-dz, 0, dx), 1.3 * ee, 0.22, 0.9 * ee, 0.6 * k);
    const tick = Math.floor(k * 3);
    if (tick !== s.tick) {
      s.tick = tick;
      e.ring(h, 0.95, 0.12, 0.13, { w: 0.035, a: 0.5 + 0.2 * tick, pal: "lento", ease: (q) => q * q });
    }
    e.gather(s, h, dt, GATHER.rate, GATHER.r, MOTES.slate);
  }

  fly(p: Projectile, x: number, z: number, dx: number, dz: number, dt: number, distance?: number): void {
    const head = _a.set(x, SHOT_Y, z);
    let f = this.flying.get(p.id);
    if (!f) {
      f = { trail: this.trails.take(), dir: V(dx, 0, dz), dist: Math.max(0, p.dist), seen: true };
      this.flying.set(p.id, f);
      this.release(head, f.dir);
    }
    f.seen = true;
    f.dir.set(dx, 0, dz);
    f.dist = distance ?? f.dist + p.speed * dt;
    const d = f.dist;
    const { e } = this;
    e.note(head, 0.85, 1, 0, 0.12 * Math.sin(d * 2), GLYPH.rest, "lento");
    e.glow.lento.bb(head, 1.8, 0.55, 0.2);
    e.rosin.bb(head, 0.35, 0.8, 0.6);
    aimStrip(f.trail.halo, head, f.dir, Math.min(d, TRAIL.halo), d, 1);
    aimStrip(f.trail.staff, _b.copy(head).addScaledVector(f.dir, -TRAIL.back), f.dir, Math.min(d, TRAIL.staff), d, 1);
  }

  private release(at: THREE.Vector3, dir: THREE.Vector3): void {
    const { e } = this;
    e.pop(at, 1.8, 0.2, { rosin: true });
    e.pop(at, 2.2, 0.3, { hot: 0, a: 0.5, pal: "lento" });
    e.ring(at, 0.15, 0.7, 0.2, { w: 0.05, a: 0.9, pal: "lento" });
    e.motes(at, { n: 14, spd: 8, dx: dir.x, dz: dir.z, cone: 0.35, vy: 0.4, life: 0.4, ...MOTES.slate });
  }

  end(ev: Extract<SimEvent, { t: "projectileEnd" }>, c: FxCtx): void {
    const f = this.flying.get(ev.id);
    const h = V(ev.x, SHOT_Y, ev.z);
    const dir = f ? f.dir.clone() : fromShooter(c, h, ev.team);
    if (f) {
      this.flying.delete(ev.id);
      this.ending.push({ trail: f.trail, head: h.clone(), dir: dir.clone(), dist: f.dist, t: 0 });
    }
    if (ev.reason === "swallowed") return;
    const { e } = this;
    if (ev.reason === "hit") {
      const foe = struck(c.state, ev.x, ev.z, ev.team);
      if (foe) return this.onFoe(c, foe.id, h, dir);
    }
    if (ev.reason === "hit" || ev.reason === "blocked") {
      const n = normalAt(c.state, ev.x, ev.z, dir);
      e.pop(h, 1.6, 0.2, { rosin: true });
      e.ring(h, 0.15, 0.9, 0.24, { w: 0.05, a: 0.9, pal: "lento" });
      e.blast(h, 0.8, n);
      return;
    }
    e.pop(h, 1.2, 0.2, { hot: 0.2, a: 0.6, pal: "lento" });
    e.ring(h, 0.1, 0.6, 0.2, { w: 0.04, a: 0.7, pal: "lento" });
  }

  private onFoe(c: FxCtx, id: number, h: THREE.Vector3, dir: THREE.Vector3): void {
    const { e } = this;
    e.pop(h, 2.0, 0.22, { rosin: true, a: 0.9 });
    e.blast(h, 1.1, dir);
    const foe = c.state.units.find((u) => u.id === id);
    if (!foe || c.hidden.has(id)) return;
    const at = c.pos(foe);
    const ch = V(at.x, SHOT_Y, at.z);
    e.pop(ch, 3.0, 0.5, { hot: 0, a: 0.5, pal: "lento" });
    e.ring(ch, 1.8, 0.25, 0.26, { w: 0.07, a: 1, pal: "lento", ease: (q) => q * (2 - q) });
    e.ring(ch, 0.25, 1.4, 0.3, { w: 0.06, a: 0.9, pal: "lento", delay: 0.22 });
    e.body(foe, false, 1.2);
    e.sink(id, 1.4, 30, 0.1);
    e.freeze(at.x, at.z, 6, { hold: 0.6 });
  }

  /** Before the engine draws: shots gone, trails drawing back in, hands that stopped winding up. */
  frame(dt: number): void {
    for (const [id, f] of this.flying) {
      if (!f.seen) {
        this.trails.give(f.trail);
        this.flying.delete(id);
      } else f.seen = false;
    }
    for (let i = this.ending.length - 1; i >= 0; i--) {
      const x = this.ending[i]!;
      x.t += dt;
      const k = x.t / TRAIL.retract;
      if (k >= 1) {
        this.trails.give(x.trail);
        this.ending.splice(i, 1);
        continue;
      }
      const fade = (1 - k) ** 1.3;
      aimStrip(x.trail.halo, x.head, x.dir, Math.min(x.dist, TRAIL.halo) * (1 - k), x.dist, fade);
      aimStrip(x.trail.staff, _a.copy(x.head).addScaledVector(x.dir, -TRAIL.back), x.dir, Math.min(x.dist, TRAIL.staff) * (1 - k), x.dist, fade);
    }
    for (const [id, s] of this.hands) {
      if (!s.seen) this.hands.delete(id);
      else s.seen = false;
    }
  }

  clear(): void {
    for (const f of this.flying.values()) this.trails.give(f.trail);
    this.flying.clear();
    for (const x of this.ending) this.trails.give(x.trail);
    this.ending.length = 0;
    this.hands.clear();
  }

  /** Every part once: a trail in lento, the rest, a release. */
  warm(c: FxCtx): void {
    const at = V(0, SHOT_Y, 0);
    const dir = V(0, 0, 1);
    this.cast(c, -1, 0, 0, 0, 1, 0.5, 0.016);
    const t = this.trails.take();
    aimStrip(t.halo, at, dir, 2, 2, 1);
    aimStrip(t.staff, at, dir, 2, 2, 1);
    this.release(at, dir);
    this.hands.clear();
  }
}
