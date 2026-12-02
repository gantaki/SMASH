// Cairn's Ram and its EX, Landslide: a charge along the ground (the champion's `dash` state). Under him a bow wave of his
// light runs over the ground (an arc ahead and two wake arms, its noise pinned to the ground), behind him a dark scrape
// and a trail of sandstone dust. Catching someone: a flash and motes. Landslide adds a ram of stone slabs closed in
// front of him, a crack that runs along his path, and shards heaving up behind him; at the end the slabs fly apart.

import * as THREE from "three";
import { rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { ROCK, crackLine, dust, dustRing, earthPalette, earthRing, fling, heave, mats, motes, plowMesh, shardMaterial, stoneBox, stoneMaterial, trackMesh, type FloorMesh, type FlingItem, type HeaveItem } from "./earth.ts";

/** Longest path drawn (m): longer than any charge, the scrape and crack are revealed along it. */
const PATH = 12;
/** Seconds the scrape and the crack linger after the charge, the bow wave fades. */
const LINGER = { track: 0.9, crack: 1.2, plow: 0.18 };
/** Landslide's ram: how many slabs, how far in front (m), their spread (radians apart). */
const RAM = { n: 5, out: 0.85, spread: 0.42 };
/** Landslide: a pair of shards heaves up every this many metres of the path. */
const HEAVE_STEP = 0.75;
const SLAB = stoneBox(0.62, 1.5, 0.24);

interface Hold {
  pal: Record<string, THREE.IUniform>;
  col: [RGB, RGB];
  hex: THREE.ColorRepresentation;
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  run: number;
  ex: boolean;
  plow: FloorMesh;
  track: FloorMesh;
  crack?: FloorMesh;
  plates?: THREE.InstancedMesh;
  heaved: number;
  x: number;
  z: number;
}

const O = new THREE.Object3D();

export class Ram {
  private readonly holds = new Map<number, Hold>();
  private slabMat: THREE.MeshToonMaterial | null = null;

  constructor(private readonly kit: Kit) {}

  private slab(hex: THREE.ColorRepresentation): THREE.MeshToonMaterial {
    return (this.slabMat ??= stoneMaterial(0xffffff, hex, 0.8));
  }

  /** Unit `id` is charging, drawn at (x, z), heading (dx, dz) (unit); `ex`: Landslide. Call every frame of the charge. */
  hold(id: number, x: number, z: number, dx: number, dz: number, ex: boolean, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number): void {
    const kit = this.kit;
    let h = this.holds.get(id);
    if (!h) {
      const pal = earthPalette(col, hex);
      const yaw = Math.atan2(dx, dz);
      const plow = plowMesh(pal, ex ? 1.25 : 1);
      const track = trackMesh(pal, PATH, ex ? 0.7 : 0.55);
      track.position.set(x, 0.03, z);
      track.rotation.y = yaw;
      kit.group.add(plow, track);
      h = { pal, col, hex, x0: x, z0: z, dx, dz, run: 0, ex, plow, track, heaved: 0, x, z };
      if (ex) {
        h.crack = crackLine(pal, PATH, 1);
        h.crack.position.set(x, 0.05, z);
        h.crack.rotation.y = yaw;
        h.plates = new THREE.InstancedMesh(SLAB, this.slab(hex), RAM.n);
        h.plates.frustumCulled = false;
        kit.group.add(h.crack, h.plates);
        motes(kit, x, 0.3, z, 16, col, { spd: 2, vy: 1.5, life: 0.4 });
      }
      earthRing(kit, x, z, 0.3, 1.2, 0.22, pal, 0.2, 0.6);
      this.holds.set(id, h);
    }
    h.x = x;
    h.z = z;
    h.run = Math.hypot(x - h.x0, z - h.z0);
    const yaw = Math.atan2(h.dx, h.dz);
    h.plow.position.set(x + h.dx * 0.2, 0.05, z + h.dz * 0.2);
    h.plow.rotation.y = yaw;
    const pu = h.plow.material.uniforms;
    pu.uA!.value = Math.min(1, (pu.uA!.value as number) + dt / 0.04) * (ex ? 0.8 : 0.65);
    pu.uDist!.value = h.run;
    pu.uTime!.value = kit.time;
    h.track.material.uniforms.uK!.value = h.run / PATH;
    if (h.crack) h.crack.material.uniforms.uK!.value = h.run / PATH;
    if (dt > 0) {
      for (let i = 0; i < (ex ? 2 : 1); i++) dust(kit, x - h.dx * 0.7 + rand(-0.6, 0.6), 0.3, z - h.dz * 0.7 + rand(-0.6, 0.6), new THREE.Vector3(rand(-1.2, 1.2) - h.dx * 1.5, rand(0.5, 1.1), rand(-1.2, 1.2) - h.dz * 1.5), 0.8, 0.5, ex ? 1.8 : 1.4, 0.32);
      for (const s of [-1, 1]) kit.particles.emit(x - h.dz * s * 0.8, 0.25, z + h.dx * s * 0.8, { spd: 3, dx: -h.dz * s, dz: h.dx * s, cone: 0.4, up: 0.3, col: col[0], col2: col[1], life: 0.3, size: 0.18, drag: 3 });
      kit.glow(x, 1, z, hex, 30);
    }
    if (h.plates) {
      for (let i = 0; i < RAM.n; i++) {
        const a = yaw + (i - (RAM.n - 1) / 2) * RAM.spread;
        O.position.set(x + Math.sin(a) * RAM.out, 0.05, z + Math.cos(a) * RAM.out);
        O.rotation.set(-0.22, a, 0, "YXZ");
        O.scale.set(1.1, 0.95, 1.1);
        O.updateMatrix();
        h.plates.setMatrixAt(i, O.matrix);
      }
      h.plates.instanceMatrix.needsUpdate = true;
      const items: HeaveItem[] = [];
      while (h.heaved < Math.floor(h.run / HEAVE_STEP)) {
        h.heaved++;
        const d = h.heaved * HEAVE_STEP;
        for (const s of [-1, 1]) {
          const side = rand(0.9, 1.25) * s;
          items.push({ x: h.x0 + h.dx * d - h.dz * side, z: h.z0 + h.dz * d + h.dx * side, h: rand(0.45, 0.75), w: rand(0.22, 0.32), yaw: yaw + (s * Math.PI) / 2, tilt: rand(0.35, 0.6), t0: 0.03 });
        }
      }
      heave(kit, items, ROCK, shardMaterial(hex, 0.9), { rise: 0.07, hold: 0.25, sink: 0.4 });
    }
  }

  /** The charge caught someone at (x, z). */
  hit(x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    motes(this.kit, x, 1.1, z, 16, col, { spd: 5, up: 0.5, life: 0.3 });
    this.kit.flash(x, 2.2, z, hex, 40, 0.2);
  }

  /** The charges still going (by unit id); the others end: the bow wave fades, the scrape lingers, the ram flies apart. */
  retain(alive: Set<number>): void {
    for (const [id, h] of this.holds) {
      if (alive.has(id)) continue;
      this.holds.delete(id);
      this.end(h);
    }
  }

  private end(h: Hold): void {
    const kit = this.kit;
    const { plow, track, crack, plates } = h;
    for (const m of [plow, track, crack, plates]) m?.removeFromParent();
    const a0 = plow.material.uniforms.uA!.value as number;
    kit.fade(plow, mats(plow), LINGER.plow, (k) => (plow.material.uniforms.uA!.value = a0 * (1 - k)));
    kit.fade(track, mats(track), LINGER.track, (k) => (track.material.uniforms.uA!.value = 1 - k * k));
    if (crack) {
      kit.fade(crack, mats(crack), LINGER.crack, (k) => {
        const u = crack.material.uniforms;
        u.uCool!.value = Math.min(1, k * 2);
        u.uA!.value = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      });
    }
    earthRing(kit, h.x, h.z, 0.3, 2, 0.32, h.pal, 0.25, 0.9);
    dustRing(kit, h.x, h.z, 0.6, 8, { speed: 2, life: 0.8, size: [0.6, 1.5] });
    if (plates) {
      const yaw = Math.atan2(h.dx, h.dz);
      const items: FlingItem[] = [];
      for (let i = 0; i < RAM.n; i++) {
        const a = yaw + (i - (RAM.n - 1) / 2) * RAM.spread;
        items.push({ p: new THREE.Vector3(h.x + Math.sin(a) * RAM.out, 0.8, h.z + Math.cos(a) * RAM.out), v: new THREE.Vector3(Math.sin(a) * rand(3, 5), rand(4, 6), Math.cos(a) * rand(3, 5)), s: new THREE.Vector3(1, 0.9, 1), life: rand(0.8, 1), floor: 0.12 });
      }
      fling(kit, items, SLAB, this.slab(h.hex));
      plates.dispose();
    }
  }

  clear(): void {
    for (const h of this.holds.values()) {
      for (const m of [h.plow, h.track, h.crack]) {
        if (!m) continue;
        m.removeFromParent();
        for (const mat of mats(m)) mat.dispose();
      }
      h.plates?.removeFromParent();
      h.plates?.dispose();
    }
    this.holds.clear();
  }
}
