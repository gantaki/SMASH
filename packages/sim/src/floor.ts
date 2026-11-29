// The arena floor and the wall around it. The floor is laid out in tiles so that a layout can say what each piece of
// it is made of (surfaces.ts); the tiles themselves never change. The wall is one solid ring: nothing breaks it and
// nothing leaves the arena. The layout comes from content (arena.floor, arena.radius).

import { arena } from "@smash/content";
import { TAU } from "./math.ts";

export interface FloorTile {
  /** 0 = the round slab in the middle, 1.. = rings outward. */
  ring: number;
  /** Inner and outer radius. */
  r0: number;
  r1: number;
  /** Start angle and width, radians. Angles follow the facing convention: 0 = +z, PI/2 = +x. */
  a0: number;
  span: number;
  /** Centre of the tile. */
  x: number;
  z: number;
}

const cfg = arena.floor;
const RING_WIDTH = (arena.radius - cfg.centerRadius) / cfg.rings;
const tilesInRing = (ring: number): number => ring * cfg.tilesPerRing;
/** Odd rings are turned by half a tile, like courses of bricks. */
const ringOffset = (ring: number): number => (ring % 2 ? Math.PI / tilesInRing(ring) : 0);

/** Index of the first tile of each ring. */
const ringStart: number[] = [0, 1];
for (let ring = 1; ring < cfg.rings; ring++) ringStart.push(ringStart[ring]! + tilesInRing(ring));

function buildTiles(): FloorTile[] {
  const tiles: FloorTile[] = [{ ring: 0, r0: 0, r1: cfg.centerRadius, a0: 0, span: TAU, x: 0, z: 0 }];
  for (let ring = 1; ring <= cfg.rings; ring++) {
    const n = tilesInRing(ring);
    const span = TAU / n;
    const r0 = cfg.centerRadius + (ring - 1) * RING_WIDTH;
    const r1 = r0 + RING_WIDTH;
    for (let k = 0; k < n; k++) {
      const a0 = ringOffset(ring) + k * span;
      const mid = a0 + span / 2;
      tiles.push({ ring, r0, r1, a0, span, x: Math.sin(mid) * (r0 + r1) / 2, z: Math.cos(mid) * (r0 + r1) / 2 });
    }
  }
  return tiles;
}

/** Every tile of the floor; a tile's index here is its id for surfaces. */
export const floorTiles: readonly FloorTile[] = buildTiles();

/** The tile under a point, or -1 beyond the edge of the arena. */
export function tileAt(x: number, z: number): number {
  const d = Math.hypot(x, z);
  if (d > arena.radius) return -1;
  if (d < cfg.centerRadius) return 0;
  const ring = Math.min(cfg.rings, 1 + Math.floor((d - cfg.centerRadius) / RING_WIDTH));
  const n = tilesInRing(ring);
  const k = Math.floor(((Math.atan2(x, z) - ringOffset(ring)) / TAU) * n);
  return ringStart[ring]! + (((k % n) + n) % n);
}

export interface WallPenetration {
  /** Push-out normal (toward the centre). */
  nx: number;
  nz: number;
  depth: number;
}

/** Overlap with the arena wall of a circle whose centre has to stay `margin` inside it; null where it is not reached. */
export function wallPenetration(x: number, z: number, margin: number): WallPenetration | null {
  const d = Math.hypot(x, z);
  const limit = arena.radius - margin;
  if (d <= limit) return null;
  return { nx: -x / d, nz: -z / d, depth: d - limit };
}
