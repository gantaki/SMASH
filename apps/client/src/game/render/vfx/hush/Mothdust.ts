// Hush's Mothdust and its EX, Swarm (code effect `hush_mothdust`). Wind-up: dust drawn into her hand, the lantern warms.
// Flight: a small head of foxfire, a short clean tracer, scale dust left hanging in the air to settle, a light ash haze.
// Through her ally: scales settle on them, a soft ring at their feet (their regen is drawn in her palette by the
// module). A hit: a soft flare, dust thrown on along the shot, a grey puff; the fading slow: olive dust running off.
// The Swarm is five of them, a little smaller.

import * as THREE from "three";
import { rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { aimStrip, count, gather, glowSprite, motes, strip, wave, type Dust, type Pal, type Pools, type Strip } from "./parts.ts";

/** Height of a shot in flight (m): where the view draws every projectile. */
export const SHOT_Y = 1.15;
/** One dust's look: the head's glow (m), the tracer's width and longest (m), its hot line. Swarm: these times SWARM. */
const HEAD = { glow: 0.95, core: 0.36, width: 0.28, length: 1.8, hot: 1.2 };
const SWARM = 0.8;
/** Scale dust left behind a flying dust (a second), an ash puff every this many seconds (the Swarm's five: twice that). */
const TRAIL = { motes: 70, puff: 0.045 };
/** The lamp on a flying dust, a hit's flash. */
const LAMP = { fly: 6, hit: 12 };

interface Flight {
  glow: THREE.Sprite;
  core: THREE.Sprite | null;
  beam: Strip;
  x: number;
  z: number;
  dx: number;
  dz: number;
  dist: number;
  puff: number;
  frame: number;
  s: number;
}

export class Mothdust {
  private readonly flights = new Map<number, Flight>();

  constructor(
    private readonly kit: Kit,
    private readonly pools: Pools,
  ) {}

  /** Winding up at (x, z) aiming (dx, dz), `k` of the wind-up filled: dust drawn into the hand. */
  windUp(hx: number, hy: number, hz: number, k: number, p: Pal, dt: number): void {
    this.kit.glow(hx, hy, hz, p.hex, 2 + 4 * k);
    for (let i = count(60, dt); i > 0; i--) gather(this.kit, p, hx, hy, hz, 0.5, 0.9, 0.25);
  }

  /** The release from the hand. */
  release(hx: number, hy: number, hz: number, swarm: boolean, p: Pal): void {
    this.pools.glow.flare(hx, hy, hz, swarm ? 1.6 : 1.1, 0.14, p.hot);
  }

  /** A dust in flight, every frame: `heads` when the view draws no core for it (the module draws its head). */
  fly(id: number, x: number, z: number, dx: number, dz: number, swarm: boolean, heads: boolean, p: Pal, d: Dust, frame: number, time: number, dt: number): void {
    let f = this.flights.get(id);
    const s = swarm ? SWARM : 1;
    if (!f) {
      const glow = glowSprite(p.main, heads ? 0.75 : 0.45);
      const core = heads ? glowSprite(p.hot, 1) : null;
      const beam = strip(p, true, HEAD.width * s, 0.5, 1, { hot: HEAD.hot });
      glow.scale.setScalar(HEAD.glow * s * (heads ? 1 : 0.8));
      core?.scale.setScalar(HEAD.core * s);
      this.kit.group.add(glow, beam);
      if (core) this.kit.group.add(core);
      this.flights.set(id, (f = { glow, core, beam, x, z, dx, dz, dist: 0, puff: 0, frame, s }));
    } else f.dist += Math.hypot(x - f.x, z - f.z);
    f.x = x;
    f.z = z;
    f.dx = dx;
    f.dz = dz;
    f.frame = frame;
    f.glow.position.set(x, SHOT_Y, z);
    f.core?.position.set(x, SHOT_Y, z);
    aimStrip(f.beam, x, SHOT_Y, z, dx, dz, Math.min(f.dist, HEAD.length * s), f.dist, time);
    this.kit.glow(x, SHOT_Y, z, p.hex, LAMP.fly * s);
    if (dt <= 0) return;
    for (let i = count(TRAIL.motes * s, dt); i > 0; i--) motes(this.kit, p, x, SHOT_Y, z, { spd: 0.35, vy: rand(-0.15, 0.2), life: 0.9, size: 0.19 * s, jit: 0.2 });
    f.puff += dt;
    if (f.puff > TRAIL.puff / s / s) {
      f.puff = 0;
      this.pools.ash.puff(x, SHOT_Y - 0.05, z, rand(-0.2, 0.2), 0.12, rand(-0.2, 0.2), 0.6, 0.3 * s, 0.85 * s, 0.3, d.dust);
    }
  }


  /** The flights not drawn this frame have landed: their head and tracer go. */
  endFrame(frame: number): void {
    for (const [id, f] of this.flights) {
      if (f.frame === frame) continue;
      this.drop(f);
      this.flights.delete(id);
    }
  }

  private drop(f: Flight): void {
    this.kit.group.remove(f.glow, f.beam);
    if (f.core) this.kit.group.remove(f.core);
    f.glow.material.dispose();
    f.core?.material.dispose();
    f.beam.material.dispose();
  }

  /** Where flight `id` was last drawn, and how it was heading: a hit is thrown on along it. */
  last(id: number): { x: number; z: number; dx: number; dz: number } | undefined {
    return this.flights.get(id);
  }

  /** A dust lands on a body at (x, z), flying along (dx, dz): a soft flare, dust thrown on, a small ash puff. */
  hit(x: number, z: number, dx: number, dz: number, swarm: boolean, p: Pal, d: Dust): void {
    const s = swarm ? SWARM : 1;
    this.pools.glow.flare(x, SHOT_Y, z, 1.5 * s, 0.16, p.hot);
    this.kit.particles.emit(x, SHOT_Y, z, { n: Math.round(10 * s), spd: 3, dx, dz, cone: 0.9, col: p.pale, col2: p.olive, life: 0.4, size: 0.18, drag: 3 });
    this.pools.ash.puff(x, SHOT_Y, z, dx * 0.6, 0.3, dz * 0.6, 0.5, 0.35 * s, 0.9 * s, 0.25, d.dust);
    this.kit.flash(x, SHOT_Y, z, p.hex, LAMP.hit * s, 0.16);
  }

  /** A dust that met nothing (its range ran out) or a wall: it scatters and settles. */
  fizzle(x: number, z: number, p: Pal): void {
    motes(this.kit, p, x, SHOT_Y, z, { n: 6, spd: 0.6, vy: -0.2, life: 0.6, size: 0.14 });
  }

  /** It passed through her ally standing at (x, z): scales settle on them, a soft ring at their feet. */
  through(x: number, z: number, p: Pal): void {
    wave(this.kit, p, x, z, 0.35, 0.95, 0.4, 0.14, 0.45);
    motes(this.kit, p, x, 1.7, z, { n: 14, spd: 0.8, vy: -0.5, col2: p.fox, life: 0.7, size: 0.15, jit: 0.6, drag: 1 });
    this.pools.glow.flare(x, 1.2, z, 1.3, 0.2, p.hot);
  }

  /** A foe at (x, z) under her fading slow, `k` of it left: olive dust running off it. */
  slowed(x: number, z: number, k: number, p: Pal, dt: number): void {
    for (let i = count(6 + 30 * k, dt); i > 0; i--) motes(this.kit, p, x + rand(-0.35, 0.35), rand(0.8, 1.5), z + rand(-0.35, 0.35), { spd: 0.1, vy: -0.6, grav: 1.5, col: p.fox, col2: p.olive, life: 0.6, size: 0.13 });
  }

  clear(): void {
    for (const f of this.flights.values()) this.drop(f);
    this.flights.clear();
  }

  /** Builds each part once (vfx/warm.ts): a flight with its head and one without, a hit, a pass through a friend. */
  warm(p: Pal, d: Dust): void {
    this.fly(-1, 0, 0, 0, 1, false, true, p, d, 0, 0, 0);
    this.fly(-2, 1, 0, 0, 1, true, false, p, d, 0, 0, 0);
    this.fly(-1, 0, 1, 0, 1, false, true, p, d, 0, 0, 0);
    this.hit(0, 0, 0, 1, false, p, d);
    this.through(0, 0, p);
    this.release(0, 1, 0, false, p);
  }
}
