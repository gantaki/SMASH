// Phalena's Moonpollen (code effect `hush_moonpollen`). The wind-up and the falling seed are the ground telegraph's
// (the filling circle). It settles in a soft flare and a puff of pale pollen; then, for as long as it heals, it hangs
// over the circle as a low cloud of pollen with her lantern light deep in it (Flit's cloud, the one ray-marched volume),
// a pool of light on the floor whose rim is the reach of the heal, pollen sifting down through it. Every tick of the
// heal: a quiet ring breathed in from the rim and motes rising off the friends inside (their healing numbers are the
// interface's). It thins away over its last moments.

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { count, dustCloud, easeOut, lightPool, mats, motes, setU, wave, type Dust, type FloorMesh, type Pal, type Pools } from "./parts.ts";

/** The cloud: its light (gain), how it rolls, how thick, how high it hangs and how flat (shares of the radius). */
const CLOUD = { gain: 0.22, flow: 0.18, dens: 0.75, alpha: 0.7, y: 0.75, flat: 0.55 };
/** The pool of light under it: how strong, how fed its light looks, its body. */
const POOL = { a: 0.75, k: 0.45, body: 0.6 };
/** Seconds it takes to come in, and to thin away at the end. */
const FADE = { in: 0.18, out: 0.45 };
/** Pollen sifting down through it, a second (for a 2 m circle; more for a wider one). */
const SIFT = 34;

interface View {
  cloud: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  pool: FloorMesh;
  x: number;
  z: number;
  r: number;
  s: number;
  frame: number;
  p: Pal;
}

export class Moonpollen {
  private readonly views = new Map<number, View>();
  /** Clouds built once and reused. */
  private readonly spare: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>[] = [];

  constructor(
    private readonly kit: Kit,
    private readonly pools: Pools,
  ) {}

  /** It settled at (x, z), radius `r`: a soft flare, a puff of pale pollen, a ring out to its reach. */
  burst(x: number, z: number, r: number, p: Pal, d: Dust): void {
    this.pools.glow.flare(x, 0.6, z, r * 1.2, 0.3, p.hot);
    wave(this.kit, p, x, z, r * 0.3, r, 0.4, 0.22, 0.55);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + rand(-0.3, 0.3);
      const q = r * rand(0.2, 0.6);
      this.pools.ash.puff(x + Math.cos(a) * q, rand(0.3, 0.9), z + Math.sin(a) * q, Math.cos(a) * 0.9, 0.15, Math.sin(a) * 0.9, rand(0.9, 1.2), 0.7, 1.5, 0.35, i % 2 ? d.light : d.dust);
    }
    motes(this.kit, p, x, 0.8, z, { n: 26, spd: 2.2, up: 0.5, vy: 0.5, drag: 2.4, life: 1, size: 0.15, jit: r * 0.5, col2: p.fox });
  }

  /** Moonburst sends a sharp front of light and pollen out along the knockback. */
  explode(x: number, z: number, r: number, p: Pal): void {
    this.pools.glow.flare(x, 0.6, z, r * 1.6, 0.18, p.hot);
    wave(this.kit, p, x, z, 0.1, r, 0.22, 0.38, 0.95);
    wave(this.kit, p, x, z, 0.3, r, 0.36, 0.12, 0.65);
    for (let i = 0; i < 16; i++) {
      const a = TAU * i / 16;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      this.kit.particles.emit(x + dx * 0.3, 0.45, z + dz * 0.3, {
        n: 4, spd: r * 4, dx, dz, cone: 0.15, col: p.pale, col2: p.fox, life: 0.38, size: 0.22, drag: 3,
      });
    }
  }

  /** A tick of the heal: a ring breathed in from the rim; `friends` inside, where each is, gets motes rising. */
  tick(x: number, z: number, r: number, friends: readonly { x: number; z: number }[], p: Pal): void {
    wave(this.kit, p, x, z, r, r * 0.35, 0.4, 0.16, 0.35);
    for (const f of friends) motes(this.kit, p, f.x, 0.9, f.z, { n: 7, spd: 0.5, vy: 1.1, col2: p.fox, life: 0.8, size: 0.15, jit: 0.45 });
  }

  /** Cloud `id` hangs at (x, z), radius `r`, `left` of `total` seconds still to go: every frame it is in the sim. */
  hold(id: number, x: number, z: number, r: number, left: number, total: number, p: Pal, frame: number, time: number, dt: number): void {
    let v = this.views.get(id);
    if (!v) {
      const cloud = this.spare.pop() ?? dustCloud(p, CLOUD);
      const pool = lightPool(p, r, { body: POOL.body });
      setU(pool, "uFill", 1);
      setU(pool, "uK", POOL.k);
      this.kit.group.add(cloud, pool);
      cloud.visible = true;
      this.views.set(id, (v = { cloud, pool, x, z, r, s: 0, frame, p }));
    } else v.s += dt;
    v.frame = frame;
    const life = Math.min(1, v.s / FADE.in) * Math.min(1, Math.max(0, left / Math.min(FADE.out, total)));
    v.pool.position.set(x, 0.04, z);
    setU(v.pool, "uA", POOL.a * life);
    setU(v.pool, "uTime", time);
    const u = v.cloud.material.uniforms;
    u.uTime!.value = time;
    u.uA!.value = CLOUD.alpha * life;
    const grow = r * (0.8 + 0.2 * easeOut(v.s / 0.4));
    v.cloud.position.set(x, CLOUD.y, z);
    v.cloud.scale.set(grow, grow * CLOUD.flat, grow);
    for (let n = count(SIFT * (r / 2) ** 2 * life, dt); n > 0; n--) {
      const a = rand(0, TAU);
      const q = Math.sqrt(Math.random()) * r * 0.85;
      motes(this.kit, p, x + Math.cos(a) * q, rand(0.5, 1.4), z + Math.sin(a) * q, { spd: 0.05, vy: -0.25, life: 1, size: rand(0.11, 0.15), drag: 0, col2: p.fox });
    }
  }

  /** After the holds of a frame: takes down the clouds not held (gone from the sim, or hidden). */
  endFrame(frame: number): void {
    for (const [id, v] of this.views) if (v.frame !== frame) this.drop(id, v);
  }

  private drop(id: number, v: View): void {
    this.kit.group.remove(v.cloud, v.pool);
    v.cloud.visible = false;
    this.spare.push(v.cloud);
    for (const m of mats(v.pool)) m.dispose();
    this.views.delete(id);
  }

  clear(): void {
    for (const [id, v] of this.views) this.drop(id, v);
  }

  warm(p: Pal, d: Dust): void {
    this.explode(0, 0, 2, p);
    this.burst(0, 0, 2, p, d);
    this.hold(-1, 0, 0, 2, 1, 2, p, 0, 0, 0.1);
    this.tick(0, 0, 2, [{ x: 0.5, z: 0 }], p);
    this.endFrame(1);
  }
}
