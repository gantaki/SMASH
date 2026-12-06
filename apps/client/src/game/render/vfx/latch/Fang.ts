// Atrax's Fang. A quick strike is one hook: a thin crescent of pale silk swept flat across the cone the way the hand
// goes (the right hook from his right to his left, the left one back), bone-white sparks off its tip. The heavy strike
// (after a landing, every one in a Frenzy) is both hooks torn down and apart: two crescents running out from the middle
// of the cone to its edges, wider and hotter, a flash where they part and more sparks. It is the moment the 18 damage
// and the heal land, so it reads at a glance against the quick one.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import { tex } from "../kit.ts";
import type { Kit } from "../kit.ts";
import { mats } from "../earth.ts";
import { flareAt } from "../light.ts";
import { crescent, dim, setU } from "../grakk/parts.ts";
import { latchPal, silk } from "./parts.ts";

/** The crescent sweeps a little past the wedge the strike hits (a share of its half angle). */
const ARC_OVER = 1.1;
/** The quick and the heavy strike: inner radius (share), seconds, alpha, how far the body trails its edge (radians), sparks. */
const QUICK = { inner: 0.55, dur: 0.24, a: 0.95, trail: 0.45, sparks: 10, speed: 6 };
const HEAVY = { inner: 0.42, dur: 0.34, a: 1.05, trail: 0.5, sparks: 22, speed: 9 };
/** The crescent's dark pass on the pale floor. */
const DARK = 0.4;
/** Where the hook bites, as a share of the reach; the heavy strike's flash (m, s). */
const TIP = 0.8;
const FLASH = { size: 2.2, dur: 0.16 };

export class Fang {
  constructor(private readonly kit: Kit) {}

  /**
   * A strike from (x, z) along (dx, dz), `range` m long, `half` radians wide each side. `hand` is the hook that swings
   * a quick strike (1 the right, −1 the left); `heavy` both at once.
   */
  strike(x: number, z: number, dx: number, dz: number, range: number, half: number, heavy: boolean, hand: 1 | -1, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const face = Math.atan2(dx, dz);
    if (heavy) {
      // Two halves running out from the middle: the left hook toward his left (+angle), the right toward his right.
      this.cut(x, z, range, face + half * 0.5, half * 0.5, false, HEAVY, col, hex);
      this.cut(x, z, range, face - half * 0.5, half * 0.5, true, HEAVY, col, hex);
      flareAt(this.kit, tex().glow, x + dx * range * 0.45, 0.9, z + dz * range * 0.45, FLASH.size, FLASH.dur, dim(hex, 0.6));
    } else {
      // The right hook sweeps from his right (−angle) to his left; the left hook the other way.
      this.cut(x, z, range, face, half, hand === -1, QUICK, col, hex);
    }
    const o = heavy ? HEAVY : QUICK;
    const tx = x + dx * range * TIP;
    const tz = z + dz * range * TIP;
    this.kit.particles.emit(tx, 1.0, tz, { n: o.sparks, spd: o.speed, dx, dz, cone: heavy ? 0.9 : 0.5, up: 0.35, vy: 1.2, col: silk(col), col2: col[1], life: 0.3, size: 0.2, drag: 3.5, grav: 5 });
  }

  /** One crescent centred on `face`, `half` wide each side; `mirror` sweeps it toward −angle instead. */
  private cut(x: number, z: number, range: number, face: number, half: number, mirror: boolean, o: typeof QUICK, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const m = crescent(latchPal(col, hex), range, o.inner, half * ARC_OVER, o.trail, DARK);
    const all = mats(m);
    // Mirrored by a negative scale: both faces drawn, or the flipped winding culls it.
    if (mirror) for (const mat of all) mat.side = THREE.DoubleSide;
    m.position.set(x, 0.06, z);
    m.rotation.y = face;
    m.scale.x *= mirror ? -1 : 1;
    this.kit.fade(m, all, o.dur, (k) => {
      setU(m, "uSweep", 1 - (1 - Math.min(1, k * 1.7)) ** 3);
      setU(m, "uA", o.a * (k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45));
    });
  }
}
