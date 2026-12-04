// Belly Slide: what a walrus sliding on his belly leaves on the floor. A streak of wet floor under where his belly has
// been, very soft and faint (Ram's scrape shader, earth.ts, in a dark damp tone and a lower opacity), drying away over
// a few seconds; a puff of dust round him where he flops down, and soft dust thrown off his sides and left behind as he
// goes. Normal blend throughout: nothing glows (docs/GAME_DESIGN.md §6).

import * as THREE from "three";
import { rand, type RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { dust, dustRing, earthPalette, mats, trackMesh, type FloorMesh } from "../earth.ts";

/** Longest slide drawn (m): longer than any Belly Slide; the streak is revealed along it as he goes. */
const PATH = 8;
/** The streak's half width (m): his belly, a little narrower than his body. */
const HALF = 0.5;
/** How strong the streak is (Ram's scrape is 1): faint, a damp darkening of the floor and no more. */
const WET = 0.55;
/** Seconds the streak takes to dry away after the slide. */
const DRY = 3.2;
/** The streak's tone: damp sandstone. earthPalette darkens the deep colour for it. */
const DAMP: [RGB, RGB] = [
  [0.72, 0.66, 0.58],
  [0.42, 0.36, 0.3],
];
/** Where his belly is drawn about the unit (m back along the slide): the streak and the wake start there. */
const BELLY_BACK = 0.4;

interface Slide {
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  track: FloorMesh;
}

export class BellySlide {
  private readonly slides = new Map<number, Slide>();
  private readonly pal = earthPalette(DAMP, "#6b5a44");

  constructor(private readonly kit: Kit) {}

  /** Unit `id` is sliding, drawn at (x, z), heading (dx, dz) (unit). Call every frame of the slide. */
  hold(id: number, x: number, z: number, dx: number, dz: number, dt: number): void {
    const kit = this.kit;
    let s = this.slides.get(id);
    if (!s) {
      const track = trackMesh(this.pal, PATH, HALF);
      const x0 = x - dx * BELLY_BACK;
      const z0 = z - dz * BELLY_BACK;
      track.position.set(x0, 0.03, z0);
      track.rotation.y = Math.atan2(dx, dz);
      track.material.uniforms.uA!.value = WET;
      kit.group.add(track);
      s = { x0, z0, dx, dz, track };
      this.slides.set(id, s);
      // Flopped down: a ring of dust pushed out from under him.
      dustRing(kit, x, z, 0.6, 9, { speed: 2.6, life: 0.7, size: [0.6, 1.5], opacity: 0.3 });
    }
    const run = Math.hypot(x - s.dx * BELLY_BACK - s.x0, z - s.dz * BELLY_BACK - s.z0);
    s.track.material.uniforms.uK!.value = Math.min(1, run / PATH);
    if (dt <= 0) return;
    // Soft dust off both sides of his chest, and a little left in the wake.
    for (const side of [-1, 1]) {
      const sx = s.dz * side;
      const sz = -s.dx * side;
      dust(kit, x + s.dx * 0.6 + sx * 0.7, 0.25, z + s.dz * 0.6 + sz * 0.7, new THREE.Vector3(sx * rand(1.5, 2.6) - s.dx, rand(0.4, 0.9), sz * rand(1.5, 2.6) - s.dz), 0.6, 0.45, 1.2, 0.26);
    }
    dust(kit, x - s.dx * 1.1 + rand(-0.3, 0.3), 0.2, z - s.dz * 1.1 + rand(-0.3, 0.3), new THREE.Vector3(rand(-0.4, 0.4), rand(0.2, 0.5), rand(-0.4, 0.4)), 0.8, 0.5, 1.3, 0.2);
  }

  /** The slides still going (by unit id); the others end: their streaks dry away. */
  retain(alive: ReadonlySet<number>): void {
    for (const [id, s] of this.slides) {
      if (alive.has(id)) continue;
      this.slides.delete(id);
      const { track } = s;
      track.removeFromParent();
      // Holds a moment, then dries from its full faintness to nothing.
      this.kit.fade(track, mats(track), DRY, (k) => (track.material.uniforms.uA!.value = WET * (1 - Math.max(0, (k - 0.25) / 0.75)) ** 1.5));
    }
  }

  /** Every material the effect can make, once (vfx/warm.ts). */
  warm(): void {
    this.hold(-1, 0, 0, 0, 1, 0.016);
    this.retain(new Set());
  }

  clear(): void {
    for (const s of this.slides.values()) {
      s.track.removeFromParent();
      for (const m of mats(s.track)) m.dispose();
    }
    this.slides.clear();
  }
}
