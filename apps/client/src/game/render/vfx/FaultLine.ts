// Cairn's Fault Line: the shock (the `faultLine` event) is a thin crack of his light running along the line, slabs of
// stone heaving up and leaning out on both sides behind its front, dust pushed out sideways, motes along the way. The
// furrow it leaves (a `furrow` obstacle, drawn here in place of a model) is a dark trench with ragged edges, his light
// flowing slowly along its floor and spilling from its lips; it opens when the obstacle does and closes when it goes.

import * as THREE from "three";
import { rand, type RGB } from "../gfx.ts";
import type { Obstacle } from "@smash/sim";
import type { Kit } from "./kit.ts";
import { crackLine, dust, dustLine, earthPalette, furrowMesh, heave, mats, motes, shardMaterial, stoneBox, type FloorMesh, type HeaveItem } from "./earth.ts";

/** Seconds: the crack's front runs the length of the line; it cools and is gone. */
const RUN = 0.16;
const CRACK_TIME = 1.2;
/** Slabs heave up beside the line every this many metres (a range), this far out to each side (m). */
const SLAB_STEP: [number, number] = [0.55, 0.8];
const SLAB_OUT: [number, number] = [0.6, 0.85];
const SLAB = stoneBox(1, 2, 0.45).translate(0, -1, 0);
/** Seconds the furrow takes to open and to close. */
const FURROW = { open: 0.12, close: 0.35 };

interface Hold {
  mesh: FloorMesh;
  t: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

export class FaultLine {
  private readonly furrows = new Map<number, Hold>();

  constructor(private readonly kit: Kit) {}

  /** The shock ran from (x0, z0) to (x1, z1). */
  play(x0: number, z0: number, x1: number, z1: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const pal = earthPalette(col, hex);
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    const yaw = Math.atan2(ux, uz);
    const crack = crackLine(pal, len, 1.2);
    crack.position.set(x0, 0.05, z0);
    crack.rotation.y = yaw;
    kit.fade(crack, mats(crack), CRACK_TIME, (k) => {
      const t = k * CRACK_TIME;
      const u = crack.material.uniforms;
      u.uK!.value = 1 - (1 - Math.min(1, t / RUN)) ** 2;
      u.uCool!.value = Math.min(1, Math.max(0, (t - RUN) / 0.7));
      u.uA!.value = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
    });
    const items: HeaveItem[] = [];
    for (let s = 0.5; s < len - 0.2; s += rand(...SLAB_STEP)) {
      for (const sd of [-1, 1]) {
        const out = rand(...SLAB_OUT) * sd;
        const along = s + rand(-0.15, 0.15);
        items.push({ x: x0 + ux * along - uz * out, z: z0 + uz * along + ux * out, h: rand(0.4, 0.6), w: rand(0.45, 0.65), yaw: yaw + (sd * Math.PI) / 2 + rand(-0.25, 0.25), tilt: rand(0.3, 0.55), t0: (s / len) * RUN });
      }
    }
    heave(kit, items, SLAB, shardMaterial(hex, 0.6), { rise: 0.06, hold: 0.16, sink: 0.34 });
    for (let i = 0; i < 8; i++) {
      const k = (i + 0.5) / 8;
      for (const sd of [-1, 1]) dust(kit, x0 + dx * k - uz * sd * 0.6, 0.3, z0 + dz * k + ux * sd * 0.6, new THREE.Vector3(-uz * sd * rand(1.8, 2.6), rand(0.4, 1), ux * sd * rand(1.8, 2.6)), 0.85, 0.6, 1.5, 0.36, k * RUN);
    }
    for (let i = 0; i < 6; i++) {
      const k = rand(0, 1);
      motes(kit, x0 + dx * k, 0.15, z0 + dz * k, 4, col, { spd: 3, up: 0.6, life: 0.3, jit: 0.4 });
    }
    kit.flash(x0 + dx / 2, 2.5, z0 + dz / 2, hex, 50, 0.3);
  }

  /** Draws furrow `f` this frame (its ends from the obstacle's box). */
  hold(f: Obstacle, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number): void {
    let h = this.furrows.get(f.id);
    // The box's long axis is (cos rot, sin rot), halfWidth long each way; halfDepth is half the trench's width.
    const ux = Math.cos(f.rot);
    const uz = Math.sin(f.rot);
    if (!h) {
      const len = f.halfWidth * 2;
      const mesh = furrowMesh(earthPalette(col, hex), len, f.halfDepth);
      const ax = f.x - ux * f.halfWidth;
      const az = f.z - uz * f.halfWidth;
      mesh.position.set(ax, 0.045, az);
      mesh.rotation.y = Math.atan2(ux, uz);
      this.kit.group.add(mesh);
      this.furrows.set(f.id, (h = { mesh, t: 0, ax, az, bx: f.x + ux * f.halfWidth, bz: f.z + uz * f.halfWidth }));
    }
    h.t += dt;
    const u = h.mesh.material.uniforms;
    u.uK!.value = 1 - (1 - Math.min(1, h.t / FURROW.open)) ** 2;
    u.uTime!.value = this.kit.time;
    if (dt > 0 && Math.random() < 0.3) {
      const k = rand(0.06, 0.94);
      this.kit.particles.emit(h.ax + (h.bx - h.ax) * k, 0.05, h.az + (h.bz - h.az) * k, { spd: 0, vy: 0.9, col: col[0], col2: col[1], life: 0.7, size: 0.14 });
    }
  }

  /** The furrows still open (by id); the others close, and dust rolls along them. */
  retain(alive: Set<number>): void {
    for (const [id, h] of this.furrows) {
      if (alive.has(id)) continue;
      this.furrows.delete(id);
      const m = h.mesh;
      m.removeFromParent();
      this.kit.fade(m, mats(m), FURROW.close, (k) => {
        m.material.uniforms.uA!.value = 1 - k;
        m.material.uniforms.uTime!.value = this.kit.time;
      });
      dustLine(this.kit, h.ax, h.az, h.bx, h.bz, 10, { speed: 0.9, opacity: 0.3, size: [0.6, 1.3] });
    }
  }

  clear(): void {
    for (const h of this.furrows.values()) {
      h.mesh.removeFromParent();
      for (const m of mats(h.mesh)) m.dispose();
    }
    this.furrows.clear();
  }
}
