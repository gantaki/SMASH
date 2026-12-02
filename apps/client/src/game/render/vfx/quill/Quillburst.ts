// Quillburst (X). The view curls him into a ball that sinks and spins faster and faster while a crown of quills stands
// out of it; here the light that builds with it: a venom whirl under the ball, rings closing in faster and faster,
// motes drawn in from all round, the glow rising. The volley: a flash, a ring rushing out, sparks and bone, and on the
// floor a streak of light runs out along each quill's line behind it. The quills are the view's, their tracers Flight.ts's.

import type { ProjectileAbility } from "@smash/content";
import type { FxCtx } from "../kits.ts";
import { disposeMesh, flare, flash, glow, ringWave, setU, star, vortexMesh, type Q } from "./parts.ts";
import type { FloorMesh } from "../earth.ts";

/** The whirl under the ball: radius (m), arms, twist, turn speed, eye; its strength at the end of the spin (× k²). */
const WHIRL = { r: 2.6, arms: 4, twist: 1.4, spin: 6, eye: 0.22, a: 0.38 };
/** Seconds the whirl takes to go once the volley is off. */
const WHIRL_OUT = 0.2;
/** The rings closing in, at these shares of the wind-up: from how far out (m), to how close, how long each (s). */
const RINGS = { at: [0, 0.4, 0.65, 0.8, 0.9], r0: 3.4, r1: 0.7, dur: 0.3 };
/** Motes drawn in: a frame's worth, from how far out (m), their time to reach the middle (s). */
const PULL = { n: 2, r: 3.2, time: 0.55 };
/** The glow over the ball (lamp intensity): from, plus at the end (× k²). */
const GLOW = { from: 4, add: 22 };
/** The volley's flash (lamp), its flare (m), the ring out (m, s), the streaks' strength. */
const VOLLEY = { flash: 130, flare: 3.6, ring: 9, ringDur: 0.42, star: 0.18 };

interface Spin {
  whirl: FloorMesh;
  rings: number;
  k: number;
  seen: number;
  /** Seconds since the wind-up was over, or -1 while it lasts. */
  gone: number;
}

export class Quillburst {
  private readonly spins = new Map<number, Spin>();
  private frameNo = 0;

  constructor(private readonly q: Q) {}

  /** The wind-up, `k` filled, drawn at (x, z). */
  cast(unit: number, x: number, z: number, k: number, c: FxCtx, dt: number): void {
    const { kit, pal } = this.q;
    let s = this.spins.get(unit);
    if (!s) {
      const whirl = vortexMesh(pal, WHIRL.r, WHIRL);
      kit.group.add(whirl);
      this.spins.set(unit, (s = { whirl, rings: 0, k: 0, seen: 0, gone: -1 }));
    }
    s.seen = this.frameNo;
    s.gone = -1;
    s.k = k;
    const hidden = c.hidden.has(unit);
    s.whirl.visible = !hidden;
    s.whirl.position.set(x, 0.04, z);
    setU(s.whirl, "uTime", c.time);
    setU(s.whirl, "uA", WHIRL.a * k * k);
    if (hidden) return;
    while (s.rings < RINGS.at.length && k >= RINGS.at[s.rings]!) {
      ringWave(kit, pal, x, z, RINGS.r0, RINGS.r1, RINGS.dur, 0.16, 0.45 + 0.1 * s.rings);
      s.rings++;
    }
    glow(kit, pal, x, 1, z, GLOW.from + GLOW.add * k * k);
    if (dt <= 0) return;
    for (let i = 0; i < PULL.n; i++) {
      const a = Math.random() * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      kit.particles.emit(x + ca * PULL.r, 0.2 + Math.random(), z + sa * PULL.r, { spd: PULL.r / PULL.time, dx: -ca, dz: -sa, cone: 0, col: pal.main, col2: pal.hot, life: PULL.time, size: 0.2 + 0.12 * k });
    }
  }

  /** The volley goes off from (x, z), the first quill along `angle`. */
  fire(a: ProjectileAbility, x: number, z: number, angle: number): void {
    const { kit, pal } = this.q;
    flash(kit, pal, x, 1, z, VOLLEY.flash, 0.45);
    flare(kit, pal, x, 1, z, VOLLEY.flare, 0.2);
    ringWave(kit, pal, x, z, 0.6, VOLLEY.ring, VOLLEY.ringDur, 0.3, 0.45);
    kit.particles.emit(x, 0.9, z, { n: 40, spd: 7, up: 0.3, col: pal.hot, col2: pal.main, life: 0.4, size: 0.26, drag: 2.5 });
    kit.particles.emit(x, 0.9, z, { n: 20, spd: 5, up: 0.6, col: pal.bone, col2: pal.main, life: 0.4, size: 0.22, drag: 2, grav: 5 });
    star(kit, pal, x, z, angle, a.range, a.fan?.count ?? 1, a.range / a.speed, VOLLEY.star);
  }

  /** After the frame's wind-ups: a whirl no longer wound up fades and goes. */
  frame(dt: number): void {
    for (const [id, s] of this.spins) {
      if (s.seen === this.frameNo) continue;
      s.gone = Math.max(0, s.gone) + dt;
      setU(s.whirl, "uA", WHIRL.a * s.k * s.k * Math.max(0, 1 - s.gone / WHIRL_OUT));
      if (s.gone >= WHIRL_OUT) {
        disposeMesh(s.whirl);
        this.spins.delete(id);
      }
    }
    this.frameNo++;
  }

  clear(): void {
    for (const s of this.spins.values()) disposeMesh(s.whirl);
    this.spins.clear();
  }
}
