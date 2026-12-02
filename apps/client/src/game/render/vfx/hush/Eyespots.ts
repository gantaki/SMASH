// Hush's Eyespots (code effect `hush_eyespots`). The wind-up: a small pair of eye-spots opens at her hand. Flight: a
// clot of dust bigger than a Mothdust, a soft ribbon of dust light behind it (its noise pinned to the path, near
// transparent, fading in at its head) and a grey haze. The hit: over the foe the wings with their eye-spots flash
// open (ash wings, soot pupils, irises of foxfire; never the teal of the ability's old glow, which read as ally cyan),
// hold, and melt. Fear: a pair of small burning eyes over its head while it backs away.

import * as THREE from "three";
import type { Kit } from "../kit.ts";
import { aimStrip, count, easeOut, easeOut3, glowSprite, motes, strip, wingSprite, type Dust, type Pal, type Pools, type Strip, type Wings } from "./parts.ts";
import { SHOT_Y } from "./Mothdust.ts";

/** The clot's glow (m); the ribbon: width (m), taper, gain (soft), roughness, metres its head fades in over, longest (m). */
const HEAD = { glow: 1.2, core: 0.45 };
const RIBBON = { width: 0.45, taper: 0.7, gain: 0.55, rough: 0.6, headSoft: 0.8, length: 2.4 };
/** Dust left behind it (a second), an ash puff every this many seconds. */
const TRAIL = { motes: 60, puff: 0.04 };
/** The eye-spots opening at her hand on the wind-up: width and height (m), above the hand (m). */
const CAST = { w: 0.9, h: 0.45, up: 0.35 };
/**
 * The wings over a frightened foe: width (m; the height is half of it), how high, seconds to open, to hold, to melt.
 * The small eyes over its head through the fear: width (m), how high, when they come.
 */
const WINGS = { w: 4.2, y: 2.2, open: 0.12, hold: 0.5, melt: 0.35 };
const EYES = { w: 0.8, y: 2.35, after: 0.25 };
/** The lamp on the clot, the hit's flash. */
const LAMP = { fly: 8, hit: 14 };

interface Flight {
  glow: THREE.Sprite;
  core: THREE.Sprite | null;
  ribbon: Strip;
  x: number;
  z: number;
  dist: number;
  puff: number;
  frame: number;
}

interface Fear {
  body: THREE.Sprite;
  glow: THREE.Sprite;
  eyes: THREE.Sprite;
  t: number;
  frame: number;
}

export class Eyespots {
  private readonly flights = new Map<number, Flight>();
  private readonly casts = new Map<number, { s: THREE.Sprite; frame: number }>();
  private readonly fears = new Map<number, Fear>();

  constructor(
    private readonly kit: Kit,
    private readonly pools: Pools,
  ) {}

  /** Winding up with her hand at (hx, hy, hz), `k` filled: the eye-spots open there. Every frame. */
  windUp(unit: number, hx: number, hy: number, hz: number, k: number, p: Pal, w: Wings, frame: number): void {
    let c = this.casts.get(unit);
    if (!c) {
      const s = wingSprite(w.eyes, true);
      this.kit.group.add(s);
      this.casts.set(unit, (c = { s, frame }));
    }
    c.frame = frame;
    const o = easeOut(k * 1.4);
    c.s.position.set(hx, hy + CAST.up, hz);
    c.s.scale.set(Math.max(0.01, CAST.w * o), Math.max(0.01, CAST.h * o), 1);
    c.s.material.opacity = 0.75;
    this.kit.glow(hx, hy, hz, p.hex, 8 * k);
  }

  release(hx: number, hy: number, hz: number, p: Pal): void {
    this.pools.glow.flare(hx, hy, hz, 1.4, 0.16, p.hot);
  }

  /** The clot in flight, every frame; `heads`: the view draws no core for it. */
  fly(id: number, x: number, z: number, dx: number, dz: number, heads: boolean, p: Pal, d: Dust, frame: number, time: number, dt: number): void {
    let f = this.flights.get(id);
    if (!f) {
      const glow = glowSprite(p.main, heads ? 0.7 : 0.45);
      const core = heads ? glowSprite(p.hot, 1) : null;
      glow.scale.setScalar(HEAD.glow * (heads ? 1 : 0.8));
      core?.scale.setScalar(HEAD.core);
      const ribbon = strip(p, false, RIBBON.width, RIBBON.taper, RIBBON.gain, { rough: RIBBON.rough, headSoft: RIBBON.headSoft });
      this.kit.group.add(glow, ribbon);
      if (core) this.kit.group.add(core);
      this.flights.set(id, (f = { glow, core, ribbon, x, z, dist: 0, puff: 0, frame }));
    } else f.dist += Math.hypot(x - f.x, z - f.z);
    f.x = x;
    f.z = z;
    f.frame = frame;
    f.glow.position.set(x, SHOT_Y, z);
    f.core?.position.set(x, SHOT_Y, z);
    aimStrip(f.ribbon, x, SHOT_Y, z, dx, dz, Math.min(f.dist, RIBBON.length), f.dist, time);
    this.kit.glow(x, SHOT_Y, z, p.hex, LAMP.fly);
    if (dt <= 0) return;
    for (let i = count(TRAIL.motes, dt); i > 0; i--) motes(this.kit, p, x, SHOT_Y, z, { spd: 0.4, life: 0.6, size: 0.15, jit: 0.25 });
    f.puff += dt;
    if (f.puff > TRAIL.puff) {
      f.puff = 0;
      this.pools.ash.puff(x, SHOT_Y, z, 0, 0.15, 0, 0.6, 0.35, 0.9, 0.18, d.dust);
    }
  }

  /** It hit a foe at (x, z). */
  hit(x: number, z: number, p: Pal, d: Dust): void {
    this.kit.flash(x, 1.5, z, p.hex, LAMP.hit, 0.4);
    this.pools.glow.flare(x, 1.3, z + 0.3, 2, 0.16, p.hot);
    motes(this.kit, p, x, 1.4, z + 0.2, { n: 18, spd: 3.5, up: 0.5, life: 0.5, size: 0.16, drag: 3 });
    this.pools.ash.puff(x, 1.4, z + 0.3, 0, 0.4, 0.3, 0.7, 0.6, 1.5, 0.25, d.dust);
  }

  /** A unit in fear of her, at (x, z), `left` seconds of it left: the wings over it, then the small eyes. Every frame. */
  feared(unit: number, x: number, z: number, left: number, w: Wings, frame: number, dt: number): void {
    let f = this.fears.get(unit);
    if (!f) {
      const body = wingSprite(w.body, false);
      const glow = wingSprite(w.eyes, true);
      const eyes = wingSprite(w.eyes, true);
      this.kit.group.add(body, glow, eyes);
      this.fears.set(unit, (f = { body, glow, eyes, t: 0, frame }));
    }
    f.frame = frame;
    f.t += dt;
    const s = f.t;
    const open = easeOut3(s / WINGS.open);
    const fade = s < WINGS.hold ? 1 : Math.max(0, 1 - (s - WINGS.hold) / WINGS.melt);
    const W = WINGS.w * (0.5 + 0.5 * open) * (1 + 0.04 * Math.min(1, s / WINGS.hold));
    const H = W * 0.5 * (0.6 + 0.4 * open);
    for (const sp of [f.body, f.glow]) {
      sp.visible = fade > 0;
      sp.position.set(x, WINGS.y, z + 0.2);
      sp.scale.set(W, H, 1);
    }
    f.body.material.opacity = 0.9 * fade;
    f.glow.material.opacity = (s < 0.2 ? 1 : 0.85) * fade;
    f.eyes.visible = s > EYES.after;
    f.eyes.position.set(x, EYES.y, z);
    f.eyes.scale.set(EYES.w, EYES.w * 0.5, 1);
    f.eyes.material.opacity = 0.75 * Math.min(1, (s - EYES.after) / 0.15) * Math.min(1, left / 0.2);
  }

  /** The flights, wind-ups and fears not drawn this frame are over. */
  endFrame(frame: number): void {
    for (const [id, f] of this.flights) {
      if (f.frame === frame) continue;
      this.kit.group.remove(f.glow, f.ribbon);
      if (f.core) this.kit.group.remove(f.core);
      f.glow.material.dispose();
      f.core?.material.dispose();
      f.ribbon.material.dispose();
      this.flights.delete(id);
    }
    for (const [id, c] of this.casts) {
      if (c.frame === frame) continue;
      this.kit.group.remove(c.s);
      c.s.material.dispose();
      this.casts.delete(id);
    }
    for (const [id, f] of this.fears) {
      if (f.frame === frame) continue;
      this.kit.group.remove(f.body, f.glow, f.eyes);
      for (const s of [f.body, f.glow, f.eyes]) s.material.dispose();
      this.fears.delete(id);
    }
  }

  clear(): void {
    this.endFrame(Number.NaN);
  }

  warm(p: Pal, d: Dust, w: Wings): void {
    this.windUp(-1, 0, 1, 0, 0.5, p, w, 0);
    this.fly(-1, 0, 0, 0, 1, true, p, d, 0, 0, 0);
    this.fly(-2, 1, 0, 0, 1, false, p, d, 0, 0, 0);
    this.hit(0, 0, p, d);
    this.feared(-1, 0, 0, 1, w, 0, 0.1);
    this.release(0, 1, 0, p);
  }
}
