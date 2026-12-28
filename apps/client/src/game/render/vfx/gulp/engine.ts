// What every effect of Chanchu's is made of (the approved previews tools/vfx-preview/kits/gulp.js and gulp_kit.js,
// their `engine` and `jelly`): the instanced quads (globs and drops of his spit, blots on the floor, the tongue's tip,
// the little light of a hit, streaks of air, rings) and what lives a moment: globs flung that fall, blots that dry,
// flashes and rings, a glob stuck to a body sliding down, a crown of jelly thrown up by a landing. The pooled strips
// (strings of spit, his tongue), shells, crowns, bogs and the big tongue are made once, when the module is built (and
// warmed before the fight), and shown while in use: nothing is made, compiled or uploaded on a cast
// (docs/PERFORMANCE.md §1–§2). Effects put their quads in before frame(), which steps the lives, draws the frame's quads
// and starts the next frame's lists. Everything settles fast and fades out softly (`tail`), never cut at its end.

import * as THREE from "three";
import { onField, type ChampionUnit, type MatchState, type Unit } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import type { FxCtx } from "../kits.ts";
import { FLESH, GOO, JELLY, Quads, RGBS, Rope, SHOT, STYLE, Strips, THICK, TONGUE, bog, crown, shell, timeOf, type Bog, type Crown, type Shell } from "./parts.ts";

export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0);

export const clamp01 = (k: number): number => (k < 0 ? 0 : k > 1 ? 1 : k);
export const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
export const smooth = (k: number): number => {
  const x = clamp01(k);
  return x * x * (3 - 2 * x);
};
/** 1 until `from`, then easing out to 0 at 1: how everything here fades. */
export const tail = (k: number, from = 0.5): number => 1 - smooth((k - from) / (1 - from));

/** The most of each part drawn in one frame (two of him on the field, a Big Gulp's spray, a bog's bubbles). */
const MAX = { goo: 320, shot: 64, tongue: 24, splats: 140, glows: 60, streaks: 120, rings: 40 };
/** Made once: strings of spit, tongues (one each for two of him), shells (allies he shields, his own), crowns, bogs. */
const POOL = { strands: 10, tongues: 2, shells: 6, crowns: 4, bogs: 2 };
/** A glob's fall (m/s²) and the height it is gone at (m): nothing it drops lies on the floor unless asked (a blot). */
const FALL = 11;
const FLOOR = 0.04;
/** His mouth on the squat toad: how far in front of his middle, how high (m). */
export const MOUTH = { fwd: 0.6, y: 1.0 };
/** The height shots fly at (Fx draws projectiles there). */
export const SHOT_Y = 1.15;
/** A champion's leap arc (Units.ts: its body rises sin(k·π)·2 m). */
const LEAP_H = 2;

interface Life {
  life: number;
  age: number;
  f: (k: number, age: number, dt: number) => void;
  done: (() => void) | null;
}
/** A thing from a pool, in use or free. */
export interface Pooled<T> {
  o: T;
  busy: boolean;
}
const pool = <T>(n: number, make: () => T): Pooled<T>[] => Array.from({ length: n }, () => ({ o: make(), busy: false }));
function takeFrom<T>(p: Pooled<T>[]): Pooled<T> | null {
  const x = p.find((q) => !q.busy) ?? null;
  if (x) x.busy = true;
  return x;
}

export interface FlingOpts {
  life?: number;
  wob?: number;
  /** Where it meets the floor (else it is simply gone there). */
  land?: (at: THREE.Vector3) => void;
  delay?: number;
  grav?: number;
  /** What it is drawn with: his spit (goo) unless told. */
  of?: Quads;
}

const _a = V();
const _b = V();

export class Engine {
  readonly goo: Quads;
  /** The Spitball and what comes off it: the same spit, bluer and thicker. */
  readonly shot: Quads;
  /** The tongue's tip, wet and round. */
  readonly tip: Quads;
  readonly splats: Quads;
  readonly glow: Quads;
  readonly streaks: Quads;
  readonly rings: Quads;
  readonly strands: Strips;
  readonly tongues: Strips;
  readonly rope: Rope;
  private readonly sets: readonly Quads[];
  readonly shells: Pooled<Shell>[];
  private readonly crowns: Pooled<Crown>[];
  readonly bogs: Pooled<Bog>[];
  private lives: Life[] = [];
  private ctx: FxCtx | null = null;

  constructor(readonly kit: Kit) {
    this.goo = new Quads(kit, "blob", MAX.goo, { body: GOO, look: JELLY, order: 7 });
    this.shot = new Quads(kit, "blob", MAX.shot, { body: SHOT, look: THICK, order: 7 });
    this.tip = new Quads(kit, "blob", MAX.tongue, { body: TONGUE, look: FLESH, order: 7 });
    this.splats = new Quads(kit, "splat", MAX.splats, { body: GOO, look: JELLY, order: 1 });
    this.glow = new Quads(kit, "glow", MAX.glows, { gain: 1.2, order: 9 });
    this.streaks = new Quads(kit, "streak", MAX.streaks, { gain: 1, order: 8 });
    this.rings = new Quads(kit, "ring", MAX.rings, { gain: 1, order: 8 });
    this.sets = [this.goo, this.shot, this.tip, this.splats, this.glow, this.streaks, this.rings];
    this.strands = new Strips(kit, POOL.strands, GOO, JELLY, 6);
    this.tongues = new Strips(kit, POOL.tongues, TONGUE, FLESH, 6);
    this.rope = new Rope(kit, 240);
    this.shells = pool(POOL.shells, () => shell(kit));
    this.crowns = pool(POOL.crowns, () => crown(kit));
    this.bogs = pool(POOL.bogs, () => bog(kit));
  }

  get state(): MatchState | null {
    return this.ctx?.state ?? null;
  }

  // ---------- where things are ----------

  /** Unit `id` when it is on the field and the viewer sees it. */
  unit(id: number): Unit | null {
    const u = this.ctx?.state.units.find((x) => x.id === id);
    if (!u || !onField(u) || this.ctx!.hidden.has(u.id)) return null;
    return u;
  }

  /** Where unit `u` is drawn this frame, at height y (a champion in a leap is that much higher). */
  at(u: Unit, y: number, out = V()): THREE.Vector3 {
    const p = this.ctx!.pos(u);
    return out.set(p.x, y + this.lift(u), p.z);
  }

  /** How high a champion is carried off the floor by a leap. */
  lift(u: Unit): number {
    if (u.kind !== "champion" || !u.leap) return 0;
    return Math.sin(clamp01(u.leap.t / u.leap.duration) * Math.PI) * LEAP_H;
  }

  /** Where his mouth is drawn this frame. */
  mouth(u: ChampionUnit, out = V()): THREE.Vector3 {
    this.at(u, MOUTH.y, out);
    out.x += Math.sin(u.face) * MOUTH.fwd;
    out.z += Math.cos(u.face) * MOUTH.fwd;
    return out;
  }

  // ---------- what lives a moment ----------

  /** Something that plays for `life` s after `delay`: f(k, age, dt) each frame, done() at its end. */
  live(life: number, f: (k: number, age: number, dt: number) => void, delay = 0, done?: () => void): void {
    this.lives.push({ life, age: -delay, f, done: done ?? null });
  }

  /** A glow that blooms and goes. */
  pop(p: THREE.Vector3, size: number, life: number, o: { hot?: number; a?: number; delay?: number } = {}): void {
    const at = p.clone();
    const hot = o.hot ?? 1;
    const a = o.a ?? 1;
    this.live(life, (k) => this.glow.bb(at, size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5))), a * tail(k, 0) ** 1.2, hot * (1 - k)), o.delay ?? 0);
  }

  /** A thin ring in the air, facing the camera: from r0 to r1 (m) in `life` s, its line `w` m wide. */
  ring(p: THREE.Vector3, r0: number, r1: number, life: number, o: { w?: number; a?: number; hot?: number } = {}): void {
    const at = p.clone();
    const w = o.w ?? 0.05;
    const a = o.a ?? 0.9;
    const hot = o.hot ?? 0.2;
    this.live(life, (k) => {
      const r = r0 + (r1 - r0) * easeOut(k);
      this.rings.bb(at, (r * 2) / 0.86, a * (k < 0.12 ? 0.4 + 5 * k : tail(k, 0.12) ** 1.2), hot, w / r);
    });
  }

  /** A glob of spit flung from p with v: it falls, stretched along its flight; at the floor it is gone (or `land`). */
  fling(p: THREE.Vector3, v: THREE.Vector3, size: number, o: FlingOpts = {}): void {
    const at = p.clone();
    const vel = v.clone();
    const seed = rand(0, 9);
    const grav = o.grav ?? FALL;
    const wob = o.wob ?? 0.5;
    const quads = o.of ?? this.goo;
    let done = false;
    this.live(
      o.life ?? 1.6,
      (_k, _age, dt) => {
        if (done) return;
        vel.y -= grav * dt;
        at.addScaledVector(vel, dt);
        if (at.y <= FLOOR) {
          done = true;
          o.land?.(at.clone().setY(0.03));
          return;
        }
        quads.ax(at, vel, size * (1 + Math.min(1.2, vel.length() * 0.06)), size, 1, seed, wob);
      },
      o.delay ?? 0,
    );
  }

  /** A blot of spit on the floor, glossy, then drying and gone. */
  splat(at: THREE.Vector3, size: number, o: { life?: number; delay?: number } = {}): void {
    const p = at.clone().setY(0.03);
    const s = size * rand(0.85, 1.15) * STYLE.splat;
    const turn = rand(0, 9) + rand(0, TAU);
    this.live(o.life ?? 1.2, (k) => this.splats.lie(p, s * (0.6 + 0.4 * easeOut(Math.min(1, k * 7))), tail(k, 0.5), 1 - k * 0.7, turn), o.delay ?? 0);
  }

  /** Spit flung off a point: n flecks, gone at the floor (a blot where each lands only if `blot` gives its size). */
  flecks(
    p: THREE.Vector3,
    n: number,
    o: { spd?: readonly [number, number]; up?: readonly [number, number]; away?: THREE.Vector3; size?: readonly [number, number]; blot?: readonly [number, number] } = {},
  ): void {
    const spd = o.spd ?? [2, 4];
    const up = o.up ?? [0.3, 1.4];
    const size = o.size ?? [0.06, 0.1];
    const blot = o.blot;
    for (let i = 0; i < n; i++) {
      const v = V(rand(-1, 1), rand(up[0], up[1]), rand(-1, 1))
        .normalize()
        .multiplyScalar(rand(spd[0], spd[1]));
      if (o.away) v.addScaledVector(o.away, rand(1, 3));
      this.fling(p, v, rand(size[0], size[1]), blot ? { land: (at) => this.splat(at, rand(blot[0], blot[1])) } : {});
    }
  }

  /**
   * A glob of spit stuck to unit `id` at `at` (its offset from the body kept) for `life` s, flattening on and sliding
   * down; gone with the unit if it leaves the field or the fog hides it.
   */
  stick(id: number, at: THREE.Vector3, life: number, size = 0.45, quads = this.goo): void {
    const u0 = this.unit(id);
    if (!u0) return;
    const p0 = this.ctx!.pos(u0);
    const off = V(at.x - p0.x, at.y - this.lift(u0), at.z - p0.z);
    const seed = rand(0, 9);
    const q = V();
    this.live(life, (k) => {
      const u = this.unit(id);
      if (!u) return;
      this.at(u, off.y - 0.25 * easeOut(k), q);
      q.x += off.x;
      q.z += off.z;
      quads.bb(q, size * (0.7 + 0.3 * easeOut(Math.min(1, k * 6))), tail(k, 0.55), seed, 1, size * 0.85);
    });
  }

  /**
   * The crown of a landing at p: an open wall of jelly out to R m, up and down in `life` s, torn into holes as it falls,
   * drops thrown off its top that are gone at the floor (the owner's call: nothing lies where he lands).
   */
  crown(p: { x: number; z: number }, R: number, life: number, o: { h?: number; drops?: number } = {}): void {
    const c = takeFrom(this.crowns);
    if (!c) return;
    const m = c.o;
    const u = m.material.uniforms;
    const h = o.h ?? 0.9;
    const drops = o.drops ?? 16;
    u.uSeed!.value = rand(0, 40);
    m.position.set(p.x, 0, p.z);
    m.rotation.y = rand(0, TAU);
    let thrown = false;
    this.live(
      life,
      (k) => {
        m.visible = true;
        const r = 0.45 + (R - 0.45) * easeOut(Math.min(1, k / 0.5)) ** 0.8;
        const up = easeOut(Math.min(1, k / 0.28)) * (1 - smooth((k - 0.3) / 0.45));
        m.scale.set(r, Math.max(0.01, h * up), r);
        u.uBreak!.value = smooth((k - 0.25) / 0.5) * 0.95;
        u.uA!.value = Math.min(1, k * 12) * tail(k, 0.5);
        if (!thrown && k > 0.3) {
          thrown = true;
          for (let i = 0; i < drops; i++) {
            const a = rand(0, TAU);
            this.fling(V(p.x + Math.cos(a) * r, h * 0.8, p.z + Math.sin(a) * r), V(Math.cos(a) * rand(1.5, 3), rand(1, 2.5), Math.sin(a) * rand(1.5, 3)), rand(0.05, 0.09));
          }
        }
      },
      0,
      () => {
        m.visible = false;
        c.busy = false;
      },
    );
  }

  /** A shell from the pool (null when all are in use): the caller shows it, and gives it back. */
  takeShell(): Pooled<Shell> | null {
    const s = takeFrom(this.shells);
    if (s) {
      const u = s.o.material.uniforms;
      u.uSeed!.value = rand(0, 40);
      u.uDentK!.value = 0;
      u.uThick!.value = 0;
      u.uA!.value = 0;
    }
    return s;
  }

  giveShell(s: Pooled<Shell>): void {
    s.o.visible = false;
    s.busy = false;
  }

  /** Motes of his light (the particle cloud): a heal, a gulp. */
  motes(p: THREE.Vector3, n: number, r: number): void {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      const d = rand(r * 0.55, r);
      this.kit.particles.emit(p.x + Math.cos(a) * d, p.y + rand(-0.4, 0.4), p.z + Math.sin(a) * d, { col: RGBS.hot, col2: RGBS.main, size: 0.16, life: 0.6, vy: rand(1.2, 2.2), drag: 1.5 });
    }
  }

  // ---------- every frame ----------

  /** This frame's context, set before the effects put in their quads. */
  begin(c: FxCtx): void {
    this.ctx = c;
  }

  /** Steps what lives, draws this frame's quads, and starts the next frame's lists. */
  frame(c: FxCtx, dt: number): void {
    this.ctx = c;
    const t = c.time;
    for (const q of this.sets) q.time = t;
    this.rope.time = t;
    for (const s of this.shells) timeOf(s.o, t);
    for (const s of this.crowns) timeOf(s.o, t);
    for (const s of this.bogs) timeOf(s.o, t);
    for (const s of this.strands.all) timeOf(s, t);
    for (let i = 0; i < this.lives.length; i++) {
      const l = this.lives[i]!;
      l.age += dt;
      if (l.age < 0) continue;
      const k = l.age / l.life;
      if (k >= 1) continue;
      l.f(k, l.age, dt);
    }
    // Ended lives are dropped after the pass (their done() may start new ones).
    const ended: Life[] = [];
    this.lives = this.lives.filter((l) => {
      if (l.age < l.life) return true;
      ended.push(l);
      return false;
    });
    for (const l of ended) l.done?.();
    for (const q of this.sets) {
      q.end();
      q.begin();
    }
  }

  /** Drops everything at once. */
  clear(): void {
    const lives = this.lives;
    this.lives = [];
    for (const l of lives) l.done?.();
    this.lives = [];
    for (const q of this.sets) {
      q.begin();
      q.end();
    }
    for (const s of this.shells) this.giveShell(s);
    for (const s of this.crowns) {
      s.o.visible = false;
      s.busy = false;
    }
    for (const s of this.bogs) {
      s.o.visible = false;
      s.busy = false;
    }
    this.rope.hide();
  }

  /** Every part once, so each program compiles before the fight (vfx/warm.ts): shown, drawn, hidden. */
  warm(): void {
    const p = V(0, 1, 0);
    this.goo.bb(p, 0.4, 1, 1, 1);
    this.shot.bb(p, 0.4, 1, 1, 1);
    this.tip.bb(p, 0.3, 1, 1, 0.3);
    this.splats.lie(p.clone().setY(0.03), 0.4, 1, 1, 0);
    this.glow.bb(p, 0.6, 1, 1);
    this.streaks.ax(p, UP, 0.5, 0.1, 1, 0.3);
    this.rings.bb(p, 1, 1, 0.2, 0.05);
    for (const q of this.sets) q.end();
    for (const s of [...this.strands.all.slice(0, 1), ...this.tongues.all.slice(0, 1)]) {
      s.visible = true;
      _a.set(0, 1, 0);
      _b.set(0, 1, 1);
      (s.material.uniforms.uA!.value as THREE.Vector3).copy(_a);
      (s.material.uniforms.uB!.value as THREE.Vector3).copy(_b);
    }
    this.rope.set([V(0, 1, 0), V(0, 1, 1), V(1, 1, 1)], 3, () => 0.3);
    for (const s of [this.shells[0]!, this.crowns[0]!, this.bogs[0]!]) {
      s.o.visible = true;
      s.o.material.uniforms.uA!.value = 1;
    }
  }

  /** After the warm-up's frame was drawn: everything hidden again. */
  unwarm(): void {
    this.clear();
    for (const s of [...this.strands.all, ...this.tongues.all]) s.visible = false;
  }
}

/** Champion `id`'s face as a direction on the floor. */
export const fwdOf = (face: number, out = V()): THREE.Vector3 => out.set(Math.sin(face), 0, Math.cos(face));
