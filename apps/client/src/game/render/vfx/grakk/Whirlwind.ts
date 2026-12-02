// Grakk's Whirlwind (a hybrid: the Spine loop, tick and end stay, the blades inside are Spine's). The code gives the
// spin its volume: a low smooth wall of gold wind round the edge of the area it hits (ray-marched, no flames), steel
// sparks torn off it along the spin, a light in its middle. On every tick a ring flares on the floor at the edge. At the
// end the wall opens outward and dies, a ring goes out and navy dust rolls off it.
// A danger: it is drawn whether or not the fog hides him.

import * as THREE from "three";
import { TAU, rand, type RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { earthRing } from "../earth.ts";
import { smokeTexture } from "../light.ts";
import { SMOKE, grakkPal, steel, wallShade, windWall, type WindWall } from "./parts.ts";

/** The wall: its middle at this share of the area's radius, its thickness (m), height (m), gain. */
const WALL = { at: 0.94, w: 0.38, h: 1.2, gain: 0.16 };
/** The dark band on the floor under the wall: its strength, how much wider than the wall. */
const SHADE = { a: 0.35, wide: 1.6 };
/** Seconds the wall takes to come up; seconds it takes to open and die at the end, and how fast it opens (m/s). */
const RISE = 0.15;
const OPEN = { dur: 0.4, speed: 2 };
/** Sparks a second torn off the wall; the light in its middle. */
const SPARK_RATE = 120;
const GLOW = 6;
/** A tick's ring: from and to (shares of the radius), seconds, alpha. */
const TICK = { r0: 0.84, r1: 1.03, dur: 0.2, a: 0.45 };

interface Spin {
  wall: WindWall;
  shade: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  x: number;
  z: number;
  r: number;
  t: number;
  col: [RGB, RGB];
  hex: THREE.ColorRepresentation;
  seen: boolean;
}

export class Whirlwind {
  private readonly spins = new Map<number, Spin>();

  constructor(private readonly kit: Kit) {}

  /** Unit `id` spins, drawn at (x, z), hitting everyone within `r` m. Every frame of the channel. */
  spin(id: number, x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, time: number, dt: number): void {
    const kit = this.kit;
    let s = this.spins.get(id);
    if (!s) {
      const pal = grakkPal(col, hex);
      const rmax = r + WALL.w * 2 + OPEN.speed * OPEN.dur;
      const wall = windWall(pal, rmax, WALL.h);
      const shade = wallShade(pal, rmax);
      wall.add(shade);
      shade.position.y = 0.03;
      kit.group.add(wall);
      this.spins.set(id, (s = { wall, shade, x, z, r, t: 0, col, hex, seen: true }));
    }
    s.t += dt;
    s.x = x;
    s.z = z;
    s.seen = true;
    this.set(s, r * WALL.at, Math.min(1, s.t / RISE), time);
    if (dt > 0) {
      for (let i = 0, n = Math.floor(dt * SPARK_RATE + Math.random()); i < n; i++) {
        const a = rand(0, TAU);
        kit.particles.emit(x + Math.cos(a) * r * WALL.at, rand(0.3, 1.3), z + Math.sin(a) * r * WALL.at, { spd: 9, dx: -Math.sin(a), dz: Math.cos(a), cone: 0.15, col: steel(col), col2: col[1], life: 0.25, size: 0.22, drag: 2 });
      }
    }
    kit.glow(x, 1.2, z, hex, GLOW);
  }

  private set(s: Spin, r: number, life: number, time: number): void {
    s.wall.position.set(s.x, 0, s.z);
    const u = s.wall.material.uniforms;
    u.uR!.value = r;
    u.uW!.value = WALL.w;
    u.uLife!.value = life;
    u.uGain!.value = WALL.gain;
    u.uTime!.value = time;
    const su = s.shade.material.uniforms;
    su.uR!.value = r;
    su.uW!.value = WALL.w * SHADE.wide;
    su.uA!.value = SHADE.a * life;
  }

  /** A tick of the spin at (x, z), radius `r`: a ring flares at the edge. */
  tick(x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    earthRing(this.kit, x, z, r * TICK.r0, r * TICK.r1, TICK.dur, grakkPal(col, hex), 0.2, TICK.a, 0.4);
  }

  /** Every frame, after the channels: a spin not drawn this frame is over: its wall opens outward and dies. */
  frame(): void {
    for (const [id, s] of this.spins) {
      if (s.seen) {
        s.seen = false;
        continue;
      }
      this.end(id, s);
    }
  }

  private end(id: number, s: Spin): void {
    const kit = this.kit;
    this.spins.delete(id);
    const r0 = s.r * WALL.at;
    kit.fade(s.wall, [s.wall.material, s.shade.material], OPEN.dur, (k) => this.set(s, r0 + k * OPEN.dur * OPEN.speed, 1 - k, kit.time), [s.wall.geometry]);
    earthRing(kit, s.x, s.z, s.r * 0.88, s.r * 1.4, 0.4, grakkPal(s.col, s.hex), 0.3, 0.8, 0.5);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rand(-0.2, 0.2);
      kit.puff(s.x + Math.cos(a) * s.r * 0.8, 0.35, s.z + Math.sin(a) * s.r * 0.8, { v: new THREE.Vector3(Math.cos(a) * 3, 0.5, Math.sin(a) * 3), life: 0.9, s0: 0.8, s1: 2, tint: SMOKE, opacity: 0.26, delay: rand(0, 0.06), map: smokeTexture() });
    }
  }

  clear(): void {
    for (const s of this.spins.values()) {
      s.wall.removeFromParent();
      s.wall.material.dispose();
      s.shade.material.dispose();
      s.wall.geometry.dispose();
    }
    this.spins.clear();
  }
}
