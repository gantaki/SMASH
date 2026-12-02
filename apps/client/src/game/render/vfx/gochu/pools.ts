// The liquids his zones leave on the floor, drawn from the zones themselves (where, how wide, how far into their time):
// the Kimchi Jar's brine (see-through, pepper flecks, fizzing) and Crab Ramen's broth (red, noodles in it, cream sheen,
// turning slowly, bubbles swelling and popping, steam rising). They spill out fast and fade in their last half second.

import * as THREE from "three";
import { rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { bubble, easeOut3, per, rgbOf, sauce, steam, type Pal, type Sauce, type SauceOpts } from "./parts.ts";

export interface PoolLook {
  sauce: SauceOpts;
  /** Seconds to spill out to its full radius, and the share of it it starts from. */
  spill: number;
  from: number;
  /** Bubbles, steam and fizz motes a frame at 60 fps (per 2.5 m of radius), and the lamp over it. */
  bubbles: number;
  steam: number;
  fizz: number;
  glow: number;
}

/** The Kimchi Jar's brine: see-through, flecked with pepper, fizzing. */
export const BRINE: PoolLook = { sauce: { fleck: 1, wob: 0.45, glow: 0.45, op: 0.62, flow: 0.04, sheen: 0.3 }, spill: 0.25, from: 0.3, bubbles: 0.12, steam: 0, fizz: 0.3, glow: 0 };
/** Crab Ramen's broth: red, noodles in it, cream sheen, simmering. */
export const BROTH: PoolLook = { sauce: { noodle: 1, noodleF: 10, fleck: 0.3, wob: 0.3, glow: 0.9, flow: 0.07, op: 0.95, sheen: 0.6 }, spill: 0.3, from: 0.25, bubbles: 0.22, steam: 0.3, fizz: 0, glow: 10 };

/** Seconds a pool takes to fade at the end of its zone's time. */
const FADE = 0.5;

interface Pool {
  mesh: Sauce;
  look: PoolLook;
  seen: number;
}

export class Pools {
  private readonly pools = new Map<number, Pool>();
  private frame = 0;

  constructor(private readonly kit: Kit) {}

  /** Zone `id` at (x, z), `radius` wide, `time` of `duration` seconds in. Every frame. */
  hold(id: number, x: number, z: number, radius: number, time: number, duration: number, look: PoolLook, p: Pal, dt: number): void {
    const kit = this.kit;
    let pool = this.pools.get(id);
    if (!pool) {
      const mesh = sauce(radius, p, look.sauce);
      mesh.rotation.y = rand(0, Math.PI * 2);
      kit.group.add(mesh);
      this.pools.set(id, (pool = { mesh, look, seen: 0 }));
    }
    pool.seen = this.frame;
    const m = pool.mesh;
    m.position.set(x, 0.035, z);
    m.scale.setScalar(radius * (look.from + (1 - look.from) * easeOut3(time / look.spill)));
    const u = m.material.uniforms;
    u.uTime!.value = kit.time;
    const left = duration - time;
    u.uA!.value = Math.max(0, Math.min(1, left / FADE));
    if (left < FADE + 0.3) return;
    const area = radius / 2.5;
    for (let i = per(dt, look.bubbles * area); i-- > 0; ) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0.15, 0.85) * radius;
      bubble(kit, x + Math.cos(a) * r, z + Math.sin(a) * r, rand(0.18, 0.4), p);
    }
    for (let i = per(dt, look.steam * area); i-- > 0; ) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0, 0.8) * radius;
      steam(kit, x + Math.cos(a) * r, 0.3, z + Math.sin(a) * r, 0.7, 2.2, { life: 1.6, op: 0.24, v: new THREE.Vector3(rand(-0.2, 0.2), 1.1, rand(-0.2, 0.2)) });
    }
    for (let i = per(dt, look.fizz * area); i-- > 0; ) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0, 0.8) * radius;
      kit.particles.emit(x + Math.cos(a) * r, 0.1, z + Math.sin(a) * r, { spd: 0.1, vy: 0.9, col: rgbOf(p.core), col2: rgbOf(p.yel), life: 0.4, size: 0.14 });
    }
    if (look.glow > 0) kit.glow(x, 0.8, z, p.mid, look.glow);
  }

  /** Drops the pools whose zones are gone. Once a frame, after the holds. */
  retain(): void {
    for (const [id, pool] of this.pools) if (pool.seen !== this.frame) this.drop(id, pool);
    this.frame++;
  }

  private drop(id: number, pool: Pool): void {
    pool.mesh.removeFromParent();
    pool.mesh.material.dispose();
    this.pools.delete(id);
  }

  clear(): void {
    for (const [id, pool] of this.pools) this.drop(id, pool);
  }
}
