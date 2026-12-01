// Collision queries against obstacles, the orb and the arena wall.

import { arena } from "@smash/content";
import { clamp, type Vec2 } from "./math.ts";
import { pocketAt } from "./carom.ts";
import { wallPenetration } from "./floor.ts";
import type { MatchState, Obstacle } from "./state.ts";

export interface Penetration {
  /** Push-out normal. */
  nx: number;
  nz: number;
  depth: number;
}

const EPS = 1e-4;
/** An aim point is kept this far inside the arena wall. */
const REACH_WALL = 1;

/** Too tall to fly over (and to see over, see vision.ts): concrete, pillars and raised walls. Wood barriers and crates are low. */
export const tall = (o: Obstacle): boolean => o.kind === "concrete" || o.kind === "stone" || o.kind === "wall";

/** Overlap of a circle with an obstacle, or null. */
export function obstaclePenetration(o: Obstacle, x: number, z: number, r: number): Penetration | null {
  if (!o.alive) return null;
  if (o.shape === "circle") {
    const dx = x - o.x;
    const dz = z - o.z;
    const d = Math.hypot(dx, dz);
    const m = o.radius + r;
    if (d >= m) return null;
    return d > EPS ? { nx: dx / d, nz: dz / d, depth: m - d } : { nx: 1, nz: 0, depth: m };
  }
  const co = Math.cos(o.rot);
  const si = Math.sin(o.rot);
  const dx = x - o.x;
  const dz = z - o.z;
  const lx = dx * co + dz * si;
  const lz = -dx * si + dz * co;
  const ex = lx - clamp(lx, -o.halfWidth, o.halfWidth);
  const ez = lz - clamp(lz, -o.halfDepth, o.halfDepth);
  const d = Math.hypot(ex, ez);
  if (d >= r) return null;
  let nlx: number;
  let nlz: number;
  let depth: number;
  if (d > EPS) {
    nlx = ex / d;
    nlz = ez / d;
    depth = r - d;
  } else {
    const px = o.halfWidth - Math.abs(lx);
    const pz = o.halfDepth - Math.abs(lz);
    if (px < pz) {
      nlx = Math.sign(lx) || 1;
      nlz = 0;
      depth = px + r;
    } else {
      nlx = 0;
      nlz = Math.sign(lz) || 1;
      depth = pz + r;
    }
  }
  return { nx: nlx * co - nlz * si, nz: nlx * si + nlz * co, depth };
}

/** Distance from a point to the obstacle's surface (0 inside). */
export function obstacleDistance(o: Obstacle, x: number, z: number): number {
  if (o.shape === "circle") return Math.max(0, Math.hypot(x - o.x, z - o.z) - o.radius);
  const co = Math.cos(o.rot);
  const si = Math.sin(o.rot);
  const dx = x - o.x;
  const dz = z - o.z;
  const lx = dx * co + dz * si;
  const lz = -dx * si + dz * co;
  return Math.hypot(lx - clamp(lx, -o.halfWidth, o.halfWidth), lz - clamp(lz, -o.halfDepth, o.halfDepth));
}

const pointSegmentDistance = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz;
  const t = l2 > 0 ? clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1) : 0;
  return Math.hypot(px - ax - vx * t, pz - az - vz * t);
};

export function segmentHitsObstacle(o: Obstacle, a: Vec2, b: Vec2, pad: number): boolean {
  if (o.shape === "circle") return pointSegmentDistance(o.x, o.z, a.x, a.z, b.x, b.z) < o.radius + pad;
  const co = Math.cos(o.rot);
  const si = Math.sin(o.rot);
  const x0 = (a.x - o.x) * co + (a.z - o.z) * si;
  const z0 = -(a.x - o.x) * si + (a.z - o.z) * co;
  const x1 = (b.x - o.x) * co + (b.z - o.z) * si;
  const z1 = -(b.x - o.x) * si + (b.z - o.z) * co;
  let t0 = 0;
  let t1 = 1;
  const axes: [number, number, number][] = [
    [x0, x1 - x0, o.halfWidth + pad],
    [z0, z1 - z0, o.halfDepth + pad],
  ];
  for (const [p0, d, h] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (p0 < -h || p0 > h) return false;
    } else {
      let ta = (-h - p0) / d;
      let tb = (h - p0) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/** First live obstacle on the segment a→b (nearest to a), or null. */
/** `walking`: what blocks a walk rather than a shot (a furrow counts). */
export function blocker(state: MatchState, a: Vec2, b: Vec2, pad = 0.35, walking = false): Obstacle | null {
  let best: Obstacle | null = null;
  let bestD = Infinity;
  for (const o of state.obstacles) {
    // A furrow is a crack in the floor: shots fly over it (FaultLineAbility).
    if (!o.alive || (o.kind === "furrow" && !walking) || !segmentHitsObstacle(o, a, b, pad)) continue;
    const d = Math.hypot(o.x - a.x, o.z - a.z);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

export const clearLine = (state: MatchState, a: Vec2, b: Vec2): boolean => !blocker(state, a, b);

/** Clamps an aim point to `max` meters from `from` and keeps it inside the arena, a meter from the wall. */
export function reach(state: MatchState, from: Vec2, aim: Vec2, max: number): Vec2 {
  let dx = aim.x - from.x;
  let dz = aim.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d > max) {
    dx *= max / d;
    dz *= max / d;
  }
  let x = from.x + dx;
  let z = from.z + dz;
  // Twice: past a polygon's corner the first push-out lands on one side's line, the second clears the other.
  for (let i = 0; i < 2; i++) {
    const wall = wallPenetration(state, x, z, REACH_WALL);
    if (!wall) break;
    x += wall.nx * wall.depth;
    z += wall.nz * wall.depth;
  }
  return { x, z };
}

/** Distance from a point to a polyline. */
export function polylineDistance(points: readonly Vec2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    best = Math.min(best, pointSegmentDistance(x, z, a.x, a.z, b.x, b.z));
  }
  return best;
}

/** True if a target knocked away from `from` by `dist` would hit an obstacle, cover companion, or the arena wall. */
export function wallBehind(state: MatchState, from: Vec2, target: Vec2, dist: number): boolean {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const d = Math.hypot(dx, dz) || 1;
  const px = target.x + (dx / d) * dist;
  const pz = target.z + (dz / d) * dist;
  if (wallPenetration(state, px, pz, 1.2)) return true;
  // A pocket where it would land is better still than a wall (carom.ts).
  if (pocketAt(state, px, pz)) return true;
  if (state.obstacles.some((o) => o.alive && obstacleDistance(o, px, pz) < 0.8)) return true;
  return state.units.some(
    (u) => u.kind === "companion" && !u.dead && u.mode === "cover" && pointSegmentDistance(u.x, u.z, target.x, target.z, px, pz) < u.radius + 0.8,
  );
}

/** True if a circle at (x, z) overlaps a solid obstacle, the orb, a resting cover companion, or the arena wall. */
export function hitsSolid(state: MatchState, x: number, z: number, radius: number, opts?: { skipLow?: boolean; skipUnitId?: number; skipSliding?: boolean }): boolean {
  if (wallPenetration(state, x, z, arena.wallMargin)) return true;
  for (const o of state.obstacles) {
    if (opts?.skipLow && !tall(o)) continue;
    if (opts?.skipSliding && (o.kind === "crate" || o.kind === "ball")) continue;
    if (obstaclePenetration(o, x, z, radius)) return true;
  }
  const orb = state.orb;
  if (orb.alive && Math.hypot(x - orb.x, z - orb.z) < orb.radius + radius) return true;
  for (const u of state.units) {
    if (u.kind !== "companion" || u.dead || u.mode !== "cover" || u.id === opts?.skipUnitId) continue;
    if (Math.hypot(x - u.x, z - u.z) < u.radius + radius) return true;
  }
  return false;
}

/** Pushes a circle out of obstacles, the orb, resting cover companions, and the arena wall. */
export function resolveSolid(state: MatchState, x: number, z: number, radius: number, opts?: { skipLow?: boolean; skipUnitId?: number; skipSliding?: boolean }): Vec2 {
  for (const o of state.obstacles) {
    if (opts?.skipLow && !tall(o)) continue;
    if (opts?.skipSliding && (o.kind === "crate" || o.kind === "ball")) continue;
    const pen = obstaclePenetration(o, x, z, radius);
    if (pen) {
      x += pen.nx * pen.depth;
      z += pen.nz * pen.depth;
    }
  }
  const orb = state.orb;
  if (orb.alive) {
    const dx = x - orb.x;
    const dz = z - orb.z;
    const d = Math.hypot(dx, dz);
    const m = orb.radius + radius;
    if (d < m) {
      x = orb.x + (d > EPS ? dx / d : 1) * m;
      z = orb.z + (d > EPS ? dz / d : 0) * m;
    }
  }
  for (const u of state.units) {
    if (u.kind !== "companion" || u.dead || u.mode !== "cover" || u.id === opts?.skipUnitId) continue;
    const dx = x - u.x;
    const dz = z - u.z;
    const d = Math.hypot(dx, dz);
    const m = u.radius + radius;
    if (d < m) {
      x = u.x + (d > EPS ? dx / d : 1) * m;
      z = u.z + (d > EPS ? dz / d : 0) * m;
    }
  }
  const wall = wallPenetration(state, x, z, arena.wallMargin);
  if (wall) {
    x += wall.nx * wall.depth;
    z += wall.nz * wall.depth;
  }
  return { x, z };
}
