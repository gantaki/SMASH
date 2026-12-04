// Belly Slide: a wet walrus sliding on his belly over the floor. Under where his belly has been, a streak of wet floor,
// soft and faint, with a pale sheen along its edge (water.ts); it dries from its edges inward over a few seconds,
// breaking into puddles. A splash where he flops down, and a bow spray of drops thrown off both sides of his chest as
// he goes, each splashing where it lands. Normal blend throughout: nothing glows (docs/GAME_DESIGN.md §6).

import { rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { wetPatch, wetStreak, type Spray, type WetMesh } from "./water.ts";

/** Longest slide drawn (m): longer than any Belly Slide; the streak is revealed along it as he goes. */
const PATH = 8;
/** The streak's half width (m): his belly, a little narrower than his body. */
const HALF = 0.5;
/** How strong the streak is: a faint darkening of the floor and its sheen, no more. */
const WET = 0.85;
/** Seconds the streak takes to dry away after the slide, and the share of it that it holds before drying. */
const DRY = 3.4;
const HOLD = 0.2;
/** Where his belly is drawn about the unit (m back along the slide): the streak starts there. */
const BELLY_BACK = 0.4;
/** Where his chest meets the floor (m ahead of the unit) and how far out to the sides the bow spray leaves it. */
const CHEST = { ahead: 0.6, side: 0.55 };
/** Drops of the bow spray a second, off each side. */
const BOW_RATE = 16;

interface Slide {
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  track: WetMesh;
}

export class BellySlide {
  private readonly slides = new Map<number, Slide>();

  constructor(
    private readonly kit: Kit,
    private readonly spray: Spray,
  ) {}

  /** Unit `id` is sliding, drawn at (x, z), heading (dx, dz) (unit). Call every frame of the slide. */
  hold(id: number, x: number, z: number, dx: number, dz: number, dt: number): void {
    const { kit, spray } = this;
    let s = this.slides.get(id);
    if (!s) {
      const track = wetStreak(PATH, HALF);
      const x0 = x - dx * BELLY_BACK;
      const z0 = z - dz * BELLY_BACK;
      track.position.set(x0, 0.03, z0);
      track.rotation.y = Math.atan2(dx, dz);
      track.material.uniforms.uA!.value = WET;
      track.material.uniforms.uK!.value = 0;
      kit.group.add(track);
      s = { x0, z0, dx, dz, track };
      this.slides.set(id, s);
      // Flopped down: water thrown out from under him all round, and a wet patch where he landed.
      spray.burst(x, z, 0.55, 0.15, 0.4, 16, [2, 4], [1.5, 3.2], [0.06, 0.1]);
      wetPatch(kit, x, z, 1.0, DRY, HOLD);
    }
    const run = Math.hypot(x - s.dx * BELLY_BACK - s.x0, z - s.dz * BELLY_BACK - s.z0);
    s.track.material.uniforms.uK!.value = Math.min(1, run / PATH);
    if (dt <= 0) return;
    // The bow spray: drops thrown up and out off both sides of his chest, a little back along his run.
    for (const side of [-1, 1]) {
      const sx = s.dz * side;
      const sz = -s.dx * side;
      const bx = x + s.dx * CHEST.ahead + sx * CHEST.side;
      const bz = z + s.dz * CHEST.ahead + sz * CHEST.side;
      for (let n = Math.floor(BOW_RATE * dt + Math.random()); n-- > 0; ) {
        const out = rand(1.6, 3.2);
        spray.drop(bx, rand(0.12, 0.3), bz, sx * out - s.dx * rand(0, 1.2), rand(1.6, 3.4), sz * out - s.dz * rand(0, 1.2), rand(0.045, 0.085));
      }
    }
  }

  /** The slides still going (by unit id); the others end: their streaks dry away. */
  retain(alive: ReadonlySet<number>): void {
    for (const [id, s] of this.slides) {
      if (alive.has(id)) continue;
      this.slides.delete(id);
      const { track } = s;
      track.removeFromParent();
      const u = track.material.uniforms;
      // Holds a moment, then dries from its edges inward, its last puddles fading as they go.
      this.kit.fade(track, [track.material], DRY, (k) => {
        const d = Math.max(0, (k - HOLD) / (1 - HOLD));
        u.uDry!.value = d;
        u.uA!.value = WET * (1 - d ** 3);
      });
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
      s.track.material.dispose();
    }
    this.slides.clear();
  }
}
