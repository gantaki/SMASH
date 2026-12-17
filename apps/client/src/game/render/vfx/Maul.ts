// Krom's Maul: a blow into the ground (the `smash` event). The ground in its circle splits in thin cracks of his light
// from the middle out, which cool and stay as dark lines for a moment; shards of stone heave up round the edge and sink
// back; a ring, a ring of sandstone dust, a little grit thrown up, motes of his light.
// POWER draws sparks to the hammer. The stone burst starts only on contact.

import { arenaShape, obstaclePenetration, tall, wallDistance, type MatchState } from "@smash/sim";
import * as THREE from "three";
import { FANG, JADE_MAT } from "./jade.ts";
import { TAU, rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { tex } from "./kit.ts";
import { ROCK, chipMaterial, chips, dust, dustRing, jadePalette, earthRing, fling, heave, motes, shardMaterial, split, type FlingItem, type HeaveItem } from "./earth.ts";
import { flareAt } from "./light.ts";

/** The cracks reach a little past the circle the blow hit (radius share). */
const SPLIT_SIZE = 1.1;
/** Seconds: the cracks open, cool, and are gone. */
const SPLIT = { dur: 0.95, open: 0.08, cool: 0.5 };
/** Shards heaving up round the edge: how many, how tall (m). */
const SHARDS = { n: 8, h: [0.32, 0.5] as const };

/** Where the sparks gather: the maul's head, raised behind his shoulders (m back along the aim, m up). */
const OVERHEAD = { back: 0.35, up: 2.5 };
const CHARGED_SPLIT = { size: 1.15, dur: 1.3, open: 0.06, cool: 0.75 };
const FANGS = { n: 12, h: [0.55, 0.85] as const };
const INNER = { n: 5, h: [0.25, 0.4] as const };
const CUFFS = { n: 4, r: 0.42, h: 0.42 };

// Cosmetic debris only. Reflect velocity against the arena and nearby obstacles.
// The shared fling integrator handles gravity, ground impacts and the final shrink.
function scatter(kit: Kit, x: number, z: number, state?: MatchState): void {
  const arena = state && arenaShape(state);
  const obstacles = state?.obstacles.filter(o => o.alive && o.kind !== "furrow" && Math.hypot(o.x - x, o.z - z) < o.radius + 4) ?? [];
  const collide = (p: THREE.Vector3, v: THREE.Vector3, radius: number) => {
    const bounce = (nx: number, nz: number, depth: number) => {
      p.x += nx * depth;
      p.z += nz * depth;
      const speed = v.x * nx + v.z * nz;
      if (speed >= 0) return;
      v.x -= 1.48 * speed * nx;
      v.z -= 1.48 * speed * nz;
    };
    if (arena) {
      const wall = wallDistance(arena, p.x, p.z);
      if (wall.distance < radius) bounce(wall.nx, wall.nz, radius - wall.distance);
    }
    for (const o of obstacles) {
      if (p.y > 1 + radius && !tall(o)) continue;
      const hit = obstaclePenetration(o, p.x, p.z, radius);
      if (hit) bounce(hit.nx, hit.nz, hit.depth);
    }
  };
  const items: FlingItem[] = [];
  for (let i = 0; i < 24; i++) {
    const angle = (i + Math.random()) * TAU / 24;
    const dx = Math.cos(angle), dz = Math.sin(angle), speed = rand(2.6, 6.4);
    const s = rand(0.07, 0.17);
    items.push({
      p: new THREE.Vector3(x + dx * 0.22, s + 0.02, z + dz * 0.22),
      v: new THREE.Vector3(dx * speed, rand(2.1, 4.1), dz * speed),
      s, floor: s, life: 0.5, collide,
    });
  }
  fling(kit, items, ROCK, chipMaterial());
}

export class Maul {
  private readonly winds = new Map<number, number>();

  constructor(private readonly kit: Kit) {}

  windUp(id: number, x: number, z: number, dx: number, dz: number, k: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number): void {
    const kit = this.kit;
    const flared = this.winds.get(id) ?? 0;
    // Sparks drawn in to the maul overhead, more and nearer as it gathers; a glow gathers there.
    const tx = x - dx * OVERHEAD.back;
    const tz = z - dz * OVERHEAD.back;
    const ty = OVERHEAD.up;
    if (dt > 0 && Math.random() < 0.4 + 0.6 * k) {
      const a = rand(0, TAU);
      const d = 0.9 - 0.5 * k;
      const px = tx + Math.cos(a) * d;
      const py = ty + rand(-0.3, 0.3);
      const pz = tz + Math.sin(a) * d;
      const l = Math.hypot(tx - px, tz - pz) || 1;
      kit.particles.emit(px, py, pz, { spd: l * 3.2, dx: (tx - px) / l, dz: (tz - pz) / l, cone: 0, vy: (ty - py) * 3.2, col: col[0], col2: col[1], life: 0.28, size: 0.14 + 0.1 * k });
    }
    if (flared === 0 && k >= 0.33) {
      this.winds.set(id, 1);
      flareAt(kit, tex().glow, tx, ty, tz, 0.5, 0.4, hex);
    }
    if (flared === 1 && k >= 0.73) {
      this.winds.set(id, 2);
      flareAt(kit, tex().glow, tx, ty, tz, 0.8, 0.2, new THREE.Color(...col[0]));
    }
  }

  /** The charged wind-ups still running (by unit id); the others are dropped. */
  retain(alive: Set<number>): void {
    for (const id of this.winds.keys()) if (!alive.has(id)) this.winds.delete(id);
  }

  /**
   * The blow of unit `id` landed on the circle of radius `r` around (x, z). A charged one (`charged`) lands harder and
   * closes stone round the feet of each foe in `rooted` for `rootFor` seconds.
   */
  play(id: number, x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, charged = false, rooted: readonly { x: number; z: number }[] = [], rootFor = 0, state?: MatchState): void {
    this.winds.delete(id);
    if (charged) {
      scatter(this.kit, x, z, state);
      return this.playCharged(x, z, r, col, hex, rooted, rootFor);
    }
    const kit = this.kit;
    const pal = jadePalette(col, hex);
    split(kit, x, z, r * SPLIT_SIZE, pal, { ...SPLIT, jade: true, darkPass: 0.86 });
    earthRing(kit, x, z, r * 0.3, r * 1.25, 0.3, pal, 0.22, 0.55);
    const items: HeaveItem[] = [];
    for (let i = 0; i < SHARDS.n; i++) {
      const a = (i / SHARDS.n) * TAU + rand(-0.25, 0.25);
      const d = r * rand(0.62, 0.97);
      items.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, h: rand(...SHARDS.h), w: rand(0.16, 0.24), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.3, 0.55), t0: (d / r - 0.6) * 0.1 });
    }
    heave(kit, items, ROCK, shardMaterial(hex, 0.9), { rise: 0.06, hold: 0.1, sink: 0.28 });
    dustRing(kit, x, z, r * 0.7, 7, { speed: 3, life: 0.72, size: [0.6, 1.4], opacity: 0.32 });
    chips(kit, x, 0.2, z, 9, chipMaterial(), { r: r * 0.38, speed: [1.5, 3.5], up: [4, 7], size: [0.06, 0.13], life: [0.6, 0.9] });
    motes(kit, x, 0.25, z, 16, col, { spd: 5, up: 0.25, life: 0.35, jit: r * 0.5 });
  }

  private playCharged(x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, rooted: readonly { x: number; z: number }[], rootFor: number): void {
    const kit = this.kit;
    const pal = jadePalette(col, hex);
    const shard = shardMaterial(hex, 0.9);
    split(kit, x, z, r * CHARGED_SPLIT.size, pal, { ...CHARGED_SPLIT, jade: true, darkPass: 0.9 });
    earthRing(kit, x, z, 0.3, r * 1.2, 0.25, pal, 0.3, 0.9, 0.6);
    earthRing(kit, x, z, 0.6, r * 1.55, 0.5, pal, 0.45, 0.6, 0.5);
    const outer: HeaveItem[] = [];
    for (let i = 0; i < FANGS.n; i++) {
      const a = (i / FANGS.n) * TAU + rand(-0.15, 0.15);
      const d = r * rand(0.78, 0.98);
      outer.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, h: rand(...FANGS.h), w: rand(0.22, 0.32), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.35, 0.6), t0: (d / r - 0.75) * 0.12 });
    }
    const inner: HeaveItem[] = [];
    for (let i = 0; i < INNER.n; i++) {
      const a = (i / INNER.n) * TAU + rand(-0.4, 0.4);
      const d = r * rand(0.2, 0.41);
      inner.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, h: rand(...INNER.h), w: rand(0.14, 0.2), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.2, 0.4), t0: 0 });
    }
    heave(kit, outer, FANG, JADE_MAT, { rise: 0.07, hold: 0.22, sink: 0.38 });
    heave(kit, inner, ROCK, shard, { rise: 0.05, hold: 0.12, sink: 0.3 });
    // The root: stone fangs close round each held foe's feet and go back into the ground as it ends.
    if (rooted.length && rootFor > 0) {
      const cuffs: HeaveItem[] = [];
      for (const f of rooted) {
        for (let i = 0; i < CUFFS.n; i++) {
          const a = (i / CUFFS.n) * TAU + 0.4;
          cuffs.push({ x: f.x + Math.cos(a) * CUFFS.r, z: f.z + Math.sin(a) * CUFFS.r, h: CUFFS.h, w: 0.16, yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: -0.45, t0: 0.05 });
        }
      }
      heave(kit, cuffs, ROCK, shard, { rise: 0.08, hold: Math.max(0, rootFor - 0.2), sink: 0.12 });
    }
    dustRing(kit, x, z, r * 0.73, 16, { speed: 3.6, life: 1.0, size: [0.9, 2.2], opacity: 0.4 });
    // A column of dust thrown straight up from the middle.
    for (let i = 0; i < 6; i++) dust(kit, x + rand(-0.3, 0.3), 0.3, z + rand(-0.3, 0.3), new THREE.Vector3(rand(-0.3, 0.3), rand(2.5, 4.5), rand(-0.3, 0.3)), 0.6, 0.6, 1.4, 0.4);
    flareAt(kit, tex().glow, x, 0.35, z, 2.0, 0.16, hex);
    flareAt(kit, tex().glow, x, 0.3, z, 1.1, 0.1, new THREE.Color(...col[0]));
    motes(kit, x, 0.25, z, 30, col, { spd: 6.5, up: 0.3, life: 0.45, jit: r * 0.5 });
  }

  clear(): void {
    this.winds.clear();
  }
}
