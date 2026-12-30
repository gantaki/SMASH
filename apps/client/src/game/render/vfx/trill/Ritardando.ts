// Ritardando, his X (the approved preview tools/vfx-preview/kits/trill_kit.js, take «Поток нот» with take A's wind-up).
// The wind-up: round him, the conductor, the stave bent into a ring spinning in and closing, notes spiralling in to his
// raised hands, light gathering over his head; ahead, the music written out, the stave unrolling along the wave's way
// as wide as the wave, a hot point leading, notes set on its lines (the honest warning of where it goes). The release:
// a big flash, a ring, rings of sound over the floor. The wave (this module draws the projectile's head): a crescent
// on the floor, hot at its crest, a low sheet of sound standing on it, a river of notes rushing in it, faster and slower
// than the crest, motes shed off it; where the crest passes the written stave flashes and goes, its notes torn off and
// thrown ahead. Each enemy it passes through: a hard flash, a big lento bloom, a column of lento light through it, lento's
// stave on the floor, rings closing in and opening, a burst, lento's band down, ten notes hanging still round it then
// dropping (its cooldowns stopped), heavy motes at its feet. At its end the crest breaks, the notes in it thrown on.

import * as THREE from "three";
import { onField, type MatchState, type Projectile, type SimEvent } from "@smash/sim";
import type { ProjectileAbility } from "@smash/content";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, MOTES, UP, V, chestAt, easeOut, easeOut3, handAt, lerp, tail, type Pooled } from "./engine.ts";
import { GLYPH, SHOT_Y, Score, Wave, type Disc, type Glyph } from "./parts.ts";

/** The wave: how far beyond its radius its sides reach (m), how far the score runs past its range (m). */
const WAVE = { side: 0.3, over: 0.5, in: 1.5, break: 0.35, breakRun: 2.5 };
/** The river of notes in the wave, a second, and their speeds (m/s); motes shed off the crest, a second. */
const RIVER = { notes: 78, v: [17, 27], motes: 72 } as const;
/** The conductor's ring round him (m): from, to; notes spiralling in, a second; motes into his hands, a second. */
const CONDUCTOR = { r: [2.8, 1.6], spin: 9, notes: 34, gather: 60, top: 2.2 } as const;
/** A note written on the score every this many metres. */
const WRITTEN = 0.75;
/** How many waves at once (two of him). */
const WAVES = 2;
/** Frames unseen before a cast is given back. */
const MISS = 3;

interface Written {
  p: THREE.Vector3;
  z: number;
  cell: Glyph;
  born: number;
  played: boolean;
}
/** One cast of it: from the wind-up to the wave breaking. */
interface Cast {
  owner: number;
  wave: Wave;
  score: Score;
  stave: Pooled<Disc> | null;
  written: Written[];
  tick: number;
  nacc: number;
  acc: number;
  /** The projectile once it flies, its distance and way. */
  shot: number;
  dist: number;
  /** Visible wake on this leg. The score itself follows total travel. */
  wake: number;
  dir: THREE.Vector3;
  rate: { notes: number; motes: number };
  /** Hit already (by unit id). */
  hit: Set<number>;
  seen: boolean;
  /** Frames in a row neither wound up nor flown (the frame between the wind-up and the wave may have neither). */
  missed: number;
  /** Breaking at its end (s), -1 before. */
  breaking: number;
  end: THREE.Vector3;
}

const _a = V();
const _b = V();

export class Ritardando {
  private readonly free: { wave: Wave; score: Score }[] = [];
  private readonly casts: Cast[] = [];
  private clock = 0;

  constructor(
    private readonly e: Engine,
    ability: ProjectileAbility | undefined,
  ) {
    const half = (ability?.radius ?? 2) + WAVE.side;
    const len = (ability?.range ?? 13) + WAVE.over;
    for (let i = 0; i < WAVES; i++) this.free.push({ wave: new Wave(e.kit, half), score: new Score(e.kit, len, half) });
    this.half = half;
    this.len = len;
  }
  private readonly half: number;
  private readonly len: number;

  private castOf(owner: number): Cast | null {
    let s = this.casts.find((x) => x.owner === owner && x.shot < 0);
    if (s) return s;
    const got = this.free.pop();
    if (!got) return null;
    s = { owner, ...got, stave: null, written: [], tick: -1, nacc: 0, acc: 0, shot: -1, dist: 0, wake: 0, dir: V(0, 0, 1), rate: { notes: 0, motes: 0 }, hit: new Set(), seen: true, missed: 0, breaking: -1, end: V() };
    this.casts.push(s);
    return s;
  }

  // ---------- the wind-up ----------

  cast(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    const s = this.castOf(unit);
    if (!s) return;
    s.seen = true;
    const hidden = c.hidden.has(unit);
    s.stave ??= this.e.stave("own");
    if (hidden) {
      if (s.stave) s.stave.o.group.visible = false;
      s.score.group.visible = false;
      return;
    }
    const { e } = this;
    const ee = easeOut(k);
    const top = _a.set(x, CONDUCTOR.top, z);
    if (s.stave) e.setStave(s.stave, "own", { x, z, r: lerp(CONDUCTOR.r[0], CONDUCTOR.r[1], ee), gap: 0.11, n: 5, w: 0.028, sweep: Math.min(1, k * 1.6), rot: -k * k * CONDUCTOR.spin, a: 0.5 + k, fill: 0.15 * k });
    e.glow.own.bb(top, 1.2 + 2.4 * ee, 0.75, 0.6 * k);
    e.rosin.bb(top, 0.4 + 0.9 * ee, 1, ee);
    const tick = Math.floor(k * 4);
    if (tick !== s.tick) {
      s.tick = tick;
      e.ring(top, 1.6, 0.15, 0.16, { w: 0.05, a: 0.5 + 0.15 * tick, ease: (q) => q * q });
    }
    s.nacc += CONDUCTOR.notes * dt;
    while (s.nacc >= 1) {
      s.nacc -= 1;
      const a0 = rand(0, TAU);
      const r0 = rand(2.4, 3.2);
      const y0 = rand(0.3, 1.4);
      const cell = Math.random() < 0.5 ? GLYPH.eighth : GLYPH.sixteenth;
      const P = V();
      e.live(0.32, (q) => {
        const ang = a0 + q * 3;
        const r = r0 * (1 - easeOut(q));
        e.note(P.set(x + Math.cos(ang) * r, lerp(y0, CONDUCTOR.top, q * q), z + Math.sin(ang) * r), 0.32 * (1 - 0.4 * q), Math.min(1, q * 5), 0.4 * q, ang, cell);
      });
    }
    e.gather(s, top, dt, CONDUCTOR.gather, [0.8, 1.4], MOTES.lilac);
    // Ahead, the score unrolling from his hand along the aim.
    const h = handAt(x, z, dx, dz, _b);
    const sc = s.score;
    sc.group.visible = true;
    sc.group.position.set(h.x, 0.05, h.z);
    sc.group.rotation.y = Math.atan2(dx, dz);
    sc.u.uK!.value = easeOut3(k);
    sc.u.uA!.value = 0.5 + 0.7 * k;
    sc.u.uFront!.value = -99;
    const far = easeOut3(k) * this.len;
    const side = V(-dz, 0, dx);
    while ((s.written.length + 1) * WRITTEN < far) {
      const zz = (s.written.length + 1) * WRITTEN;
      const line = Math.floor(rand(0, 5));
      const across = (line - 2) * 0.38 * this.half;
      const cells = [GLYPH.eighth, GLYPH.pair, GLYPH.sixteenth, GLYPH.head] as const;
      s.written.push({ p: V(h.x, 0.32, h.z).addScaledVector(V(dx, 0, dz), zz).addScaledVector(side, -across), z: zz, cell: cells[Math.floor(rand(0, 4))]!, born: this.clock, played: false });
    }
    this.drawWritten(s);
  }

  private drawWritten(s: Cast): void {
    for (const w of s.written) {
      if (w.played) continue;
      const age = this.clock - w.born;
      this.e.note(w.p, 0.3, Math.min(1, age / 0.08), Math.max(0, 0.8 - age * 5), -0.2, w.cell);
    }
  }

  // ---------- the wave ----------

  fly(c: FxCtx, p: Projectile, x: number, z: number, dx: number, dz: number, dt: number): void {
    let s = this.casts.find((q) => q.shot === p.id);
    if (!s) {
      s = this.castOf(p.owner) ?? undefined;
      if (!s) return;
      s.shot = p.id;
      s.dist = Math.max(0, p.dist);
      s.dir.set(dx, 0, dz);
      this.release(c, s, x, z);
    }
    s.seen = true;
    s.dir.set(dx, 0, dz);
    s.dist += p.speed * dt;
    s.wake = c.trail?.(p) ?? s.dist;
    const { e } = this;
    const d = s.dist;
    const head = _a.set(x, 0, z);
    s.wave.set(x, z, dx, dz, d, Math.min(1, d / WAVE.in) * (1 - 0.15 * (d / this.len)), c.time, s.wake);
    const side = V(-dz, 0, dx);
    s.rate.notes += RIVER.notes * dt;
    const cells = [GLYPH.eighth, GLYPH.pair, GLYPH.sixteenth, GLYPH.eighth] as const;
    while (s.rate.notes >= 1) {
      s.rate.notes -= 1;
      const xs = rand(-1, 1);
      const q = V(x, rand(0.25, 1.5), z).addScaledVector(side, xs * this.half * 0.95).addScaledVector(s.dir, 0.9 - 0.55 * xs * xs - rand(0, 1.2));
      e.loosen(q, s.dir.clone().multiplyScalar(rand(RIVER.v[0], RIVER.v[1])).add(V(0, rand(0, 0.6), 0)), rand(0.22, 0.4), rand(0.4, 0.65), { g: -0.3, drag: 1.2, spin: rand(-3, 3), alpha: rand(0.7, 1), flash: 0.5, cell: cells[Math.floor(rand(0, 4))]! });
    }
    s.rate.motes += RIVER.motes * dt;
    while (s.rate.motes >= 1) {
      s.rate.motes -= 1;
      const xs = rand(-1, 1);
      const q = _b.copy(head).setY(rand(0.1, 1.2)).addScaledVector(side, xs * this.half).addScaledVector(s.dir, 0.85 - 0.55 * xs * xs);
      e.motes(q, { spd: 2, dx, dz, cone: 0.6, vy: rand(0.5, 2), ...MOTES.lilac, size: rand(0.12, 0.22), life: rand(0.45, 0.8), drag: 2.5, grav: -0.5 });
    }
    s.score.u.uFront!.value = d + 0.6;
    for (const w of s.written) {
      if (w.played || w.z > d + 0.8) continue;
      w.played = true;
      e.loosen(w.p, s.dir.clone().multiplyScalar(rand(19, 24)).add(V(0, rand(1, 2.2), 0)), 0.36, 0.55, { cell: w.cell, g: 1, drag: 1.4, flash: 1 });
    }
    this.drawWritten(s);
  }

  private release(c: FxCtx, s: Cast, x: number, z: number): void {
    const { e } = this;
    this.e.giveStave(s.stave);
    s.stave = null;
    s.score.u.uK!.value = 1;
    const owner = c.state.units.find((u) => u.id === s.owner);
    if (!owner || c.hidden.has(owner.id)) return;
    const at = c.pos(owner);
    const top = V(x, SHOT_Y, z);
    e.pop(top, 2.8, 0.21, { rosin: true, a: .65 });
    e.pop(top, 3.8, 0.36, { hot: 0, a: 0.32 });
    e.ring(top, 0.3, 2.6, 0.32, { w: 0.1, a: 1, hot: 0.6 });
    e.floor(at.x, at.z, { r0: 0.4, r1: 3.2, n: 3, gap: 0.4, w: 0.12, dur: 0.5, a: 1.6 });
  }

  /** An enemy it passed through (its projectilePierce). */
  pierce(ev: Extract<SimEvent, { t: "projectilePierce" }>, c: FxCtx, radius: number): void {
    const s = this.casts.find((q) => q.shot === ev.id);
    const foe = struckBy(c.state, ev.x, ev.z, ev.team, radius, s?.hit);
    if (!foe) return;
    s?.hit.add(foe);
    const u = c.state.units.find((q) => q.id === foe)!;
    const { e } = this;
    const at = c.pos(u);
    const ch = chestAt(at.x, at.z);
    const dir = s?.dir ?? V(0, 0, 1);
    if (c.hidden.has(foe)) return;
    // One low accent, then the stave carries the movement. The wave itself stays bright at both tips.
    e.pop(V(at.x, 0.45, at.z), 3.4, 0.29, { hot: 0.25, a: 0.55, pal: "lento" });
    e.blast(ch, 0.82, dir);
    const P = V();
    const col = V();
    e.live(0.55, (k) => {
      const p = e.at(foe, P);
      if (p) e.stl.ax(col.set(p.x, 1.5, p.z), UP, 2.6 * (0.55 + 0.45 * easeOut(Math.min(1, k * 3))), 0.53 * (1 - 0.55 * k), tail(k, 0.15), 1 - k);
    });
    e.staveFor("lento", 0.7, (k) => {
      const p = e.at(foe, P);
      return p ? { x: p.x, z: p.z, r: 0.3 + 1.9 * easeOut(k), gap: 0.13, n: 3, w: 0.05 + 0.04 * k, a: 1.1 * (k < 0.08 ? k / 0.08 : tail(k, 0.3)) } : { r: 0.1, a: 0 };
    });
    e.ring(ch, 2.2, 0.25, 0.3, { w: 0.1, a: 1, pal: "lento", ease: (q) => q * (2 - q) });
    e.ring(ch, 0.3, 1.9, 0.35, { w: 0.09, a: 1, pal: "lento", delay: 0.25 });
    e.ring(ch, 0.3, 1.3, 0.3, { w: 0.07, a: 0.8, pal: "lento", delay: 0.33 });
    e.body(u, false, 1.4);
    e.freeze(at.x, at.z, 6, { hold: 0.5, life: 1.1 });
    e.sink(foe, 1.15, 14, 0.15);
  }

  /** Its end: the crest breaks, the notes in it thrown on, the score fading. */
  end(ev: Extract<SimEvent, { t: "projectileEnd" }>): void {
    const s = this.casts.find((q) => q.shot === ev.id);
    if (!s) return;
    s.breaking = 0;
    s.end.set(ev.x, 0, ev.z);
    const { e } = this;
    const dir = s.dir;
    const side = V(-dir.z, 0, dir.x);
    for (let i = 0; i < 14; i++) {
      const xs = rand(-1, 1);
      e.loosen(V(ev.x, rand(0.3, 1.4), ev.z).addScaledVector(side, xs * 2), dir.clone().multiplyScalar(rand(4, 7)).add(V(0, rand(1, 2.5), 0)), rand(0.26, 0.38), rand(0.6, 0.9), { g: 2, drag: 2 });
    }
    for (const sg of [-1, 1]) e.motes(V(ev.x, 1, ev.z).addScaledVector(side, sg), { n: 14, spd: 5, dx: dir.x, dz: dir.z, cone: 0.9, vy: 1, up: 0.5, life: 0.6, ...MOTES.lilac });
    for (const w of s.written) w.played = true;
  }

  // ---------- every frame ----------

  frame(c: FxCtx, dt: number): void {
    this.clock += dt;
    for (let i = this.casts.length - 1; i >= 0; i--) {
      const s = this.casts[i]!;
      if (s.breaking >= 0) {
        s.breaking += dt;
        const k = s.breaking / WAVE.break;
        if (k >= 1) {
          this.give(i);
          continue;
        }
        s.wave.set(s.end.x + s.dir.x * WAVE.breakRun * easeOut(k), s.end.z + s.dir.z * WAVE.breakRun * easeOut(k), s.dir.x, s.dir.z, this.len + WAVE.breakRun * k, tail(k, 0) ** 1.3, c.time, s.wake * (1 - k));
        s.score.u.uA!.value = 1.2 * Math.max(0, 1 - s.breaking / 0.3);
        continue;
      }
      if (s.seen) {
        s.seen = false;
        s.missed = 0;
        continue;
      }
      // A wind-up cut short, or a wave gone with no end seen (a round over): back to the pool.
      if (++s.missed >= MISS) this.give(i);
    }
  }

  private give(i: number): void {
    const s = this.casts[i]!;
    this.e.giveStave(s.stave);
    s.wave.group.visible = false;
    s.score.group.visible = false;
    this.casts.splice(i, 1);
    this.free.push({ wave: s.wave, score: s.score });
  }

  clear(): void {
    for (let i = this.casts.length - 1; i >= 0; i--) this.give(i);
  }

  /** Every part once: both waves and scores lit. */
  warm(c: FxCtx): void {
    for (const { wave, score } of this.free) {
      wave.set(0, 0, 0, 1, 1, 1, c.time);
      score.group.visible = true;
      score.u.uA!.value = 1;
      score.u.uK!.value = 1;
    }
  }
}

/** The enemy of team `team` nearest (x, z) within `radius` of the wave's middle line, not struck before. */
function struckBy(state: MatchState, x: number, z: number, team: 0 | 1, radius: number, hit?: Set<number>): number | null {
  let best: number | null = null;
  let bd = Infinity;
  for (const u of state.units) {
    if (u.team === team || !onField(u) || hit?.has(u.id)) continue;
    const d = Math.hypot(u.x - x, u.z - z) - u.radius;
    if (d < radius && d < bd) {
      bd = d;
      best = u.id;
    }
  }
  return best;
}
