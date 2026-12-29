// Her thrown feathers (the approved preview tools/vfx-preview/kits/feint.js, take «Хромовый росчерк»): Quick
// Feather, Pincer (the same feather, heavier) and Lure (the same feather in the lure's magenta, twinkling).
// Through the wind-up a feather rises in her hand and turns toward the aim, its halo growing, motes drawn in: Pincer's
// small and violet, with small feathers whirling in to the hand among them; Lure's pink, hearts drifting in with them,
// a pink halo round the hand. On the release a star glint and a spray of diamond sparks. In flight the feather itself
// (this module draws the projectile's head: no core) in a halo, leading a white-hot streak in a wide ribbon, small feathers peeling off on
// the way (Lure's twinkles instead). Where it lands: the burst every feather of hers makes (engine.ts), a diamond
// opening upright in front of whoever was hit; Pincer's shove a shock ring and a thin skid of light along it; Lure's charm takes over from there (Lure.ts).
// A double's shot (and its wind-up) is drawn exactly as hers: nothing in the effect may tell the real one.

import * as THREE from "three";
import { type Ability } from "@smash/content";
import { onField, type Projectile, type SimEvent } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, UP, V } from "./engine.ts";
import { windUps } from "./figures.ts";
import { HeartSet, SHOT_Y, aimStrip, skid, type Streak } from "./parts.ts";
import type { FeintCode } from "./codes.ts";

/** The feather's sheen in flight: steady (a sheen that pulsed with the distance flew flickered, ~9 Hz). */
const SHEEN = 0.45;
/** Lure's twinkles left along its path: size (m) and how long each lingers (s), long enough to read as a trail, not a blink. */
const TWINKLE = { size: 0.75, dur: 0.45 };

/** How a feather of hers looks (m): length and width (the drawing is four times as long as it is wide), the streak's core and ribbon widths, a scale for the rest, a small feather peeling off every `peel` m, a twinkle every `twinkle` m. */
interface Look {
  flen: number;
  fw: number;
  core: number;
  halo: number;
  scale: number;
  peel: number;
  twinkle: number;
  lure: boolean;
  /** Feathers drawn in to the hand through the wind-up (GATHER), its motes small and violet. */
  gather: boolean;
}
/** The preview's three feathers (QUICK, PINCER, LURE_SHOT). */
const LOOK: Record<"feint_quick_feather" | "feint_pincer" | "feint_lure", Look> = {
  feint_quick_feather: { flen: 1.0, fw: 0.27, core: 0.1, halo: 0.42, scale: 1, peel: 1.5, twinkle: 0, lure: false, gather: false },
  feint_pincer: { flen: 1.45, fw: 0.39, core: 0.16, halo: 0.62, scale: 1.35, peel: 0.9, twinkle: 0, lure: false, gather: true },
  feint_lure: { flen: 1.1, fw: 0.3, core: 0.11, halo: 0.46, scale: 1.1, peel: 0, twinkle: 1.4, lure: true, gather: false },
};
export type FeatherCode = keyof typeof LOOK;
export const isFeather = (code: FeintCode | undefined): code is FeatherCode => !!code && Object.hasOwn(LOOK, code);

/** The halo round a feather in flight: its length as a share of the feather, its width as a share of the feather's. */
const HALO = { len: 2.0, w: 2.3 };
/** The streak behind it: the core's and the ribbon's longest (m), times the look's scale. */
const STREAK = { core: 2.4, ribbon: 3.0 };
/** Seconds the streak takes to catch up with a feather that has landed. */
const CATCH_UP = 0.12;
/** The hand a feather is held in: to her right and in front (m), at this height. */
const HAND = { side: 0.35, fwd: 0.5, y: 1.35 };
/**
 * The feathers drawn in to the hand through a wind-up, a vortex round it: how many, how many times each comes in over
 * the wind-up, how far out it starts (m, times the look's scale), how long it is (m, the same), how many turns it makes
 * round the hand on the way (faster as it nears, as in a whirlpool), and the afterimages behind each (how many, how far
 * back along its way as a share of it). Each one sways on its way (WOBBLE). Where each is comes from the wind-up's
 * progress alone, so it is drawn the same at her and at every double.
 */
const GATHER = { n: 7, laps: 1.0, from: 1.25, len: 0.34, turns: 1.0, trail: 3, trailGap: 0.035 };
/** Height each gathered feather starts at, from the hand (m, times the look's scale): a funnel, some below, some above. */
const GATHER_Y = [-0.55, 0.35, -0.2, 0.55, -0.45, 0.15, -0.05];
/** Each feather's own pace (times GATHER.laps): they do not come in together. */
const GATHER_PACE = [1.0, 0.86, 1.12, 0.93, 1.06, 0.82, 1.17];
/**
 * How a gathered feather sways off the spiral: surging ahead and lagging round it (radians), drifting out and in (a
 * share of its radius), bobbing (m), tipping off its path (a share of it) and turning over (turns over its way).
 */
const WOBBLE = { surge: 0.4, drift: 0.2, bob: 0.14, tip: 0.7, roll: 2.5 };
/**
 * Lure's wind-up: hearts drawn in to the hand (how many, times in over the wind-up, from how far (m), how far round
 * (turns), their size (m)), a pink halo round the hand (m) and its motes (a second, size m).
 */
const LURE_CAST = { hearts: 6, laps: 1.1, from: 1.2, turns: 0.45, size: 0.36, halo: 1.3, motes: 180, moteSize: 0.13 };
/** The hearts drawn at most by wind-ups in one frame (her, a double and a hall of copies). */
const MAX_CAST_HEARTS = 48;
/** Pincer's shove: its shock ring (m, s, width, alpha), its skid (m long, alpha, s), how long a target counts as shoved (s). */
const SHOVE = { r0: 0.3, r1: 2.4, dur: 0.3, w: 0.13, a: 0.8, skid: 3.2, skidA: 1.3, skidDur: 0.75, once: 0.5 };
/** Lure's hit ring drawing in (m, s, width, alpha). */
const LURE_RING = { r0: 1.3, r1: 0.4, dur: 0.4, w: 0.14, a: 1.3 };

interface Flying {
  look: Look;
  eng: Engine;
  streak: Streak;
  dist: number;
  x: number;
  z: number;
  peel: number;
  tw: number;
  seen: boolean;
  dx: number;
  dz: number;
}
interface Ending {
  eng: Engine;
  streak: Streak;
  head: THREE.Vector3;
  dir: THREE.Vector3;
  core: number;
  ribbon: number;
  dist: number;
  t: number;
}

const _a = V();
const _b = V();
const _c = V();
const _d = V();
const _e = V();
const _f = V();
const _g = V();
const _h = V();

export class Feathers {
  private readonly flying = new Map<number, Flying>();
  private readonly ending: Ending[] = [];
  /** When a target was last shoved by a Pincer (view seconds): one shove a target, and one skid. */
  private readonly shoved = new Map<number, number>();

  /** The hearts Lure's wind-ups draw this frame (Lure.ts has its own for the charm). */
  private readonly castHearts: HeartSet;

  constructor(
    private readonly violet: Engine,
    private readonly magenta: Engine,
  ) {
    this.castHearts = new HeartSet(magenta.kit, MAX_CAST_HEARTS);
  }

  private engOf(look: Look): Engine {
    return look.lure ? this.magenta : this.violet;
  }

  // ---------- the wind-up ----------

  /** Every frame of her wind-up (k 0..1): at her hand, and at each of her doubles that winds up with her. */
  cast(c: FxCtx, code: FeatherCode, unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, dt: number): void {
    const look = LOOK[code];
    windUps(c, unit, x, z, dx, dz, a, (fx, fz, fdx, fdz) => this.windUp(look, fx, fz, fdx, fdz, k, dt));
  }

  private windUp(look: Look, x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    const eng = this.engOf(look);
    const hand = _a.set(x - dz * HAND.side + dx * HAND.fwd, HAND.y, z + dx * HAND.side + dz * HAND.fwd);
    const e = 1 - (1 - Math.min(1, k)) ** 2;
    const axis = _b.copy(UP).lerp(_d.set(dx, 0, dz), e).normalize();
    const c = _c.copy(hand).addScaledVector(UP, 0.28 * (1 - e)).addScaledVector(axis, -look.flen * (0.15 + 0.2 * (look.scale - 1)));
    eng.feathers.put(c, axis, look.flen * (0.7 + 0.3 * e), look.fw, Math.min(1, k * 3), 0.5 * e);
    eng.glows.put(c, axis, look.flen * 1.7, (0.5 + 0.4 * e) * look.scale, 0.35 + 0.65 * e, 0.3 * e);
    if (look.gather) this.gather(eng, look, hand, dx, dz, Math.min(1, k));
    if (look.lure) this.lureCast(eng, hand, dx, dz, Math.min(1, k), e, dt);
    // Motes drawn in to the hand: where feathers gather, smaller and violet among them.
    else if (dt > 0 && Math.random() < 0.7 * look.scale) {
      const o = V(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.7, 1) * look.scale);
      const v = o.clone().multiplyScalar(-1 / 0.22);
      const s = v.length();
      const col = look.gather ? { col: eng.col.lit, col2: eng.col.main, size: 0.09 } : { col: eng.col.hot, col2: eng.col.main, size: 0.15 };
      eng.kit.particles.emit(hand.x + o.x, hand.y + o.y, hand.z + o.z, { spd: s, dx: v.x / s, dz: v.z / s, cone: 0, vy: v.y, life: 0.2, ...col });
    }
  }

  /** The feathers drawn in to the hand at progress k of the wind-up: spiralling in round it, swaying, fading at it. */
  private gather(eng: Engine, look: Look, hand: THREE.Vector3, dx: number, dz: number, k: number): void {
    const fade = Math.min(1, k * 4) * Math.min(1, (1 - k) * 8);
    const face = Math.atan2(dx, dz);
    for (let i = 0; i < GATHER.n; i++) {
      const t = (k * GATHER.laps * GATHER_PACE[i % GATHER_PACE.length]! + i / GATHER.n) % 1;
      const a = Math.min(1, t * 5) * Math.min(1, (1 - t) * 6) * fade;
      if (a <= 0.01) continue;
      const len = GATHER.len * look.scale * (1 - 0.45 * t);
      const p = this.vortexAt(_e, hand, look, face, i, t);
      const axis = _f.subVectors(this.vortexAt(_g, hand, look, face, i, Math.min(1, t + 0.02)), p);
      if (axis.lengthSq() < 1e-8) continue;
      axis.normalize();
      // Tipped off its path and turning over as it goes, as a feather caught in a draught does.
      const roll = (t * WOBBLE.roll + i * 0.37) * Math.PI * 2;
      axis.addScaledVector(UP, WOBBLE.tip * Math.sin(roll * 0.5 + i) * (1 - t)).normalize();
      const flat = 0.35 + 0.65 * Math.abs(Math.cos(roll));
      eng.feathers.put(p, axis, len, len * 0.27 * flat, a, 0.8 * Math.sin(roll) ** 2);
      eng.glows.put(p, axis, len * 1.5, len * 0.6, a * 0.5, 0.25);
      // Afterimages back along its way: the curve it is drawn in on reads as a whirl, not a straight line.
      for (let j = 1; j <= GATHER.trail && t - j * GATHER.trailGap > 0; j++) {
        const q = this.vortexAt(_g, hand, look, face, i, t - j * GATHER.trailGap);
        const qa = this.vortexAt(_h, hand, look, face, i, t - (j - 1) * GATHER.trailGap).sub(q);
        const d = qa.length();
        if (d < 1e-4) continue;
        eng.glows.put(q.addScaledVector(qa, 0.5), qa.divideScalar(d), d * 1.6, len * 0.35 * (1 - j / (GATHER.trail + 1)), a * 0.5 * (1 - j / (GATHER.trail + 1)), 0.15);
      }
    }
  }

  /**
   * Where gathered feather i is at t (0 out, 1 in the hand): round the hand, turning faster as it nears, the funnel
   * closing, surging and lagging, drifting and bobbing on the way (all of it gone by the time it reaches the hand).
   */
  private vortexAt(out: THREE.Vector3, hand: THREE.Vector3, look: Look, face: number, i: number, t: number): THREE.Vector3 {
    const w = 1 - t;
    const r = GATHER.from * look.scale * w ** 1.1 * (1 + WOBBLE.drift * Math.sin(t * 9.4 + i * 1.7));
    const th = face + (i / GATHER.n) * Math.PI * 2 + GATHER.turns * Math.PI * 2 * t ** 1.6 + WOBBLE.surge * Math.sin(t * 7.9 + i * 2.1) * w;
    const y = GATHER_Y[i % GATHER_Y.length]! * look.scale * w ** 1.5 + WOBBLE.bob * Math.sin(t * 12.6 + i * 2.3) * w;
    return out.set(hand.x + Math.sin(th) * r, hand.y + y, hand.z + Math.cos(th) * r);
  }

  /**
   * Lure's wind-up at progress k (e eased): a pink halo round the hand, hearts drifting in to it round a slow spiral,
   * bobbing and rocking, and pink motes rushing in. The hearts are placed from k alone (a double's are the same).
   */
  private lureCast(eng: Engine, hand: THREE.Vector3, dx: number, dz: number, k: number, e: number, dt: number): void {
    const L = LURE_CAST;
    eng.glows.put(hand, UP, L.halo * (0.6 + 0.4 * e), L.halo * (0.6 + 0.4 * e), 0.45 + 0.75 * e, 0.5 * e);
    const fade = Math.min(1, k * 4) * Math.min(1, (1 - k) * 8);
    const face = Math.atan2(dx, dz);
    for (let i = 0; i < L.hearts; i++) {
      const t = (k * L.laps + i / L.hearts) % 1;
      const a = Math.min(1, t * 4) * Math.min(1, (1 - t) * 5) * fade;
      if (a <= 0.01) continue;
      const w = 1 - t;
      const r = L.from * w ** 1.2;
      const th = face + (i / L.hearts) * Math.PI * 2 + L.turns * Math.PI * 2 * t ** 1.4 + 0.3 * Math.sin(t * 6 + i);
      const y = (0.45 * Math.sin(i * 2.4) + 0.12 * Math.sin(t * 11 + i * 1.9)) * w;
      this.castHearts.put(_e.set(hand.x + Math.sin(th) * r, hand.y + y, hand.z + Math.cos(th) * r), L.size * (0.55 + 0.45 * w), a, 0.35 * Math.sin(t * 8 + i * 1.3));
    }
    if (dt <= 0) return;
    // As many a second at any frame rate.
    const count = Math.floor(L.motes * dt + Math.random());
    for (let n = 0; n < count; n++) {
      const o = V(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.6, 1.1));
      const v = o.clone().multiplyScalar(-1 / 0.24);
      const s = v.length();
      eng.kit.particles.emit(hand.x + o.x, hand.y + o.y, hand.z + o.z, { spd: s, dx: v.x / s, dz: v.z / s, cone: 0, vy: v.y, life: 0.24, col: n === 0 ? eng.col.lit : eng.col.main, col2: eng.col.main, size: L.moteSize });
    }
  }

  // ---------- in flight ----------

  /** Every frame of a feather in flight (hers or a double's, drawn the same): its head at (x, z), flying (dx, dz). */
  fly(code: FeatherCode, p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): void {
    let f = this.flying.get(p.id);
    const head = _a.set(x, SHOT_Y, z);
    const dir = _b.set(dx, 0, dz);
    if (!f) {
      const look = LOOK[code];
      const eng = this.engOf(look);
      f = { look, eng, streak: eng.streaks.take(look.core, look.halo), dist: 0, x, z, peel: 0, tw: 0, seen: true, dx, dz };
      this.flying.set(p.id, f);
      this.release(f, head, dir);
    }
    const { look, eng } = f;
    f.seen = true;
    const turned = f.dx * dx + f.dz * dz < 0.9;
    f.dx = dx;
    f.dz = dz;
    // Only shed feathers along the visible path. A late snapshot or a portal must not
    // paint the missing flight behind a newly visible shot, nor connect two gates.
    const step = Math.hypot(x - f.x, z - f.z);
    if (turned || step > Math.max(1, p.speed * dt * 2) || step > STREAK.ribbon * look.scale) {
      f.dist = f.peel = f.tw = 0;
    } else f.dist += step;
    f.x = x;
    f.z = z;
    eng.feathers.put(_c.copy(head).addScaledVector(dir, -look.flen / 2), dir, look.flen, look.fw, 1, SHEEN);
    eng.glows.put(_c.copy(head).addScaledVector(dir, -look.flen * 0.45), dir, look.flen * HALO.len, look.fw * HALO.w, 1, 0.5);
    aimStrip(f.streak.core, _c.copy(head).addScaledVector(dir, -look.flen * 0.55), dir, Math.min(f.dist, STREAK.core * look.scale), 1);
    aimStrip(f.streak.halo, head, dir, Math.min(f.dist + look.flen, STREAK.ribbon * look.scale), 1);
    f.streak.halo.material.uniforms.uDist!.value = f.dist;
    f.streak.halo.material.uniforms.uTime!.value = c.time;
    // Small feathers peel off the streak on the way; Lure's twinkles instead.
    while (look.peel > 0 && f.peel + look.peel < f.dist) {
      f.peel += look.peel;
      eng.flut(_c.copy(head).addScaledVector(dir, -(f.dist - f.peel)), V(rand(-1.2, 1.2), rand(0.4, 1.2), rand(-1.2, 1.2)).addScaledVector(dir, 2), rand(0.22, 0.3) * look.scale, rand(0.6, 0.8));
    }
    while (look.twinkle > 0 && f.tw + look.twinkle < f.dist) {
      f.tw += look.twinkle;
      eng.glint(_c.copy(head).addScaledVector(dir, -(f.dist - f.tw)), TWINKLE.size, TWINKLE.dur, eng.pal.main);
    }
  }

  /** The release, on a feather's first frame: a star glint, a flare, diamond sparks and motes thrown forward. */
  private release(f: Flying, at: THREE.Vector3, dir: THREE.Vector3): void {
    const { eng, look } = f;
    eng.glint(at, 1.3 * look.scale, 0.16);
    eng.flare(at, 1.6 * look.scale, 0.14);
    for (let i = 0; i < 6; i++) eng.spark(at, dir.clone().multiplyScalar(rand(6, 10)).add(V(rand(-2, 2), rand(-1, 2), rand(-2, 2))), 0.26, 0.1, rand(0.14, 0.22), 1);
    eng.kit.particles.emit(at.x, at.y, at.z, { n: 10, spd: 7, dx: dir.x, dz: dir.z, cone: 0.4, vy: 0.4, col: eng.col.hot, col2: eng.col.main, life: 0.2, size: 0.16, drag: 4 });
  }

  // ---------- where it lands ----------

  /** A feather stopped at (x, z): `hit` something (a unit, a crate), or a wall, or its range. Returns where it hit, or null. */
  end(code: FeatherCode, e: Extract<SimEvent, { t: "projectileEnd" }>, c: FxCtx): THREE.Vector3 | null {
    const look = LOOK[code];
    const eng = this.engOf(look);
    const f = this.flying.get(e.id);
    const h = V(e.x, SHOT_Y, e.z);
    const dir = f ? V(f.dx, 0, f.dz) : this.fromShooter(c, h, e.team);
    if (f) {
      this.flying.delete(e.id);
      this.ending.push({ eng, streak: f.streak, head: h.clone(), dir: dir.clone(), core: Math.min(f.dist, STREAK.core * look.scale), ribbon: Math.min(f.dist + look.flen, STREAK.ribbon * look.scale), dist: f.dist, t: 0 });
    }
    // Taken in by a mouth or a well: it is gone, not broken on anything.
    if (e.reason === "swallowed") return null;
    if (e.reason !== "hit") {
      this.spent(eng, look, h, dir);
      return null;
    }
    const angle = Math.atan2(dir.x, dir.z);
    if (code === "feint_quick_feather") {
      eng.burst(h, dir);
      eng.diamond(h);
    } else if (code === "feint_pincer") {
      eng.burst(h, dir, look.scale);
      eng.ring(h.x, h.z, SHOVE.r0, SHOVE.r1, SHOVE.dur, SHOVE.w, SHOVE.a);
      const t = this.target(c, h, e.team);
      const last = t === undefined ? undefined : this.shoved.get(t);
      if (t !== undefined && (last === undefined || c.time - last > SHOVE.once)) {
        // The first shove on a target: a skid of light along it, sparks thrown along the floor, a big diamond.
        this.shoved.set(t, c.time);
        skid(eng.kit, h.x, h.z, angle, SHOVE.skid, SHOVE.skidA, SHOVE.skidDur);
        for (let i = 0; i < 8; i++) eng.spark(V(h.x, 0.15, h.z), V(dir.x, 0, dir.z).multiplyScalar(rand(4, 9)).add(V(rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5))), 0.3, 0.12, rand(0.25, 0.4));
        eng.diamond(h, 1.35, 1.2, 0.42);
      } else eng.diamond(h, 1.1);
    } else {
      eng.burst(h, dir, look.scale);
      eng.ring(h.x, h.z, LURE_RING.r0, LURE_RING.r1, LURE_RING.dur, LURE_RING.w, LURE_RING.a);
    }
    return h;
  }

  /**
   * The way a shot that ended before its first frame drawn (point-blank) flew: from the nearest figure of team `team`
   * the viewer sees to h (every figure of hers throws the same feather, so this tells none of them apart).
   */
  private fromShooter(c: FxCtx, h: THREE.Vector3, team: 0 | 1): THREE.Vector3 {
    let best = Infinity;
    const d = V(0, 0, 1);
    for (const u of c.state.units) {
      if (u.team !== team || !onField(u) || c.hidden.has(u.id)) continue;
      const dx = h.x - u.x;
      const dz = h.z - u.z;
      const m = Math.hypot(dx, dz);
      if (m > 1e-3 && m < best) {
        best = m;
        d.set(dx / m, 0, dz / m);
      }
    }
    return d;
  }

  /** The unit a shot of team `team` hit at h: the nearest one on the field of the other team. */
  private target(c: FxCtx, h: THREE.Vector3, team: 0 | 1): number | undefined {
    let best: number | undefined;
    let bd = Infinity;
    for (const u of c.state.units) {
      if (u.team === team || !onField(u)) continue;
      const d = Math.hypot(u.x - h.x, u.z - h.z);
      if (d < bd) {
        bd = d;
        best = u.id;
      }
    }
    return best;
  }

  /** A feather spent on a wall or at the end of its range: a small glint, a few sparks, the feather drops. */
  private spent(eng: Engine, look: Look, h: THREE.Vector3, dir: THREE.Vector3): void {
    eng.glint(h, 1.1 * look.scale, 0.16);
    for (let i = 0; i < 4; i++) eng.spark(h, V(rand(-1, 1), rand(0, 1), rand(-1, 1)).normalize().multiplyScalar(rand(3, 6)).addScaledVector(dir, -2), 0.24, 0.1, rand(0.15, 0.25), 0.6);
    eng.flut(h.clone(), V(rand(-0.6, 0.6), 0.6, rand(-0.6, 0.6)).addScaledVector(dir, 1.5), look.flen * 0.5, 0.9);
  }

  // ---------- every frame ----------

  /** Before the engines draw: feathers gone, streaks catching up. */
  frame(c: FxCtx, dt: number): void {
    // The wind-ups drew their hearts before this frame: shown now, the list starts again for the next one.
    this.castHearts.end();
    this.castHearts.begin();
    // A feather nobody drew this frame is gone (a round over, swallowed): its streak goes back to the pool.
    for (const [id, f] of this.flying) {
      if (!f.seen) {
        f.eng.streaks.give(f.streak);
        this.flying.delete(id);
      } else f.seen = false;
    }
    for (let i = this.ending.length - 1; i >= 0; i--) {
      const e = this.ending[i]!;
      e.t += dt;
      const k = e.t / CATCH_UP;
      if (k >= 1) {
        e.eng.streaks.give(e.streak);
        this.ending.splice(i, 1);
        continue;
      }
      aimStrip(e.streak.core, e.head, e.dir, e.core * (1 - k), 1 - k);
      aimStrip(e.streak.halo, e.head, e.dir, e.ribbon * (1 - k * 0.6), (1 - k) ** 1.5);
      e.streak.halo.material.uniforms.uDist!.value = e.dist;
      e.streak.halo.material.uniforms.uTime!.value = c.time;
    }
    for (const [id, t] of this.shoved) if (c.time - t > SHOVE.once) this.shoved.delete(id);
  }

  clear(): void {
    for (const f of this.flying.values()) f.eng.streaks.give(f.streak);
    this.flying.clear();
    for (const e of this.ending) e.eng.streaks.give(e.streak);
    this.ending.length = 0;
    this.shoved.clear();
    this.castHearts.begin();
    this.castHearts.end();
  }

  /** Every look once on the warm-up's kit: wind-ups, the skid (the engines warm their own parts). */
  warm(): void {
    for (const look of Object.values(LOOK)) this.windUp(look, 0, 0, 0, 1, 0.5, 0);
    this.castHearts.end();
    skid(this.violet.kit, 0, 0, 0, SHOVE.skid, 1, 0.5);
  }
}
