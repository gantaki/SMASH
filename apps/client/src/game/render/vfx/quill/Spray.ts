// Quill Spray (LMB), from both paws: through the wind-up the paws are drawn in to the chest with two short quills
// fanned in each, a glint of venom gathering and dripping, then shoved out ahead; on the release a flare in each open
// paw and a fan of short streaks rushing out along the floor, as wide as the fan of quills. The quills and their
// tracers are the view's and Flight.ts's.

import * as THREE from "three";
import type { ProjectileAbility } from "@smash/content";
import { flare, gust, paw, type PawAt, type Q } from "./parts.ts";

const DEG = Math.PI / 180;
/**
 * Where his paws are in the spray clip (key_clips.py), measured on the model in the game: drawn in to the chest
 * (`gather`, reached by `from` of the wind-up) and shoved out ahead at the release (`shove`), metres, with their
 * height.
 */
const PAWS: { gather: PawAt & { y: number }; shove: PawAt & { y: number }; from: number } = {
  gather: { ahead: 0.56, side: 0.37, y: 1.65 },
  shove: { ahead: 1.18, side: 0.51, y: 1.74 },
  from: 0.65,
};
/** How high his paws let the quills go (m); they fly at the view's height and their tracers come down from here (Flight.ts). */
export const SPRAY_RELEASE_Y = PAWS.shove.y;
/** The quills fanned in each paw through the wind-up: how many, the first one's turn out from the aim and the step between them (radians), their length and thickness. */
const HELD = { n: 2, out: 0.12, spread: 0.22, len: 0.55, r: 0.05 };
/** The chance a frame of a venom drip at the end of the wind-up, from each paw. */
const GATHER = { drip: 0.3 };
/** The flare in each paw at the release: size and how long. */
const FLARE = { size: 0.8, dur: 0.1 };
/** The streaks on the floor: how far they run (m), a margin past the outer quills (degrees), how long, their tail, strength. */
const FAN = { r: 2.4, margin: 5, dur: 0.22, len: 0.3, a: 0.5 };
const HANDS = [1, -1] as const;

const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _at: PawAt = { ahead: 0, side: 0 };

/** The paw `hand` with the wind-up `k` filled: at the chest, then shoved out over the wind-up's last part. */
function pawAt(x: number, z: number, dx: number, dz: number, hand: 1 | -1, k: number): THREE.Vector3 {
  const t = Math.min(1, Math.max(0, (k - PAWS.from) / (1 - PAWS.from)));
  const e = t * t * (3 - 2 * t);
  const g = PAWS.gather;
  const s = PAWS.shove;
  _at.ahead = g.ahead + (s.ahead - g.ahead) * e;
  _at.side = g.side + (s.side - g.side) * e;
  return paw(x, z, dx, dz, g.y + (s.y - g.y) * e, hand, _at);
}

export class Spray {
  constructor(private readonly q: Q) {}

  /** The wind-up, `k` filled, drawn at (x, z) aiming (dx, dz). */
  cast(x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    const { kit, pal, qs } = this.q;
    const f = Math.atan2(dx, dz);
    for (const hand of HANDS) {
      const at = pawAt(x, z, dx, dz, hand, k);
      // The right paw's quills turn to the right of the aim (a smaller angle), the left paw's to the left.
      for (let i = 0; i < HELD.n; i++) {
        const a = f - hand * (HELD.out + i * HELD.spread);
        _d.set(Math.sin(a) * 0.8, 0.35 - 0.25 * k, Math.cos(a) * 0.8).normalize();
        qs.quill(_c.copy(at).addScaledVector(_d, 0.1 - 0.12 * k), _d, HELD.len, HELD.r);
      }
      if (dt > 0 && Math.random() < GATHER.drip) kit.particles.emit(at.x, at.y, at.z, { spd: 0.3, vy: -0.8, col: pal.hot, col2: pal.main, life: 0.3, size: 0.14 + 0.1 * k, grav: 4, jit: 0.2 });
    }
  }

  /** The release, from (x, z) toward (dx, dz). */
  fire(a: ProjectileAbility, x: number, z: number, dx: number, dz: number): void {
    const { kit, pal } = this.q;
    for (const hand of HANDS) {
      const at = pawAt(x, z, dx, dz, hand, 1);
      flare(kit, pal, at.x, at.y, at.z, FLARE.size, FLARE.dur);
    }
    const half = a.fan ? ((a.fan.count - 1) / 2) * a.fan.spreadDeg : 0;
    gust(kit, pal, x, z, Math.atan2(dx, dz), { r: FAN.r, arc: (half + FAN.margin) * DEG, dur: FAN.dur, len: FAN.len, a: FAN.a });
  }
}
