// Hush's Wingbeat (code effect `hush_wingbeat`). The wind-up: her wings drawn back, ash gathering behind her. The beat:
// two sickle wings clap forward from her sides, and from them a gust of ash dust bursts over the cone: grey streaks on
// the floor, puffs of dust flying on, a thin edge of foxfire at its front. Ash is dust, not light: the wings and the
// gust are drawn in normal blend in her greys; only the thin front is light. The foe it hits: a little dust where it
// struck; weakened, soot runs heavily off its shoulders and dull olive scales fall to its feet. Blowing her Lantern
// Moth on: a gust of ash the way it goes.

import { rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { count, gust, slash, type Dust, type Pal, type Pools } from "./parts.ts";

/** The two wings clapping: radius (m), inner edge (share), half arc (rad), seconds, how long the swept body lasts, strength as dust. */
const WINGS = { r: 1.9, inner: 0.25, arc: 1.25, dur: 0.2, trail: 0.7, a: 1.2, dust: 0.55 };
/** The gust of ash: a little past the cone, a little wider (shares), seconds, streak length, strength as dust. */
const GUST = { reach: 1.05, widen: 1.1, dur: 0.36, len: 0.5, a: 1.3, dust: 0.6 };
/** The thin front of foxfire: its reach and width (shares of the cone), seconds, strength, dark pass. */
const FRONT = { reach: 1, widen: 1.04, dur: 0.3, len: 0.06, a: 0.32, darkPass: 0.5 };
/** Puffs of ash flying on (how many, m/s), sprays of pale motes. */
const PUFFS = { n: 9, speed: [5, 8] as const };
/** The weakened foe: soot from the shoulders every this many seconds, olive scales a second. */
const WEAK = { soot: 0.14, scales: 21 };
/** The lamp on the wind-up, the beat's flash. */
const LAMP = { windUp: 6, beat: 12 };

export class Wingbeat {
  private readonly soot = new Map<number, number>();

  constructor(
    private readonly kit: Kit,
    private readonly pools: Pools,
  ) {}

  /** Winding up at (x, z) aiming (dx, dz), `k` filled: ash drawn in behind her. */
  windUp(x: number, z: number, dx: number, dz: number, k: number, p: Pal, d: Dust, dt: number): void {
    this.kit.glow(x + dx * 0.4, 1.3, z + dz * 0.4, p.hex, LAMP.windUp * k);
    for (let i = count(110, dt); i > 0; i--) {
      const sx = Math.random() < 0.5 ? -1 : 1;
      const side = rand(0.6, 1.1);
      const back = rand(-0.4, 0.2);
      const px = x + dz * sx * side - dx * back;
      const pz = z - dx * sx * side - dz * back;
      const tx = x + dx * 0.5;
      const tz = z + dz * 0.5;
      const l = Math.hypot(tx - px, tz - pz) || 1;
      this.kit.particles.emit(px, rand(0.8, 1.6), pz, { spd: l / 0.15 / 0.68, dx: (tx - px) / l, dz: (tz - pz) / l, cone: 0, col: d.ash, col2: [d.soot.r, d.soot.g, d.soot.b], life: 0.15, size: 0.15 });
    }
  }

  /** The beat at (x, z) toward `face` (0 = +z) over a cone `range` m long, `half` radians to each side. */
  beat(x: number, z: number, face: number, range: number, half: number, p: Pal, ash: Pal, d: Dust): void {
    const kit = this.kit;
    slash(kit, ash, x, z, face, { ...WINGS });
    slash(kit, ash, x, z, face, { ...WINGS, flip: true });
    gust(kit, ash, x, z, face, { r: range * GUST.reach, arc: half * GUST.widen, dur: GUST.dur, len: GUST.len, a: GUST.a, dust: GUST.dust });
    gust(kit, p, x, z, face, { r: range * FRONT.reach, arc: half * FRONT.widen, dur: FRONT.dur, len: FRONT.len, a: FRONT.a, darkPass: FRONT.darkPass });
    const dx = Math.sin(face);
    const dz = Math.cos(face);
    kit.flash(x + dx * 1.2, 1.2, z + dz * 1.2, p.hex, LAMP.beat, 0.25);
    for (let i = 0; i < PUFFS.n; i++) {
      const a = face + rand(-half * 0.9, half * 0.9);
      const sp = rand(...PUFFS.speed);
      this.pools.ash.puff(x + Math.sin(a) * 0.8, rand(0.5, 1.4), z + Math.cos(a) * 0.8, Math.sin(a) * sp, 0.2, Math.cos(a) * sp, rand(0.5, 0.7), 0.5, 1.4, 0.45, i % 2 ? d.dust : d.light);
    }
    for (const s of [-0.6, -0.2, 0.2, 0.6]) {
      const a = face + s * half * 0.9;
      kit.particles.emit(x + Math.sin(a) * 0.7, 1.1, z + Math.cos(a) * 0.7, { n: 6, spd: 9, dx: Math.sin(a), dz: Math.cos(a), cone: 0.25, col: p.pale, col2: d.ash, life: 0.35, size: 0.15, drag: 3 });
    }
  }

  /** It struck a foe at (x, z), thrown along (dx, dz): a soft flare, dust thrown on, a grey puff. */
  hit(x: number, z: number, dx: number, dz: number, p: Pal, d: Dust): void {
    this.pools.glow.flare(x, 1.1, z, 1.2, 0.16, p.hot);
    this.kit.particles.emit(x, 1.1, z, { n: 8, spd: 3, dx, dz, cone: 0.9, col: p.pale, col2: p.olive, life: 0.4, size: 0.18, drag: 3 });
    this.pools.ash.puff(x, 1.1, z, dx * 0.6, 0.3, dz * 0.6, 0.5, 0.3, 0.75, 0.25, d.dust);
  }

  /** A foe weakened by her at (x, z), `k` of it left: soot runs off its shoulders, olive scales fall. Every frame. */
  weakened(unit: number, x: number, z: number, k: number, p: Pal, d: Dust, dt: number): void {
    const fade = Math.min(1, k * 6);
    const t = (this.soot.get(unit) ?? 0) + dt;
    this.soot.set(unit, t >= WEAK.soot ? 0 : t);
    if (t >= WEAK.soot) for (const sx of [-1, 1]) this.pools.ash.puff(x + sx * rand(0.15, 0.4), 1.55, z + 0.15, sx * 0.15, -1.1, 0, 0.8, 0.4, 0.9, 0.5 * fade, d.soot);
    for (let i = count(WEAK.scales * fade, dt); i > 0; i--) this.kit.particles.emit(x + rand(-0.4, 0.4), 1.4, z + rand(-0.3, 0.3), { spd: 0, vy: -0.4, grav: 2.5, col: p.olive, col2: [p.olive[0] * 0.4, p.olive[1] * 0.4, p.olive[2] * 0.4], life: 0.6, size: 0.14 });
  }

  /** Forgets the soot timers of units no longer weakened. */
  retain(weak: ReadonlySet<number>): void {
    for (const id of this.soot.keys()) if (!weak.has(id)) this.soot.delete(id);
  }

  /** Her Lantern Moth at (x, y, z) blown on along (dx, dz): a gust of ash dust the way it goes. */
  blow(x: number, y: number, z: number, dx: number, dz: number, p: Pal, d: Dust): void {
    for (let i = 0; i < 6; i++) {
      const sp = rand(3, 5);
      this.pools.ash.puff(x + rand(-0.3, 0.3), y + rand(-0.3, 0.2), z + rand(-0.3, 0.3), dx * sp + rand(-0.6, 0.6), 0.1, dz * sp + rand(-0.6, 0.6), rand(0.6, 0.8), 0.4, 1.2, 0.3, i % 2 ? d.dust : d.light);
    }
    this.kit.particles.emit(x, y, z, { n: 14, spd: 5, dx, dz, cone: 0.5, col: p.pale, col2: d.ash, life: 0.45, size: 0.16, drag: 2 });
  }

  clear(): void {
    this.soot.clear();
  }

  warm(p: Pal, ash: Pal, d: Dust): void {
    this.beat(0, 0, 0, 4, 0.87, p, ash, d);
  }
}
