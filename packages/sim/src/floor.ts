// The arena floor and the wall around it. The floor is laid out in tiles so that a layout can say what each piece of
// it is made of (surfaces.ts); the tiles themselves never change, and are the same on every arena (arena.floor, out to
// arena.radius). The wall is solid all round: nothing breaks it and nothing leaves the arena. Its shape is the
// arena's (ArenaLayout.shape, ADR 0018): a circle of arena.radius unless the arena gives another.

import { arena, arenas, type ArenaLayout, type ArenaShape, type Vec2Data } from "@smash/content";
import { TAU } from "./math.ts";
import type { MatchState } from "./state.ts";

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

const ROUND: ArenaShape = { kind: "circle", radius: arena.radius };

/** The arena a match is fought in. The training range's lab stands inside it too: the wall stays the arena's. */
export const arenaOf = (state: MatchState): ArenaLayout => arenas[state.config.arena ?? "classic"];

/** The outline of the arena wall in this match. */
export const arenaShape = (state: MatchState): ArenaShape => arenaOf(state).shape ?? ROUND;

/** Where each team stands at the start of a round (index = team). */
export const spawnsOf = (state: MatchState): readonly [Vec2Data, Vec2Data] => arenaOf(state).spawns ?? arena.spawns;

/**
 * The Carom table's rules are on (ArenaLayout.ruleset, ADR 0019): only impacts hurt, health is how far a shove
 * carries, and a pocket is the way out of a round. Off on the training range's lab, which is not the table.
 */
export const caromOn = (state: MatchState): boolean => !state.training.lab && arenaOf(state).ruleset === "carom";

/** The whole arena wall is spiked: a slam into it hurts like a slam into a spiked wall. */
export const spikedWall = (state: MatchState): boolean => arenaOf(state).spikedWall ?? false;

/** How far the wall's furthest point lies from the centre: a circle's radius, a polygon's corners. */
export const wallReach = (shape: ArenaShape): number => (shape.kind === "circle" ? shape.radius : shape.apothem / Math.cos(Math.PI / shape.sides));

/** How far the wall's nearest point lies from the centre: a circle's radius, the middle of a polygon's sides. */
export const wallInradius = (shape: ArenaShape): number => (shape.kind === "circle" ? shape.radius : shape.apothem);

/** The corners of a polygonal wall, in order round the arena (empty for a circle). */
export function wallCorners(shape: ArenaShape): Vec2Data[] {
  if (shape.kind === "circle") return [];
  const r = wallReach(shape);
  return Array.from({ length: shape.sides }, (_, k) => {
    const a = ((k + 0.5) * TAU) / shape.sides;
    return { x: Math.sin(a) * r, z: Math.cos(a) * r };
  });
}

export interface WallDistance {
  /** Signed distance from the point to the wall: positive inside the arena. */
  distance: number;
  /** The wall's inward normal where it is nearest. */
  nx: number;
  nz: number;
}

/**
 * How far a point is from the arena wall, and which way is in. For a polygon it is the distance to the nearest side's
 * line (exact inside the arena; outside, past a corner, a little short, which the next push-out makes up).
 */
export function wallDistance(shape: ArenaShape, x: number, z: number): WallDistance {
  if (shape.kind === "circle") {
    const d = Math.hypot(x, z);
    return d > 1e-9 ? { distance: shape.radius - d, nx: -x / d, nz: -z / d } : { distance: shape.radius, nx: 0, nz: -1 };
  }
  let best: WallDistance = { distance: Infinity, nx: 0, nz: -1 };
  for (let k = 0; k < shape.sides; k++) {
    const a = (k * TAU) / shape.sides;
    const sx = Math.sin(a);
    const sz = Math.cos(a);
    const distance = shape.apothem - (x * sx + z * sz);
    if (distance < best.distance) best = { distance, nx: -sx, nz: -sz };
  }
  return best;
}

/** Overlap with the arena wall of a circle whose centre has to stay `margin` inside it; null where it is not reached. */
export function wallPenetration(state: MatchState, x: number, z: number, margin: number): WallPenetration | null {
  const w = wallDistance(arenaShape(state), x, z);
  if (w.distance >= margin) return null;
  return { nx: w.nx, nz: w.nz, depth: margin - w.distance };
}
