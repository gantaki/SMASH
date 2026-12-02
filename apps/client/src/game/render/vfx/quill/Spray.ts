// Quill Spray (LMB): through the wind-up three short quills are fanned in the paw, a glint of venom gathers there and
// drips; on the release a flare in the paw and a fan of short streaks rushing out along the floor, as wide as the fan
// of quills. The quills and their tracers are the view's and Flight.ts's.

import * as THREE from "three";
import type { ProjectileAbility } from "@smash/content";
import { flare, flash, glow, gust, paw, type Q } from "./parts.ts";

const DEG = Math.PI / 180;
/** The quills fanned in the paw through the wind-up: how many, how far apart (radians), their length and thickness. */
const HELD = { n: 3, spread: 0.22, len: 0.6, r: 0.05 };
/** The paw's glow at the end of the wind-up (lamp intensity), the chance a frame of a venom drip. */
const GATHER = { glow: 7, drip: 0.5 };
/** The streaks on the floor: how far they run (m), a margin past the outer quills (degrees), how long, their tail, strength. */
const FAN = { r: 2.4, margin: 5, dur: 0.22, len: 0.3, a: 0.5 };

const _c = new THREE.Vector3();
const _d = new THREE.Vector3();

export class Spray {
  constructor(private readonly q: Q) {}

  /** The wind-up, `k` filled, drawn at (x, z) aiming (dx, dz). */
  cast(x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    const { kit, pal, qs } = this.q;
    const hand = paw(x, z, dx, dz);
    const f = Math.atan2(dx, dz);
    for (let i = 0; i < HELD.n; i++) {
      const a = f + (i - (HELD.n - 1) / 2) * HELD.spread;
      _d.set(Math.sin(a) * 0.8, 0.35 - 0.25 * k, Math.cos(a) * 0.8).normalize();
      qs.quill(_c.copy(hand).addScaledVector(_d, 0.1 - 0.12 * k), _d, HELD.len, HELD.r);
    }
    glow(kit, pal, hand.x, hand.y, hand.z, GATHER.glow * k);
    if (dt > 0 && Math.random() < GATHER.drip) kit.particles.emit(hand.x, hand.y, hand.z, { spd: 0.3, vy: -0.8, col: pal.hot, col2: pal.main, life: 0.3, size: 0.16 + 0.12 * k, grav: 4, jit: 0.2 });
  }

  /** The release, from (x, z) toward (dx, dz). */
  fire(a: ProjectileAbility, x: number, z: number, dx: number, dz: number): void {
    const { kit, pal } = this.q;
    const hand = paw(x, z, dx, dz);
    flare(kit, pal, hand.x, hand.y, hand.z, 1.0, 0.1);
    flash(kit, pal, hand.x, hand.y, hand.z, 30, 0.18);
    const half = a.fan ? ((a.fan.count - 1) / 2) * a.fan.spreadDeg : 0;
    gust(kit, pal, x, z, Math.atan2(dx, dz), { r: FAN.r, arc: (half + FAN.margin) * DEG, dur: FAN.dur, len: FAN.len, a: FAN.a });
  }
}
