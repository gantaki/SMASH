// Grakk's Cleave (a hybrid: the Spine slash and hit stay). Every chop leaves a crescent of gold on the floor along the
// blow and sparks thrown along it; the empowered chop (after Counter) a hotter, longer crescent, a short crack where the
// blade bit, more sparks and a flash. While Cleave is empowered, gold drips from his weapon hand as sparks and the hand
// glows: the state shows on him, not only in the damage numbers.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { mats, split } from "../earth.ts";
import { crescent, grakkPal, setU, steel } from "./parts.ts";

/** The crescent sweeps a little past the wedge the chop hits (a share of its half angle). */
const ARC_OVER = 1.25;
/** The plain and the empowered chop: inner radius (share), seconds, alpha, sparks. */
const PLAIN = { inner: 0.5, dur: 0.24, a: 0.75, sparks: 10, speed: 7 };
const STRONG = { inner: 0.35, dur: 0.38, a: 1.1, sparks: 26, speed: 10 };
/** How far the crescent's body trails behind its edge (radians), and its dark pass. */
const TRAIL = 0.45;
const DARK = 0.45;
/** Where the blade bites, as a share of the reach, and the empowered crack's radius (m) and life (s). */
const TIP = 0.82;
const CRACK = { r: 1.0, dur: 0.9 };
/** Drops of gold a second while empowered; the hand's glow. */
const DRIP_RATE = 30;
const HAND_GLOW = 12;

export class Cleave {
  constructor(private readonly kit: Kit) {}

  /** A chop from (x, z) along (dx, dz), `range` m long, `half` radians wide each side. */
  chop(x: number, z: number, dx: number, dz: number, range: number, half: number, empowered: boolean, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const o = empowered ? STRONG : PLAIN;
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
    if (empowered) {
      split(kit, tx, tz, CRACK.r, pal, { dur: CRACK.dur, open: 0.06, cool: 0.4, darkPass: 0.55 });
      kit.flash(tx, 1.2, tz, hex, 20, 0.25);
    }
  }

  /** Cleave is empowered on a champion drawn at (x, z), facing `face`: gold drips from the weapon hand. Every frame. */
  empowered(x: number, z: number, face: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number): void {
    const h = hand(x, z, face, 1);
    if (dt > 0 && Math.random() < dt * DRIP_RATE) this.kit.particles.emit(h.x, h.y + 0.3, h.z, { spd: 0.3, vy: -0.6, col: steel(col), col2: col[0], life: 0.35, size: 0.2, grav: 3, jit: 0.15 });
    this.kit.glow(h.x, h.y, h.z, hex, HAND_GLOW);
  }
}

/** A champion's hand (side 1 the weapon hand, −1 the shield hand) when drawn at (x, z) facing `face`, at `y`. */
export function hand(x: number, z: number, face: number, side: 1 | -1, y = 1.15): THREE.Vector3 {
  const fx = Math.sin(face);
  const fz = Math.cos(face);
  return new THREE.Vector3(x + fx * 0.5 - fz * 0.35 * side, y, z + fz * 0.5 + fx * 0.35 * side);
}
