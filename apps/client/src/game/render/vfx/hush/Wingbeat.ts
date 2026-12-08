// Phalena's Wingbeat (code effect `hush_wingbeat`): a wind she keeps round her for a moment and a half. The wind-up:
// her wings drawn back, ash gathering behind her. The wind rises in one beat: a soft flare, a ring of her light out to
// its edge, puffs of dust thrown outward. While it blows it goes with her, drawn in the same pieces as her cloud of
// pollen (Flit.ts): grey billows of ash sprites and pale motes torn off her and swept round and out, over a soft pool of
// her light whose rim is the wind's reach (the lantern's shader), and a quiet ring breathed out to the edge now and
// then; all of it thins as the wind dies down. Ash is dust, not light: the billows are drawn in normal blend in her
// greys; the motes, the pool and the rings are her light. The foe it first catches: a little dust where it was caught;
// weakened, soot runs heavily off its shoulders and dull olive scales fall to its feet. Blowing her Lantern Moth on: a
// gust of ash the way it goes.

import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { count, lightPool, mats, motes, setU, wave, type Dust, type FloorMesh, type Pal, type Pools } from "./parts.ts";

/** The rise: puffs thrown out (how many, m/s), the ring out to the edge (seconds, width, strength). */
const RISE = { puffs: 16, speed: [4, 6] as const, ring: 0.35, wid: 0.3, a: 0.8 };
/**
 * While it blows: billows a second (how thick, how big), motes a second, how fast they swirl round her (rad/s at the
 * edge), how fast out (m/s); a ring every this many seconds, how strong.
 */
const BLOW = { billows: 44, op: 0.5, size: 1.5, motes: 110, swirl: 3.2, out: 3.5, ring: 0.3, ringA: 0.45 };
/** The pool of her light under the wind, its rim the wind's reach (the shader of the lantern's light): strength, body. */
const POOL = { a: 0.55, body: 0.2 };
/** The weakened foe: soot from the shoulders every this many seconds, olive scales a second. */
const WEAK = { soot: 0.14, scales: 21 };

interface Wind {
  /** Seconds to the next ring breathed out; the last frame it was held in; the pool under it. */
  ring: number;
  frame: number;
  pool: FloorMesh;
}

export class Wingbeat {
  private readonly soot = new Map<number, number>();
  private readonly winds = new Map<number, Wind>();

  constructor(
    private readonly kit: Kit,
    private readonly pools: Pools,
  ) {}

  /** Winding up at (x, z) aiming (dx, dz), `k` filled: ash drawn in behind her. */
  windUp(x: number, z: number, dx: number, dz: number, k: number, p: Pal, d: Dust, dt: number): void {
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

  /** The wind rose round her at (x, z), `r` m wide: a flare, a ring of ash out to its edge, dust thrown outward. */
  rise(x: number, z: number, r: number, p: Pal, d: Dust): void {
    this.pools.glow.flare(x, 1.1, z, 1.6, 0.18, p.hot);
    // The ring is light (additive grey would burn white on the pale floor): hers, faint, over a dark pass.
    wave(this.kit, p, x, z, 0.5, r, RISE.ring, RISE.wid, RISE.a);
    for (let i = 0; i < RISE.puffs; i++) {
      const a = (i / RISE.puffs) * TAU + rand(-0.2, 0.2);
      const sp = rand(...RISE.speed);
      this.pools.ash.puff(x + Math.cos(a) * 0.7, rand(0.4, 1.3), z + Math.sin(a) * 0.7, Math.cos(a) * sp, 0.2, Math.sin(a) * sp, rand(0.5, 0.7), 0.5, 1.4, 0.45, i % 2 ? d.dust : d.light);
    }
    motes(this.kit, p, x, 1.1, z, { n: 24, spd: 6, up: 0.2, drag: 3, life: 0.4, size: 0.15, col2: d.ash });
  }

  /** Wind `id` blows round her at (x, z), `r` m wide, `k` of its time left: every frame it is in the sim. */
  hold(id: number, x: number, z: number, r: number, k: number, p: Pal, d: Dust, frame: number, dt: number): void {
    let w = this.winds.get(id);
    if (!w) {
      const pool = lightPool(p, r, { body: POOL.body });
      setU(pool, "uFill", 1);
      this.kit.group.add(pool);
      this.winds.set(id, (w = { ring: BLOW.ring, frame, pool }));
    }
    w.frame = frame;
    // Strong at first, dying down over its last third.
    const s = Math.min(1, k * 3);
    w.pool.position.set(x, 0.04, z);
    w.pool.scale.setScalar(r);
    setU(w.pool, "uA", POOL.a * s);
    // Billows of ash swept round her and out: born on a ring inside the wind, moving round (tangent) and outward.
    for (let i = count(BLOW.billows * s, dt); i > 0; i--) {
      const a = rand(0, TAU);
      const q = r * rand(0.35, 0.75);
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      const tan = BLOW.swirl * q;
      this.pools.ash.puff(x + cx * q, rand(0.3, 1.2), z + cz * q, cx * BLOW.out - cz * tan, 0.15, cz * BLOW.out + cx * tan, rand(0.45, 0.65), 0.5, BLOW.size, BLOW.op * s, i % 3 ? d.light : d.dust);
    }
    // Pale motes torn off her and blown out past the edge.
    for (let i = count(BLOW.motes * s, dt); i > 0; i--) {
      const a = rand(0, TAU);
      const q = rand(0.4, r * 0.6);
      motes(this.kit, p, x + Math.cos(a) * q, rand(0.4, 1.6), z + Math.sin(a) * q, { spd: rand(4, 7), dx: Math.cos(a + 0.5), dz: Math.sin(a + 0.5), cone: 0.3, drag: 1.2, life: 0.4, size: rand(0.11, 0.15), col2: d.ash });
    }
    // Now and then a quiet ring breathed out to the edge: the reach of the wind on the floor.
    w.ring -= dt;
    if (w.ring <= 0) {
      w.ring = BLOW.ring;
      wave(this.kit, p, x, z, r * 0.45, r, 0.3, 0.2, BLOW.ringA * s);
    }
  }

  /** After the holds of a frame: forgets the winds not held (over, or hidden). */
  endFrame(frame: number): void {
    for (const [id, w] of this.winds) if (w.frame !== frame) this.drop(id, w);
  }

  private drop(id: number, w: Wind): void {
    this.kit.group.remove(w.pool);
    for (const m of mats(w.pool)) m.dispose();
    this.winds.delete(id);
  }

  /** It caught a foe at (x, z), blown along (dx, dz): a soft flare, dust thrown on, a grey puff. */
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
    for (const [id, w] of this.winds) this.drop(id, w);
  }

  warm(p: Pal, d: Dust): void {
    this.rise(0, 0, 3, p, d);
    this.hold(-1, 0, 0, 3, 1, p, d, 0, 0.1);
    this.endFrame(1);
  }
}
