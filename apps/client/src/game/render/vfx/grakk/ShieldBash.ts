// Grakk's Shield Bash (drawn in code alone). The wind-up: his shield hand fills with pale gold. The blow: not a crescent
// but a wall of air shoved out over the whole cone, two gusts of streaks rushing out across the floor, steel sparks in a
// fan, a flare at the shield. The one it hits: sparks off the blow. Driven into a wall: a flash, a star of cracks of
// his light on the wall where the body met it, grit and dust (the stun's stars are the model's).

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { tex } from "../kit.ts";
import { chipMaterial, chips, dustRing, mats } from "../earth.ts";
import { flareAt } from "../light.ts";
import { hand } from "./Cleave.ts";
import { dim, grakkPal, gust, setU, steel, wallCrack } from "./parts.ts";

/** The two gusts: radius and half angle as shares of the cone's, seconds, how far the body trails its front, alpha. */
const GUSTS = [
  { r: 1.1, arc: 1.03, dur: 0.3, len: 0.3, a: 1.3 },
  { r: 0.77, arc: 0.86, dur: 0.22, len: 0.5, a: 0.85 },
] as const;
const DARK = 0.4;
/** Fans of sparks thrown from the shield, radians off the blow; sparks in each. */
const FANS = [-0.5, 0, 0.5];
const FAN_SPARKS = 8;
/** The wind-up's glow at the shield hand at its fullest. */
const HAND_GLOW = 16;
/** Seconds a knocked unit may take to reach a wall and still be this blow's slam. */
const SLAM_WINDOW = 0.6;
/** The cracks on the wall: their size (m), how bright at first, seconds. */
const CRACK = { size: 2.2, a: 1.4, flash: 0.1, dur: 1 };

export class ShieldBash {
  /** Units this blow knocked, with the way it threw them and when. */
  private readonly knocked = new Map<number, { dx: number; dz: number; t: number }>();

  constructor(private readonly kit: Kit) {}

  /** The wind-up, `k` (0 to 1) filled, of a champion drawn at (x, z) aiming along (dx, dz). Every frame of it. */
  windUp(x: number, z: number, dx: number, dz: number, k: number, tone: THREE.ColorRepresentation, col: [RGB, RGB], dt: number): void {
    const h = hand(x, z, Math.atan2(dx, dz), -1, 1.1);
    this.kit.glow(h.x, h.y, h.z, tone, HAND_GLOW * k);
    if (dt > 0 && Math.random() < dt * 50) this.kit.particles.emit(h.x, h.y, h.z, { spd: 0.6, col: steel(col), col2: col[0], life: 0.2, size: 0.25 * (0.5 + k), jit: 0.3 });
  }

  /** The blow from (x, z) along (dx, dz): a cone `range` m long, `half` radians each side. */
  blow(x: number, z: number, dx: number, dz: number, range: number, half: number, tone: THREE.ColorRepresentation, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const pal = grakkPal(col, hex);
    const yaw = Math.atan2(dx, dz);
    for (const g of GUSTS) {
      const m = gust(pal, range * g.r, half * g.arc, g.len, DARK);
      m.position.set(x, 0.07, z);
      m.rotation.y = yaw;
      kit.fade(m, mats(m), g.dur, (k) => {
        setU(m, "uK", (1 - (1 - k) ** 2) * 1.02);
        setU(m, "uA", g.a * (1 - k * k));
      });
    }
    const h = hand(x, z, yaw, -1, 1.1);
    flareAt(kit, tex().glow, h.x + dx * 0.4, h.y, h.z + dz * 0.4, 2.4, 0.14, dim(tone));
    kit.flash(h.x + dx, 1.2, h.z + dz, tone, 20, 0.25);
    for (const s of FANS) {
      const a = yaw + s;
      kit.particles.emit(h.x + dx * 0.5, 1.1, h.z + dz * 0.5, { n: FAN_SPARKS, spd: 9, dx: Math.sin(a), dz: Math.cos(a), cone: 0.4, up: 0.4, vy: 1.5, col: steel(col), col2: col[1], life: 0.35, size: 0.22, drag: 3, grav: 6 });
    }
  }

  /** The blow struck `target` (drawn at x, z), thrown along (dx, dz) at view time `time`. */
  struck(target: number, x: number, z: number, dx: number, dz: number, time: number, col: [RGB, RGB]): void {
    this.knocked.set(target, { dx, dz, t: time });
    this.kit.particles.emit(x, 1.1, z, { n: 14, spd: 5, dx, dz, cone: 0.7, up: 0.4, col: steel(col), col2: col[1], life: 0.3, size: 0.22, drag: 3 });
  }

  /** Whether `unit`'s slam at view time `time` comes from this blow. */
  owns(unit: number, time: number): boolean {
    const k = this.knocked.get(unit);
    return !!k && time - k.t <= SLAM_WINDOW;
  }

  /** `unit`, `r` m round, slammed into a wall at (x, z). */
  slam(unit: number, x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const k = this.knocked.get(unit);
    this.knocked.delete(unit);
    const dx = k?.dx ?? 0;
    const dz = k?.dz ?? 1;
    kit.flash(x, 1.2, z, hex, 35, 0.4);
    flareAt(kit, tex().glow, x + dx * r, 1.1, z + dz * r, 3.2, 0.2, dim(hex));
    // The wall stands past the body along the throw: the cracks face back at it.
    const m = wallCrack(grakkPal(col, hex), CRACK.size);
    m.position.set(x + dx * (r + 0.06), 1.0, z + dz * (r + 0.06));
    m.rotation.y = Math.atan2(-dx, -dz);
    kit.fade(m, mats(m), CRACK.dur, (q) => {
      const t = q * CRACK.dur;
      setU(m, "uA", t < CRACK.flash ? CRACK.a : Math.max(0, CRACK.a * (1 - (t - CRACK.flash) / (CRACK.dur - CRACK.flash))));
    });
    chips(kit, x + dx * r, 1.0, z + dz * r, 6, chipMaterial(), { r: 0.3, dir: new THREE.Vector3(-dx, 0, -dz), cone: 1, speed: [2, 4], up: [3, 6], size: [0.08, 0.16] });
    dustRing(kit, x, z, 0.5, 6, { speed: 2, life: 0.7, size: [0.5, 1.2], opacity: 0.3 });
  }

  /** Forgets throws too old to end in a slam. */
  frame(time: number): void {
    for (const [id, k] of this.knocked) if (time - k.t > SLAM_WINDOW) this.knocked.delete(id);
  }

  clear(): void {
    this.knocked.clear();
  }
}
