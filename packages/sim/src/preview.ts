// Read-only forecasts: where a shove would take a unit as things stand. Nothing here changes the state; the rules it
// mirrors are knock() and moveForced() in combat.ts. Bots ask it whether a shove would end in something solid.

import { arena, getChampion } from "@smash/content";
import { pocketAt, shoveGrowth } from "./carom.ts";
import { wallPenetration } from "./floor.ts";
import { obstaclePenetration } from "./geometry.ts";
import type { MatchState, Unit } from "./state.ts";
import { portalsOf, surfaceAt } from "./surfaces.ts";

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
 * divided by a champion's weight and scaled by the floor it starts on, unless it is `carried` (a charge). A bumper
 * ends the path without a slam: it throws the body back out instead. A portal on the way takes the body through, as
 * updatePortalsAndPads() does. `limit`: the body goes no further than this (a tug).
 */
export function shoveOutcome(state: MatchState, t: Unit, nx: number, nz: number, distance: number, carried = false, limit = Infinity): ShoveOutcome {
  const weight = t.kind === "champion" && !carried ? getChampion(t.champion).stats.weight : 1;
  const total = Math.min(carried ? distance : (distance / weight) * surfaceAt(state, t.x, t.z).knockback * shoveGrowth(state, t), limit);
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
