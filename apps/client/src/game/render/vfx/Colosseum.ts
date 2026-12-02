// Cairn's Colosseum: a ring of walls (World's, his stone texture on plain blocks) with a slam bonus inside. Drawn as
// light (GAME_DESIGN §6): as it rises, a ring of his light rushes out to the walls and another past them, dust and grit
// burst out both ways along the ring; the ground inside stays whole (no split). While it stands, a ring of carved runes
// inside the walls lights up rune by rune and turns slowly, motes drift up at the walls; in its last second the runes go
// out one by one (no flicker). A slam inside: a double ring, a small crack in the floor, motes, a flash. When it goes,
// dust rolls off the ring.

import * as THREE from "three";
import { TAU, rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { chipMaterial, chips, dust, earthPalette, earthRing, mats, motes, runeRing, split, type FloorMesh } from "./earth.ts";

/** The runes stand this share of the radius in from the walls; how many there are. */
const RUNE_AT = 0.8;
const RUNE_N = 20;
/** Seconds: the runes light up round the ring; the last stretch in which they go out one by one. */
const RUNE_ON = 0.4;
const RUNE_OUT = 1;
/** How fast the runes turn (radians a second). */
const RUNE_TURN = 0.12;

interface Hold {
  runes: FloorMesh;
  t: number;
  x: number;
  z: number;
  r: number;
  col: [RGB, RGB];
  hex: THREE.Color;
  pal: Record<string, THREE.IUniform>;
}

export class Colosseum {
  private readonly holds = new Map<number, Hold>();

  constructor(private readonly kit: Kit) {}

  /** The walls come up round (x, z), radius `r`. */
  raise(x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const pal = earthPalette(col, hex);
    kit.flash(x, 3.5, z, hex, 60, 0.45);
    earthRing(kit, x, z, 0.6, r - 0.3, 0.28, pal, 0.3, 0.6);
    earthRing(kit, x, z, r, r + 2, 0.45, pal, 0.35, 0.45);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rand(-0.1, 0.1);
      for (const s of [1, -1]) dust(kit, x + Math.cos(a) * (r + s * 0.5), 0.5, z + Math.sin(a) * (r + s * 0.5), new THREE.Vector3(Math.cos(a) * 2.6 * s, rand(1, 2.2), Math.sin(a) * 2.6 * s), rand(0.7, 1), 0.8, 1.9, 0.4, rand(0, 0.12));
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + rand(-0.4, 0.4);
      chips(kit, x + Math.cos(a) * r, 1.2, z + Math.sin(a) * r, 4, chipMaterial(), { r: 0.6, speed: [1.5, 3.5], up: [5, 9], size: [0.12, 0.26], life: [0.9, 1.2], trail: col });
    }
    kit.particles.emit(x, 0.5, z, { n: 50, spd: 2, up: 1.4, vy: 3, col: col[0], col2: col[1], life: 0.6, size: 0.22, grav: 5, jit: r * 1.6 });
  }

  /** Draws Colosseum `id` this frame; `left` is its time left in seconds. */
  hold(id: number, x: number, z: number, r: number, left: number, dt: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    let h = this.holds.get(id);
    if (!h) {
      const pal = earthPalette(col, hex);
      const runes = runeRing(pal, r * RUNE_AT, RUNE_N);
      runes.position.set(x, 0.05, z);
      this.kit.group.add(runes);
      this.holds.set(id, (h = { runes, t: 0, x, z, r, col, hex: new THREE.Color(hex), pal }));
    }
    h.t += dt;
    const u = h.runes.material.uniforms;
    u.uOn!.value = left < RUNE_OUT ? Math.max(0, left / RUNE_OUT) : Math.min(1, h.t / RUNE_ON);
    u.uA!.value = 0.7;
    u.uRot!.value = h.t * RUNE_TURN;
    if (dt > 0 && Math.random() < dt * r * 6) {
      const a = rand(0, TAU);
      const rr = r - 0.5;
      this.kit.particles.emit(x + Math.cos(a) * rr, 0.3, z + Math.sin(a) * rr, { spd: 0.1, vy: 1.4, col: col[0], col2: col[1], life: 0.9, size: 0.16 });
    }
  }

  /** A slam at (x, z); inside a Colosseum, which doubles it, the ring answers. */
  slam(x: number, z: number): void {
    const h = [...this.holds.values()].find((o) => Math.hypot(x - o.x, z - o.z) <= o.r + 0.5);
    if (!h) return;
    const kit = this.kit;
    const nx = (x - h.x) / (Math.hypot(x - h.x, z - h.z) || 1);
    const nz = (z - h.z) / (Math.hypot(x - h.x, z - h.z) || 1);
    kit.flash(x, 2.5, z, h.hex, 60, 0.35);
    earthRing(kit, x, z, 0.3, 2.2, 0.3, h.pal, 0.25, 1);
    earthRing(kit, x, z, 0.3, 3, 0.45, h.pal, 0.3, 0.8);
    split(kit, x, z, 1.8, h.pal, { dur: 1.1, open: 0.06, cool: 0.5, darkPass: 0.55 });
    chips(kit, x, 1.1, z, 10, chipMaterial(), { r: 0.4, dir: new THREE.Vector3(-nx, 0, -nz), cone: 1.2, speed: [2, 4.5], up: [3, 6], size: [0.08, 0.16] });
    motes(kit, x, 1, z, 24, h.col, { spd: 6, up: 0.6, life: 0.4 });
    dust(kit, x, 0.5, z, new THREE.Vector3(-nx * 1.5, 0.8, -nz * 1.5), 0.8, 0.7, 1.7, 0.38);
  }

  /** Colosseums not in `alive` came down: dust rolls off the ring. */
  retain(alive: Set<number>): void {
    for (const [id, h] of this.holds) {
      if (alive.has(id)) continue;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        dust(this.kit, h.x + Math.cos(a) * (h.r + 0.3), 0.5, h.z + Math.sin(a) * (h.r + 0.3), new THREE.Vector3(Math.cos(a) * 1.8, rand(0.2, 0.7), Math.sin(a) * 1.8), rand(0.8, 1.1), 0.8, 1.9, 0.38);
      }
      this.drop(id, h);
    }
  }

  private drop(id: number, h: Hold): void {
    h.runes.removeFromParent();
    for (const m of mats(h.runes)) m.dispose();
    this.holds.delete(id);
  }

  clear(): void {
    for (const [id, h] of this.holds) this.drop(id, h);
  }
}
