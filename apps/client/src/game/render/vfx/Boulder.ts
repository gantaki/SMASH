// Cairn's Boulder, around the companion's own model: called out, a ring of his light closes in on it; rolling, it
// presses a scrape into the ground (a new one after each bounce) and trails sandstone dust and motes; a bounce throws
// grit and a ring; curled up as cover, a thud of dust and a ring.

import * as THREE from "three";
import { rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { chipMaterial, chips, dust, dustRing, earthPalette, earthRing, mats, motes, trackMesh, type FloorMesh } from "./earth.ts";

/** The scrape is drawn along this long a strip and revealed as it rolls (m); it fades over this many seconds after. */
const PATH = 16;
const TRACK_FADE = 0.9;
/** A new scrape starts when the roll turns more than this (radians). */
const TURN = 0.3;

interface Hold {
  track: FloorMesh;
  x0: number;
  z0: number;
  yaw: number;
  /** Where it was last drawn, in whose colours: a roll that ends in cover thuds down there. */
  x: number;
  z: number;
  col: [RGB, RGB];
  hex: THREE.ColorRepresentation;
}

export class Boulder {
  private readonly holds = new Map<number, Hold>();

  constructor(private readonly kit: Kit) {}

  /** Called out at (x, z): it curls up. */
  summon(x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    earthRing(this.kit, x, z, 1.5, 0.55, 0.3, earthPalette(col, hex), 0.18, 0.7);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      dust(this.kit, x + Math.cos(a) * 0.9, 0.25, z + Math.sin(a) * 0.9, new THREE.Vector3(-Math.sin(a) * 1.5, 0.5, Math.cos(a) * 1.5), 0.6, 0.5, 1.1, 0.28);
    }
  }

  /** Companion `id` is rolling at (x, z) with velocity (vx, vz). Call every frame of the roll. */
  hold(id: number, x: number, z: number, vx: number, vz: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number): void {
    const sp = Math.hypot(vx, vz);
    if (sp < 0.1) return;
    const yaw = Math.atan2(vx, vz);
    let h = this.holds.get(id);
    const turned = h && Math.abs(Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw))) > TURN;
    if (!h || turned) {
      if (h) this.fadeTrack(h);
      const track = trackMesh(earthPalette(col, hex), PATH, 0.5);
      track.position.set(x, 0.03, z);
      track.rotation.y = yaw;
      this.kit.group.add(track);
      this.holds.set(id, (h = { track, x0: x, z0: z, yaw, x, z, col, hex }));
    }
    h.x = x;
    h.z = z;
    h.track.material.uniforms.uK!.value = Math.hypot(x - h.x0, z - h.z0) / PATH;
    if (dt > 0) {
      const dx = vx / sp;
      const dz = vz / sp;
      if (Math.random() < 0.8) dust(this.kit, x - dx * 0.7, 0.3, z - dz * 0.7, new THREE.Vector3(rand(-0.7, 0.7), rand(0.4, 0.9), rand(-0.7, 0.7)), 0.7, 0.5, 1.4, 0.3);
      this.kit.particles.emit(x, 0.9, z, { n: 2, spd: 1.2, vy: 1, col: col[0], col2: col[1], life: 0.3, size: 0.16, jit: 0.9 });
    }
  }

  /** It bounced off something at (x, z). */
  bounce(x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    chips(this.kit, x, 0.9, z, 8, chipMaterial(), { r: 0.2, speed: [2, 4], up: [2, 5], size: [0.06, 0.13] });
    earthRing(this.kit, x, z, 0.3, 1.5, 0.25, earthPalette(col, hex), 0.2, 0.7);
    motes(this.kit, x, 0.8, z, 14, col, { spd: 4, life: 0.3 });
    dust(this.kit, x, 0.6, z, new THREE.Vector3(rand(-1, 1), 0.8, rand(-1, 1)), 0.7, 0.6, 1.5, 0.35);
    this.kit.flash(x, 2.2, z, hex, 30, 0.3);
  }

  /** It curled up as cover at (x, z). */
  cover(x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    dustRing(this.kit, x, z, 0.7, 9, { speed: 2, life: 0.8, size: [0.6, 1.4], opacity: 0.34 });
    earthRing(this.kit, x, z, 0.5, 1.6, 0.3, earthPalette(col, hex), 0.2, 0.6);
    chips(this.kit, x, 0.2, z, 6, chipMaterial(), { r: 0.6, speed: [1, 2], up: [2, 3.5], size: [0.05, 0.1] });
  }

  /**
   * The companions still rolling (by id); the scrapes of the others fade, and those that stopped to lie as cover
   * (`resting`; the sim has no event for it) curl up with a thud.
   */
  retain(alive: Set<number>, resting: Set<number>): void {
    for (const [id, h] of this.holds) {
      if (alive.has(id)) continue;
      this.holds.delete(id);
      this.fadeTrack(h);
      if (resting.has(id)) this.cover(h.x, h.z, h.col, h.hex);
    }
  }

  private fadeTrack(h: Hold): void {
    const t = h.track;
    t.removeFromParent();
    this.kit.fade(t, mats(t), TRACK_FADE, (k) => (t.material.uniforms.uA!.value = 1 - k * k));
  }

  clear(): void {
    for (const h of this.holds.values()) {
      h.track.removeFromParent();
      for (const m of mats(h.track)) m.dispose();
    }
    this.holds.clear();
  }
}
