// The Paper Dart, her LMB (the approved preview tools/vfx-preview/kits/fold.js, take «Дротик»).
// Through the wind-up a sheet appears in her hand and folds into the dart, lifted beside her ear. In flight the dart
// itself (this module draws the projectile's head: no core), three planes of paper rolling a little from wing to wing,
// its soft shadow on the floor, and behind it the crease it draws in the air: a hairline, hot at the dart, cooling to
// her terracotta. Through a gate pair it folds its wings shut before the ring, the air opens along a standing seam at
// the ring it went into and at the one it comes out of, a crease runs across each ring, and it opens out again; the
// crease behind it is drawn in to the first ring. Where it ends:
// - an enemy: crumpled into the body, a bright flash, a paper cut (one crease of light across the body), scraps of
//   paper thrown wide along the blow and fluttering down;
// - a wall (or a crate): its nose stuck in it, crumpled, a flash, scraps thrown back; it drops and lies;
// - out of range: it stalls and glides down ahead, nose dipping, and lies on the floor.
// The owner asked for a wider scatter and a brighter flash on a hit than the first take had.

import * as THREE from "three";
import { arenaShape, obstaclePenetration, onField, wallDistance, type MatchState, type Projectile, type SimEvent, type Unit } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { V, ZZ, easeOut, tail, type Paper } from "./engine.ts";
import { DART, SHOT_Y, Threads, aimStrip, dartMesh, setDart, type DartFold, type DartMesh, type Strip } from "./parts.ts";

/** The hand the dart is folded in: to her right and in front (m), at this height, lifted this much more at the start. */
const HAND = { side: 0.35, fwd: 0.5, y: 1.25, lift: 0.12 };
/** The crease behind the dart (m), and how long it takes to draw back in where the dart ended (s). */
const THREAD = { len: 2.6, retract: 0.16 };
/** The roll from wing to wing (rad) and how often (rad per metre flown). */
const ROLL = { amp: 0.28, rate: 0.9 };
/** The shadow under the dart: length and width (m), alpha. */
const SHADOW = { len: 0.75, w: 0.42, a: 0.9 };
/** A jump between two drawn positions longer than this (m) is a gate passed (the view snaps a shot across, never glides it). */
const JUMP = 1.5;
/** The wings fold shut over this much flight (m) before a ring takes the dart, and open over as much after. */
const SHUT = { over: 0.9, scale: 0.35 };
/** The release: the flash's size (m), life (s), alpha. */
const RELEASE = { flash: 0.55, life: 0.16, a: 0.8 };
/**
 * An enemy struck: the crumple (s), a hot bloom over a wider soft one (m, s, alpha), the paper cut (width, length m,
 * life s), the scraps (count, speed along the blow, spread to the sides and up, m/s).
 */
const FOE = { crumple: 0.09, flash: 1.5, flashLife: 0.24, bloom: 2.4, bloomLife: 0.3, bloomA: 0.55, cut: [0.2, 1.6, 0.22], scraps: 15, speed: 6.5, side: 6, up: [2, 5] } as const;
/** A wall struck: the flash and bloom (m, s), the scraps thrown back, how long it stays stuck (s), how long it lies (s). */
const WALL = { flash: 1.1, flashLife: 0.2, bloom: 1.8, bloomLife: 0.26, bloomA: 0.45, scraps: 7, speed: 4.5, stuck: 0.14, life: 0.95 } as const;
/** Out of range: how far it glides on (m), how long (s), and how long it lies after (s). */
const SPENT = { on: 1.8, glide: 0.55, life: 0.85 } as const;
/** How far from where a shot ended a unit counts as what it struck, beyond its radius (m): the dart's radius and a little more. */
const REACH = 0.5;
/** How near a wall's face a stopped shot must be for it to count as stuck in it (m). */
const WALL_NEAR = 1.2;

interface Run {
  dir: THREE.Vector3;
  startDist: number;
  end: THREE.Vector3 | null;
  endDist: number;
  thread: Strip;
}
interface Flying {
  dart: DartMesh;
  dir: THREE.Vector3;
  last: THREE.Vector3;
  dist: number;
  /** The distance it came out of a gate at (it opens out over the next metre). */
  out: number;
  runs: Run[];
  seen: boolean;
}
interface Ending {
  thread: Strip;
  head: THREE.Vector3;
  dir: THREE.Vector3;
  len: number;
  t: number;
}

const _a = V();
const _b = V();
const _r = new THREE.Quaternion();
const _s = V();

export class Dart {
  private readonly free: DartMesh[] = [];
  private readonly threads: Threads;
  private readonly flying = new Map<number, Flying>();
  private readonly ending: Ending[] = [];
  /** The dart being folded in each caster's hand this frame. */
  private readonly hands = new Map<number, { dart: DartMesh; seen: boolean }>();

  constructor(private readonly p: Paper) {
    this.threads = new Threads(p.kit);
  }

  // ---------- pooled darts ----------

  private take(): DartMesh {
    const d = this.free.pop() ?? dartMesh(this.p.mats);
    this.p.kit.group.add(d.group);
    return d;
  }

  private give(d: DartMesh): void {
    this.p.kit.group.remove(d.group);
    this.free.push(d);
  }

  /** Places a dart: position, flight direction, its folds, a roll about its axis, a pitch down (a glide), a scale. */
  private put(d: DartMesh, p: THREE.Vector3, dir: THREE.Vector3, o: DartFold & { roll?: number; pitch?: number; scale?: number } = {}): void {
    setDart(d.geo, o);
    _a.copy(dir);
    if (o.pitch) {
      _a.y = -Math.tan(o.pitch);
      _a.normalize();
    }
    d.group.position.copy(p);
    d.group.quaternion.setFromUnitVectors(ZZ, _a);
    if (o.roll) d.group.quaternion.multiply(_r.setFromAxisAngle(ZZ, o.roll));
    d.group.scale.setScalar((o.scale ?? 1) * DART.scale);
  }

  /** Torn paper, thrown along the blow. */
  private tear(p: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number): void {
    this.p.tear(p, dir, n, speed, { side: FOE.side, up: FOE.up });
  }

  // ---------- the wind-up ----------

  /** Every frame of her wind-up (k 0..1): a sheet in her hand folds into the dart. */
  cast(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, k: number): void {
    if (c.hidden.has(unit)) return;
    let h = this.hands.get(unit);
    if (!h) this.hands.set(unit, (h = { dart: this.take(), seen: true }));
    h.seen = true;
    const ee = easeOut(k);
    const hand = _b.set(x - dz * HAND.side + dx * HAND.fwd, HAND.y + HAND.lift * (1 - k), z + dx * HAND.side + dz * HAND.fwd);
    const focus = c.focus?.(unit);
    if (focus) hand.copy(focus);
    this.put(h.dart, hand, _s.set(dx, 0, dz), { f: Math.min(1, ee * 1.25), scale: 0.55 + 0.45 * ee, roll: (1 - ee) * 1.2 });
    if (k > 0.75) this.p.glow.bb(hand, 0.5, 0.5, 0.35 * ((k - 0.75) / 0.25), 0.2);
  }

  // ---------- in flight ----------

  /** Every frame of a dart in flight: its head at (x, z), flying (dx, dz). */
  fly(c: FxCtx, p: Projectile, x: number, z: number, dx: number, dz: number, dt: number): void {
    const head = V(x, SHOT_Y, z);
    let f = this.flying.get(p.id);
    if (!f) {
      f = { dart: this.take(), dir: V(dx, 0, dz), last: head.clone(), dist: Math.max(0, p.dist), out: -Infinity, runs: [], seen: true };
      f.runs.push({ dir: f.dir.clone(), startDist: f.dist, end: null, endDist: 0, thread: this.threads.take() });
      this.flying.set(p.id, f);
      this.p.pop(head, RELEASE.flash, RELEASE.life, 0.8, RELEASE.a);
    }
    f.seen = true;
    const turned = f.dir.x * dx + f.dir.z * dz < 0.9;
    f.dir.set(dx, 0, dz);
    const step = head.distanceTo(f.last);
    if (step > JUMP || turned) this.passed(c, f, head, step > JUMP);
    else f.dist += step;
    f.last.copy(head);
    const d = f.dist;

    // Folding shut before an open ring takes it; opening out after it came out of one.
    let shut = 0;
    const after = d - f.out;
    if (after >= 0 && after < SHUT.over) shut = 1 - after / SHUT.over;
    const before = toRing(c.state, head, f.dir);
    if (before >= 0 && before < SHUT.over) shut = Math.max(shut, 1 - before / SHUT.over);
    this.put(f.dart, head, f.dir, { shut, scale: 1.17 - SHUT.scale * shut, roll: Math.sin(d * ROLL.rate) * ROLL.amp });
    this.p.shadow.ax(_b.set(x, 0.03, z), f.dir, SHADOW.len, SHADOW.w, SHADOW.a);

    // The crease: the run it is on, and the one before a gate drawn in to the ring as the dart flies on.
    for (let i = f.runs.length - 1; i >= 0; i--) {
      const r = f.runs[i]!;
      if (!r.end) {
        aimStrip(r.thread, head, f.dir, Math.min(d - r.startDist, THREAD.len), 1);
        continue;
      }
      const len = Math.min(r.endDist - r.startDist, THREAD.len - (d - r.endDist));
      if (len <= 0.01) {
        this.threads.give(r.thread);
        f.runs.splice(i, 1);
      } else aimStrip(r.thread, r.end, r.dir, len, 1);
    }
    void dt;
  }

  /** A reflection also ends a straight run, without the flash of a gate. */
  private passed(c: FxCtx, f: Flying, head: THREE.Vector3, gate: boolean): void {
    const run = f.runs[f.runs.length - 1];
    if (run) {
      run.end = f.last.clone();
      run.endDist = f.dist;
    }
    f.runs.push({ dir: f.dir.clone(), startDist: f.dist, end: null, endDist: 0, thread: this.threads.take() });
    if (!gate) return;
    f.out = f.dist;
    const side = V(-f.dir.z, 0, f.dir.x);
    this.p.seamAt(f.last);
    this.p.seamAt(head);
    for (const ring of [ringNear(c.state, f.last), ringNear(c.state, head)]) if (ring) this.p.creaseAcross(ring.x, ring.z, side, ring.r * 2);
  }

  // ---------- where it ends ----------

  /** A dart stopped at (x, z). */
  end(ev: Extract<SimEvent, { t: "projectileEnd" }>, c: FxCtx): void {
    const f = this.flying.get(ev.id);
    const h = V(ev.x, SHOT_Y, ev.z);
    const dir = f ? f.dir.clone() : fromShooter(c, h, ev.team);
    if (f) {
      this.flying.delete(ev.id);
      for (const r of f.runs) {
        if (r.end) this.threads.give(r.thread);
        else this.ending.push({ thread: r.thread, head: h.clone(), dir: dir.clone(), len: Math.min(f.dist - r.startDist, THREAD.len), t: 0 });
      }
    }
    const dart = f?.dart ?? this.take();
    // Taken in by a mouth or a well: it is gone, not broken on anything.
    if (ev.reason === "swallowed") return this.give(dart);
    if (ev.reason === "hit") {
      const foe = struck(c.state, ev.x, ev.z, ev.team);
      if (foe) return this.onFoe(dart, h, dir);
    }
    if (ev.reason === "hit" || ev.reason === "blocked") return this.onWall(dart, h, dir, normalAt(c.state, ev.x, ev.z, dir));
    this.spent(dart, h, dir);
  }

  private onFoe(dart: DartMesh, h: THREE.Vector3, dir: THREE.Vector3): void {
    // Crumpled into the body for an instant, then gone in scraps.
    const p = h.clone();
    this.p.live(
      FOE.crumple,
      (k) => this.put(dart, _b.copy(p).addScaledVector(dir, 0.15 * k), dir, { squash: easeOut(k * 1.4), scale: 1 - 0.3 * k }),
      () => this.give(dart),
    );
    const at = h.clone().addScaledVector(dir, 0.25);
    this.p.pop(at, FOE.flash, FOE.flashLife, 1.6, 1);
    this.p.pop(at, FOE.bloom, FOE.bloomLife, 0.4, FOE.bloomA);
    this.tear(at, dir, FOE.scraps, FOE.speed);
    // A paper cut across the body: one crease of light.
    const rot = rand(0.5, 1.2);
    const [w, len, life] = FOE.cut;
    this.p.live(life, (k) => this.p.crease.bb(at, w, len * (0.6 + 0.4 * easeOut(k * 3)), tail(k, 0.3), 1 - k, rot));
  }

  private onWall(dart: DartMesh, h: THREE.Vector3, dir: THREE.Vector3, n: THREE.Vector3): void {
    // Its nose stuck in the stone, crumpled; it drops and lies.
    const p = h.clone();
    const v = dir.clone().multiplyScalar(-1.2).add(V(rand(-0.4, 0.4), 0.6, rand(-0.4, 0.4)));
    let roll = 0;
    this.p.live(
      WALL.life,
      (k, age, dt) => {
        if (age < WALL.stuck) return this.put(dart, p, dir, { squash: 0.55 * easeOut(age / 0.06) });
        const air = p.y > 0.06;
        if (air) {
          v.y -= 9 * dt;
          p.addScaledVector(v, dt);
          roll += 7 * dt;
        } else p.y = 0.06;
        this.put(dart, p, dir, { squash: 0.55, roll, pitch: air ? -0.5 : 0, scale: tail(k, 0.6) });
        this.p.shadow.ax(_b.set(p.x, 0.03, p.z), dir, SHADOW.len * 0.8, SHADOW.w * 0.85, SHADOW.a * tail(k, 0.6));
      },
      () => this.give(dart),
    );
    this.p.pop(h, WALL.flash, WALL.flashLife, 1.4, 1);
    this.p.pop(h, WALL.bloom, WALL.bloomLife, 0.3, WALL.bloomA);
    this.tear(h, n, WALL.scraps, WALL.speed);
  }

  private spent(dart: DartMesh, h: THREE.Vector3, dir: THREE.Vector3): void {
    // Out of range: it stalls and glides down ahead, nose dipping, then lies on the floor.
    const p0 = h.clone();
    const p = V();
    this.p.live(
      SPENT.life,
      (k, age) => {
        const g = Math.min(1, age / SPENT.glide);
        p.copy(p0).addScaledVector(dir, SPENT.on * easeOut(g));
        p.y = p0.y - (p0.y - 0.05) * g ** 1.7;
        this.put(dart, p, dir, { pitch: g < 1 ? 0.15 + 0.5 * g : 0, roll: Math.sin(age * 9) * 0.25 * (1 - g), scale: tail(k, 0.7) });
        this.p.shadow.ax(_b.set(p.x, 0.03, p.z), dir, SHADOW.len, SHADOW.w, SHADOW.a * tail(k, 0.7));
      },
      () => this.give(dart),
    );
  }

  // ---------- every frame ----------

  /** After the shots and wind-ups of the frame (before the engine's frame, which sends the lights). */
  frame(dt: number): void {
    // A dart nobody drew this frame is gone (a round over, a rewind); a hand nobody folded in has let go.
    for (const [id, f] of this.flying) {
      if (!f.seen) {
        this.drop(f);
        this.flying.delete(id);
      } else f.seen = false;
    }
    for (const [unit, h] of this.hands) {
      if (!h.seen) {
        this.give(h.dart);
        this.hands.delete(unit);
      } else h.seen = false;
    }
    for (let i = this.ending.length - 1; i >= 0; i--) {
      const x = this.ending[i]!;
      x.t += dt;
      const k = x.t / THREAD.retract;
      if (k >= 1) {
        this.threads.give(x.thread);
        this.ending.splice(i, 1);
      } else aimStrip(x.thread, x.head, x.dir, x.len * (1 - k), (1 - k) ** 1.3);
    }
  }

  private drop(f: Flying): void {
    this.give(f.dart);
    for (const r of f.runs) this.threads.give(r.thread);
  }

  clear(): void {
    for (const f of this.flying.values()) this.drop(f);
    this.flying.clear();
    for (const h of this.hands.values()) this.give(h.dart);
    this.hands.clear();
    for (const x of this.ending) this.threads.give(x.thread);
    this.ending.length = 0;
  }

  /** Every part once on the warm-up's kit: a dart and a thread (the lights and scraps are the engine's). */
  warm(c: FxCtx): void {
    const at = V(0, SHOT_Y, 0);
    const dir = V(0, 0, 1);
    const d = this.take();
    this.put(d, at, dir);
    const t = this.threads.take();
    aimStrip(t, at, dir, 2, 1);
    void c;
  }
}

/** How far along `dir` from `p` the dart is from the edge of an open gate ring it is heading into (m), or -1. */
export function toRing(state: MatchState, p: THREE.Vector3, dir: THREE.Vector3): number {
  let best = -1;
  for (const g of state.gates) {
    if (!g.open) continue;
    for (const r of [g.a, g.b]) {
      const ax = r.x - p.x;
      const az = r.z - p.z;
      const d2 = ax * ax + az * az;
      // Inside the ring it came out of: not taken again until it has left it.
      if (d2 <= g.radius * g.radius) continue;
      const proj = ax * dir.x + az * dir.z;
      const perp2 = d2 - proj * proj;
      if (proj <= 0 || perp2 > g.radius * g.radius) continue;
      const t = proj - Math.sqrt(g.radius * g.radius - perp2);
      if (best < 0 || t < best) best = t;
    }
  }
  return best;
}

/** The gate ring (open or not) the point lies in or beside, if any. */
export function ringNear(state: MatchState, p: THREE.Vector3): { x: number; z: number; r: number } | undefined {
  for (const g of state.gates) for (const r of [g.a, g.b]) if (Math.hypot(r.x - p.x, r.z - p.z) < g.radius + 0.6) return { x: r.x, z: r.z, r: g.radius };
  return undefined;
}

/** The enemy of team `team` a shot ending at (x, z) struck: the nearest on the field within reach. */
export function struck(state: MatchState, x: number, z: number, team: 0 | 1): Unit | undefined {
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

/** The outward face of what stopped a shot at (x, z): an obstacle's, the arena wall's, or straight back along `dir`. */
export function normalAt(state: MatchState, x: number, z: number, dir: THREE.Vector3): THREE.Vector3 {
  let best: { nx: number; nz: number; depth: number } | null = null;
  for (const o of state.obstacles) {
    const p = obstaclePenetration(o, x, z, WALL_NEAR);
    if (p && (!best || p.depth > best.depth)) best = p;
  }
  if (best) return V(best.nx, 0, best.nz);
  const w = wallDistance(arenaShape(state), x, z);
  if (w.distance < WALL_NEAR) return V(w.nx, 0, w.nz);
  return V(-dir.x, 0, -dir.z);
}

/** The way a shot that ended before its first frame drawn flew: from the nearest champion of its team to where it ended. */
export function fromShooter(c: FxCtx, h: THREE.Vector3, team: 0 | 1): THREE.Vector3 {
  let best = Infinity;
  const d = V(0, 0, 1);
  for (const u of c.state.units) {
    if (u.team !== team || u.kind !== "champion" || !onField(u)) continue;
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
