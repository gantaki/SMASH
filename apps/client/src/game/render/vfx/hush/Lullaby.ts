// Hush's Lullaby (code effect `hush_lullaby`). The throw: a glowing mote leaves her palm for the point. While the circle
// waits (its delay) it sings: a soft ring of reach, lantern light filling the circle from its rim to its middle (how
// much time is left), two rings closing in, pollen spiralling slowly down. It goes off quietly, without a blow: the
// circle's light flares and dies, a soft ring goes out, dust rises and hangs. Asleep: three soft lights turn slowly over
// the sleeper's head on a small pool of light, pollen sifting down.

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { count, easeOut, glowSprite, lightPool, mats, motes, setU, wave, type Dust, type FloorMesh, type Pal, type Pools } from "./parts.ts";

/** The thrown mote: seconds to the point, how high it arcs (m). */
const SEED = { dur: 0.18, arc: 2.2, size: 0.8 };
/** The circle's light: its brightness (the floor's pale: moderate), seconds it takes to fade after it went off. */
const POOL = { gain: 0.7, fade: 0.8 };
/** The two rings closing in, seconds after it lands. */
const CLOSING = [0.1, 0.45] as const;
/** Pollen falling into the circle while it sings, a second. */
const POLLEN = 70;
/** Asleep: the lights over the head (m up, m out, turns a second), the pool under the sleeper (m). */
const SLEEP = { y: 2.25, r: 0.5, spin: 1.4 / TAU, size: 0.42, bed: 1, fade: 0.3 };
/** The lamp while it sings, its flash when it goes off. */
const LAMP = { sing: 6, burst: 12 };

interface Song {
  x: number;
  z: number;
  r: number;
  /** Seconds since it landed. */
  t: number;
  delay: number;
  pool: FloorMesh;
  seed: THREE.Sprite;
  fromX: number;
  fromZ: number;
  /** Seconds since it went off, or −1 while it sings. */
  burst: number;
  p: Pal;
}

interface Sleeper {
  zz: THREE.Sprite[];
  bed: FloorMesh;
  frame: number;
}

export class Lullaby {
  private readonly songs = new Map<number, Song>();
  private readonly sleepers = new Map<number, Sleeper>();

  constructor(
    private readonly kit: Kit,
    private readonly pools: Pools,
  ) {}

  /** The circle `id` landed at (x, z), radius `r`, going off after `delay`; thrown from (fromX, fromZ). */
  spawn(id: number, x: number, z: number, r: number, delay: number, fromX: number, fromZ: number, p: Pal): void {
    const pool = lightPool(p, r, { gain: POOL.gain });
    pool.position.set(x, 0.04, z);
    const seed = glowSprite(p.main, 0.9);
    seed.scale.setScalar(SEED.size);
    this.kit.group.add(pool, seed);
    this.songs.set(id, { x, z, r, t: 0, delay, pool, seed, fromX, fromZ, burst: -1, p });
    wave(this.kit, p, x, z, 0.3, r, 0.3, 0.16, 0.4);
    this.pools.glow.flare(x, 0.4, z, 1.2, 0.15, p.hot);
  }

  /** It went off. */
  burst(id: number, d: Dust): void {
    const s = this.songs.get(id);
    if (!s) return;
    const { x, z, r, p } = s;
    s.burst = 0;
    this.kit.flash(x, 1.4, z, p.hex, LAMP.burst, 0.5);
    wave(this.kit, p, x, z, r * 0.6, r + 0.6, 0.6, 0.2, 0.4);
    for (let i = 0; i < 40; i++) {
      const a = rand(0, TAU);
      const q = Math.sqrt(Math.random()) * r;
      motes(this.kit, p, x + Math.cos(a) * q, 0.15, z + Math.sin(a) * q, { spd: 0.2, vy: rand(1, 2.4), drag: 2.2, life: rand(1, 1.6), size: rand(0.12, 0.2) });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      this.pools.ash.puff(x + Math.cos(a) * r * 0.58, 0.4, z + Math.sin(a) * r * 0.58, Math.cos(a) * 0.4, 0.3, Math.sin(a) * 0.4, 1.2, 0.8, 1.8, 0.16, d.dust);
    }
  }

  /** Every frame: `fill` of each circle still singing (its own clock from the sim), by id. */
  frame(fill: (id: number) => number | undefined, time: number, dt: number): void {
    for (const [id, s] of this.songs) {
      const t0 = s.t;
      s.t += dt;
      const u = s.pool.material.uniforms;
      u.uTime!.value = time;
      // The mote's low arc to the point.
      const fk = s.t / SEED.dur;
      s.seed.visible = fk < 1;
      if (fk < 1) {
        const y = 1.3 + (0.3 - 1.3) * fk + SEED.arc * fk * (1 - fk);
        s.seed.position.set(s.fromX + (s.x - s.fromX) * fk, y, s.fromZ + (s.z - s.fromZ) * fk);
        if (dt > 0) motes(this.kit, s.p, s.seed.position.x, y, s.seed.position.z, { spd: 0.2, life: 0.4, size: 0.12 });
      }
      for (const at of CLOSING) if (t0 < at && s.t >= at && s.burst < 0) wave(this.kit, s.p, s.x, s.z, s.r * 0.95, 0.35, 0.45, 0.12, 0.28);
      if (s.burst < 0) {
        const f = Math.min(1, Math.max(0, fill(id) ?? s.t / s.delay));
        setU(s.pool, "uFill", f);
        setU(s.pool, "uA", Math.min(1, s.t / 0.12) * 0.9);
        setU(s.pool, "uRim", 1);
        setU(s.pool, "uK", f);
        setU(s.pool, "uBurst", 0);
        // Pollen spiralling down into the circle while it sings.
        for (let i = count(POLLEN, dt); i > 0; i--) {
          const a = rand(0, TAU);
          const q = rand(0.4, s.r);
          motes(this.kit, s.p, s.x + Math.cos(a) * q, rand(1.6, 2.6), s.z + Math.sin(a) * q, { spd: 0.4, vy: -1.1, dx: -Math.cos(a), dz: -Math.sin(a), cone: 0.6, col2: s.p.fox, life: 0.9, size: 0.13 });
        }
        this.kit.glow(s.x, 1.4, s.z, s.p.hex, LAMP.sing * (0.4 + 0.6 * f));
      } else {
        s.burst += dt;
        const k = s.burst / POOL.fade;
        setU(s.pool, "uFill", 1);
        setU(s.pool, "uA", Math.max(0, 1 - k) * 0.6);
        setU(s.pool, "uRim", 0.5);
        setU(s.pool, "uBurst", 0.08 * Math.exp(-s.burst * 5));
        if (k >= 1) this.drop(id, s);
      }
    }
  }

  private drop(id: number, s: Song): void {
    this.kit.group.remove(s.pool, s.seed);
    for (const m of mats(s.pool)) m.dispose();
    s.seed.material.dispose();
    this.songs.delete(id);
  }

  /** A unit asleep by her song at (x, z): `k` of its sleep gone by, `left` seconds of it left. Call every frame. */
  sleeper(unit: number, x: number, z: number, k: number, left: number, p: Pal, frame: number, time: number, dt: number): void {
    let s = this.sleepers.get(unit);
    if (!s) {
      const zz = [0, 1, 2].map(() => {
        const g = glowSprite(p.main, 0);
        g.scale.setScalar(SLEEP.size);
        return g;
      });
      const bed = lightPool(p, SLEEP.bed, { rim: 0.5 });
      setU(bed, "uK", 0.5);
      this.kit.group.add(bed, ...zz);
      this.sleepers.set(unit, (s = { zz, bed, frame }));
    }
    s.frame = frame;
    const fade = Math.min(1, k * 5) * (left < SLEEP.fade ? left / SLEEP.fade : 1);
    const a = time * SLEEP.spin * TAU;
    s.zz.forEach((g, i) => {
      const q = a + (i * TAU) / 3;
      g.position.set(x + Math.cos(q) * SLEEP.r, SLEEP.y + 0.08 * Math.sin(q * 2), z + Math.sin(q) * SLEEP.r);
      g.material.opacity = 0.85 * fade;
    });
    s.bed.position.set(x, 0.045, z);
    setU(s.bed, "uA", 0.7 * easeOut(fade));
    setU(s.bed, "uTime", time);
    if (count(18, dt) > 0) motes(this.kit, p, x + rand(-0.4, 0.4), SLEEP.y + 0.05, z + rand(-0.4, 0.4), { spd: 0.05, vy: -0.45, life: 1, size: 0.12, drag: 0 });
  }

  /** The sleepers not drawn this frame are awake (or hidden): their lights go. */
  endFrame(frame: number): void {
    for (const [id, s] of this.sleepers) if (s.frame !== frame) this.dropSleeper(id, s);
  }

  private dropSleeper(id: number, s: Sleeper): void {
    this.kit.group.remove(s.bed, ...s.zz);
    for (const m of mats(s.bed)) m.dispose();
    for (const g of s.zz) g.material.dispose();
    this.sleepers.delete(id);
  }

  clear(): void {
    for (const [id, s] of this.songs) this.drop(id, s);
    for (const [id, s] of this.sleepers) this.dropSleeper(id, s);
  }

  warm(p: Pal, d: Dust): void {
    this.spawn(-1, 0, 0, 2.4, 0.9, 0, 3, p);
    this.burst(-1, d);
    this.sleeper(-1, 0, 0, 0.5, 1, p, 0, 0, 0);
  }
}
