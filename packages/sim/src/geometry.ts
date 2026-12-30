// Collision queries against obstacles, the orb and the arena wall.

import { OBSTACLES, arena } from "@smash/content";
import { clamp, type Vec2 } from "./math.ts";
import { arenaShape, wallPenetration, wallReach } from "./floor.ts";
import { liesAsCover, type MatchState, type Obstacle } from "./state.ts";

export interface Penetration {
  /** Push-out normal. */
  nx: number;
  nz: number;
  depth: number;
}

const EPS = 1e-4;
/** An aim point is kept this far inside the arena wall. */
const REACH_WALL = 1;
const PLACEMENT_DIRECTIONS = 16;
const MIN_PLACEMENT_STEP = 0.25;

/** Too tall to fly over (and to see over, see vision.ts): concrete, pillars and raised walls. Wood barriers and crates are low (OBSTACLES: `tall`). */
export const tall = (o: Obstacle): boolean => OBSTACLES[o.kind].tall;

/** Overlap of a circle with an obstacle, or null. */
/** The radius of the circle round a box of these half sizes (for broad tests only: sqrt, not the slower hypot). */
const boxRadius = (halfWidth: number, halfDepth: number): number => Math.sqrt(halfWidth * halfWidth + halfDepth * halfDepth);
/** Room to spare in a broad test, far above rounding: what it rules out is clear of the exact test by more than this. */
const BROAD_SLACK = 1e-6;

export function obstaclePenetration(o: Obstacle, x: number, z: number, r: number): Penetration | null {
  if (!o.alive || o.padFlight) return null;
  if (o.shape === "circle") {
    const dx = x - o.x;
    const dz = z - o.z;
    const d = Math.hypot(dx, dz);
    const m = o.radius + r;
    if (d >= m) return null;
    return d > EPS ? { nx: dx / d, nz: dz / d, depth: m - d } : { nx: 1, nz: 0, depth: m };
  }
  const dx = x - o.x;
  const dz = z - o.z;
  // Clear of the circle round the box (with room to spare for rounding): it cannot touch the box either.
  const reach = boxRadius(o.halfWidth, o.halfDepth) + r;
  if (dx * dx + dz * dz > reach * reach + BROAD_SLACK) return null;
  const co = Math.cos(o.rot);
  const si = Math.sin(o.rot);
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

/** The square of pointSegmentDistance, up to rounding: for broad tests, which leave room for it. */
const pointSegmentDistance2 = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz;
  const t = l2 > 0 ? clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1) : 0;
  const ex = px - ax - vx * t;
  const ez = pz - az - vz * t;
  return ex * ex + ez * ez;
};

const pointSegmentDistance = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz;
  const t = l2 > 0 ? clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1) : 0;
  return Math.hypot(px - ax - vx * t, pz - az - vz * t);
};

export function segmentHitsObstacle(o: Obstacle, a: Vec2, b: Vec2, pad: number): boolean {
  if (o.shape === "circle") return pointSegmentDistance(o.x, o.z, a.x, a.z, b.x, b.z) < o.radius + pad;
  // A line that passes clear of the circle round the padded box cannot cross the box.
  const clear = boxRadius(o.halfWidth + pad, o.halfDepth + pad) + BROAD_SLACK;
  if (pointSegmentDistance2(o.x, o.z, a.x, a.z, b.x, b.z) > clear * clear) return false;
  const co = Math.cos(o.rot);
  const si = Math.sin(o.rot);
  const x0 = (a.x - o.x) * co + (a.z - o.z) * si;
  const z0 = -(a.x - o.x) * si + (a.z - o.z) * co;
  const x1 = (b.x - o.x) * co + (b.z - o.z) * si;
  const z1 = -(b.x - o.x) * si + (b.z - o.z) * co;
  // The slab test, one axis of the box at a time (unrolled: no arrays made for a test run thousands of times a tick).
  const span = { t0: 0, t1: 1 };
  return slab(span, x0, x1 - x0, o.halfWidth + pad) && slab(span, z0, z1 - z0, o.halfDepth + pad);
}

/** Narrows the part of the line inside one axis's slab (`p0` + t·`d`, within ±`h`); false once nothing is left. */
function slab(span: { t0: number; t1: number }, p0: number, d: number, h: number): boolean {
  if (Math.abs(d) < 1e-9) return !(p0 < -h || p0 > h);
  let ta = (-h - p0) / d;
  let tb = (h - p0) / d;
  if (ta > tb) [ta, tb] = [tb, ta];
  span.t0 = Math.max(span.t0, ta);
  span.t1 = Math.min(span.t1, tb);
  return !(span.t0 > span.t1);
}

/** The obstacle an end of a line is up on, when that end is a champion on a perch (status `perch`), or -1. */
const perchedOn = (v: Vec2): number => {
  const perch = (v as { perch?: { kind: string; id: number } | null }).perch;
  return perch?.kind === "obstacle" ? perch.id : -1;
};

/**
 * First live obstacle on the segment a→b (nearest to a), or null. `walking`: what blocks a walk rather than a shot (a
 * furrow and a hedge count). An end that is a champion up on a perch is on top of what it sits on: that does not block the line
 * (a shot headed for him passes it, and his own shots start over it: projectiles.ts).
 */
export function blocker(state: MatchState, a: Vec2, b: Vec2, pad = 0.35, walking = false): Obstacle | null {
  let best: Obstacle | null = null;
  let bestD = Infinity;
  const over = walking ? [] : [perchedOn(a), perchedOn(b)];
  for (const o of state.obstacles) {
    const t = OBSTACLES[o.kind];
    // A furrow is a crack in the floor: shots fly over it (FaultLineAbility); a hedge's leaves let them through.
    if (!o.alive || ((t.groundOnly || t.shotsPass) && !walking) || over.includes(o.id) || !segmentHitsObstacle(o, a, b, pad)) continue;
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

/** True if a circle at (x, z) overlaps a solid obstacle, the orb (unless `skipOrb`: the circle is the orb's own), a resting cover companion, or the arena wall. */
export function hitsSolid(state: MatchState, x: number, z: number, radius: number, opts?: { skipLow?: boolean; skipUnitId?: number; skipOrb?: boolean; skipBodies?: boolean; wallMargin?: number }): boolean {
  if (wallPenetration(state, x, z, opts?.wallMargin ?? arena.wallMargin)) return true;
  for (const o of state.obstacles) {
    if (opts?.skipLow && !tall(o)) continue;
    if (obstaclePenetration(o, x, z, radius)) return true;
  }
  const orb = state.orb;
  if (orb.alive && !orb.padFlight && !opts?.skipOrb && !opts?.skipBodies && Math.hypot(x - orb.x, z - orb.z) < orb.radius + radius) return true;
  if (!opts?.skipBodies) for (const u of state.units) {
    if (!liesAsCover(u) || u.id === opts?.skipUnitId) continue;
    // A cover thrown over the body (OnHit.knockback.over: Pinch Toss throwing an Anchor) passes it, as a thrown body does.
    if (opts?.skipUnitId !== undefined && u.forced?.through === opts.skipUnitId) continue;
    if (Math.hypot(x - u.x, z - u.z) < u.radius + radius) return true;
  }
  return false;
}

/**
 * Finds a landing for an entire circle. A single projection can push a body out of a building and then back into
 * it at the arena wall. In that case try nearby points, validating every result against all the solids together.
 * Only blinks and gate casts need this search. Ordinary movement keeps its contact response.
 */
export function placeCircle(state: MatchState, at: Vec2, radius: number, wallMargin: number = arena.wallMargin,
  accepts?: (p: Vec2) => boolean): Vec2 | null {
  const tryAt = (x: number, z: number): Vec2 | null => {
    const p = resolveSolid(state, x, z, radius + EPS, { wallMargin: wallMargin + EPS });
    return (!accepts || accepts(p)) && !hitsSolid(state, p.x, p.z, radius, { wallMargin }) ? p : null;
  };
  const wanted = tryAt(at.x, at.z);
  if (wanted) return wanted;
  const extent = 2 * wallReach(arenaShape(state));
  const increment = Math.max(MIN_PLACEMENT_STEP, radius / 2);
  for (let distance = increment; distance <= extent; distance += increment) {
    let best: Vec2 | null = null;
    let nearest = Infinity;
    for (let i = 0; i < PLACEMENT_DIRECTIONS; i++) {
      const angle = 2 * Math.PI * i / PLACEMENT_DIRECTIONS;
      const found = tryAt(at.x + distance * Math.cos(angle), at.z + distance * Math.sin(angle));
      if (!found) continue;
      const d = Math.hypot(found.x - at.x, found.z - at.z);
      if (d < nearest) {
        nearest = d;
        best = found;
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * Pushes a circle out of obstacles, the orb, resting cover companions, and the arena wall. `shoving`: what a slide
 * that shoves throws aside (crates and the orb, ScurryAbility.shoves) does not push it back. `skipOrb`: the circle is
 * the orb's own.
 */
export function resolveSolid(state: MatchState, x: number, z: number, radius: number, opts?: { skipLow?: boolean; skipUnitId?: number; shoving?: boolean; skipOrb?: boolean; skipBodies?: boolean; wallMargin?: number }): Vec2 {
  for (const o of state.obstacles) {
    if (opts?.skipLow && !tall(o)) continue;
    if (opts?.shoving && OBSTACLES[o.kind].movable) continue;
    const pen = obstaclePenetration(o, x, z, radius);
    if (pen) {
      x += pen.nx * pen.depth;
      z += pen.nz * pen.depth;
    }
  }
  const orb = state.orb;
  // (Not the one it is thrown over: it slides through them, Orb.through.)
  if (orb.alive && !orb.padFlight && !opts?.shoving && !opts?.skipOrb && !opts?.skipBodies && !(opts?.skipUnitId !== undefined && orb.through === opts.skipUnitId)) {
    const dx = x - orb.x;
    const dz = z - orb.z;
    const d = Math.hypot(dx, dz);
    const m = orb.radius + radius;
    if (d < m) {
      x = orb.x + (d > EPS ? dx / d : 1) * m;
      z = orb.z + (d > EPS ? dz / d : 0) * m;
    }
  }
  if (!opts?.skipBodies) for (const u of state.units) {
    if (!liesAsCover(u) || u.id === opts?.skipUnitId) continue;
    // A cover thrown over the body (OnHit.knockback.over: Pinch Toss throwing an Anchor) passes it, as a thrown body does.
    if (opts?.skipUnitId !== undefined && u.forced?.through === opts.skipUnitId) continue;
    const dx = x - u.x;
    const dz = z - u.z;
    const d = Math.hypot(dx, dz);
    const m = u.radius + radius;
    if (d < m) {
      x = u.x + (d > EPS ? dx / d : 1) * m;
      z = u.z + (d > EPS ? dz / d : 0) * m;
    }
  }
  const wall = wallPenetration(state, x, z, opts?.wallMargin ?? arena.wallMargin);
  if (wall) {
    x += wall.nx * wall.depth;
    z += wall.nz * wall.depth;
  }
  return { x, z };
}
