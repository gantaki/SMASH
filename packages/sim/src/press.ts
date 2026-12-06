// The Press (ADR 0044): an arena whose two opposite walls close in during sudden death, in place of a void. Step by
// step: each is warned on the floor (rules.press.warn), then the walls move to where it says (rules.press.speed).
// Whoever the walls reach while they move is struck once a step, a slam into the wall; whatever stands where they
// pass is crushed and gone from the fight. Where the walls stand is MatchState.press; arenaShape (floor.ts) reads it,
// so to everything solid the moving wall is the arena wall.

import { ARENA_WALL, arena, rules } from "@smash/content";
import { removeObstacle } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { arenaOf, spikedWall } from "./floor.ts";
import { isImmaterial } from "./immaterial.ts";
import { pressStrike } from "./impact.ts";
import { dropFromPerch } from "./perch.ts";
import type { Contact } from "./solids.ts";
import { isAirborne, isFurrow, onField, type MatchState, type Obstacle } from "./state.ts";

/** A warning this close to its end is over, a wall this close to where it goes is there (numerical). */
const WARN_EPS = 1e-9;

/** The axis the Press's walls close along and where the step warned or under way takes them; null while they stand. */
export function pressTarget(state: MatchState): { axis: "x" | "z"; half: number } | null {
  const p = state.press;
  const axis = arenaOf(state).press?.axis;
  if (!p || !axis || (p.warn <= 0 && p.half === p.target)) return null;
  return { axis, half: p.target };
}

/** One tick of the Press's walls, while sudden death is on (hazards.ts). */
export function updatePress(ctx: Ctx): void {
  const { state, dt } = ctx;
  const cfg = arenaOf(state).press;
  const p = state.press;
  if (!cfg || !p || !state.suddenDeath.active) return;
  if (p.warn <= 0 && p.half === p.target) {
    const next = cfg.steps[p.step];
    if (!next || state.roundTime - state.suddenDeath.startedAt < next.after) return;
    p.step++;
    p.target = next.half;
    p.warn = rules.press.warn;
    p.struck = [];
    ctx.events.push({ t: "pressWarn", half: next.half });
    return;
  }
  if (p.warn > 0) {
    p.warn -= dt;
    // (Within a rounding of the tick: a warning is a whole number of ticks.)
    if (p.warn <= WARN_EPS) {
      p.warn = 0;
      ctx.events.push({ t: "pressMove", half: p.target });
    }
    return;
  }
  p.half -= rules.press.speed * dt;
  if (p.half <= p.target + WARN_EPS) p.half = p.target;
  crush(ctx, cfg.axis, p.half);
  strike(ctx, cfg.axis, p.half, p.struck);
}

/** How far out along the axis an obstacle reaches, its farthest point from the centre line. */
function reachAlong(o: Obstacle, axis: "x" | "z"): number {
  const c = axis === "x" ? Math.abs(o.x) : Math.abs(o.z);
  if (o.shape === "circle") return c + o.radius;
  const co = Math.abs(Math.cos(o.rot));
  const si = Math.abs(Math.sin(o.rot));
  return c + (axis === "x" ? co * o.halfWidth + si * o.halfDepth : si * o.halfWidth + co * o.halfDepth);
}

/**
 * What a moving wall has reached is crushed: gone from the fight, with the debris of something broken. The arena's own
 * obstacles are only put out (`voided`, as the void puts them out: the next round, or turning sudden death off on the
 * training range, has them back); what an ability raised or cut is taken off for good.
 */
function crush(ctx: Ctx, axis: "x" | "z", half: number): void {
  for (const o of [...ctx.state.obstacles]) {
    if (!o.alive || reachAlong(o, axis) <= half) continue;
    if (o.kind === "wall" || isFurrow(o)) removeObstacle(ctx, o);
    else {
      o.alive = false;
      o.voided = true;
      o.fuse = -1;
      o.vx = o.vz = 0;
    }
    ctx.events.push({ t: "obstacleBreak", id: o.id, kind: o.kind, x: o.x, z: o.z });
  }
}

/**
 * Whoever on the ground a moving wall has reached is set back inside it and, the first time this step, struck: a slam
 * into the wall (impact.ts: pressStrike), unless a shove slammed it this tick already. One up on a perch is brought down first. One in the air is passed over: it
 * comes down inside the wall, which its landing sees to. The orb is pushed in, as a wall pushes it.
 */
function strike(ctx: Ctx, axis: "x" | "z", half: number, struck: number[]): void {
  const { state } = ctx;
  const limit = half - arena.wallMargin;
  for (const u of state.units) {
    if (!onField(u)) continue;
    const along = axis === "x" ? u.x : u.z;
    if (Math.abs(along) <= limit) continue;
    if (u.kind === "champion" && u.perch) dropFromPerch(ctx, u);
    else if (isAirborne(state, u)) continue;
    const sign = Math.sign(along) || 1;
    if (axis === "x") u.x = sign * limit;
    else u.z = sign * limit;
    // Immaterial (ADR 0046): the wall moves it in, but strikes it only once its frames are over, if it is still there.
    if (struck.includes(u.id) || isImmaterial(u)) continue;
    struck.push(u.id);
    // Slammed already this tick (a shove into this very wall): one slam, not two.
    if (ctx.events.some((e) => e.t === "slam" && e.unit === u.id)) continue;
    const c: Contact = { nx: axis === "x" ? -sign : 0, nz: axis === "z" ? -sign : 0, depth: 0, solid: { what: "wall" }, body: ARENA_WALL.body, spiked: spikedWall(state) || !!ARENA_WALL.spiked };
    pressStrike(ctx, u, c);
  }
  const orb = state.orb;
  const orbLimit = limit - orb.radius;
  const orbAlong = axis === "x" ? orb.x : orb.z;
  if (orb.alive && Math.abs(orbAlong) > orbLimit) {
    const sign = Math.sign(orbAlong) || 1;
    if (axis === "x") {
      orb.x = sign * orbLimit;
      orb.vx = 0;
    } else {
      orb.z = sign * orbLimit;
      orb.vz = 0;
    }
  }
}
