// Cairn's Raise Wall: the effects around the wall (the wall itself is World's, his stone texture on plain blocks). As
// it comes up, a seam of his light runs out along its line from the middle, the ground at its foot cracks (lit, then
// dark for as long as the wall stands), dust is squeezed out to both sides, grit falls from its top. When it goes, the
// cracks fade and dust rolls off its foot.

import * as THREE from "three";
import { rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { chipMaterial, chips, crackLine, dustLine, earthPalette, fling, mats, motes, setSplit, splitMesh, ROCK, type FloorMesh, type FlingItem } from "./earth.ts";

/** Seconds: the seam runs out along the line, the foot's cracks light up and cool. */
const SEAM_TIME = 0.35;
const FOOT = { open: 0.1, cool: 0.6, fade: 0.4 };
/** The foot's cracks reach this far out from the wall, across it (m). */
const FOOT_DEPTH = 0.85;
/** Height the wall's top stands at, where grit falls from (World's WALL_HEIGHT). */
const TOP = 1.6;

export interface WallLine {
  x: number;
  z: number;
  /** Unit vector along the wall. */
  ux: number;
  uz: number;
  halfWidth: number;
}

interface Hold {
  foot: FloorMesh;
  line: WallLine;
  t: number;
}

export class RaiseWall {
  private readonly holds = new Map<number, Hold>();

  constructor(private readonly kit: Kit) {}

  /** Wall `id` came up along `w`. */
  raise(id: number, w: WallLine, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const pal = earthPalette(col, hex);
    const yaw = Math.atan2(w.ux, w.uz);
    for (const s of [1, -1]) {
      const seam = crackLine(pal, w.halfWidth + 0.2, 0.8);
      seam.position.set(w.x, 0.05, w.z);
      seam.rotation.y = yaw + (s < 0 ? Math.PI : 0);
      kit.fade(seam, mats(seam), SEAM_TIME + 0.4, (k) => {
        const t = k * (SEAM_TIME + 0.4);
        const u = seam.material.uniforms;
        u.uK!.value = Math.min(1, t / 0.12);
        u.uCool!.value = Math.min(1, Math.max(0, (t - 0.12) / 0.4));
        u.uA!.value = 0.6;
      });
    }
    const foot = splitMesh(pal, 1, 0.5);
    foot.scale.set(w.halfWidth + 0.7, 1, FOOT_DEPTH);
    foot.position.set(w.x, 0.045, w.z);
    foot.rotation.y = yaw - Math.PI / 2;
    kit.group.add(foot);
    this.holds.get(id)?.foot.removeFromParent();
    this.holds.set(id, { foot, line: w, t: 0 });
    const ax = w.x - w.ux * (w.halfWidth + 0.1);
    const az = w.z - w.uz * (w.halfWidth + 0.1);
    const bx = w.x + w.ux * (w.halfWidth + 0.1);
    const bz = w.z + w.uz * (w.halfWidth + 0.1);
    dustLine(kit, ax, az, bx, bz, 12, { speed: 2.6, opacity: 0.4 });
    const grit: FlingItem[] = [];
    for (let i = 0; i < 10; i++) {
      const k = rand(-1, 1) * w.halfWidth;
      grit.push({ p: new THREE.Vector3(w.x + w.ux * k, TOP, w.z + w.uz * k), v: new THREE.Vector3(rand(-1.2, 1.2), rand(1, 3), rand(-1.2, 1.2)), s: rand(0.035, 0.065), life: rand(0.6, 0.9) });
    }
    fling(kit, grit, ROCK, chipMaterial());
    for (let i = 0; i < 6; i++) {
      const k = rand(-1, 1) * w.halfWidth;
      motes(kit, w.x + w.ux * k, 0.2, w.z + w.uz * k, 3, col, { spd: 1.2, vy: 2.2, up: 0, life: 0.5 });
    }
    kit.flash(w.x, 2.4, w.z, hex, 40, 0.3);
  }

  /** Whether wall `id` is drawn here (its crumbling is, too). */
  has(id: number): boolean {
    return this.holds.has(id);
  }

  /** The walls still standing (by id): the cracks at their feet hold; those gone fade, and dust rolls off. */
  retain(alive: Set<number>, dt: number): void {
    for (const [id, h] of this.holds) {
      h.t += dt;
      if (alive.has(id)) {
        setSplit(h.foot, h.t / FOOT.open, (h.t - FOOT.open) / FOOT.cool, 1, this.kit.time);
        continue;
      }
      this.holds.delete(id);
      this.crumble(h);
    }
  }

  private crumble(h: Hold): void {
    const kit = this.kit;
    const { line: w, foot } = h;
    foot.removeFromParent();
    kit.fade(foot, mats(foot), FOOT.fade, (k) => setSplit(foot, 2, 1, 1 - k, kit.time));
    dustLine(kit, w.x - w.ux * w.halfWidth, w.z - w.uz * w.halfWidth, w.x + w.ux * w.halfWidth, w.z + w.uz * w.halfWidth, 10, { speed: 1.6, opacity: 0.4, size: [0.8, 1.9] });
    chips(kit, w.x, 0.4, w.z, 8, chipMaterial(), { r: w.halfWidth * 0.8, speed: [1, 2.5], up: [2, 4], size: [0.08, 0.15] });
  }

  clear(): void {
    for (const h of this.holds.values()) {
      h.foot.removeFromParent();
      for (const m of mats(h.foot)) m.dispose();
    }
    this.holds.clear();
  }
}
