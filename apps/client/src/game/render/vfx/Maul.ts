// Cairn's Maul: a blow into the ground (the `smash` event). The ground in its circle splits in thin cracks of his light
// from the middle out, which cool and stay as dark lines for a moment; shards of stone heave up round the edge and sink
// back; a ring, a ring of sandstone dust, a little grit thrown up, motes of his light.

import * as THREE from "three";
import { TAU, rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { ROCK, chipMaterial, chips, dustRing, earthPalette, earthRing, heave, motes, shardMaterial, split, type HeaveItem } from "./earth.ts";

/** The cracks reach a little past the circle the blow hit (radius share). */
const SPLIT_SIZE = 1.1;
/** Seconds: the cracks open, cool, and are gone. */
const SPLIT = { dur: 0.95, open: 0.08, cool: 0.5 };
/** Shards heaving up round the edge: how many, how tall (m). */
const SHARDS = { n: 8, h: [0.32, 0.5] as const };

export class Maul {
  constructor(private readonly kit: Kit) {}

  /** The blow landed on the circle of radius `r` around (x, z). */
  play(x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const pal = earthPalette(col, hex);
    split(kit, x, z, r * SPLIT_SIZE, pal, { ...SPLIT, darkPass: 0.55 });
    earthRing(kit, x, z, r * 0.3, r * 1.25, 0.3, pal, 0.22, 0.55);
    const items: HeaveItem[] = [];
    for (let i = 0; i < SHARDS.n; i++) {
      const a = (i / SHARDS.n) * TAU + rand(-0.25, 0.25);
      const d = r * rand(0.62, 0.97);
      items.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, h: rand(...SHARDS.h), w: rand(0.16, 0.24), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.3, 0.55), t0: (d / r - 0.6) * 0.1 });
    }
    heave(kit, items, ROCK, shardMaterial(hex, 0.9), { rise: 0.06, hold: 0.1, sink: 0.28 });
    dustRing(kit, x, z, r * 0.7, 10, { speed: 3, life: 0.8, size: [0.6, 1.5], opacity: 0.36 });
    chips(kit, x, 0.2, z, 9, chipMaterial(), { r: r * 0.38, speed: [1.5, 3.5], up: [4, 7], size: [0.06, 0.13], life: [0.6, 0.9] });
    motes(kit, x, 0.25, z, 16, col, { spd: 5, up: 0.25, life: 0.35, jit: r * 0.5 });
    kit.flash(x, 2.2, z, hex, 30, 0.25);
  }
}
