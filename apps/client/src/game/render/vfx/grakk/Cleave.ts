// Grakk's Cleave (a hybrid: the Spine slash and hit stay). Every chop leaves a crescent of gold on the floor along the
// blow and sparks thrown along it.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { mats } from "../earth.ts";
import { crescent, grakkPal, setU, steel } from "./parts.ts";

/** The crescent sweeps a little past the wedge the chop hits (a share of its half angle). */
const ARC_OVER = 1.25;
/** The chop: inner radius (share), seconds, alpha, sparks. */
const CHOP = { inner: 0.5, dur: 0.24, a: 0.75, sparks: 10, speed: 7 };
/** How far the crescent's body trails behind its edge (radians), and its dark pass. */
const TRAIL = 0.45;
const DARK = 0.45;
/** Where the blade bites, as a share of the reach. */
const TIP = 0.82;

export class Cleave {
  constructor(private readonly kit: Kit) {}

  /** A chop from (x, z) along (dx, dz), `range` m long, `half` radians wide each side. */
  chop(x: number, z: number, dx: number, dz: number, range: number, half: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const o = CHOP;
    const pal = grakkPal(col, hex);
    const m = crescent(pal, range, o.inner, half * ARC_OVER, TRAIL, DARK);
    m.position.set(x, 0.06, z);
    m.rotation.y = Math.atan2(dx, dz);
    kit.fade(m, mats(m), o.dur, (k) => {
      setU(m, "uSweep", 1 - (1 - Math.min(1, k * 1.6)) ** 3);
      setU(m, "uA", o.a * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4));
    });
    const tx = x + dx * range * TIP;
    const tz = z + dz * range * TIP;
    kit.particles.emit(tx, 1.1, tz, { n: o.sparks, spd: o.speed, dx, dz, cone: 0.6, up: 0.4, vy: 1.5, col: steel(col), col2: col[1], life: 0.35, size: 0.22, drag: 3, grav: 6 });
  }
}

/** A champion's hand (side 1 the weapon hand, −1 the shield hand) when drawn at (x, z) facing `face`, at `y`. */
export function hand(x: number, z: number, face: number, side: 1 | -1, y = 1.15): THREE.Vector3 {
  const fx = Math.sin(face);
  const fz = Math.cos(face);
  return new THREE.Vector3(x + fx * 0.5 - fz * 0.35 * side, y, z + fz * 0.5 + fx * 0.35 * side);
}
