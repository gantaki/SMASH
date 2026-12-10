// What every effect of Jana's is made of, in one palette (the approved preview tools/vfx-preview/kits/feint.js, its
// `engine`): the instanced quads (feathers, their halos, diamond sparks, panes of mirror light), the sparks and shards
// that fly, the feathers that flutter down, the panes that flash, the one-off streaks from one place to another; and
// the two things every one of her effects shares: a feather landing (`burst`) and a copy of her popping (`pop`).
// One engine for her violet and one for Lure's magenta; each is begun before the frame's shots and wind-ups are drawn
// and ended (drawn) in its frame().

import * as THREE from "three";
import { rand, TAU } from "../../gfx.ts";
import { flareAt } from "../light.ts";
import { tex, type Kit } from "../kit.ts";
import { AxSet, Streaks, aimStrip, glint, standDiamond, rgbOf, ringWave, type Pal, type Streak } from "./parts.ts";

/** The most of each part drawn in one frame (up to six of her on the field: her, her Double, the Hall's copies). */
const MAX = { feathers: 192, glows: 288, sparks: 256, panes: 40 };

interface Spark {
  p: THREE.Vector3;
  v: THREE.Vector3;
  len: number;
  w: number;
  life: number;
  age: number;
  tint: number;
  /** A shard tumbles: radians a second about `ax` (0: a spark, lying along its flight). */
  spin: number;
  ax: THREE.Vector3;
}
/** A feather fluttering down: `g` its fall, `swirl` a centre it drifts round (a cloud), `fade` the share of its life it fades over. */
export interface FlutterOpts {
  g?: number;
  swirl?: { x: number; z: number } | null;
  fade?: number;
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
  g: number;
  swirl: { x: number; z: number } | null;
  fade: number;
}
interface Pane {
  x: number;
  z: number;
  h: number;
  w: number;
  dur: number;
  a: number;
  age: number;
}
interface OneOff {
  s: Streak;
  b: THREE.Vector3;
  dir: THREE.Vector3;
  len: number;
  dur: number;
  t: number;
}
export interface PaneOpts {
  h?: number;
  w?: number;
  dur?: number;
  a?: number;
}

export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const UP = V(0, 1, 0);
/** The height of a body's chest (where a glint of hers is drawn on a figure, where a streak between two leaves). */
export const CHEST = 1.15;
const _a = V();
const _b = V();

export class Engine {
  readonly feathers: AxSet;
  readonly glows: AxSet;
  readonly sparkSet: AxSet;
  readonly panes: AxSet;
  /** The four sets, kept so a frame walks them without building a list. */
  private readonly allSets: readonly AxSet[];
  readonly streaks: Streaks;
  readonly col: ReturnType<typeof rgbOf>;
  private readonly sparks: Spark[] = [];
  private readonly flutter: Flutter[] = [];
  private readonly flashes: Pane[] = [];
  private readonly oneOff: OneOff[] = [];

  constructor(
    readonly kit: Kit,
    readonly pal: Pal,
  ) {
    this.feathers = new AxSet(kit, "feather", MAX.feathers, pal);
    this.glows = new AxSet(kit, "glow", MAX.glows, pal);
    this.sparkSet = new AxSet(kit, "diamond", MAX.sparks, pal);
    this.panes = new AxSet(kit, "pane", MAX.panes, pal);
    this.allSets = [this.feathers, this.glows, this.sparkSet, this.panes];
    this.streaks = new Streaks(kit, pal);
    this.col = rgbOf(pal);
  }

  // ---------- one-off parts ----------

  glint(at: THREE.Vector3, size: number, dur: number, c: THREE.ColorRepresentation = 0xffffff): void {
    glint(this.kit, at, size, dur, c);
  }

  flare(at: THREE.Vector3, size: number, dur: number): void {
    flareAt(this.kit, tex().glow, at.x, at.y, at.z, size, dur, this.pal.main);
  }

  motes(at: THREE.Vector3, n: number, spd = 4, life = 0.4): void {
    this.kit.particles.emit(at.x, at.y, at.z, { n, spd, vy: 1, up: 0.6, col: this.col.hot, col2: this.col.deep, life, size: 0.2, drag: 3, grav: 2 });
  }

  spark(p: THREE.Vector3, v: THREE.Vector3, len: number, w: number, life: number, tint = 0.6, spin = 0): void {
    this.sparks.push({ p: p.clone(), v, len, w, life, age: 0, tint, spin, ax: V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize() });
  }

  flut(p: THREE.Vector3, v: THREE.Vector3, len: number, life: number, o: FlutterOpts = {}): void {
    const a = rand(0, TAU);
    this.flutter.push({
      p: p.clone(),
      v,
      len,
      life,
      age: 0,
      roll: rand(0, TAU),
      rs: rand(7, 12) * (Math.random() < 0.5 ? -1 : 1),
      ph: rand(0, TAU),
      ws: rand(5, 8),
      hx: Math.cos(a),
      hz: Math.sin(a),
      g: o.g ?? 2.2,
      swirl: o.swirl ?? null,
      fade: o.fade ?? 0.3,
    });
  }

  /** Feathers shaken off a figure standing at (x, z). */
  shake(x: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) this.flut(V(x + rand(-0.4, 0.4), rand(0.7, 1.9), z + rand(-0.4, 0.4)), V(rand(-1.5, 1.5), rand(0.4, 1.4), rand(-1.5, 1.5)), rand(0.27, 0.36), rand(0.8, 1.05));
  }

  /** A pane of mirror light standing at (x, z), flashing: it rises, a sheen sweeps across it, it fades. */
  pane(x: number, z: number, o: PaneOpts = {}): void {
    this.flashes.push({ x, z, h: o.h ?? 2.7, w: o.w ?? 1.35, dur: o.dur ?? 0.45, a: o.a ?? 1, age: 0 });
  }

  /** One frame of a pane standing at (x, z), `h` m tall, sheen at phase `ph`, pushed `push` m straight away from the eye. */
  paneAt(x: number, z: number, h: number, w: number, a: number, ph: number, push = 0): void {
    this.panes.put(_a.set(x, h / 2 + 0.05, z), UP, h, w, a, 0, ph, push);
  }

  /** A one-off streak from a to b, its head at b (what she or a copy leaves going from one place to another). */
  streak(a: THREE.Vector3, b: THREE.Vector3, dur = 0.24, core = 0.13, halo = 0.55): void {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 0.05) return;
    dir.divideScalar(len);
    const s = this.streaks.take(core, halo);
    this.oneOff.push({ s, b: b.clone(), dir, len, dur, t: 0 });
    this.aimOneOff(this.oneOff[this.oneOff.length - 1]!, 0, 0);
  }

  private aimOneOff(o: OneOff, k: number, time: number): void {
    aimStrip(o.s.core, o.b, o.dir, o.len * (1 - 0.5 * k), 1 - k);
    aimStrip(o.s.halo, o.b, o.dir, o.len * (1 - 0.3 * k), (1 - k) ** 1.5);
    o.s.halo.material.uniforms.uDist!.value = o.len + k * 3;
    o.s.halo.material.uniforms.uTime!.value = time;
  }

  /** The diamond upright at `at`, drawn in front of whoever stands there (parts.ts, standDiamond). */
  diamond(at: THREE.Vector3, size = 1, a = 1.5, dur = 0.34): void {
    standDiamond(this.kit, at, { size, a, dur, pal: this.pal });
  }

  ring(x: number, z: number, r0: number, r1: number, dur: number, w = 0.12, a = 1.1): void {
    ringWave(this.kit, x, z, r0, r1, dur, w, a, this.pal);
  }

  // ---------- what every effect of hers shares ----------

  /** A feather landing at h, flying `dir`: the burst every feather of hers makes, `s` its scale (1: Quick Feather). */
  burst(h: THREE.Vector3, dir: THREE.Vector3, s = 1): void {
    this.glint(h, 2.6 * s, 0.26);
    this.glint(_b.copy(h).add(_a.set(0, 0.05, 0)), 1.2 * s, 0.2, this.pal.accent);
    this.flare(h, 3.4 * s, 0.24);
    for (let i = 0; i < Math.round(12 * s); i++) {
      const v = V(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 10) * s).addScaledVector(dir, rand(-3, 2));
      this.spark(h, v, rand(0.25, 0.4) * s, rand(0.1, 0.14) * s, rand(0.2, 0.32));
    }
    for (let i = 0; i < Math.round(6 * s); i++) this.flut(V(h.x + rand(-0.2, 0.2), h.y + rand(-0.1, 0.2), h.z + rand(-0.2, 0.2)), V(rand(-2.5, 2.5), rand(1, 2.6), rand(-2.5, 2.5)).addScaledVector(dir, -1), rand(0.3, 0.42), rand(0.9, 1.2));
    this.motes(h, Math.round(18 * s), 5);
  }

  /**
   * A unit of hers popping at (x, z): her Double, a Switch's image, a copy in the Hall, or she herself in a Fake Out.
   * All the same, so a pop never tells which it was: a mirror shattering into tumbling shards and feathers.
   */
  pop(x: number, z: number): void {
    const c = V(x, 1.1, z);
    this.glint(c, 3.0, 0.3);
    this.glint(V(x, 1.5, z), 1.4, 0.24, this.pal.accent);
    this.flare(c, 2.6, 0.26);
    this.pane(x, z, { h: 2.6, w: 1.5, dur: 0.22, a: 0.9 });
    for (let i = 0; i < 18; i++) {
      const v = V(rand(-1, 1), rand(-0.1, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(3, 7.5));
      this.spark(V(x + rand(-0.3, 0.3), 1.1 + rand(-0.7, 0.7), z + rand(-0.3, 0.3)), v, rand(0.35, 0.55), rand(0.16, 0.24), rand(0.45, 0.65), 0.8, rand(6, 12));
    }
    for (let i = 0; i < 10; i++) this.flut(V(x + rand(-0.3, 0.3), 1.1 + rand(-0.5, 0.6), z + rand(-0.3, 0.3)), V(rand(-2.2, 2.2), rand(0.8, 2.6), rand(-2.2, 2.2)), rand(0.32, 0.45), rand(1.0, 1.4));
    this.motes(c, 24, 4.5, 0.5);
    this.diamond(c, 1.15, 1.05, 0.4);
  }

  // ---------- every frame ----------

  /** Steps what flies and flashes, draws this frame's quads, and starts the next frame's lists. */
  frame(time: number, dt: number): void {
    for (let i = this.oneOff.length - 1; i >= 0; i--) {
      const o = this.oneOff[i]!;
      o.t += dt;
      const k = o.t / o.dur;
      if (k >= 1) {
        this.streaks.give(o.s);
        this.oneOff.splice(i, 1);
        continue;
      }
      this.aimOneOff(o, k, time);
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
      // A shard tumbles: its axis turns about its own spin axis, its width turning to the eye and away.
      const dir = s.spin ? _a.copy(s.v).normalize().applyAxisAngle(s.ax, s.age * s.spin) : s.v;
      const turn = s.spin ? 0.4 + 0.6 * Math.abs(Math.cos(s.age * s.spin)) : 1;
      this.sparkSet.put(s.p, dir, s.len * (1 - 0.4 * k), s.w * (1 - 0.5 * k) * turn, 1 - k * k, s.tint * (1 - k));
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
      f.v.y -= f.g * dt;
      f.p.addScaledVector(f.v, dt);
      if (f.swirl) {
        const dx = f.p.x - f.swirl.x;
        const dz = f.p.z - f.swirl.z;
        f.p.x += -dz * 0.55 * dt;
        f.p.z += dx * 0.55 * dt;
      }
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
      const a = Math.min(1, f.age / 0.06) * (k < 1 - f.fade ? 1 : (1 - k) / f.fade);
      this.feathers.put(f.p, axis, f.len, f.len * 0.25 * flat, a, 0.8 * Math.sin(f.roll) ** 2);
      this.glows.put(f.p, axis, f.len * 1.6, f.len * 0.7, a * 0.45, 0.2);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const p = this.flashes[i]!;
      p.age += dt;
      const k = p.age / p.dur;
      if (k >= 1) {
        this.flashes.splice(i, 1);
        continue;
      }
      const a = p.a * (k < 0.15 ? k / 0.15 : (1 - (k - 0.15) / 0.85) ** 1.3);
      const h = p.h * (0.75 + 0.25 * (1 - (1 - Math.min(1, k * 3)) ** 2));
      this.paneAt(p.x, p.z, h, p.w, a, k);
    }
    for (const s of this.allSets) s.end();
    // The next frame's shots and wind-ups are drawn before its frame(): the lists start again here.
    for (const s of this.allSets) s.begin();
  }


  clear(): void {
    for (const o of this.oneOff) this.streaks.give(o.s);
    this.oneOff.length = 0;
    this.sparks.length = 0;
    this.flutter.length = 0;
    this.flashes.length = 0;
    for (const s of this.allSets) {
      s.begin();
      s.end();
    }
  }

  /** Every part once (the warm-up's kit): each quad kind, a streak, the glints, the flare, a burst and a pop. */
  warm(): void {
    const at = V(0, CHEST, 0);
    const dir = V(0, 0, 1);
    this.burst(at, dir);
    this.pop(0, 0);
    this.streak(V(-1, CHEST, 0), at);
    this.ring(0, 0, 0.5, 1, 0.3);
    this.frame(0, 0.016);
    for (const s of this.allSets) s.put(at, dir, 1, 0.3);
    for (const s of this.allSets) s.end();
  }
}
