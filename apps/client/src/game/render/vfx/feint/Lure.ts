// Lure's charm (the approved preview tools/vfx-preview/kits/feint.js, take "Lure"): where the feather hits, a handful
// of hearts bursts out; for as long as the lure lasts three hearts circle the enemy's head, new ones float up over it,
// and a magenta glint hangs in front of its face, leading it on (a star turning, bobbing). When it ends, the glint
// winks out in a few motes and small hearts. No thread to her Double: it would tell which one the Double is. The
// status's own tag and mote are the game's (statusMotes.ts): not drawn again here.
// Every heart is one instance of one quad pair (HeartSet): no material per heart.

import * as THREE from "three";
import { rand, TAU } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { V, type Engine } from "./engine.ts";
import { HeartSet, starTexture } from "./parts.ts";

/** The hearts drawn at most in one frame (a few lured at once, each with ~12 in the air). */
const MAX_HEARTS = 96;
/** The burst on the hit: how many, their speed out and up (m/s), size (m), life (s). */
const BURST = { n: 6, out: [2, 3.2], up: [1.5, 3], size: [0.38, 0.5], life: [0.65, 0.85] } as const;
/** The three circling the head: radius, height (m), turns a second (rad), size. */
const ORBIT = { n: 3, r: 0.55, y: 2.1, spin: 3, size: 0.3 };
/** One floating up every `every` s from this height, rising (m/s), its size and life, while the lure has `until` of its time left to run. */
const RISE = { every: 0.17, y: 2.3, speed: 1.1, size: [0.26, 0.36], life: 0.8, until: 0.8 } as const;
/** The glint leading the way: how far ahead (m), at what height, its size and how much it swells, its bob (m). */
const BAIT = { ahead: 0.95, y: 1.75, size: 1.15, swell: 0.15, bob: 0.08 };

interface Heart {
  p: THREE.Vector3;
  v: THREE.Vector3;
  size: number;
  life: number;
  age: number;
  ph: number;
  sw: number;
}
interface Charm {
  unit: number;
  dur: number;
  t: number;
  next: number;
  bait: THREE.Sprite;
  /** The way it walks, smoothed (from where it was drawn last frame). */
  dx: number;
  dz: number;
  lx: number;
  lz: number;
}

const _p = V();

export class LureCharm {
  private readonly hearts: HeartSet;
  private readonly floating: Heart[] = [];
  private readonly charms: Charm[] = [];

  /** `eng`: the lure's magenta engine. */
  constructor(private readonly eng: Engine) {
    this.hearts = new HeartSet(eng.kit, MAX_HEARTS);
  }

  /** The feather hit at h: the charm takes, hearts burst out. */
  burst(h: THREE.Vector3): void {
    for (let i = 0; i < BURST.n; i++) {
      const a = (i / BURST.n) * TAU + rand(-0.3, 0.3);
      const out = rand(BURST.out[0], BURST.out[1]);
      this.heart(h, V(Math.cos(a) * out, rand(BURST.up[0], BURST.up[1]), Math.sin(a) * out), rand(BURST.size[0], BURST.size[1]), rand(BURST.life[0], BURST.life[1]));
    }
  }

  /** Unit `unit` is lured for `dur` s. */
  start(c: FxCtx, unit: number, dur: number): void {
    const old = this.charms.find((x) => x.unit === unit);
    if (old) {
      old.t = 0;
      old.dur = dur;
      return;
    }
    const u = c.state.units.find((x) => x.id === unit);
    if (!u) return;
    const p = c.pos(u);
    const mat = new THREE.SpriteMaterial({ map: starTexture(), color: this.eng.pal.main, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    const bait = new THREE.Sprite(mat);
    bait.renderOrder = 11;
    bait.visible = false;
    this.eng.kit.group.add(bait);
    this.charms.push({ unit, dur, t: 0, next: 0.12, bait, dx: Math.sin(u.face), dz: Math.cos(u.face), lx: p.x, lz: p.z });
  }

  /** The lure on `unit` ended early (cleansed, the unit gone). */
  stop(unit: number): void {
    const i = this.charms.findIndex((x) => x.unit === unit);
    if (i >= 0) this.finish(i, true);
  }

  private heart(p: THREE.Vector3, v: THREE.Vector3, size: number, life: number): void {
    this.floating.push({ p: p.clone(), v, size, life, age: 0, ph: rand(0, TAU), sw: rand(3, 5) });
  }

  private finish(i: number, wink: boolean): void {
    const ch = this.charms[i]!;
    if (wink && ch.bait.visible) {
      const at = ch.bait.position;
      this.eng.glint(at, 1.1, 0.18);
      this.eng.motes(at, 8, 2.5);
      for (let k = 0; k < 3; k++) this.heart(at, V(rand(-1, 1), rand(1, 2), rand(-1, 1)), 0.3, 0.5);
    }
    this.eng.kit.group.remove(ch.bait);
    ch.bait.material.dispose();
    this.charms.splice(i, 1);
  }

  frame(c: FxCtx, dt: number): void {
    this.hearts.begin();
    for (let i = this.charms.length - 1; i >= 0; i--) {
      const ch = this.charms[i]!;
      ch.t += dt;
      const u = c.state.units.find((x) => x.id === ch.unit);
      const k = ch.t / ch.dur;
      if (!u || u.dead || k >= 1) {
        this.finish(i, !!u && !u.dead && !c.hidden.has(u.id));
        continue;
      }
      const p = c.pos(u);
      // The way it is being walked: where it moved since the last frame, else the way it faces.
      const mx = p.x - ch.lx;
      const mz = p.z - ch.lz;
      const m = Math.hypot(mx, mz);
      const tx = m > 1e-3 ? mx / m : Math.sin(u.face);
      const tz = m > 1e-3 ? mz / m : Math.cos(u.face);
      const s = 1 - Math.exp(-10 * dt);
      ch.dx += (tx - ch.dx) * s;
      ch.dz += (tz - ch.dz) * s;
      const l = Math.hypot(ch.dx, ch.dz) || 1;
      ch.lx = p.x;
      ch.lz = p.z;
      const shown = !c.hidden.has(u.id);
      ch.bait.visible = shown;
      if (!shown) continue;
      const a = Math.min(1, k * 6) * (k > 0.85 ? (1 - k) / 0.15 : 1);
      const bob = Math.sin(k * TAU * 1.5) * BAIT.bob;
      ch.bait.position.set(p.x + (ch.dx / l) * BAIT.ahead, BAIT.y + bob, p.z + (ch.dz / l) * BAIT.ahead);
      ch.bait.scale.setScalar(BAIT.size + BAIT.swell * Math.sin(k * TAU));
      ch.bait.material.opacity = a;
      ch.bait.material.rotation = k * 1.2;
      for (let j = 0; j < ORBIT.n; j++) {
        const q = c.time * ORBIT.spin + (j * TAU) / ORBIT.n;
        this.hearts.put(_p.set(p.x + Math.cos(q) * ORBIT.r, ORBIT.y + 0.08 * Math.sin(q * 2), p.z + Math.sin(q) * ORBIT.r), ORBIT.size, a, Math.sin(q) * 0.2);
      }
      if (ch.t >= ch.next && k < RISE.until) {
        ch.next += RISE.every;
        this.heart(V(p.x + rand(-0.25, 0.25), RISE.y, p.z + rand(-0.25, 0.25)), V(rand(-0.3, 0.3), RISE.speed, rand(-0.3, 0.3)), rand(RISE.size[0], RISE.size[1]), RISE.life);
      }
    }
    for (let i = this.floating.length - 1; i >= 0; i--) {
      const h = this.floating[i]!;
      h.age += dt;
      const k = h.age / h.life;
      if (k >= 1) {
        this.floating.splice(i, 1);
        continue;
      }
      // It slows, lifts, sways; pops in a little too big and settles; fades over its last 40%.
      h.v.multiplyScalar(Math.exp(-2.2 * dt));
      h.v.y += 0.9 * dt;
      h.p.addScaledVector(h.v, dt);
      h.p.x += Math.cos(h.ph + h.age * h.sw) * 0.35 * dt;
      const pop = h.age < 0.12 ? (1 - (1 - h.age / 0.12) ** 2) * 1.15 : 1 + 0.15 * Math.max(0, 1 - (h.age - 0.12) / 0.1);
      this.hearts.put(h.p, h.size * pop, k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4, Math.sin(h.ph + h.age * h.sw) * 0.25);
    }
    this.hearts.end();
  }

  clear(): void {
    for (let i = this.charms.length - 1; i >= 0; i--) this.finish(i, false);
    this.floating.length = 0;
    this.hearts.begin();
    this.hearts.end();
  }

  /** The hearts and the bait once (the warm-up's kit). */
  warm(): void {
    this.hearts.begin();
    this.hearts.put(V(0, 2, 0), 0.4, 1, 0);
    this.hearts.end();
    this.eng.glint(V(0, 2, 0), 1, 0.2, this.eng.pal.main);
  }
}
