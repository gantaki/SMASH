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
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import type { FxCtx } from "../kits.ts";
import { DART, Quads, SHOT_Y, Threads, aimStrip, dartMesh, paperMaterials, scrapGeo, setDart, type DartFold, type DartMesh, type Strip } from "./parts.ts";

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const ZZ = V(0, 0, 1);
const UP = V(0, 1, 0);
const clamp01 = (k: number): number => (k < 0 ? 0 : k > 1 ? 1 : k);
const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
/** 1 until `from`, then easing out to 0 at 1: how everything here fades. */
const tail = (k: number, from = 0.5): number => {
  const x = clamp01((k - from) / (1 - from));
  return 1 - x * x * (3 - 2 * x);
};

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
/** The seam of a gate: life (s), height and greatest width (m); the crease across a ring: life (s), width (m). */
const SEAM = { life: 0.26, h: 1.9, w: 0.5, crease: 0.3, creaseW: 0.22 };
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
/** Scraps of paper: the most at once, size (m), life (s), how paper falls (m/s², drag), sway (m/s), spin (rad/s). */
// Larger and freer than on the preview's near stage: from the fight's camera a scrap of 0.2 m is a few pixels, and one
// thrown along a shot aimed up the screen hides behind the body it struck.
const SCRAP = { max: 128, size: [0.22, 0.34], life: [1.0, 1.4], grav: 3.2, drag: 3.0, sway: 0.9, spin: 14 } as const;
/** The most of each light at once. */
const MAX = { glows: 48, creases: 16, seams: 12, floor: 12, shadows: 24 };

interface Run {
  start: THREE.Vector3;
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
interface Life {
  life: number;
  age: number;
  f: (k: number, age: number, dt: number) => void;
  done?: () => void;
}
interface Scrap {
  p: THREE.Vector3;
  v: THREE.Vector3;
  rot: THREE.Euler;
  w: THREE.Vector3;
  size: number;
  life: number;
  age: number;
  ph: number;
  down: boolean;
}

const _a = V();
const _b = V();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _s = V();

export class Dart {
  private readonly mats = paperMaterials();
  private readonly free: DartMesh[] = [];
  private readonly threads: Threads;
  private readonly glow: Quads;
  private readonly crease: Quads;
  private readonly seam: Quads;
  private readonly floor: Quads;
  private readonly under: Quads;
  private readonly shadow: Quads;
  private readonly sets: Quads[];
  private readonly scrapMeshes: THREE.InstancedMesh[];
  private scraps: Scrap[] = [];
  private readonly lives: Life[] = [];
  private readonly flying = new Map<number, Flying>();
  private readonly ending: Ending[] = [];
  /** The dart being folded in each caster's hand this frame. */
  private readonly hands = new Map<number, { dart: DartMesh; seen: boolean }>();

  constructor(private readonly kit: Kit) {
    this.threads = new Threads(kit);
    this.glow = new Quads(kit, "glow", MAX.glows, { gain: 1.25, order: 7 });
    this.crease = new Quads(kit, "crease", MAX.creases, { gain: 1.2, order: 8 });
    this.seam = new Quads(kit, "seam", MAX.seams, { gain: 1.15, order: 8 });
    this.floor = new Quads(kit, "floorCrease", MAX.floor, { gain: 0.9, order: 3 });
    this.under = new Quads(kit, "floorUnder", MAX.floor, { order: 2 });
    this.shadow = new Quads(kit, "shadow", MAX.shadows, { order: 1 });
    this.sets = [this.glow, this.crease, this.seam, this.floor, this.under, this.shadow];
    this.scrapMeshes = this.mats.map((m) => {
      const x = new THREE.InstancedMesh(scrapGeo, m, SCRAP.max);
      x.frustumCulled = false;
      x.count = 0;
      x.visible = false;
      kit.group.add(x);
      return x;
    });
  }

  // ---------- pooled darts ----------

  private take(): DartMesh {
    const d = this.free.pop() ?? dartMesh(this.mats);
    this.kit.group.add(d.group);
    return d;
  }

  private give(d: DartMesh): void {
    this.kit.group.remove(d.group);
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

  private live(life: number, f: Life["f"], done?: () => void): void {
    this.lives.push({ life, age: 0, f, done });
  }

  /** A glow that blooms and goes. */
  private pop(p: THREE.Vector3, size: number, life: number, hot: number, a: number): void {
    const at = p.clone();
    this.live(life, (k) => {
      const s = size * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5)));
      this.glow.bb(at, s, s, a * tail(k, 0) ** 1.2, hot * (1 - k));
    });
  }

  /** Torn paper: n scraps from p, thrown along `dir` at up to `speed` and wide to the sides and up. */
  private tear(p: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number): void {
    for (let i = 0; i < n && this.scraps.length < SCRAP.max; i++) {
      const v = dir.clone().multiplyScalar(rand(0.3, 1) * speed).add(V(rand(-1, 1) * FOE.side, rand(FOE.up[0], FOE.up[1]), rand(-1, 1) * FOE.side));
      this.scraps.push({
        p: p.clone(),
        v,
        rot: new THREE.Euler(rand(0, TAU), rand(0, TAU), rand(0, TAU)),
        w: V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(SCRAP.spin),
        size: rand(SCRAP.size[0], SCRAP.size[1]),
        life: rand(SCRAP.life[0], SCRAP.life[1]),
        age: 0,
        ph: rand(0, TAU),
        down: false,
      });
    }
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
    this.put(h.dart, hand, _s.set(dx, 0, dz), { f: Math.min(1, ee * 1.25), scale: 0.55 + 0.45 * ee, roll: (1 - ee) * 1.2 });
    if (k > 0.75) this.glow.bb(hand, 0.5, 0.5, 0.35 * ((k - 0.75) / 0.25), 0.2);
  }

  // ---------- in flight ----------

  /** Every frame of a dart in flight: its head at (x, z), flying (dx, dz). */
  fly(c: FxCtx, p: Projectile, x: number, z: number, dx: number, dz: number, dt: number): void {
    const head = V(x, SHOT_Y, z);
    let f = this.flying.get(p.id);
    if (!f) {
      f = { dart: this.take(), dir: V(dx, 0, dz), last: head.clone(), dist: Math.max(0, p.dist), out: -Infinity, runs: [], seen: true };
      f.runs.push({ start: head.clone(), startDist: f.dist, end: null, endDist: 0, thread: this.threads.take() });
      this.flying.set(p.id, f);
      this.pop(head, RELEASE.flash, RELEASE.life, 0.8, RELEASE.a);
    }
    f.seen = true;
    f.dir.set(dx, 0, dz);
    const step = head.distanceTo(f.last);
    if (step > JUMP) this.passed(c, f, head);
    else f.dist += step;
    f.last.copy(head);
    const d = f.dist;

    // Folding shut before an open ring takes it; opening out after it came out of one.
    let shut = 0;
    const after = d - f.out;
    if (after >= 0 && after < SHUT.over) shut = 1 - after / SHUT.over;
    const before = toRing(c.state, head, f.dir);
    if (before >= 0 && before < SHUT.over) shut = Math.max(shut, 1 - before / SHUT.over);
    this.put(f.dart, head, f.dir, { shut, scale: 1 - SHUT.scale * shut, roll: Math.sin(d * ROLL.rate) * ROLL.amp });
    this.shadow.ax(_b.set(x, 0.03, z), f.dir, SHADOW.len, SHADOW.w, SHADOW.a);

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
      } else aimStrip(r.thread, r.end, f.dir, len, 1);
    }
    void dt;
  }

  /** The dart jumped from where it was drawn last to `head`: it went through a gate. */
  private passed(c: FxCtx, f: Flying, head: THREE.Vector3): void {
    const run = f.runs[f.runs.length - 1];
    if (run) {
      run.end = f.last.clone();
      run.endDist = f.dist;
    }
    f.runs.push({ start: head.clone(), startDist: f.dist, end: null, endDist: 0, thread: this.threads.take() });
    f.out = f.dist;
    const side = V(-f.dir.z, 0, f.dir.x);
    this.seamAt(f.last);
    this.seamAt(head);
    for (const ring of [ringNear(c.state, f.last), ringNear(c.state, head)]) if (ring) this.creaseAcross(ring.x, ring.z, side, ring.r * 2);
  }

  /** Where a thing goes in or comes out, the air opens along a standing crease and shuts again. */
  private seamAt(p: THREE.Vector3): void {
    const at = V(p.x, SEAM.h / 2, p.z);
    this.live(SEAM.life, (k) => {
      const o = Math.sin(Math.PI * Math.min(1, k / 0.75));
      this.seam.ax(at, UP, SEAM.h * (0.75 + 0.25 * easeOut(k * 3)), SEAM.w * o, tail(k, 0.4), 0.5 * (1 - k));
    });
  }

  /** A crease on the floor across a ring, flashing as the dart is folded through it. */
  private creaseAcross(x: number, z: number, side: THREE.Vector3, len: number): void {
    const at = V(x, 0.05, z);
    const dir = side.clone();
    this.live(SEAM.crease, (k) => {
      const L = len * (0.4 + 0.6 * easeOut(k * 4));
      this.under.ax(at, dir, L, SEAM.creaseW * 2.2, 0.5 * tail(k, 0.3));
      this.floor.ax(at, dir, L, SEAM.creaseW, tail(k, 0.3), 0.4 * (1 - k));
    });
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
    this.live(
      FOE.crumple,
      (k) => this.put(dart, _b.copy(p).addScaledVector(dir, 0.15 * k), dir, { squash: easeOut(k * 1.4), scale: 1 - 0.3 * k }),
      () => this.give(dart),
    );
    const at = h.clone().addScaledVector(dir, 0.25);
    this.pop(at, FOE.flash, FOE.flashLife, 1.6, 1);
    this.pop(at, FOE.bloom, FOE.bloomLife, 0.4, FOE.bloomA);
    this.tear(at, dir, FOE.scraps, FOE.speed);
    // A paper cut across the body: one crease of light.
    const rot = rand(0.5, 1.2);
    const [w, len, life] = FOE.cut;
    this.live(life, (k) => this.crease.bb(at, w, len * (0.6 + 0.4 * easeOut(k * 3)), tail(k, 0.3), 1 - k, rot));
  }

  private onWall(dart: DartMesh, h: THREE.Vector3, dir: THREE.Vector3, n: THREE.Vector3): void {
    // Its nose stuck in the stone, crumpled; it drops and lies.
    const p = h.clone();
    const v = dir.clone().multiplyScalar(-1.2).add(V(rand(-0.4, 0.4), 0.6, rand(-0.4, 0.4)));
    let roll = 0;
    this.live(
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
        this.shadow.ax(_b.set(p.x, 0.03, p.z), dir, SHADOW.len * 0.8, SHADOW.w * 0.85, SHADOW.a * tail(k, 0.6));
      },
      () => this.give(dart),
    );
    this.pop(h, WALL.flash, WALL.flashLife, 1.4, 1);
    this.pop(h, WALL.bloom, WALL.bloomLife, 0.3, WALL.bloomA);
    this.tear(h, n, WALL.scraps, WALL.speed);
  }

  private spent(dart: DartMesh, h: THREE.Vector3, dir: THREE.Vector3): void {
    // Out of range: it stalls and glides down ahead, nose dipping, then lies on the floor.
    const p0 = h.clone();
    const p = V();
    this.live(
      SPENT.life,
      (k, age) => {
        const g = Math.min(1, age / SPENT.glide);
        p.copy(p0).addScaledVector(dir, SPENT.on * easeOut(g));
        p.y = p0.y - (p0.y - 0.05) * g ** 1.7;
        this.put(dart, p, dir, { pitch: g < 1 ? 0.15 + 0.5 * g : 0, roll: Math.sin(age * 9) * 0.25 * (1 - g), scale: tail(k, 0.7) });
        this.shadow.ax(_b.set(p.x, 0.03, p.z), dir, SHADOW.len, SHADOW.w, SHADOW.a * tail(k, 0.7));
      },
      () => this.give(dart),
    );
  }

  // ---------- every frame ----------

  /** After the shots and wind-ups of the frame: what lives, the scraps, then the frame's lights are drawn. */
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
    for (let i = this.lives.length - 1; i >= 0; i--) {
      const l = this.lives[i]!;
      l.age += dt;
      const k = l.age / l.life;
      if (k >= 1) {
        this.lives.splice(i, 1);
        l.done?.();
        continue;
      }
      l.f(k, l.age, dt);
    }
    this.stepScraps(dt);
    for (const s of this.sets) s.end();
    for (const s of this.sets) s.begin();
  }

  /** Paper falls as paper does: slow, with drag, a sway and a spin; it lies flat where it lands and shrinks away. */
  private stepScraps(dt: number): void {
    let n = 0;
    const [front, back] = this.scrapMeshes as [THREE.InstancedMesh, THREE.InstancedMesh];
    for (const s of this.scraps) {
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) continue;
      if (!s.down) {
        s.v.multiplyScalar(Math.exp(-SCRAP.drag * dt));
        s.v.y -= SCRAP.grav * dt;
        const sway = Math.sin(s.age * 9 + s.ph) * SCRAP.sway * dt;
        s.p.x += sway;
        s.p.z += sway * 0.6;
        s.p.addScaledVector(s.v, dt);
        s.rot.set(s.rot.x + s.w.x * dt, s.rot.y + s.w.y * dt, s.rot.z + s.w.z * dt);
        if (s.p.y < 0.03) {
          s.p.y = 0.03;
          s.down = true;
          s.rot.set(0, s.rot.y, 0);
        }
      }
      _q.setFromEuler(s.rot);
      _m.compose(s.p, _q, _s.setScalar(s.size * (k < 0.06 ? 0.5 + k / 0.12 : 1) * tail(k, 0.55)));
      front.setMatrixAt(n, _m);
      back.setMatrixAt(n, _m);
      n++;
    }
    this.scraps = this.scraps.filter((s) => s.age < s.life);
    for (const m of this.scrapMeshes) {
      m.count = n;
      m.visible = n > 0;
      if (n) m.instanceMatrix.needsUpdate = true;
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
    for (const l of this.lives) l.done?.();
    this.lives.length = 0;
    this.scraps = [];
    this.stepScraps(0);
    for (const s of this.sets) {
      s.begin();
      s.end();
    }
  }

  /** Every part once on the warm-up's kit: a dart, a thread, each light, the scraps. */
  warm(c: FxCtx): void {
    const at = V(0, SHOT_Y, 0);
    const dir = V(0, 0, 1);
    const d = this.take();
    this.put(d, at, dir);
    const t = this.threads.take();
    aimStrip(t, at, dir, 2, 1);
    this.tear(at, dir, 2, 1);
    this.stepScraps(0.016);
    void c;
    for (const s of this.sets) {
      s.begin();
      s.bb(at, 1, 1);
      s.end();
    }
  }
}

/** How far along `dir` from `p` the dart is from the edge of an open gate ring it is heading into (m), or -1. */
function toRing(state: MatchState, p: THREE.Vector3, dir: THREE.Vector3): number {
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
function ringNear(state: MatchState, p: THREE.Vector3): { x: number; z: number; r: number } | undefined {
  for (const g of state.gates) for (const r of [g.a, g.b]) if (Math.hypot(r.x - p.x, r.z - p.z) < g.radius + 0.6) return { x: r.x, z: r.z, r: g.radius };
  return undefined;
}

/** The enemy of team `team` a shot ending at (x, z) struck: the nearest on the field within reach. */
function struck(state: MatchState, x: number, z: number, team: 0 | 1): Unit | undefined {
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
function normalAt(state: MatchState, x: number, z: number, dir: THREE.Vector3): THREE.Vector3 {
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
function fromShooter(c: FxCtx, h: THREE.Vector3, team: 0 | 1): THREE.Vector3 {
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
