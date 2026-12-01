// Read-only forecasts: where a shove would take a unit as things stand. Nothing here changes the state; the rules it
// mirrors are knock() and moveForced() in combat.ts. Bots ask it whether a shove would end in something solid.

import { arena, getChampion, rules } from "@smash/content";
import { pocketAt, shoveGrowth } from "./carom.ts";
import { wallPenetration } from "./floor.ts";
import { obstaclePenetration } from "./geometry.ts";
import type { MatchState, Obstacle, Unit } from "./state.ts";
import { portalsOf, surfaceAt } from "./surfaces.ts";
import { displacementFactor } from "./status.ts";

/** The path of a shove is walked in steps this long (numerical: well under a body's radius). */
const STEP = 0.1;

export interface ShoveOutcome {
  /** Where the shove ends (a slide on ice after it is not counted). */
  x: number;
  z: number;
  /** It runs into something solid on the way: an obstacle, a companion lying as cover, the arena wall. */
  slam: boolean;
  /** It goes over a pocket of the Carom table on the way, and the body falls in (carom.ts). */
  pocket: boolean;
}

/** The shove ends in something that pays off: a slam, or a fall into a pocket. */
export const shovePays = (o: ShoveOutcome): boolean => o.slam || o.pocket;

/**
 * Where a shove of `distance` meters along (nx, nz) would take `t` as things stand. As in knock(): the distance is
 * divided by a champion's weight, carried further by its light and adrift (displacementFactor) and scaled by the floor
 * it starts on, unless it is `carried` (a charge). A bumper
 * ends the path without a slam: it throws the body back out instead. A portal on the way takes the body through, as
 * updatePortalsAndPads() does. `limit`: the body goes no further than this (a tug).
 */
export function shoveOutcome(state: MatchState, t: Unit, nx: number, nz: number, distance: number, carried = false, limit = Infinity): ShoveOutcome {
  const weight = t.kind === "champion" && !carried ? getChampion(t.champion).stats.weight : 1;
  const total = Math.min(carried ? distance : ((distance * displacementFactor(t)) / weight) * surfaceAt(state, t.x, t.z).knockback * shoveGrowth(state, t), limit);
  let x = t.x;
  let z = t.z;
  const portals = portalsOf(state);
  let inPortal = t.inPortal;
  for (let done = 0; done < total - 1e-9; ) {
    const step = Math.min(STEP, total - done);
    done += step;
    x += nx * step;
    z += nz * step;
    let inside = false;
    for (const p of portals) {
      const end = Math.hypot(x - p.a.x, z - p.a.z) < p.radius ? 1 : Math.hypot(x - p.b.x, z - p.b.z) < p.radius ? 2 : 0;
      if (!end) continue;
      inside = true;
      if (inPortal) break;
      const from = end === 1 ? p.a : p.b;
      const to = end === 1 ? p.b : p.a;
      x += to.x - from.x;
      z += to.z - from.z;
      break;
    }
    inPortal = inside;
    if (pocketAt(state, x, z)) return { x, z, slam: false, pocket: true };
    for (const o of state.obstacles) {
      // A ball is knocked on, not slammed into: the body flies on (combat.ts knockBall).
      if (o.ball) continue;
      const pen = obstaclePenetration(o, x, z, t.radius);
      if (pen) return { x: x + pen.nx * pen.depth, z: z + pen.nz * pen.depth, slam: o.kind !== "bumper" && !o.springy, pocket: false };
    }
    for (const c of state.units) {
      if (c.kind !== "companion" || c.dead || c.mode !== "cover" || c === t) continue;
      if (Math.hypot(x - c.x, z - c.z) < t.radius + c.radius) return { x, z, slam: true, pocket: false };
    }
    const wall = wallPenetration(state, x, z, arena.wallMargin);
    if (wall) return { x: x + wall.nx * wall.depth, z: z + wall.nz * wall.depth, slam: true, pocket: false };
  }
  return { x, z, slam: false, pocket: false };
}

/** The forecast of a ball's roll looks this far ahead at most (seconds), in steps of a tick, through this many bounces. */
const BALL_LOOKAHEAD = 2;
const BALL_STEP = 1 / 60;
const BALL_BOUNCES = 3;

export interface PathForecast {
  /** Where it starts, every bounce, and where it ends. */
  points: { x: number; z: number }[];
  /** How it ends: at rest (or out of lookahead), in a pocket, against another ball, against a unit. */
  end: "rest" | "pocket" | "ball" | "unit";
  /** The unit it runs into, when it ends against one. */
  unit: number;
}

/**
 * Where a ball of the Carom table would roll if it were sent along (nx, nz) at `speed` m/s as things stand: its own
 * friction, bounces off the cushions and what is solid (a bumper kicks it on), into a pocket. It ends at the first ball
 * or unit it would touch (what happens there is the next ball's story). Read-only; the client draws it as the aim line.
 */
export function ballPath(state: MatchState, ball: Obstacle, nx: number, nz: number, speed: number): PathForecast {
  const spec = ball.ball ? rules.carom.balls[ball.ball] : null;
  const points = [{ x: ball.x, z: ball.z }];
  if (!spec) return { points, end: "rest", unit: -1 };
  let x = ball.x;
  let z = ball.z;
  let vx = nx * Math.min(speed, rules.carom.maxSpeed);
  let vz = nz * Math.min(speed, rules.carom.maxSpeed);
  let bounces = 0;
  const done = (end: PathForecast["end"], unit = -1): PathForecast => {
    points.push({ x, z });
    return { points, end, unit };
  };
  for (let t = 0; t < BALL_LOOKAHEAD; t += BALL_STEP) {
    const v = Math.hypot(vx, vz);
    const next = Math.max(0, v - spec.friction * surfaceAt(state, x, z).crateFriction * BALL_STEP);
    if (next <= 0.05) return done("rest");
    vx *= next / v;
    vz *= next / v;
    x += vx * BALL_STEP;
    z += vz * BALL_STEP;
    if (pocketAt(state, x, z)) return done("pocket");
    for (const u of state.units) {
      if (!u.dead && Math.hypot(u.x - x, u.z - z) < u.radius + ball.radius) return done("unit", u.id);
    }
    let bounced = false;
    for (const o of state.obstacles) {
      if (o === ball) continue;
      const pen = obstaclePenetration(o, x, z, ball.radius);
      if (!pen) continue;
      if (o.kind === "crate" || o.kind === "ball") return done("ball");
      x += pen.nx * pen.depth;
      z += pen.nz * pen.depth;
      const vn = vx * pen.nx + vz * pen.nz;
      if (vn < 0) {
        vx -= (1 + spec.bounce) * vn * pen.nx;
        vz -= (1 + spec.bounce) * vn * pen.nz;
      }
      if (o.kind === "bumper" || o.springy) {
        vx += pen.nx * rules.carom.bumperBoost;
        vz += pen.nz * rules.carom.bumperBoost;
      }
      bounced = true;
    }
    const wall = wallPenetration(state, x, z, ball.radius);
    if (wall) {
      x += wall.nx * wall.depth;
      z += wall.nz * wall.depth;
      const vn = vx * wall.nx + vz * wall.nz;
      if (vn < 0) {
        vx -= (1 + spec.bounce) * vn * wall.nx;
        vz -= (1 + spec.bounce) * vn * wall.nz;
      }
      bounced = true;
    }
    if (bounced) {
      points.push({ x, z });
      if (++bounces > BALL_BOUNCES) return { points, end: "rest", unit: -1 };
    }
  }
  return done("rest");
}

/**
 * The path of a shot that bounces (ProjectileSpec.ricochet) fired from (x, z) along (nx, nz): to its range, off the
 * arena wall and what is solid up to `bounces` times. It ends at the first unit or ball (or crate) it would hit, or
 * at anything solid once its bounces are spent. Read-only; the client draws it as Bank Shot's aim line.
 */
export function shotPath(state: MatchState, from: { x: number; z: number; id: number }, nx: number, nz: number, range: number, radius: number, bounces: number): PathForecast {
  let x = from.x;
  let z = from.z;
  const points = [{ x, z }];
  const done = (end: PathForecast["end"], unit = -1): PathForecast => {
    points.push({ x, z });
    return { points, end, unit };
  };
  let left = bounces;
  for (let d = 0; d < range; d += STEP) {
    x += nx * STEP;
    z += nz * STEP;
    for (const u of state.units) {
      if (u.id !== from.id && !u.dead && Math.hypot(u.x - x, u.z - z) < u.radius + radius) return done("unit", u.id);
    }
    let solid: { nx: number; nz: number; depth: number } | null = null;
    for (const o of state.obstacles) {
      // A shot flies over a furrow (FaultLineAbility).
      if (o.kind === "furrow") continue;
      const pen = obstaclePenetration(o, x, z, radius);
      if (!pen) continue;
      if (o.kind === "crate" || o.kind === "ball") return done("ball");
      solid = pen;
      break;
    }
    solid ??= wallPenetration(state, x, z, rules.projectile.wallMargin);
    if (!solid) continue;
    if (left <= 0) return done("rest");
    left--;
    x += solid.nx * solid.depth;
    z += solid.nz * solid.depth;
    const vn = nx * solid.nx + nz * solid.nz;
    if (vn < 0) {
      nx -= 2 * vn * solid.nx;
      nz -= 2 * vn * solid.nz;
    }
    points.push({ x, z });
  }
  return done("rest");
}
