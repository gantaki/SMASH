// The Kimchi Jar (his companion; its body is the model in Units.ts). Curling up to roll: a glow and motes of brine off
// the lid. Rolling: dust kicked up behind it and drops of brine flung from the lid, no streak behind it. Running over a
// foe: a flare, chili sparks the way it rolls, a ring. Off a wall: sparks, dust, a ring. Standing as cover: the fizz of
// fermentation from under the lid. Broken by his side: shards of glazed clay fly and tumble, a splash of brine, and the
// brine puddle its zone leaves (pools.ts).

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { fling, type FlingItem } from "../earth.ts";
import { smokeTexture } from "../light.ts";
import { DUST } from "./pinch.ts";
import { SHARD, chiliSparks, flare, litMats, per, rgbOf, wave, type Pal } from "./parts.ts";

/** Where the lid is, over the jar's foot (m), and where its middle is. */
const LID = 0.95;
const MID = 0.55;
/** Shards of a broken jar: how many, and every how many one is of the coral band. */
const SHARDS = { n: 12, band: 4 };

export class KimchiJar {
  /** Jars seen curling up already (the dust of the command is kicked once). */
  private readonly curling = new Set<number>();
  private frame = 0;
  private readonly seen = new Map<number, number>();

  constructor(private readonly kit: Kit) {}

  /** Jar `id` at (x, z) curls up to roll. Every frame of the wind-up. */
  curl(id: number, x: number, z: number, p: Pal, dt: number): void {
    const kit = this.kit;
    this.seen.set(id, this.frame);
    if (!this.curling.has(id)) {
      this.curling.add(id);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + rand(-0.2, 0.2);
        kit.puff(x + Math.cos(a) * 0.4, 0.35, z + Math.sin(a) * 0.4, { v: new THREE.Vector3(Math.cos(a) * 2, 0.5, Math.sin(a) * 2), life: 0.8, s0: 0.6, s1: 1.5, tint: DUST, opacity: 0.3, map: smokeTexture() });
      }
    }
    kit.glow(x, LID, z, p.mid, 8);
    for (let i = per(dt, 0.6); i-- > 0; ) kit.particles.emit(x + rand(-0.25, 0.25), LID, z + rand(-0.25, 0.25), { spd: 0.3, vy: 1.4, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.4, size: 0.16 });
  }

  /** Jar `id` rolling at (x, z) along (dx, dz). Every frame. */
  roll(id: number, x: number, z: number, dx: number, dz: number, p: Pal, dt: number): void {
    const kit = this.kit;
    this.seen.set(id, this.frame);
    this.curling.add(id);
    for (let i = per(dt, 0.5); i-- > 0; ) kit.puff(x - dx * 0.4, 0.2, z - dz * 0.4, { v: new THREE.Vector3(rand(-0.5, 0.5) - dx, 0.4, rand(-0.5, 0.5) - dz), life: 0.7, s0: 0.4, s1: 1.0, tint: DUST, opacity: 0.25, map: smokeTexture() });
    for (let i = per(dt, 1); i-- > 0; ) kit.particles.emit(x, 0.9, z, { spd: 2, up: 0.5, vy: 2, col: rgbOf(p.yel), col2: rgbOf(p.edge), life: 0.45, size: 0.14, grav: 9 });
    kit.glow(x, 0.8, z, p.mid, 6);
  }

  /** It ran over a foe at (x, z), rolling along (dx, dz). */
  hit(x: number, z: number, dx: number, dz: number, p: Pal): void {
    const kit = this.kit;
    flare(kit, x, 1.0, z, 2.4, 0.15, p.core);
    kit.flash(x, 1, z, p.mid, 35, 0.3);
    chiliSparks(kit, x, 1.0, z, 20, dx, dz, p, 7, 1);
    wave(kit, x, z, 0.3, 1.4, 0.3, p, 0.2, 0.8);
  }

  /** It bounced off something solid at (x, z). */
  bounce(x: number, z: number, p: Pal): void {
    const kit = this.kit;
    flare(kit, x, 0.7, z, 2.0, 0.14, p.core);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rand(-0.2, 0.2);
      kit.puff(x + Math.cos(a) * 0.3, 0.35, z + Math.sin(a) * 0.3, { v: new THREE.Vector3(Math.cos(a) * 2, 0.5, Math.sin(a) * 2), life: 0.8, s0: 0.6, s1: 1.5, tint: DUST, opacity: 0.3, map: smokeTexture() });
    }
    wave(kit, x, z, 0.2, 1.2, 0.25, p, 0.18, 0.7);
    kit.particles.emit(x, 0.7, z, { n: 16, spd: 6, up: 0.4, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.3, size: 0.22, drag: 3 });
  }

  /** Standing as cover at (x, z): fermentation fizz from under the lid. Every frame. */
  cover(id: number, x: number, z: number, p: Pal, dt: number): void {
    this.seen.set(id, this.frame);
    for (let i = per(dt, 0.35); i-- > 0; ) this.kit.particles.emit(x + rand(-0.25, 0.25), LID + 0.15, z + rand(-0.25, 0.25), { spd: 0.1, vy: 0.8, col: rgbOf(p.core), col2: rgbOf(p.yel), life: 0.6, size: 0.12, jit: 0.1 });
  }

  /** Broken at (x, z): shards, a flash and a splash of brine (the puddle is its zone's). */
  spill(x: number, z: number, p: Pal): void {
    const kit = this.kit;
    const m = litMats(p);
    const clay: FlingItem[] = [];
    const band: FlingItem[] = [];
    for (let i = 0; i < SHARDS.n; i++) {
      const a = rand(0, TAU);
      const sp = rand(2.5, 6);
      const item: FlingItem = {
        p: new THREE.Vector3(x + Math.cos(a) * 0.2, MID + rand(-0.2, 0.3), z + Math.sin(a) * 0.2),
        v: new THREE.Vector3(Math.cos(a) * sp, rand(3, 7), Math.sin(a) * sp),
        s: new THREE.Vector3(rand(0.14, 0.3), 0.2, rand(0.12, 0.24)),
        life: rand(0.8, 1.1),
        floor: 0.03,
      };
      (i % SHARDS.band === 0 ? band : clay).push(item);
    }
    fling(kit, clay, SHARD, m.clay);
    fling(kit, band, SHARD, m.band);
    flare(kit, x, 0.7, z, 1.8, 0.15, p.core);
    kit.flash(x, 0.8, z, p.mid, 30, 0.3);
    kit.particles.emit(x, 0.6, z, { n: 34, spd: 5, up: 1, vy: 2, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.55, size: 0.3, grav: 9, drag: 1 });
    kit.particles.emit(x, 0.5, z, { n: 20, spd: 4, up: 0.8, vy: 1.5, col: rgbOf(p.yel), col2: rgbOf(p.edge), life: 0.6, size: 0.18, grav: 9 });
    wave(kit, x, z, 0.3, 2.5, 0.35, p, 0.2, 0.45);
  }

  /** Forgets the jars not seen since the last call (the next roll kicks its dust again). Once a frame. */
  retain(): void {
    for (const [id, f] of this.seen) {
      if (f === this.frame) continue;
      this.seen.delete(id);
      this.curling.delete(id);
    }
    this.frame++;
  }

  clear(): void {
    this.curling.clear();
    this.seen.clear();
  }
}
