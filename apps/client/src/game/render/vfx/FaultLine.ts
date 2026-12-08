// Cairn's Fault Line: the shock (the `faultLine` event) is a thin crack of his light running along the line, slabs of
// stone heaving up and leaning out on both sides behind its front, dust pushed out sideways, motes along the way. The
// furrow it leaves (a `furrow` obstacle, drawn here in place of a model) is a dark trench with ragged edges, a thin line
// of his light flowing along its floor; it opens when the obstacle does and closes when it goes. The slabs stand along
// it for as long as it is open and sink back into the ground as it closes.

import * as THREE from "three";
import { rand, type RGB } from "../gfx.ts";
import type { Obstacle } from "@smash/sim";
import type { Kit } from "./kit.ts";
import { crackLine, dust, dustLine, earthPalette, furrowMesh, mats, motes, shardMaterial, stoneBox, type FloorMesh, type HeaveItem } from "./earth.ts";

/**
 * Seconds: the crack's front runs the length of the line; it cools and is gone. The shock hits the whole line in one
 * tick (abilities.ts `faultLine`), and the shove that follows lasts 0.2 s: the front has to be at the far end within a
 * few frames, or the far enemy is thrown before the ground under them has split.
 */
const RUN = 0.05;
const CRACK_TIME = 1.2;
/** Slabs heave up beside the line every this many metres (a range), this far out to each side (m). */
const SLAB_STEP: [number, number] = [0.55, 0.8];
const SLAB_OUT: [number, number] = [0.6, 0.85];
const SLAB = stoneBox(1, 2, 0.45).translate(0, -1, 0);
/** Seconds the furrow takes to open and to close. */
const FURROW = { open: 0.12, close: 0.35 };
/** Seconds: a slab heaves up, and sinks back as the furrow closes; slabs whose furrow never opened sink after LONELY. */
const SLAB_TIME = { rise: 0.06, sink: 0.4 };
const LONELY = 1;
/** A furrow takes the slabs of the shock whose middle is this near its own (m). */
const LINK = 1.5;
/** The glow in the slabs' cracks. */
const SLAB_GLOW = 0.45;

/** The slabs of one shock: they stand while its furrow is open. */
interface Slabs {
  im: THREE.InstancedMesh;
  items: (HeaveItem & { y: number })[];
  t: number;
  mx: number;
  mz: number;
  /** The furrow they stand along, once it has opened (-1 before). */
  furrow: number;
  /** Seconds since they began to sink (-1: standing). */
  sink: number;
}

const O = new THREE.Object3D();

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
  private readonly slabs: Slabs[] = [];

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
    const items: Slabs["items"] = [];
    for (let s = 0.5; s < len - 0.2; s += rand(...SLAB_STEP)) {
      for (const sd of [-1, 1]) {
        const out = rand(...SLAB_OUT) * sd;
        const along = s + rand(-0.15, 0.15);
        const x = x0 + ux * along - uz * out;
        const z = z0 + uz * along + ux * out;
        items.push({ x, z, y: 0, h: rand(0.4, 0.6), w: rand(0.45, 0.65), yaw: yaw + (sd * Math.PI) / 2 + rand(-0.25, 0.25), tilt: rand(0.3, 0.55), t0: (s / len) * RUN });
      }
    }
    if (items.length) {
      const im = new THREE.InstancedMesh(SLAB, shardMaterial(hex, SLAB_GLOW), items.length);
      im.frustumCulled = false;
      kit.group.add(im);
      const set: Slabs = { im, items, t: 0, mx: x0 + dx / 2, mz: z0 + dz / 2, furrow: -1, sink: -1 };
      this.slabs.push(set);
      this.place(set);
    }
    for (let i = 0; i < 8; i++) {
      const k = (i + 0.5) / 8;
      for (const sd of [-1, 1]) dust(kit, x0 + dx * k - uz * sd * 0.6, 0.3, z0 + dz * k + ux * sd * 0.6, new THREE.Vector3(-uz * sd * rand(1.8, 2.6), rand(0.4, 1), ux * sd * rand(1.8, 2.6)), 0.85, 0.6, 1.5, 0.36, k * RUN);
    }
    for (let i = 0; i < 6; i++) {
      const k = rand(0, 1);
      motes(kit, x0 + dx * k, 0.15, z0 + dz * k, 4, col, { spd: 3, up: 0.6, life: 0.3, jit: 0.4 });
    }
  }

  /** Moves the slabs: up behind the shock's front, standing, sinking. Call every frame. */
  update(dt: number): void {
    for (let i = this.slabs.length - 1; i >= 0; i--) {
      const set = this.slabs[i]!;
      set.t += dt;
      if (set.sink < 0 && set.furrow < 0 && set.t > LONELY) set.sink = 0;
      if (set.sink >= 0) set.sink += dt;
      if (set.sink >= SLAB_TIME.sink) {
        set.im.removeFromParent();
        set.im.dispose();
        this.slabs.splice(i, 1);
        continue;
      }
      this.place(set);
    }
  }

  private place(set: Slabs): void {
    const down = set.sink < 0 ? 0 : (set.sink / SLAB_TIME.sink) ** 2;
    set.items.forEach((it, i) => {
      const q = set.t - it.t0;
      const up = (q <= 0 ? 0 : 1 - (1 - Math.min(1, q / SLAB_TIME.rise)) ** 3) * (1 - down);
      O.position.set(it.x, it.y - 1.1 * it.h + up * it.h * 0.95, it.z);
      O.rotation.set(it.tilt, it.yaw, 0, "YXZ");
      O.scale.set(it.w, it.h, it.w * 0.8);
      O.updateMatrix();
      set.im.setMatrixAt(i, O.matrix);
    });
    set.im.instanceMatrix.needsUpdate = true;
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
      // The slabs of the shock that cut it stand along it from now on.
      const set = this.slabs.find((s) => s.furrow < 0 && s.sink < 0 && Math.hypot(s.mx - f.x, s.mz - f.z) < LINK);
      if (set) set.furrow = f.id;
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
      for (const set of this.slabs) if (set.furrow === id && set.sink < 0) set.sink = 0;
    }
  }

  clear(): void {
    for (const h of this.furrows.values()) {
      h.mesh.removeFromParent();
      for (const m of mats(h.mesh)) m.dispose();
    }
    this.furrows.clear();
    for (const set of this.slabs) {
      set.im.removeFromParent();
      set.im.dispose();
    }
    this.slabs.length = 0;
  }
}
