// Broth Steam and its EX, Pepper Ambush: a cloud of cream-pink steam bursts from under him (soft smoke, not particles)
// with a warm ring on the floor. The cloud stays where he vanished: the enemy sees where the veil began. While veiled he
// leaves a thin wake of steam, drawn only where the viewer sees him (his own side, an enemy close by). Coming out, the
// steam blows off in a ring. Pepper Ambush: flakes of pepper turn in the cloud and in his wake.

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { STEAM, per, rgbOf, steam, wave, type Pal } from "./parts.ts";

/** The cloud where the veil began: puffs, how far out they start (m), how big they grow (m), how long they last (s). */
const CLOUD = { n: 14, r: 1.3, s1: [2.4, 3.2] as const, life: [1.8, 2.4] as const, op: 0.5 };
/** The wake while veiled: puffs a frame at 60 fps, their opacity. */
const WAKE = { rate: 0.55, op: 0.22 };
/** Pepper Ambush tints the steam a little pinker. */
const PEPPER_STEAM = 0.12;

export class BrothSteam {
  constructor(private readonly kit: Kit) {}

  /** The veil begins at (x, z); `ex`: Pepper Ambush. Always seen: it shows where he vanished. */
  start(x: number, z: number, ex: boolean, p: Pal): void {
    const kit = this.kit;
    const tint = this.tint(ex, p);
    for (let i = 0; i < CLOUD.n; i++) {
      const a = rand(0, TAU);
      const r = rand(0.2, CLOUD.r);
      steam(kit, x + Math.cos(a) * r, rand(0.3, 1.2), z + Math.sin(a) * r, 1.0, rand(...CLOUD.s1), {
        life: rand(...CLOUD.life),
        op: CLOUD.op,
        v: new THREE.Vector3(Math.cos(a) * 1.4, rand(0.7, 1.3), Math.sin(a) * 1.4),
        delay: rand(0, 0.12),
        tint,
        lift: 0.2,
      });
    }
    wave(kit, x, z, 0.3, 2.2, 0.5, p, 0.22, 0.4);
    kit.flash(x, 1, z, p.mid, 18, 0.4);
    kit.particles.emit(x, 0.6, z, { n: 14, spd: 2.5, vy: 1.4, col: rgbOf(p.core), col2: rgbOf(p.yel), life: 0.6, size: 0.22, drag: 2, jit: 0.8 });
    if (ex) kit.particles.emit(x, 1.0, z, { n: 40, spd: 3, up: 0.6, vy: 1.5, col: rgbOf(p.yel), col2: rgbOf(p.edge), life: 1.2, size: 0.14, drag: 2.5, grav: 1.5, jit: 1.2 });
  }

  /** Veiled at (x, z), where the viewer sees him. Every frame. */
  wake(x: number, z: number, ex: boolean, p: Pal, dt: number): void {
    const tint = this.tint(ex, p);
    for (let i = per(dt, WAKE.rate); i-- > 0; )
      steam(this.kit, x + rand(-0.3, 0.3), rand(0.4, 1.4), z + rand(-0.3, 0.3), 0.45, 1.3, { life: 0.9, op: WAKE.op, v: new THREE.Vector3(rand(-0.2, 0.2), 0.6, rand(-0.2, 0.2)), tint });
    for (let i = ex ? per(dt, 0.4) : 0; i-- > 0; ) this.kit.particles.emit(x, rand(0.6, 1.5), z, { spd: 0.4, vy: 0.3, col: rgbOf(p.yel), col2: rgbOf(p.edge), life: 0.6, size: 0.13, grav: 1 });
  }

  /** He comes out at (x, z): the steam blows off in a ring. */
  out(x: number, z: number): void {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      steam(this.kit, x + Math.cos(a) * 0.4, 1.0, z + Math.sin(a) * 0.4, 0.6, 1.8, { life: 0.8, op: 0.4, v: new THREE.Vector3(Math.cos(a) * 2.6, 0.5, Math.sin(a) * 2.6), lift: 0.2 });
    }
  }

  private tint(ex: boolean, p: Pal): THREE.Color {
    return new THREE.Color(STEAM).lerp(p.yel, ex ? PEPPER_STEAM : 0);
  }
}
