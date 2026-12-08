// Atrax's Silk Spray and Frenzy.
// - Silk Spray: a gust of pale silk thrown flat over the cone, its front running out to the end in a breath, strands of
//   silk carried with it and settling; while he winds it up, a few threads gather at his hands.
// - Frenzy: the hunt begins. A ring of his gold torn out from him on the floor, a short ring of bark-brown dust, silk
//   shaken off him; the darkened screen and the enemies he smells are the view's (the status), not this.

import * as THREE from "three";
import { TAU, rand, type RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { dustRing, earthRing, mats } from "../earth.ts";
import { gust, setU } from "../grakk/parts.ts";
import { latchPal, silk } from "./parts.ts";

/** The spray: seconds its front takes to the end and it lasts, how far its body trails (a share), alpha, dark pass. */
const SPRAY = { run: 0.22, dur: 0.55, len: 0.35, a: 1.0, dark: 0.45 };
/** Strands of silk carried along the cone: how many, their speed (m/s) at the far end. */
const STRANDS = { n: 30, speed: 16 };
/** The wind-up: threads drawn in at his hands, every frame (per second). */
const GATHER = { rate: 26, r: 0.9, y: 1.2 };
/** Frenzy: the ring (m, s), its width and alpha; the dust; silk shaken off him. */
const FRENZY = { r: 3.2, dur: 0.45, wid: 0.3, a: 0.85, dust: 14, sparks: 34 };

export class Spray {
  private gathered = 0;

  constructor(private readonly kit: Kit) {}

  /** Winding up a spray at (x, z) aimed (dx, dz), `k` of the wind-up done. Every frame of it. */
  windUp(x: number, z: number, dx: number, dz: number, k: number, col: [RGB, RGB], dt: number): void {
    this.gathered += GATHER.rate * dt * (0.4 + k);
    const hx = x + dx * 0.45;
    const hz = z + dz * 0.45;
    while (this.gathered >= 1) {
      this.gathered -= 1;
      const a = rand(0, TAU);
      const r = GATHER.r * rand(0.6, 1);
      const sx = hx + Math.sin(a) * r;
      const sz = hz + Math.cos(a) * r;
      // Drawn in toward the hands.
      this.kit.particles.emit(sx, GATHER.y + rand(-0.2, 0.2), sz, { spd: r / 0.2, dx: (hx - sx) / r, dz: (hz - sz) / r, cone: 0, col: silk(col), col2: col[0], life: 0.2, size: 0.14, size1: 0.05 });
    }
  }

  /** The spray from (x, z) along (dx, dz), `range` m long, `half` radians wide each side. */
  fire(x: number, z: number, dx: number, dz: number, range: number, half: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const m = gust(latchPal(col, hex), range, half, SPRAY.len, SPRAY.dark);
    m.position.set(x, 0.06, z);
    m.rotation.y = Math.atan2(dx, dz);
    const all = mats(m);
    kit.fade(m, all, SPRAY.dur, (k) => {
      const t = k * SPRAY.dur;
      setU(m, "uK", 1 - (1 - Math.min(1, t / SPRAY.run)) ** 2);
      setU(m, "uA", SPRAY.a * (k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5));
    });
    // Silk carried along the cone, spread over its width, slowing as it settles.
    kit.particles.emit(x + dx * 0.6, 1.1, z + dz * 0.6, { n: STRANDS.n, spd: STRANDS.speed, dx, dz, cone: half, vy: -0.6, col: silk(col), col2: col[0], life: 0.42, size: 0.22, size1: 0.1, drag: 3.2 });
    kit.particles.emit(x + dx * 0.6, 1.0, z + dz * 0.6, { n: 10, spd: 7, dx, dz, cone: half * 0.8, col: col[0], col2: col[1], life: 0.5, size: 0.3, drag: 2.5 });
  }

  /** Frenzy taken at (x, z). */
  frenzy(x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    earthRing(kit, x, z, 0.5, FRENZY.r, FRENZY.dur, latchPal(col, hex), FRENZY.wid, FRENZY.a, 0.5);
    dustRing(kit, x, z, 0.8, FRENZY.dust, { speed: 4, life: 0.6, size: [0.6, 1.2], opacity: 0.3 });
    kit.particles.emit(x, 1.3, z, { n: FRENZY.sparks, spd: 6, up: 0.6, vy: 1, col: silk(col), col2: col[1], life: 0.45, size: 0.24, drag: 3, grav: 4 });
  }
}
