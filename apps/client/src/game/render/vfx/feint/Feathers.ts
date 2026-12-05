// Quick Feather (the approved preview tools/vfx-preview/kits/feint.js, take «Хромовый росчерк»). Through the wind-up
// a feather rises in her hand and turns toward the aim, motes drawn in, its halo growing. On the release a star glint
// and a spray of diamond sparks. In flight the feather itself (this module draws the projectile's head: no core) in a
// violet halo, leading a white-hot streak in a wide violet ribbon, small feathers peeling off on the way. Where it
// lands: a big star with a magenta one, a violet flare, diamond sparks, feathers fluttering down, a diamond opening on
// the floor; the slow it lays is a thin ring drawing in at the feet for as long as it lasts.
// A double's shot (and its wind-up) is drawn exactly as hers: nothing in the effect may tell the real one.

import * as THREE from "three";
import { getChampion, type Ability } from "@smash/content";
import { isDouble, type ChampionUnit, type Projectile, type SimEvent } from "@smash/sim";
import { rand, TAU } from "../../gfx.ts";
import { flareAt } from "../light.ts";
import { tex, type Kit } from "../kit.ts";
import type { FxCtx } from "../kits.ts";
import { AxSet, MAGENTA, MAIN_HEX, P_DEEP, P_HOT, P_MAIN, SHOT_Y, Streaks, aimStrip, floorDiamond, floorRing, glint, type FloorRing, type Streak } from "./parts.ts";

/** The feather as it flies (m): its length and width (the drawing is four times as long as it is wide). */
const FLEN = 1.0;
const FW = 0.27;
/** Its halo: length as a share of the feather, width (m). */
const HALO = { len: 2.0, w: 0.62 };
/** The streak behind it: the core's and the ribbon's longest (m). */
const STREAK = { core: 2.4, ribbon: 3.0 };
/** A small feather peels off the streak every this many metres. */
const PEEL = 1.5;
/** Seconds the streak takes to catch up with a feather that has landed. */
const CATCH_UP = 0.12;
/** The hand a feather is held in: to her right and in front (m), at this height. */
const HAND = { side: 0.35, fwd: 0.5, y: 1.35 };
/** The slow's ring: from and to radius (m). */
const RING = { r0: 1.05, r1: 0.45 };
/** The most of each part drawn in one frame (up to six of her on the field: her, her Double, the Hall's copies). */
const MAX = { feathers: 128, glows: 160, sparks: 192 };

interface Flying {
  streak: Streak;
  dist: number;
  peel: number;
  seen: boolean;
  dx: number;
  dz: number;
}
interface Ending {
  streak: Streak;
  head: THREE.Vector3;
  dir: THREE.Vector3;
  core: number;
  ribbon: number;
  dist: number;
  t: number;
}
interface Spark {
  p: THREE.Vector3;
  v: THREE.Vector3;
  len: number;
  w: number;
  life: number;
  age: number;
  tint: number;
}
interface Flutter {
  p: THREE.Vector3;
  v: THREE.Vector3;
  len: number;
  life: number;
  age: number;
  roll: number;
  rs: number;
  ph: number;
  ws: number;
  hx: number;
  hz: number;
}
interface Slow {
  unit: number;
  ring: FloorRing;
  dur: number;
  t: number;
}

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const _a = V();
const _b = V();
const _c = V();
const _d = V();

export class QuickFeather {
  private readonly feathers: AxSet;
  private readonly glows: AxSet;
  private readonly sparksSet: AxSet;
  private readonly streaks: Streaks;
  private readonly flying = new Map<number, Flying>();
  private readonly ending: Ending[] = [];
  private readonly sparks: Spark[] = [];
  private readonly flutter: Flutter[] = [];
  private readonly slows: Slow[] = [];

  constructor(private readonly kit: Kit) {
    this.feathers = new AxSet(kit, "feather", MAX.feathers);
    this.glows = new AxSet(kit, "glow", MAX.glows);
    this.sparksSet = new AxSet(kit, "diamond", MAX.sparks);
    this.streaks = new Streaks(kit);
  }

  // ---------- the wind-up ----------

  /**
   * Every frame of her wind-up (k 0..1): at her hand, and at each of her doubles that winds up with her (as the view
   * draws them: for the other team every one, for her own those that repeat the shot).
   */
  cast(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, dt: number): void {
    if (!c.hidden.has(unit)) this.windUp(x, z, dx, dz, k, dt);
    const u = c.state.units.find((v): v is ChampionUnit => v.kind === "champion" && v.id === unit);
    if (!u?.cast) return;
    const cmd = getChampion(u.champion).companion?.command;
    if (cmd?.kind !== "double") return;
    for (const d of c.state.units) {
      if (d.kind !== "companion" || d.owner !== unit || d.dead || !isDouble(c.state, d) || c.hidden.has(d.id)) continue;
      const repeats = d.echo > 0 && cmd.repeats.includes(u.cast.slot) && a.kind === "projectile";
      if (!repeats && d.team === c.viewerTeam) continue;
      const p = c.pos(d);
      const ax = u.aim.x - p.x;
      const az = u.aim.z - p.z;
      const l = Math.hypot(ax, az);
      if (l > 1e-3) this.windUp(p.x, p.z, ax / l, az / l, k, dt);
      else this.windUp(p.x, p.z, Math.sin(d.face), Math.cos(d.face), k, dt);
    }
  }

  private windUp(x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    const hand = _a.set(x - dz * HAND.side + dx * HAND.fwd, HAND.y, z + dx * HAND.side + dz * HAND.fwd);
    const e = 1 - (1 - Math.min(1, k)) ** 2;
    const axis = _b.copy(UP).lerp(_d.set(dx, 0, dz), e).normalize();
    const c = _c.copy(hand).addScaledVector(UP, 0.28 * (1 - e)).addScaledVector(axis, -FLEN * 0.15);
    this.feathers.put(c, axis, FLEN * (0.7 + 0.3 * e), FW, Math.min(1, k * 3), 0.5 * e);
    this.glows.put(c, axis, FLEN * 1.7, 0.5 + 0.4 * e, 0.35 + 0.65 * e, 0.3 * e);
    // Motes drawn in to the hand.
    if (dt > 0 && Math.random() < 0.7) {
      const o = V(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(rand(0.7, 1));
      const v = o.clone().multiplyScalar(-1 / 0.22);
      const s = v.length();
      this.kit.particles.emit(hand.x + o.x, hand.y + o.y, hand.z + o.z, { spd: s, dx: v.x / s, dz: v.z / s, cone: 0, vy: v.y, col: P_HOT, col2: P_MAIN, life: 0.2, size: 0.15 });
    }
  }

  // ---------- in flight ----------

  /** Every frame of a feather in flight (hers or a double's, drawn the same): its head at (x, z), flying (dx, dz). */
  fly(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): void {
    let f = this.flying.get(p.id);
    const head = _a.set(x, SHOT_Y, z);
    const dir = _b.set(dx, 0, dz);
    if (!f) {
      f = { streak: this.streaks.take(), dist: Math.max(0, p.dist), peel: 0, seen: true, dx, dz };
      this.flying.set(p.id, f);
      this.release(head, dir);
    }
    f.seen = true;
    f.dx = dx;
    f.dz = dz;
    f.dist += p.speed * dt;
    this.feathers.put(_c.copy(head).addScaledVector(dir, -FLEN / 2), dir, FLEN, FW, 1, 0.35 + 0.25 * Math.sin(f.dist * 2.2));
    this.glows.put(_c.copy(head).addScaledVector(dir, -FLEN * 0.45), dir, FLEN * HALO.len, HALO.w, 1, 0.5);
    aimStrip(f.streak.core, _c.copy(head).addScaledVector(dir, -FLEN * 0.55), dir, Math.min(f.dist, STREAK.core), 1);
    aimStrip(f.streak.halo, head, dir, Math.min(f.dist + FLEN, STREAK.ribbon), 1);
    f.streak.halo.material.uniforms.uDist!.value = f.dist;
    f.streak.halo.material.uniforms.uTime!.value = c.time;
    // Small feathers peel off the streak on the way.
    while (f.peel + PEEL < f.dist) {
      f.peel += PEEL;
      const back = f.dist - f.peel;
      this.flutterAt(_c.copy(head).addScaledVector(dir, -back), V(rand(-1.2, 1.2), rand(0.4, 1.2), rand(-1.2, 1.2)).addScaledVector(dir, 2), rand(0.22, 0.3), rand(0.6, 0.8));
    }
  }

  /** The release, on a feather's first frame: a star glint, a flare, diamond sparks and motes thrown forward. */
  private release(at: THREE.Vector3, dir: THREE.Vector3): void {
    glint(this.kit, at, 1.3, 0.16);
    flareAt(this.kit, tex().glow, at.x, at.y, at.z, 1.6, 0.14, MAIN_HEX);
    for (let i = 0; i < 6; i++) this.spark(at, dir.clone().multiplyScalar(rand(6, 10)).add(V(rand(-2, 2), rand(-1, 2), rand(-2, 2))), 0.26, 0.1, rand(0.14, 0.22), 1);
    this.kit.particles.emit(at.x, at.y, at.z, { n: 10, spd: 7, dx: dir.x, dz: dir.z, cone: 0.4, vy: 0.4, col: P_HOT, col2: P_MAIN, life: 0.2, size: 0.16, drag: 4 });
  }

  // ---------- where it lands ----------

  /** A feather stopped at (x, z): `hit` something (a unit, a crate), or a wall, or its range. */
  end(e: Extract<SimEvent, { t: "projectileEnd" }>): void {
    const f = this.flying.get(e.id);
    const h = V(e.x, SHOT_Y, e.z);
    const dir = f ? V(f.dx, 0, f.dz) : V(0, 0, 1);
    if (f) {
      this.flying.delete(e.id);
      this.ending.push({ streak: f.streak, head: h.clone(), dir: dir.clone(), core: Math.min(f.dist, STREAK.core), ribbon: Math.min(f.dist + FLEN, STREAK.ribbon), dist: f.dist, t: 0 });
    }
    if (e.reason === "hit") this.hit(h, dir);
    else this.spent(h, dir);
  }

  private hit(h: THREE.Vector3, dir: THREE.Vector3): void {
    glint(this.kit, h, 2.6, 0.26);
    glint(this.kit, _c.copy(h).add(_d.set(0, 0.05, 0)), 1.2, 0.2, MAGENTA);
    flareAt(this.kit, tex().glow, h.x, h.y, h.z, 3.4, 0.24, MAIN_HEX);
    for (let i = 0; i < 12; i++) {
      const v = V(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 10)).addScaledVector(dir, rand(-3, 2));
      this.spark(h, v, rand(0.25, 0.4), rand(0.1, 0.14), rand(0.2, 0.32), 0.6);
    }
    for (let i = 0; i < 6; i++) this.flutterAt(V(h.x + rand(-0.2, 0.2), h.y + rand(-0.1, 0.2), h.z + rand(-0.2, 0.2)), V(rand(-2.5, 2.5), rand(1, 2.6), rand(-2.5, 2.5)).addScaledVector(dir, -1), rand(0.3, 0.42), rand(0.9, 1.2));
    this.kit.particles.emit(h.x, h.y, h.z, { n: 18, spd: 5, vy: 1, up: 0.6, col: P_HOT, col2: P_DEEP, life: 0.4, size: 0.2, drag: 3, grav: 2 });
    floorDiamond(this.kit, h.x, h.z, Math.atan2(dir.x, dir.z));
  }

  /** A feather spent on a wall or at the end of its range: a small glint, a few sparks, the feather drops. */
  private spent(h: THREE.Vector3, dir: THREE.Vector3): void {
    glint(this.kit, h, 1.1, 0.16);
    for (let i = 0; i < 4; i++) this.spark(h, V(rand(-1, 1), rand(0, 1), rand(-1, 1)).normalize().multiplyScalar(rand(3, 6)).addScaledVector(dir, -2), 0.24, 0.1, rand(0.15, 0.25), 0.6);
    this.flutterAt(h.clone(), V(rand(-0.6, 0.6), 0.6, rand(-0.6, 0.6)).addScaledVector(dir, 1.5), FLEN * 0.5, 0.9);
  }

  /** The slow a feather laid on `unit` for `dur` s: a thin ring drawing in at its feet. */
  slow(unit: number, dur: number): void {
    const old = this.slows.findIndex((s) => s.unit === unit);
    if (old >= 0) {
      this.slows[old]!.t = 0;
      this.slows[old]!.dur = dur;
      return;
    }
    const ring = floorRing();
    this.kit.group.add(ring.mesh);
    this.slows.push({ unit, ring, dur, t: 0 });
  }

  private spark(p: THREE.Vector3, v: THREE.Vector3, len: number, w: number, life: number, tint: number): void {
    this.sparks.push({ p: p.clone(), v, len, w, life, age: 0, tint });
  }

  private flutterAt(p: THREE.Vector3, v: THREE.Vector3, len: number, life: number): void {
    const a = rand(0, TAU);
    this.flutter.push({ p: p.clone(), v, len, life, age: 0, roll: rand(0, TAU), rs: rand(7, 12) * (Math.random() < 0.5 ? -1 : 1), ph: rand(0, TAU), ws: rand(5, 8), hx: Math.cos(a), hz: Math.sin(a) });
  }

  // ---------- every frame ----------

  frame(c: FxCtx, dt: number): void {
    // A feather nobody drew this frame is gone (a round over, swallowed): its streak goes back to the pool.
    for (const [id, f] of this.flying) {
      if (!f.seen) {
        this.streaks.give(f.streak);
        this.flying.delete(id);
      } else f.seen = false;
    }
    for (let i = this.ending.length - 1; i >= 0; i--) {
      const e = this.ending[i]!;
      e.t += dt;
      const k = e.t / CATCH_UP;
      if (k >= 1) {
        this.streaks.give(e.streak);
        this.ending.splice(i, 1);
        continue;
      }
      aimStrip(e.streak.core, e.head, e.dir, e.core * (1 - k), 1 - k);
      aimStrip(e.streak.halo, e.head, e.dir, e.ribbon * (1 - k * 0.6), (1 - k) ** 1.5);
      e.streak.halo.material.uniforms.uDist!.value = e.dist;
      e.streak.halo.material.uniforms.uTime!.value = c.time;
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]!;
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.v.multiplyScalar(Math.exp(-4 * dt));
      s.v.y -= 6 * dt;
      s.p.addScaledVector(s.v, dt);
      this.sparksSet.put(s.p, s.v, s.len * (1 - 0.4 * k), s.w * (1 - 0.5 * k), 1 - k * k, s.tint * (1 - k));
    }
    for (let i = this.flutter.length - 1; i >= 0; i--) {
      const f = this.flutter[i]!;
      f.age += dt;
      const k = f.age / f.life;
      if (k >= 1) {
        this.flutter.splice(i, 1);
        continue;
      }
      f.v.multiplyScalar(Math.exp(-3.2 * dt));
      f.v.y -= 2.2 * dt;
      f.p.addScaledVector(f.v, dt);
      f.p.x += Math.cos(f.age * f.ws + f.ph) * 0.9 * dt;
      f.p.z += Math.sin(f.age * f.ws * 0.7 + f.ph) * 0.5 * dt;
      if (f.p.y < 0.06) {
        f.p.y = 0.06;
        f.v.set(0, 0, 0);
      }
      f.roll += f.rs * dt;
      // Its axis swings and its width turns: the flat of the feather to the eye and back.
      const sw = Math.sin(f.age * f.ws + f.ph) * 0.75;
      const axis = _a.set(f.hx * Math.cos(sw), Math.sin(sw) * 0.6, f.hz * Math.cos(sw)).normalize();
      const flat = Math.max(0.22, Math.abs(Math.cos(f.roll)));
      const a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      this.feathers.put(f.p, axis, f.len, f.len * 0.25 * flat, a, 0.8 * Math.sin(f.roll) ** 2);
      this.glows.put(f.p, axis, f.len * 1.6, f.len * 0.7, a * 0.45, 0.2);
    }
    for (let i = this.slows.length - 1; i >= 0; i--) {
      const s = this.slows[i]!;
      s.t += dt;
      const u = c.state.units.find((x) => x.id === s.unit);
      const k = s.t / s.dur;
      if (k >= 1 || !u || u.dead) {
        this.dropSlow(i);
        continue;
      }
      const p = c.pos(u);
      s.ring.set(p.x, p.z, RING.r0 + (RING.r1 - RING.r0) * (1 - (1 - k) ** 2), 1.1 * (1 - k));
      s.ring.mesh.visible = !c.hidden.has(u.id);
    }
    this.feathers.end();
    this.glows.end();
    this.sparksSet.end();
    // The next frame's feathers in flight and wind-ups are drawn before its frame(): the lists start again here.
    this.feathers.begin();
    this.glows.begin();
    this.sparksSet.begin();
  }

  private dropSlow(i: number): void {
    const s = this.slows[i]!;
    this.kit.group.remove(s.ring.mesh);
    for (const m of [s.ring.mesh.material, ...s.ring.mesh.children.map((ch) => (ch as THREE.Mesh).material as THREE.Material)]) m.dispose();
    this.slows.splice(i, 1);
  }

  clear(): void {
    for (const f of this.flying.values()) this.streaks.give(f.streak);
    this.flying.clear();
    for (const e of this.ending) this.streaks.give(e.streak);
    this.ending.length = 0;
    this.sparks.length = 0;
    this.flutter.length = 0;
    for (let i = this.slows.length - 1; i >= 0; i--) this.dropSlow(i);
    for (const s of [this.feathers, this.glows, this.sparksSet]) {
      s.begin();
      s.end();
    }
  }

  /** Every part once, on the warm-up's kit: the instanced quads, a streak, the glint, the flare, the floor's diamond and ring. */
  warm(): void {
    const at = V(0, SHOT_Y, 0);
    const dir = V(0, 0, 1);
    this.windUp(0, 0, 0, 1, 0.5, 0);
    this.feathers.put(at, dir, FLEN, FW);
    this.glows.put(at, dir, FLEN, FW);
    this.sparksSet.put(at, dir, 0.3, 0.1);
    this.feathers.end();
    this.glows.end();
    this.sparksSet.end();
    const s = this.streaks.take();
    aimStrip(s.core, at, dir, 1, 1);
    aimStrip(s.halo, at, dir, 1, 1);
    this.release(at, dir);
    this.hit(at, dir);
    const ring = floorRing();
    ring.set(0, 0, 1, 1);
    this.kit.group.add(ring.mesh);
  }
}
