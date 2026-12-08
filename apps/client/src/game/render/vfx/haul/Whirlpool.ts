// Heave-Ho (code `haul_heave`): the sea at his feet. Grabbed and lifted: water slaps out from under the catch. While he
// spins it overhead a whirlpool opens under him (dark turning water, foam along its arms toward the eye, a broken foam
// rim), growing to about 2 m and turning faster, slowly at first; drops fly off the spinning body along its turn. Thrown:
// the whirlpool collapses and throws a ring of foam out over the floor, and the body flies with a tail of spray. Where
// it slams into something hard, water bursts up and back off it and leaves a big wet patch; where it only lands, a
// smaller splash. Normal blend throughout: water, not light (docs/VFX_GUIDE.md §0).

import { rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { foamRing, smooth01, wetPatch, whirlpool, type FloorMesh, type Spray } from "./water.ts";

/** The whirlpool: radius as it opens and at its widest (m), how it turns (radians of its arms a second, slow to fast). */
const WHIRL = { r0: 0.4, r1: 2.1, spin0: 1.6, spin1: 4.8 };
/** Its collapse when he throws (s), and the ring of foam it throws out: from, to (m), for how long (s), how wide (m). */
const COLLAPSE = 0.3;
const RING = { r0: 0.8, r1: 3.2, dur: 0.55, w: 0.3 };
/** Where the catch is held (m up: the view's carry height), how fast it spins (rad/s, as drawn), how long it is (m). */
const CARRY = { y: 2.5, spin: 11, half: 0.6 };
/** Drops a second off the spinning catch (rising as the spin builds), and off the thrown body in flight. */
const SPIN_SPRAY = [30, 120] as const;
const FLIGHT_SPRAY = 90;
/** How long after the throw a slam or a landing is still its end (s): 8 m in 0.35 s, and a little slack. */
const THROW_TIME = 0.6;

interface Hold {
  pool: FloorMesh;
  x: number;
  z: number;
  k: number;
  seen: boolean;
}

interface Flight {
  t: number;
  dx: number;
  dz: number;
}

export class Whirlpool {
  private readonly holds = new Map<number, Hold>();
  /** Bodies thrown, by unit id: since when, and which way. */
  private readonly flights = new Map<number, Flight>();

  constructor(
    private readonly kit: Kit,
    private readonly spray: Spray,
  ) {}

  /** A catch grabbed at (x, z): water slaps out from under it. */
  grab(x: number, z: number): void {
    this.spray.burst(x, z, 0.4, 0.1, 0.3, 14, [1.2, 2.6], [1.4, 2.8], [0.045, 0.08]);
  }

  /** He (`id`, drawn at x, z) holds a catch overhead, `k` (0 to 1) of the way through the hold. Every frame. */
  hold(id: number, x: number, z: number, k: number, time: number, dt: number): void {
    let h = this.holds.get(id);
    if (!h) {
      const pool = whirlpool();
      this.kit.group.add(pool);
      this.holds.set(id, (h = { pool, x, z, k, seen: true }));
    }
    h.x = x;
    h.z = z;
    h.k = k;
    h.seen = true;
    const u = h.pool.material.uniforms;
    h.pool.position.set(x, 0.036, z);
    h.pool.scale.setScalar(WHIRL.r0 + (WHIRL.r1 - WHIRL.r0) * (1 - (1 - Math.min(1, k * 1.3)) ** 2));
    u.uA!.value = smooth01(k * 3);
    u.uSpin!.value = WHIRL.spin0 + (WHIRL.spin1 - WHIRL.spin0) * k;
    u.uTime!.value = time;
    if (dt <= 0) return;
    // Drops flung off the ends of the spinning body, along its turn and a little out.
    const rate = SPIN_SPRAY[0] + (SPIN_SPRAY[1] - SPIN_SPRAY[0]) * k;
    const sp = 3 + 6 * k;
    for (let n = Math.floor(rate * dt + Math.random()); n-- > 0; ) {
      const a = time * CARRY.spin + (Math.random() < 0.5 ? 0 : Math.PI) + rand(-0.3, 0.3);
      const ox = Math.sin(a);
      const oz = Math.cos(a);
      const r = CARRY.half * rand(0.6, 1);
      this.spray.drop(x + ox * r, CARRY.y + rand(-0.15, 0.15), z + oz * r, oz * sp * rand(0.8, 1.1) + ox * rand(0.5, 2), rand(0, 1.6), -ox * sp * rand(0.8, 1.1) + oz * rand(0.5, 2), rand(0.04, 0.075));
    }
  }

  /** He threw `target` from (x, z) along (dx, dz) (unit): the whirlpool collapses into a ring of foam. */
  throw(id: number, target: number, x: number, z: number, dx: number, dz: number): void {
    this.flights.set(target, { t: 0, dx, dz });
    const h = this.holds.get(id);
    if (h) {
      this.holds.delete(id);
      this.collapse(h);
    }
    foamRing(this.kit, x, z, RING.r0, RING.r1, RING.dur, RING.w);
  }

  /** A thrown body slammed into something hard at (x, z): water bursts up and back off it, a big wet patch. */
  slam(target: number, x: number, z: number): boolean {
    const f = this.flights.get(target);
    if (!f) return false;
    this.flights.delete(target);
    const { dx, dz } = f;
    const fx = x + dx * 0.45;
    const fz = z + dz * 0.45;
    for (let i = 0; i < 46; i++) {
      const s = rand(-1, 1);
      this.spray.drop(fx - dz * s * 0.6, rand(0.5, 1.6), fz + dx * s * 0.6, -dx * rand(0.5, 2.5) - dz * s * 2, rand(3, 6.5), -dz * rand(0.5, 2.5) + dx * s * 2, rand(0.05, 0.11));
    }
    wetPatch(this.kit, x + dx * 0.2, z + dz * 0.2, 1.8, 2.2, 0.4);
    foamRing(this.kit, x + dx * 0.3, z + dz * 0.3, 0.3, 1.8, 0.45, 0.2);
    return true;
  }

  /**
   * Every frame, after the holds: a hold not seen this frame has ended without a throw (it collapses); each body in
   * flight trails spray while `at(id)` says it is still thrown (null: gone, hidden or landed).
   */
  frame(at: (id: number) => { x: number; z: number; thrown: boolean } | null, dt: number): void {
    for (const [id, h] of this.holds) {
      if (h.seen) {
        h.seen = false;
        continue;
      }
      this.holds.delete(id);
      this.collapse(h);
    }
    for (const [id, f] of this.flights) {
      f.t += dt;
      const p = at(id);
      if (!p || !p.thrown || f.t > THROW_TIME) {
        // Down without a slam: a smaller splash where it lands.
        if (p && f.t <= THROW_TIME) {
          this.spray.burst(p.x, p.z, 0.45, 0.1, 0.3, 16, [1.4, 2.8], [1.6, 3], [0.045, 0.08]);
          wetPatch(this.kit, p.x, p.z, 1.2, 1.8, 0.35);
        }
        this.flights.delete(id);
        continue;
      }
      if (dt <= 0) continue;
      for (let n = Math.floor(FLIGHT_SPRAY * dt + Math.random()); n-- > 0; ) {
        this.spray.drop(p.x + rand(-0.3, 0.3), 1 + rand(-0.2, 0.2), p.z + rand(-0.3, 0.3), f.dx * rand(1, 4), rand(0, 1.5), f.dz * rand(1, 4), rand(0.04, 0.07));
      }
    }
  }

  private collapse(h: Hold): void {
    const { pool } = h;
    pool.removeFromParent();
    const s0 = pool.scale.x;
    const a0 = pool.material.uniforms.uA!.value as number;
    this.kit.fade(pool, [pool.material], COLLAPSE, (k) => {
      pool.scale.setScalar(s0 * (1 - 0.8 * (1 - (1 - k) ** 2)));
      pool.material.uniforms.uA!.value = a0 * (1 - k);
    });
  }

  clear(): void {
    for (const h of this.holds.values()) {
      h.pool.removeFromParent();
      h.pool.material.dispose();
    }
    this.holds.clear();
    this.flights.clear();
  }

  /** Every material once (vfx/warm.ts): a hold, its throw and a slam. */
  warm(): void {
    this.grab(0, 0);
    this.hold(-1, 0, 0, 0.5, 0, 0.016);
    this.throw(-1, -2, 0, 0, 0, 1);
    this.slam(-2, 0, 6);
  }
}
