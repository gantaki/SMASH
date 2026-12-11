// The arena floor and the wall around it. The floor is laid out in tiles so that a layout can say what each piece of
// it is made of (surfaces.ts); the tiles themselves never change, and are the same on every arena (arena.floor, out to
// arena.radius). The wall is solid all round: nothing breaks it and nothing leaves the arena. Its shape is the
// arena's (ArenaLayout.shape, ADR 0018): a circle of arena.radius unless the arena gives another. On the Press two of
// its sides close in during sudden death (ADR 0044): `arenaShape` is the wall where it stands now, `arenaOutline` where
// it was built.

import { arena, arenas, rules, testGround, type ArenaId, type ArenaLayout, type ArenaShape, type Vec2Data } from "@smash/content";
import { TAU } from "./math.ts";
import type { MatchConfig, MatchState, PressState } from "./state.ts";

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

/** The ground a match is fought on, its lab aside: its arena, or the tests' frozen ground (MatchConfig.testGround). */
export const groundIdOf = (config: MatchConfig): ArenaId | "test" => (config.testGround ? "test" : (config.arena ?? "classic"));
export const groundOf = (config: MatchConfig): ArenaLayout => (config.testGround ? testGround : arenas[config.arena ?? "classic"]);

/** The arena a match is fought in. The training range's lab stands inside it too: the wall stays the arena's. */
export const arenaOf = (state: MatchState): ArenaLayout => groundOf(state.config);

/**
 * The outline the arena wall is built with: where it stands at the start of every round. What is drawn round the
 * arena (its rim, its floor, its fog) and sudden death's zone go by it; what a body or a shot meets is `arenaShape`.
 */
export const arenaOutline = (state: MatchState): ArenaShape => arenaOf(state).shape ?? ROUND;

/** The last moved wall asked for, so the hot path does not build one for every query of the same tick. */
let moved: { outline: ArenaShape; axis: "x" | "z"; half: number; shape: ArenaShape } | null = null;

/**
 * The arena wall where it stands now: the outline, with the Press's two moving walls (ArenaLayout.press) where they
 * have come to. Everything solid asks this one (wallPenetration, wallDistance on it), so a moving wall pushes what it
 * reaches and stops what runs into it like any wall.
 */
export function arenaShape(state: MatchState): ArenaShape {
  const outline = arenaOutline(state);
  const p = state.press;
  const axis = arenaOf(state).press?.axis;
  if (!p || !axis || outline.kind !== "rect") return outline;
  if (p.half === (axis === "x" ? outline.halfWidth : outline.halfDepth)) return outline;
  if (moved && moved.outline === outline && moved.axis === axis && moved.half === p.half) return moved.shape;
  const shape: ArenaShape = axis === "x" ? { kind: "rect", halfWidth: p.half, halfDepth: outline.halfDepth } : { kind: "rect", halfWidth: outline.halfWidth, halfDepth: p.half };
  moved = { outline, axis, half: p.half, shape };
  return shape;
}

/** The Press's walls at rest, where a round starts them (null on an arena whose walls stand). */
export function restingPress(layout: ArenaLayout): PressState | null {
  const shape = layout.shape;
  if (!layout.press || shape?.kind !== "rect") return null;
  const half = layout.press.axis === "x" ? shape.halfWidth : shape.halfDepth;
  return { step: 0, half, target: half, warn: 0, struck: [] };
}

/** Where each team stands at the start of a round (index = team). */
export const spawnsOf = (state: MatchState): readonly [Vec2Data, Vec2Data] => arenaOf(state).spawns ?? arena.spawns;

/** The whole arena wall is spiked: a slam into it hurts like a slam into a spiked wall. */
export const spikedWall = (state: MatchState): boolean => arenaOf(state).spikedWall ?? false;

/** A straight side of a wall: its outward normal, and how far from the centre it stands. */
interface WallSide {
  nx: number;
  nz: number;
  out: number;
}

/** The straight sides of a polygonal or rectangular wall (none for a circle), in order round the arena from +z toward +x. */
/** The sides of each wall shape, worked out once: a body near the wall asks for them every tick. */
const SIDES = new WeakMap<ArenaShape, readonly WallSide[]>();

function wallSides(shape: ArenaShape): readonly WallSide[] {
  let sides = SIDES.get(shape);
  if (!sides) SIDES.set(shape, (sides = sidesOf(shape)));
  return sides;
}

function sidesOf(shape: ArenaShape): WallSide[] {
  if (shape.kind === "circle") return [];
  if (shape.kind === "rect") {
    return [
      { nx: 0, nz: 1, out: shape.halfDepth },
      { nx: 1, nz: 0, out: shape.halfWidth },
      { nx: 0, nz: -1, out: shape.halfDepth },
      { nx: -1, nz: 0, out: shape.halfWidth },
    ];
  }
  return Array.from({ length: shape.sides }, (_, k) => {
    const a = (k * TAU) / shape.sides;
    return { nx: Math.sin(a), nz: Math.cos(a), out: shape.apothem };
  });
}

/** How far the wall's furthest point lies from the centre: a circle's radius, a polygon's or a rectangle's corners. */
export const wallReach = (shape: ArenaShape): number =>
  shape.kind === "circle" ? shape.radius : shape.kind === "rect" ? Math.hypot(shape.halfWidth, shape.halfDepth) : shape.apothem / Math.cos(Math.PI / shape.sides);

/** How far the wall's nearest point lies from the centre: a circle's radius, the middle of the nearest straight side. */
export const wallInradius = (shape: ArenaShape): number => (shape.kind === "circle" ? shape.radius : shape.kind === "rect" ? Math.min(shape.halfWidth, shape.halfDepth) : shape.apothem);

/** The corners of a straight-sided wall, in order round the arena (empty for a circle). */
export function wallCorners(shape: ArenaShape): Vec2Data[] {
  if (shape.kind === "circle") return [];
  if (shape.kind === "rect") {
    const { halfWidth: w, halfDepth: d } = shape;
    return [
      { x: w, z: d },
      { x: w, z: -d },
      { x: -w, z: -d },
      { x: -w, z: d },
    ];
  }
  const r = wallReach(shape);
  return Array.from({ length: shape.sides }, (_, k) => {
    const a = ((k + 0.5) * TAU) / shape.sides;
    return { x: Math.sin(a) * r, z: Math.cos(a) * r };
  });
}

/** How far a ray from the centre, along the unit direction (dx, dz), runs before it meets the wall. */
export function wallAlong(shape: ArenaShape, dx: number, dz: number): number {
  if (shape.kind === "circle") return shape.radius;
  let best = Infinity;
  for (const side of wallSides(shape)) {
    const toward = dx * side.nx + dz * side.nz;
    if (toward > 1e-9) best = Math.min(best, side.out / toward);
  }
  return best;
}

/**
 * How far a ray from (x, z), inside the arena, along the unit direction (dx, dz), runs before it meets the wall (as
 * `wallAlong`, from any point).
 */
export function wallFrom(shape: ArenaShape, x: number, z: number, dx: number, dz: number): number {
  if (shape.kind === "circle") {
    // |p + t·d| = r, the root ahead of p.
    const b = x * dx + z * dz;
    const c = x * x + z * z - shape.radius * shape.radius;
    return -b + Math.sqrt(Math.max(0, b * b - c));
  }
  let best = Infinity;
  for (const side of wallSides(shape)) {
    const toward = dx * side.nx + dz * side.nz;
    if (toward > 1e-9) best = Math.min(best, Math.max(0, (side.out - (x * side.nx + z * side.nz)) / toward));
  }
  return best;
}

export interface SpawnZone {
  /** Its centre: on the wall, behind the team's spawn. */
  x: number;
  z: number;
  radius: number;
}

/**
 * Where a team may walk in the countdown (rules.spawnZone): a disc centred where the line from the middle through its
 * spawn meets the wall, reaching `ahead` meters past the spawn. The wall cuts it to a half disc against the team's own
 * side. Null where a spawn stands in the middle (it has no side).
 */
export function spawnZoneOf(state: MatchState, team: 0 | 1): SpawnZone | null {
  const spawn = spawnsOf(state)[team];
  const d = Math.hypot(spawn.x, spawn.z);
  if (d < 1e-6) return null;
  const dx = spawn.x / d;
  const dz = spawn.z / d;
  const reach = wallAlong(arenaShape(state), dx, dz);
  return { x: dx * reach, z: dz * reach, radius: reach - d + rules.spawnZone.ahead };
}

/** The mechanics lab is laid out for the round arena: it stands only inside a wall at least as wide every way. */
export const labFits = (shape: ArenaShape): boolean => wallInradius(shape) >= arena.radius;

export interface WallDistance {
  /** Signed distance from the point to the wall: positive inside the arena. */
  distance: number;
  /** The wall's inward normal where it is nearest. */
  nx: number;
  nz: number;
}

/**
 * How far a point is from the arena wall, and which way is in. For a straight-sided wall it is the distance to the
 * nearest side's line (exact inside the arena; outside, past a corner, a little short, which the next push-out makes up).
 */
export function wallDistance(shape: ArenaShape, x: number, z: number): WallDistance {
  if (shape.kind === "circle") {
    const d = Math.hypot(x, z);
    return d > 1e-9 ? { distance: shape.radius - d, nx: -x / d, nz: -z / d } : { distance: shape.radius, nx: 0, nz: -1 };
  }
  let best: WallDistance = { distance: Infinity, nx: 0, nz: -1 };
  for (const side of wallSides(shape)) {
    const distance = side.out - (x * side.nx + z * side.nz);
    if (distance < best.distance) best = { distance, nx: -side.nx, nz: -side.nz };
  }
  return best;
}

/** Overlap with the arena wall of a circle whose centre has to stay `margin` inside it; null where it is not reached. */
export function wallPenetration(state: MatchState, x: number, z: number, margin: number): WallPenetration | null {
  const w = wallDistance(arenaShape(state), x, z);
  if (w.distance >= margin) return null;
  return { nx: w.nx, nz: w.nz, depth: margin - w.distance };
}
