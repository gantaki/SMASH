// Aria, his RMB (the approved preview tools/vfx-preview/kits/trill_kit.js, take «Хор»).
// Through the wind-up the Fork is held up: a ring of beads of light spins round his hand, faster as it fills, motes drawn
// in. From the press to the burst the circle closes in on the point: the stave bent into a ring, from 3.4 m to the
// circle's own edge, five lines gathering, as five voices come down into it in a spiral, each landing as it bursts.
// The burst: a column of light in the circle, three rings rising up it, the stave thrown out, the voices thrown up and
// out, a burst of magic. A friend in it: a band of tempo up the body, a ring, notes rising, motes of the heal; an enemy:
// lento's band down, a ring, notes thrown off.

import { onField, reach, type MatchState, type SimEvent, type Unit } from "@smash/sim";
import type { GroundAoeAbility } from "@smash/content";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, MOTES, V, chestAt, clamp01, easeOut, easeOut3, handAt, lerp, tail, takeFrom, type Pooled } from "./engine.ts";
import { GLYPH, PILLAR, type Disc, type Volume } from "./parts.ts";

/** The circle: its radius at the press (m), how far inside the circle's edge it closes to, how long it shows after the burst (s). */
const CIRCLE = { from: 3.4, inset: 0.18, after: 0.6, open: 0.5, gap: [0.35, 0.09], grow: 0.7 } as const;
/** The beads round the hand: how many, their ring (m), how fast they turn (rad over the wind-up). */
const BEADS = { n: 6, r: 0.45, turn: 9 };
/** Five voices: when each starts after the press (s), how high they start (m), their spiral's radius (m) and turn (rad). */
const VOICES = { n: 5, start: 0.04, beat: 0.05, y: [3.6, 0.6], r: 1.5, turn: 2.2, size: 0.48 } as const;
/** The column (s) and its rings, rising up it (m, s). */
const COLUMN = { life: 0.5, rings: [0.25, 1.0, 1.75], beat: 0.06 } as const;

/** A circle being cast or waiting to burst, and what it has drawn. */
interface Circle {
  x: number;
  z: number;
  /** Seconds since the press (the wind-up's share of it while it winds up). */
  t: number;
  total: number;
  team: 0 | 1;
  /** The circle's edge (m) it closes to. */
  edge: number;
  stave: Pooled<Disc> | null;
  seen: boolean;
  /** Owed motes to the hand. */
  acc: number;
}

const _a = V();
const _b = V();

export class Aria {
  /** Wind-ups by caster, then circles by their ground's id once it is spawned. */
  private readonly casting = new Map<number, Circle>();
  private readonly waiting = new Map<number, Circle>();
  /** Circles burst: drawn opening out for a moment. */
  private readonly burst: { c: Circle; t: number }[] = [];

  constructor(private readonly e: Engine) {}

  // ---------- the wind-up ----------

  cast(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, a: GroundAoeAbility, k: number, dt: number): void {
    const u = c.state.units.find((q) => q.id === unit);
    if (u?.kind !== "champion") return;
    const total = (a.castTime ?? 0) + a.delay;
    const p = reach(c.state, u, u.aim, a.maxRange);
    let s = this.casting.get(unit);
    if (!s) this.casting.set(unit, (s = { x: p.x, z: p.z, t: 0, total, team: u.team, edge: a.radius - CIRCLE.inset, stave: null, seen: true, acc: 0 }));
    s.seen = true;
    s.x = p.x;
    s.z = p.z;
    s.t = k * (a.castTime ?? 0);
    // Where it will burst is the caster's to give away: hidden with him.
    const hidden = c.hidden.has(unit);
    this.drawCircle(s, a.radius, hidden);
    if (hidden) return;
    const { e } = this;
    const h = handAt(x, z, dx, dz, _a);
    const ee = easeOut(k);
    e.glow.own.bb(h, 1.7 * ee, 0.6, 0.3 * ee);
    e.rosin.bb(h, 0.55 * ee, 0.95, ee);
    for (let i = 0; i < BEADS.n; i++) {
      const ang = (i / BEADS.n) * TAU + k * BEADS.turn;
      const r = BEADS.r * (1.2 - 0.4 * ee);
      // Round the hand in the plane facing him, across his aim.
      _b.set(h.x - dz * Math.cos(ang) * r, h.y + Math.sin(ang) * r, h.z + dx * Math.cos(ang) * r);
      e.glow.own.bb(_b, 0.3, 0.8 * Math.min(1, k * 4), 0.5);
    }
    e.gather(s, h, dt, 40, [0.6, 0.95], MOTES.lilac);
  }

  /** The release (its abilityFire): a flash at the hand. */
  fire(ev: Extract<SimEvent, { t: "abilityFire" }>, c: FxCtx): void {
    if (c.hidden.has(ev.unit)) return;
    const u = c.state.units.find((q) => q.id === ev.unit);
    if (!u) return;
    const at = c.pos(u);
    const h = handAt(at.x, at.z, Math.sin(u.face), Math.cos(u.face), _a);
    this.e.pop(h, 1.5, 0.2, { rosin: true });
    this.e.ring(h, 0.15, 0.7, 0.2, { w: 0.04, a: 0.8 });
  }

  /** The circle is down: its wind-up's circle waits there now. */
  spawn(ev: Extract<SimEvent, { t: "groundSpawn" }>, state: MatchState, a: GroundAoeAbility): void {
    const g = state.grounds.find((q) => q.id === ev.id);
    const owner = g?.owner ?? -1;
    const s = this.casting.get(owner) ?? { x: ev.x, z: ev.z, t: a.castTime ?? 0, total: (a.castTime ?? 0) + a.delay, team: g?.team ?? 0, edge: a.radius - CIRCLE.inset, stave: null, seen: true, acc: 0 };
    this.casting.delete(owner);
    s.x = ev.x;
    s.z = ev.z;
    s.t = a.castTime ?? 0;
    if (g) s.team = g.team;
    this.waiting.set(ev.id, s);
  }

  // ---------- the burst ----------

  burstAt(ev: Extract<SimEvent, { t: "groundBurst" }>, c: FxCtx): void {
    const s = this.waiting.get(ev.id);
    this.waiting.delete(ev.id);
    const team = s?.team ?? null;
    if (s) {
      s.x = ev.x;
      s.z = ev.z;
      this.burst.push({ c: s, t: 0 });
    }
    const { e } = this;
    const C = V(ev.x, 0.6, ev.z);
    this.column(ev.x, ev.z, ev.radius);
    for (let i = 0; i < COLUMN.rings.length; i++) {
      const y = COLUMN.rings[i]!;
      e.live(COLUMN.beat * i + 0.01, () => {}, 0, () => e.floor(ev.x, ev.z, { r0: 1.0, r1: ev.radius * 1.15, n: 1, w: 0.12 + 0.04 * i, dur: 0.4, a: 0.6 - 0.18 * i, y }));
    }
    e.pop(C, 2.6, 0.26, { rosin: true });
    e.pop(_a.set(ev.x, 1.6, ev.z), 4.0, 0.5, { hot: 0, a: 0.25 });
    e.floor(ev.x, ev.z, { r0: 0.4, r1: ev.radius * 1.1, n: 1, w: 0.12, dur: 0.4, a: 1.4 });
    e.blast(C, 1.2);
    for (let i = 0; i < VOICES.n; i++) {
      const ang = (i / VOICES.n) * TAU;
      e.loosen(V(ev.x + Math.cos(ang) * 0.65, 0.6, ev.z + Math.sin(ang) * 0.65), V(Math.cos(ang) * 1.6, rand(4.5, 6), Math.sin(ang) * 1.6), 0.46, 1.2, { cell: i % 2 ? GLYPH.pair : GLYPH.eighth, g: 6, drag: 1.4, flash: 1 });
    }
    for (let i = 0; i < 8; i++) e.loosen(C, V(rand(-1, 1), rand(2, 4), rand(-1, 1)).multiplyScalar(1.4), rand(0.2, 0.3), rand(0.8, 1.0), { g: 4 });
    if (team === null) return;
    for (const u of c.state.units) {
      if (!onField(u) || c.hidden.has(u.id) || Math.hypot(u.x - ev.x, u.z - ev.z) > ev.radius + u.radius) continue;
      if (u.team === team) this.friend(c, u);
      else this.foe(c, u);
    }
  }

  /** The column of light in the circle, its rings rising up it. */
  private column(x: number, z: number, radius: number): void {
    const { e } = this;
    let p: Pooled<Volume> | null = null;
    // The column's radius goes with the circle's (PILLAR is drawn for one of 2 m).
    const r = PILLAR.r * (radius / 2);
    e.live(
      COLUMN.life,
      (k, age) => {
        p ??= takeFrom(e.pillars);
        if (!p) return;
        const m = p.o;
        m.visible = true;
        m.position.set(x, 0.02, z);
        m.scale.set(r * (1 + 0.12 * k), PILLAR.h * (0.6 + 0.5 * easeOut(k)), r * (1 + 0.12 * k));
        m.material.uniforms.uA!.value = 1.05 * (k < 0.1 ? k / 0.1 : tail(k, 0.1) ** 1.3);
        m.material.uniforms.uTime!.value = age;
      },
      0,
      () => {
        if (!p) return;
        p.o.visible = false;
        p.busy = false;
      },
    );
  }

  private friend(c: FxCtx, u: Unit): void {
    const { e } = this;
    const at = c.pos(u);
    const ch = chestAt(at.x, at.z);
    e.body(u, true);
    e.ring(ch, 1.0, 0.2, 0.24, { w: 0.05, a: 0.85, pal: "tempo" });
    // The heal rising off the body, following it.
    const id = u.id;
    const P = V();
    e.stream(0.6, 55, () => {
      const p = e.at(id, P);
      if (p) e.motes(p.set(p.x + rand(-0.4, 0.4), rand(0.3, 1.2), p.z + rand(-0.4, 0.4)), { spd: 0.2, vy: rand(1.4, 2.4), ...MOTES.lilac, size: 0.15, life: 0.8, drag: 0.8, grav: -0.4 });
    });
    for (let i = 0; i < 3; i++) e.loosen(ch.clone().add(V((i - 1) * 0.35, 0.3 + i * 0.12, 0)), V((i - 1) * 0.25, 1.5, 0), 0.3, 1.2, { g: 0, drag: 1.2, spin: 0, rot: -0.15, sway: 0.12, delay: 0.05 + i * 0.07, pal: "tempo" });
  }

  private foe(c: FxCtx, u: Unit): void {
    const { e } = this;
    const at = c.pos(u);
    const ch = chestAt(at.x, at.z);
    e.body(u, false);
    e.ring(ch, 0.2, 1.1, 0.22, { w: 0.06, a: 0.95, pal: "lento" });
    for (let i = 0; i < 4; i++) e.loosen(ch, V(rand(-1, 1), rand(0.6, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(2.4, 3.6)), rand(0.28, 0.36), rand(0.9, 1.1), { g: 3, pal: "lento" });
  }

  // ---------- every frame ----------

  /** The circles waiting to burst (their clock runs on), those that burst opening out; wind-ups gone are given back. */
  frame(c: FxCtx, dt: number): void {
    for (const [id, s] of this.casting) {
      if (s.seen) {
        s.seen = false;
        continue;
      }
      // A wind-up that ended without a circle (cut short): its stave goes back.
      this.e.giveStave(s.stave);
      this.casting.delete(id);
    }
    for (const [id, s] of this.waiting) {
      // A circle the round took away before it burst.
      if (!c.state.grounds.some((g) => g.id === id)) {
        this.e.giveStave(s.stave);
        this.waiting.delete(id);
        continue;
      }
      s.t = Math.min(s.total, s.t + dt);
      this.drawCircle(s, this.radiusOf(c.state, id));
    }
    for (let i = this.burst.length - 1; i >= 0; i--) {
      const b = this.burst[i]!;
      b.t += dt;
      if (b.t >= CIRCLE.after) {
        this.e.giveStave(b.c.stave);
        this.burst.splice(i, 1);
        continue;
      }
      this.drawOpening(b.c, b.t);
    }
  }

  private radiusOf(state: MatchState, id: number): number {
    return state.grounds.find((g) => g.id === id)?.radius ?? 2;
  }

  /** The circle closing in on its edge, and the voices coming down into it, by how far from the press to the burst. */
  private drawCircle(s: Circle, radius: number, hidden = false): void {
    const { e } = this;
    s.stave ??= e.stave("own");
    const kc = clamp01(s.t / s.total);
    s.edge = radius - CIRCLE.inset;
    if (s.stave) {
      if (hidden) s.stave.o.group.visible = false;
      else e.setStave(s.stave, "own", { x: s.x, z: s.z, r: lerp(CIRCLE.from, s.edge, easeOut3(kc)), gap: lerp(CIRCLE.gap[0], CIRCLE.gap[1], kc), w: 0.024, a: 0.2 + 0.8 * kc, fill: 0.2 * kc });
    }
    if (hidden) return;
    for (let i = 0; i < VOICES.n; i++) {
      const t0 = VOICES.start + i * VOICES.beat;
      if (s.t < t0) continue;
      const k = clamp01((s.t - t0) / (s.total - t0));
      const ang = (i / VOICES.n) * TAU + k * VOICES.turn;
      const r = VOICES.r * (1 - 0.55 * k);
      _b.set(s.x + Math.cos(ang) * r, lerp(VOICES.y[0], VOICES.y[1], easeOut(k) * 0.4 + k * 0.6), s.z + Math.sin(ang) * r);
      e.note(_b, VOICES.size, Math.min(1, k * 5), 0.15, 0.2 * Math.sin(k * 6), i % 2 ? GLYPH.pair : GLYPH.eighth);
      e.glow.own.bb(_b, 1.0, 0.4, 0.1);
    }
  }

  /** After the burst: the stave thrown out, flashing, then gone. */
  private drawOpening(s: Circle, af: number): void {
    if (!s.stave) return;
    const k = af / CIRCLE.open;
    const a = af < 0.05 ? 1 + 1.5 * (af / 0.05) : 2.5 * tail((af - 0.05) / (CIRCLE.after - 0.05), 0) ** 1.4;
    this.e.setStave(s.stave, "own", { x: s.x, z: s.z, r: s.edge + CIRCLE.grow * easeOut(k), gap: 0.09 + 0.25 * easeOut(k), w: 0.024, a });
  }

  clear(): void {
    for (const s of [...this.casting.values(), ...this.waiting.values(), ...this.burst.map((b) => b.c)]) this.e.giveStave(s.stave);
    this.casting.clear();
    this.waiting.clear();
    this.burst.length = 0;
  }

  /** Every part once: the beads, the circle, the voices, a burst with a friend and an enemy in it. */
  warm(): void {
    const { e } = this;
    const s: Circle = { x: 0, z: 0, t: 0.3, total: 0.65, team: 0, edge: 1.8, stave: null, seen: true, acc: 0 };
    this.drawCircle(s, 2);
    e.giveStave(s.stave);
    this.column(0, 0, 2);
    e.ring(_a.set(0, 1, 0), 0.2, 1, 0.3, { pal: "tempo" });
  }
}
