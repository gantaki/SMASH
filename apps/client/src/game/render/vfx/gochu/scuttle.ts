// Side Scuttle: a crab's dash. Dust and pink drops kick out where he pushes off; behind him a trail of chili sauce is
// laid down as he goes: a glossy pink strip with streaks along the run, cream sheen and pepper flecks, its rim lit. While
// the trail lasts, small licks of heat and a few wisps of steam rise from it; an enemy in it burns (the burns of his
// kit, index.ts). No streak follows his body: the sauce on the floor is the trace.

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { smokeTexture } from "../light.ts";
import { DUST } from "./pinch.ts";
import { STEAM, per, rgbOf, sauce, sauceGeos, wave, type Pal, type Sauce } from "./parts.ts";

/** The strip's half width, as a share of the trail's zone radius: the sauce itself, inside the area that burns. */
const WIDTH = 0.78;
/** Seconds the strip takes to fade at the end of its zones' time. */
const FADE = 0.4;

interface Strip {
  mesh: Sauce;
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  len: number;
  reach: number;
  t: number;
  life: number;
  p: Pal;
}

export class Scuttle {
  private readonly strips = new Set<Strip>();
  /** The strip each dashing unit is laying down. */
  private readonly laying = new Map<number, Strip>();
  /** Where each unit pushed off, until its dash is seen. */
  private readonly starts = new Map<number, { x: number; z: number }>();

  constructor(private readonly kit: Kit) {}

  /** Unit `id` pushes off from (x, z) toward (dx, dz). */
  launch(id: number, x: number, z: number, dx: number, dz: number, p: Pal, visible: boolean): void {
    this.starts.set(id, { x, z });
    if (!visible) return;
    const kit = this.kit;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rand(-0.2, 0.2);
      kit.puff(x + Math.cos(a) * 0.4, 0.35, z + Math.sin(a) * 0.4, { v: new THREE.Vector3(Math.cos(a) * 2, 0.5, Math.sin(a) * 2), life: 0.8, s0: 0.6, s1: 1.6, tint: DUST, opacity: 0.3, map: smokeTexture() });
    }
    wave(kit, x, z, 0.3, 1.4, 0.28, p, 0.2, 0.7);
    kit.particles.emit(x, 0.4, z, { n: 14, spd: 4, dx: -dx, dz: -dz, cone: 0.8, up: 0.5, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.35, size: 0.24, grav: 6 });
  }

  /**
   * Unit `id` dashing, drawn at (x, z), at (vx, vz) for `total` seconds: its strip is laid down to where it is. The
   * trail's zones are `radius` wide and last `life` seconds.
   */
  dash(id: number, x: number, z: number, vx: number, vz: number, total: number, radius: number, life: number, p: Pal, dt: number): void {
    let s = this.laying.get(id);
    if (!s) {
      const start = this.starts.get(id) ?? { x, z };
      this.starts.delete(id);
      const speed = Math.hypot(vx, vz) || 1;
      const len = Math.max(0.5, speed * total);
      const dx = vx / speed;
      const dz = vz / speed;
      const r = radius * WIDTH;
      const mesh = sauce(r, p, { len: len / 2, stretch: 2.6, fleck: 1, wob: 0.45, glow: 1.2, op: 0.88 });
      mesh.position.set(start.x + (dx * len) / 2, 0.035, start.z + (dz * len) / 2);
      mesh.rotation.y = Math.atan2(dx, dz);
      mesh.material.uniforms.uReveal!.value = 0.05;
      this.kit.group.add(mesh);
      s = { mesh, x0: start.x, z0: start.z, dx, dz, len, reach: 0, t: 0, life, p };
      this.strips.add(s);
      this.laying.set(id, s);
    }
    const along = (x - s.x0) * s.dx + (z - s.z0) * s.dz;
    s.reach = Math.max(s.reach, Math.min(1, along / s.len));
    // The capsule's ends are round: the reveal runs over its full length, its rounded ends included.
    const r = s.mesh.scale.x;
    s.mesh.material.uniforms.uReveal!.value = (r + s.reach * s.len) / (s.len + 2 * r) + 0.03;
    for (let i = per(dt, 2); i-- > 0; ) this.kit.particles.emit(x - s.dx * 0.4, 0.3, z - s.dz * 0.4, { spd: 1.5, dx: -s.dx, dz: -s.dz, cone: 1, up: 0.5, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.3, size: 0.2, grav: 4 });
  }

  /** Every frame, after the dashes: the strips simmer, and fade at the end of their time. `dashing`: units dashing now. */
  update(dashing: ReadonlySet<number>, time: number, dt: number): void {
    const kit = this.kit;
    for (const id of this.laying.keys()) if (!dashing.has(id)) this.laying.delete(id);
    for (const s of this.strips) {
      s.t += dt;
      const u = s.mesh.material.uniforms;
      u.uTime!.value = time;
      u.uA!.value = s.t < s.life ? 1 : Math.max(0, 1 - (s.t - s.life) / FADE);
      if (s.t < s.life) {
        const p = s.p;
        const side = s.mesh.scale.x * 0.7;
        for (let i = per(dt, 2); i-- > 0; ) {
          const q = rand(0, s.reach * s.len);
          const o = rand(-side, side);
          kit.particles.emit(s.x0 + s.dx * q + s.dz * o, 0.08, s.z0 + s.dz * q - s.dx * o, { spd: 0.1, vy: 1.1, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.5, size: 0.2, size1: 0.04 });
        }
        for (let i = per(dt, 0.08); i-- > 0; ) {
          const q = rand(0, s.reach * s.len);
          const o = rand(-side, side);
          kit.puff(s.x0 + s.dx * q + s.dz * o, 0.3, s.z0 + s.dz * q - s.dx * o, { v: new THREE.Vector3(rand(-0.3, 0.3), 1, rand(-0.3, 0.3)), life: 1.2, s0: 0.4, s1: 1.3, tint: STEAM, opacity: 0.22, lift: 0.6, map: smokeTexture() });
        }
        kit.glow(s.x0 + s.dx * s.reach * s.len * 0.5, 0.6, s.z0 + s.dz * s.reach * s.len * 0.5, p.mid, 5);
      }
      if (s.t >= s.life + FADE) this.drop(s);
    }
  }

  private drop(s: Strip): void {
    s.mesh.removeFromParent();
    s.mesh.material.dispose();
    for (const g of sauceGeos(s.mesh)) g.dispose();
    this.strips.delete(s);
  }

  clear(): void {
    for (const s of this.strips) this.drop(s);
    this.laying.clear();
    this.starts.clear();
  }
}
