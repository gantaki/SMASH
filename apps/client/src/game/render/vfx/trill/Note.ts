// The Note, his LMB (the approved preview tools/vfx-preview/kits/trill.js, take «Восьмая»).
// Through the wind-up an eighth note forms in his hand, motes of rosin drawn in. On the release a flash of rosin, a
// thin ring, two notes thrown off to the sides, motes forward and rosin dust drifting down. In flight the note itself
// (this module draws the projectile's head: no core), bobbing and swaying, the stave opening behind it in a soft violet
// halo, a note let go every 1.5 m. Where it lands:
// - an enemy: his flash of rosin and a burst of magic, and in lento's colour (its cooldowns are later now) a glow, a
//   ring, notes thrown off and a band of the stave sliding down the body with motes sinking along it;
// - a friend: in tempo's colour (theirs sooner) a glow, a ring drawing in, a band sliding up, notes rising;
// - a wall (a crate it shoves too): a flash, a ring and the stave printed on its face, a burst thrown back, notes
//   falling and bouncing, dust.
// The trail draws back into where it stopped. Nothing is drawn on the floor under a body.

import * as THREE from "three";
import { arenaShape, obstaclePenetration, onField, wallDistance, type MatchState, type Projectile, type SimEvent, type Unit } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, UP, V, easeOut } from "./engine.ts";
import { SHOT_Y, Trails, aimStrip, type Trail } from "./parts.ts";

/** The hand the note forms in: to his right and in front (m), at this height. */
const HAND = { side: 0.35, fwd: 0.5, y: 1.3 };
/** The note in the hand and in flight (m), and the glow round it. */
const NOTE = { hand: 0.78, fly: 0.8, glow: 1.6 };
/** Motes drawn into the hand, a second. */
const GATHER = 36;
/** The trail: the stave's and the halo's longest (m), how far behind the head the stave starts, how long it takes to draw back in (s). */
const TRAIL = { staff: 2.8, halo: 2.0, back: 0.12, retract: 0.13 };
/** A note let go along the path every `every` m: its size range (m), life (s), alpha range. */
const WAKE = { every: 1.5, size: [0.14, 0.27], life: 0.9, alpha: [0.35, 0.55] } as const;
/**
 * How far from where a shot ended a unit counts as what it struck, beyond its radius (m): the Note's radius (0.4) and
 * a little more, so a crate hit beside an enemy stays a crate.
 */
const REACH = 0.5;
/** The release: the flash (m, s, alpha), the ring (m, m, s), the two notes thrown off (size range, life, alpha range), motes forward, rosin dust. */
const RELEASE = { flash: 1.3, flashLife: 0.2, flashA: 0.85, ring: [0.12, 0.45, 0.2], notes: [0.15, 0.26], noteLife: 0.8, noteA: [0.4, 0.6], motes: 14, dust: 12 } as const;
/** An enemy struck: his flash, lento's glow and ring (m, s), its notes thrown off (count, size range, life range), motes. */
const FOE = { flash: 1.6, flashLife: 0.22, glow: 2.3, glowLife: 0.4, glowA: 0.35, ring: [0.2, 1.15, 0.2], notes: 7, size: [0.3, 0.44], life: [0.9, 1.15], motes: 16 } as const;
/** A friend struck: tempo's glow and ring drawing in (m, s), its notes rising (count, size, life, a beat between them). */
const FRIEND = { glow: 1.6, glowLife: 0.45, glowA: 0.6, ring: [0.95, 0.2, 0.22], notes: 3, size: 0.32, life: 1.25, beat: 0.07 } as const;
/** A wall struck: the flash, the print (m, s), notes falling and bouncing (count, size range, life range), motes and dust. */
const WALL = { flash: 1.8, flashLife: 0.22, print: { r0: 0.2, r1: 0.95, life: 0.9, grow: 0.22 }, notes: 4, size: [0.28, 0.38], life: [1.05, 1.3], motes: 10, dust: 8 } as const;
/** Out of range: a small flash, the note let go (size, life). */
const SPENT = { flash: 0.9, note: 0.6, life: 0.6 } as const;
/** How near the friend a note stopped on must be to where it ended (m): its radius and the Note's, and a little more. */
const FRIEND_NEAR = 1.5;
/** How near a wall's face a shot that was stopped must be for the print to lie flat on it (m), else it faces back. */
const WALL_NEAR = 1.2;

interface Flying {
  trail: Trail;
  dir: THREE.Vector3;
  dist: number;
  /** The distance the last note was let go at. */
  last: number;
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

export class Note {
  private readonly trails: Trails;
  private readonly flying = new Map<number, Flying>();
  private readonly ending: Ending[] = [];
  /** Motes owed to each hand winding up (a steady number a second), and whether it wound up this frame. */
  private readonly gather = new Map<number, { acc: number; seen: boolean }>();
  /** Friends a note stopped on in this frame's events (the throughAlly comes before its projectileEnd). */
  private readonly friends: { unit: number; x: number; z: number }[] = [];

  constructor(private readonly e: Engine) {
    this.trails = new Trails(e.kit);
  }

  // ---------- the wind-up ----------

  /** Every frame of his wind-up (k 0..1): the note forms in his hand. */
  cast(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    if (c.hidden.has(unit)) return;
    const { e } = this;
    const hand = _a.set(x - dz * HAND.side + dx * HAND.fwd, HAND.y, z + dx * HAND.side + dz * HAND.fwd);
    const ee = easeOut(k);
    e.note(_b.copy(hand).addScaledVector(UP, 0.18 * (1 - ee)), NOTE.hand * (0.35 + 0.65 * ee), Math.min(1, k * 3), 0.5 * (1 - ee), -0.25 * ee);
    e.glow.own.bb(hand, 1.3 * ee, 0.5, 0.2);
    let g = this.gather.get(unit);
    if (!g) this.gather.set(unit, (g = { acc: 0, seen: true }));
    g.seen = true;
    g.acc += GATHER * dt;
    while (g.acc >= 1) {
      g.acc -= 1;
      const o = V(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.6, 0.9));
      const v = o.clone().multiplyScalar(-1 / 0.2);
      const s = v.length();
      e.motes(_b.copy(hand).add(o), { spd: s, dx: v.x / s, dz: v.z / s, cone: 0, vy: v.y, life: 0.2, drag: 0 });
    }
  }

  // ---------- in flight ----------

  /** Every frame of a note in flight: its head at (x, z), flying (dx, dz). */
  fly(p: Projectile, x: number, z: number, dx: number, dz: number, dt: number): void {
    const head = _a.set(x, SHOT_Y, z);
    let f = this.flying.get(p.id);
    if (!f) {
      f = { trail: this.trails.take(), dir: V(dx, 0, dz), dist: Math.max(0, p.dist), last: Math.max(0, p.dist), seen: true };
      this.flying.set(p.id, f);
      this.release(head, f.dir);
    }
    f.seen = true;
    f.dir.set(dx, 0, dz);
    f.dist += p.speed * dt;
    const d = f.dist;
    const { e } = this;
    const bob = 0.05 * Math.sin(d * 2.6);
    e.note(_b.copy(head).addScaledVector(UP, bob), NOTE.fly, 1, 0, -0.2 + 0.2 * Math.sin(d * 1.9), 0);
    e.glow.own.bb(head, NOTE.glow, 0.45, 0.15);
    aimStrip(f.trail.staff, _b.copy(head).addScaledVector(f.dir, -TRAIL.back), f.dir, Math.min(d, TRAIL.staff), d, 1);
    aimStrip(f.trail.halo, head, f.dir, Math.min(d, TRAIL.halo), d, 1);
    while (f.last + WAKE.every < d) {
      f.last += WAKE.every;
      const at = _b.copy(head).addScaledVector(f.dir, -(d - f.last));
      at.y += rand(0, 0.2);
      e.loosen(at, V(rand(-0.5, 0.5), rand(0.8, 1.3), rand(-0.5, 0.5)), rand(WAKE.size[0], WAKE.size[1]), WAKE.life, { g: -0.3, sway: 0.15, alpha: rand(WAKE.alpha[0], WAKE.alpha[1]) });
    }
  }

  /** The release, on a note's first frame. */
  private release(at: THREE.Vector3, dir: THREE.Vector3): void {
    const { e } = this;
    const R = RELEASE;
    e.pop(at, R.flash, R.flashLife, { rosin: true, a: R.flashA });
    e.ring(at, R.ring[0], R.ring[1], R.ring[2], { w: 0.035, a: 0.7 });
    const side = V(dir.z, 0, -dir.x);
    for (const sg of [-1, 1]) e.loosen(at, side.clone().multiplyScalar(sg * rand(1.5, 2.2)).addScaledVector(dir, -0.8).add(V(0, 1.2, 0)), rand(R.notes[0], R.notes[1]), R.noteLife, { g: -0.2, alpha: rand(R.noteA[0], R.noteA[1]) });
    e.motes(at, { n: R.motes, spd: 7, dx: dir.x, dz: dir.z, cone: 0.4, vy: 0.4, life: 0.45 });
    // Rosin dust shaken off as it is thrust out: it drifts down.
    e.motes(at, { n: R.dust, spd: 2.2, dx: dir.x, dz: dir.z, cone: 1.2, vy: 0.6, up: 0.3, size: 0.1, life: 0.9, drag: 2, grav: 2.5, jit: 0.3 });
  }

  // ---------- where it lands ----------

  /** A friend the note stopped on (the event before its end). */
  friend(e: Extract<SimEvent, { t: "throughAlly" }>): void {
    this.friends.push({ unit: e.unit, x: e.x, z: e.z });
  }

  /** A note stopped at (x, z). */
  end(ev: Extract<SimEvent, { t: "projectileEnd" }>, c: FxCtx): void {
    const f = this.flying.get(ev.id);
    const h = V(ev.x, SHOT_Y, ev.z);
    const dir = f ? f.dir.clone() : fromShooter(c, h, ev.team);
    if (f) {
      this.flying.delete(ev.id);
      this.ending.push({ trail: f.trail, head: h.clone(), dir: dir.clone(), dist: f.dist, t: 0 });
    }
    // Taken in by a mouth or a well: it is gone, not broken on anything.
    if (ev.reason === "swallowed") return;
    if (ev.reason === "hit") {
      // Its own throughAlly comes just before its end: the last friend recorded, if it is where this note stopped.
      const fr = this.friends.pop();
      const friend = fr && Math.hypot(fr.x - ev.x, fr.z - ev.z) < FRIEND_NEAR ? c.state.units.find((u) => u.id === fr.unit) : undefined;
      if (friend) return this.onFriend(c, friend);
      const foe = struck(c.state, ev.x, ev.z, ev.team);
      if (foe) return this.onFoe(c, foe, h, dir);
    }
    if (ev.reason === "hit" || ev.reason === "blocked") return this.onWall(h, normalAt(c.state, ev.x, ev.z, dir));
    // Out of range: the note fades where it is, let go.
    this.e.pop(h, SPENT.flash, 0.2, { rosin: true, a: 0.5 });
    this.e.loosen(h, V(dir.x, 0.8, dir.z), SPENT.note, SPENT.life, { g: -0.4, kind: 0, rot: 0, spin: 0, alpha: 0.8 });
  }

  private onFoe(c: FxCtx, foe: Unit, h: THREE.Vector3, dir: THREE.Vector3): void {
    const { e } = this;
    // His own light where it strikes; what stays round the enemy is lento's.
    e.pop(h, FOE.flash, FOE.flashLife, { rosin: true, a: 0.85 });
    e.blast(h, 1, dir);
    e.motes(h, { n: FOE.motes, spd: 6, vy: 1, up: 0.6, life: 0.6, grav: 2 });
    if (c.hidden.has(foe.id)) return;
    e.pop(h, FOE.glow, FOE.glowLife, { hot: 0, a: FOE.glowA, pal: "lento" });
    e.ring(h, FOE.ring[0], FOE.ring[1], FOE.ring[2], { w: 0.06, a: 0.95, pal: "lento" });
    e.body(foe, false);
    for (let i = 0; i < FOE.notes; i++) {
      const v = V(rand(-1, 1), rand(0.4, 1.3), rand(-1, 1)).normalize().multiplyScalar(rand(2.6, 4.6)).addScaledVector(dir, rand(0.5, 2));
      e.loosen(h, v, rand(FOE.size[0], FOE.size[1]), rand(FOE.life[0], FOE.life[1]), { g: -0.5, drag: 3.6, pal: "lento" });
    }
  }

  private onFriend(c: FxCtx, friend: Unit): void {
    if (c.hidden.has(friend.id)) return;
    const { e } = this;
    const at = c.pos(friend);
    const chest = V(at.x, SHOT_Y, at.z);
    e.pop(chest, FRIEND.glow, FRIEND.glowLife, { hot: 0.1, a: FRIEND.glowA, pal: "tempo" });
    e.ring(chest, FRIEND.ring[0], FRIEND.ring[1], FRIEND.ring[2], { w: 0.05, a: 0.8, pal: "tempo" });
    e.body(friend, true);
    for (let i = 0; i < FRIEND.notes; i++) {
      e.loosen(chest.clone().add(V((i - 1) * 0.35, 0.3 + i * 0.12, 0)), V((i - 1) * 0.25, 1.5, 0), FRIEND.size, FRIEND.life, { g: 0, drag: 1.2, spin: 0, rot: -0.15, sway: 0.12, delay: i * FRIEND.beat, pal: "tempo" });
    }
  }

  private onWall(h: THREE.Vector3, n: THREE.Vector3): void {
    const { e } = this;
    e.pop(h, WALL.flash, WALL.flashLife, { rosin: true });
    e.onWall(h, n, { ...WALL.print, rings: 1, gap: 0.25, w: 0.07, a: 1.3, staff: 1 });
    e.blast(h, 0.8, n);
    for (let i = 0; i < WALL.notes; i++) {
      const v = n.clone().multiplyScalar(rand(1.8, 3.2)).add(V(rand(-1.2, 1.2), rand(1.4, 2.6), rand(-1.2, 1.2)));
      e.loosen(h, v, rand(WALL.size[0], WALL.size[1]), rand(WALL.life[0], WALL.life[1]), { g: 7, drag: 1.2, floor: true, spin: rand(-6, 6) });
    }
    e.motes(h, { n: WALL.motes, spd: 5, dx: n.x, dz: n.z, cone: 0.8, vy: 1, life: 0.55, grav: 4 });
    e.dust(h, WALL.dust);
  }

  // ---------- every frame ----------

  /** Before the engine draws: notes gone, trails drawing back in. */
  frame(dt: number): void {
    this.friends.length = 0;
    // A note nobody drew this frame is gone (a round over, a rewind): its trail goes back to the pool.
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
      aimStrip(x.trail.staff, _a.copy(x.head).addScaledVector(x.dir, -TRAIL.back), x.dir, Math.min(x.dist, TRAIL.staff) * (1 - k), x.dist, fade);
      aimStrip(x.trail.halo, x.head, x.dir, Math.min(x.dist, TRAIL.halo) * (1 - k), x.dist, fade);
    }
    // A hand that did not wind up this frame starts from nothing next time; the others keep what they are owed.
    for (const [id, g] of this.gather) {
      if (!g.seen) this.gather.delete(id);
      else g.seen = false;
    }
  }

  clear(): void {
    for (const f of this.flying.values()) this.trails.give(f.trail);
    this.flying.clear();
    for (const x of this.ending) this.trails.give(x.trail);
    this.ending.length = 0;
    this.gather.clear();
    this.friends.length = 0;
  }

  /** Every part once on the warm-up's kit: a wind-up, a trail, a strike on an enemy, a friend and a wall. */
  warm(c: FxCtx): void {
    const at = V(0, SHOT_Y, 0);
    const dir = V(0, 0, 1);
    this.cast(c, -1, 0, 0, 0, 1, 0.5, 0.016);
    const t = this.trails.take();
    aimStrip(t.staff, at, dir, 2, 2, 1);
    aimStrip(t.halo, at, dir, 2, 2, 1);
    this.release(at, dir);
    this.onWall(at, dir);
    this.e.blast(at, 1, dir);
    for (const pal of ["own", "lento", "tempo"] as const) {
      this.e.loosen(at, V(), 0.3, 1, { pal });
      this.e.ring(at, 0.2, 1, 0.3, { pal });
      this.e.pop(at, 1, 0.3, { pal });
    }
  }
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

/** The way a shot that ended before its first frame drawn flew: from the nearest figure of its team to where it ended. */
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

