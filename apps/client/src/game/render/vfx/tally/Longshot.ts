// Longshot (hybrid: the Spine rifle glint through the wind-up, the flash, the loop on the bullet and the hits stay).
// The shot's heavy halo runs the real path; behind it a thin cooling line of patina stays from the muzzle to the head,
// and a band of powder smoke hangs along the whole path a second more, spreading and rising. Every pierce thins the
// halo by the damage the shot has lost (28, 21, 14).

import type { Projectile, SimEvent } from "@smash/sim";
import type { Kit } from "../kit.ts";
import { muzzle, puff, type Tones } from "./parts.ts";
import type { Shots } from "./shots.ts";

/** The rifle's muzzle, metres along the aim (its Spine flash's offset). */
const MUZZLE = 1.1;
/** The halo's width and gain at full strength; the cooling line's gain. */
const HALO = { width: 0.41, gain: 1.44, burn: 0.45 };
/** Its smoke band: opacity, widths, rise, seconds. */
const SMOKE = { op: 0.42, w0: 0.24, w1: 1.3, rise: 0.6, life: 1.4 };

export class Longshot {
  constructor(
    private readonly kit: Kit,
    private readonly shots: Shots,
  ) {}

  fire(e: Extract<SimEvent, { t: "abilityFire" }>, t: Tones): void {
    const d = Math.hypot(e.aimX - e.x, e.aimZ - e.z) || 1;
    const dx = (e.aimX - e.x) / d;
    const dz = (e.aimZ - e.z) / d;
    const m = muzzle(e.x, e.z, dx, dz, MUZZLE);
    for (let i = 0; i < 3; i++) puff(this.kit, t, m.x, m.y, m.z, dx, dz, 0.35, 1.6, 0.4, 1.8);
  }

  fly(p: Projectile, x: number, z: number, dx: number, dz: number, t: Tones, distance?: number): void {
    // What it still carries: each thing it went through took `damageLoss` off it.
    const k = p.pierce && p.onHit.damage > 0 ? Math.max(0.25, (p.onHit.damage - p.pierced * p.pierce.damageLoss) / p.onHit.damage) : 1;
    this.shots.fly(p, x, z, dx, dz, t, { pal: "patina", width: HALO.width, gain: HALO.gain, len: p.visual.length ?? 3.6, smoke: SMOKE.op, w0: SMOKE.w0, w1: SMOKE.w1, rise: SMOKE.rise, life: SMOKE.life, burn: HALO.burn }, k, distance);
  }
}
