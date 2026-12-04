// Read-only forecasts: where a shove would take a unit as things stand. Nothing here changes the state; the rules it
// mirrors are knock() and moveForced() in combat.ts, and what is solid on the way is asked as they ask it (solids.ts).
// Bots ask it whether a shove would end in a slam.

import { BODY_IMPACT, type Impact } from "@smash/content";
import { blocker } from "./geometry.ts";
import { contactAt, shoveImpacts } from "./solids.ts";
import { onField, type ChampionUnit, type MatchState, type Unit } from "./state.ts";
import type { Vec2 } from "./math.ts";
import { visibleTo } from "./vision.ts";
import { openPortals, surfaceAt } from "./surfaces.ts";
import { displacementFactor } from "./status.ts";

/** The path of a shove is walked in steps this long (numerical: well under a body's radius). */
const STEP = 0.1;

export interface ShoveOutcome {
  /** Where the shove ends (a slide on ice after it is not counted). */
  x: number;
  z: number;
  /** What it runs into on the way, if anything: what a shove into a thing of that body ends in (BODY_IMPACT). */
  impact: Impact | null;
  /** It ends in a slam: it runs into something hard (stone, concrete, a raised wall, a companion lying as cover, the arena wall). */
  slam: boolean;
}

const ended = (x: number, z: number, impact: Impact | null): ShoveOutcome => ({ x, z, impact, slam: impact === "slam" });

/**
 * Where a shove of `distance` meters along (nx, nz) would take `t` as things stand. As in knock(): the distance is
 * carried further by its light and adrift (displacementFactor) and scaled by the floor
 * it starts on, unless it is `carried` (a charge). Whatever it runs into ends the path: wood with a bump, a bumper
 * with a bounce (it throws the body back out, which is not followed), anything hard with a slam; a weak shove (fewer
 * than rules.impact.minShove meters, and not `carried`) is only stopped, with no impact. A portal on the way takes the body through, as
 * updatePortalsAndPads() does. `limit`: the body goes no further than this (a tug).
 */
export function shoveOutcome(state: MatchState, t: Unit, nx: number, nz: number, distance: number, carried = false, limit = Infinity): ShoveOutcome {
  const total = Math.min(carried ? distance : distance * state.tuning.knockback * displacementFactor(t) * surfaceAt(state, t.x, t.z).knockback, limit);
  const strong = shoveImpacts(distance, carried);
  let x = t.x;
  let z = t.z;
  // The layout's own portals, and the gate pairs held open right now (MatchState.gates).
  const portals = openPortals(state);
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
    // The same question moveForced() asks (solids.ts), so the forecast and the shove cannot disagree on what is solid.
    const c = contactAt(state, x, z, t.radius, { skipUnitId: t.id });
    // A weak shove ends there too, with nothing: it is only stopped (rules.impact.minShove).
    if (c) return ended(x + c.nx * c.depth, z + c.nz * c.depth, strong ? BODY_IMPACT[c.body] : null);
  }
  return ended(x, z, null);
}

/** How much further than a shove's distance a bot still counts a wall as behind its target: the target is walking. */
const WALL_BEHIND_SLACK = 0.3;

/**
 * True if `target`, knocked straight away from `from` by `dist` meters, would be slammed: the shove's own forecast
 * (shoveOutcome: the same path, the same solids), a little further than the distance and with nothing that changes it
 * counted (light, adrift, the floor), since a bot asks before it has landed the blow. Wood (a bump) and a bumper do
 * not count.
 */
export function wallBehind(state: MatchState, from: Vec2, target: Unit, dist: number): boolean {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const d = Math.hypot(dx, dz) || 1;
  // A weak shove slams nobody, wall or no wall.
  return shoveImpacts(dist) && shoveOutcome(state, target, dx / d, dz / d, dist + WALL_BEHIND_SLACK, true).slam;
}

/**
 * What a shot along `u`'s aim that throws to the wall behind its target (OnHit.wallThrow) would do as things stand:
 * the first enemy unit its side can see on the shot's line (`range` long, `radius` wide, nothing solid before it), and
 * where the throw of up to `reach` meters would leave it: against something solid (`slam`), or not thrown at all. Null
 * when the line meets nobody. The wind-up's telegraph draws the line on to that wall.
 */
export function wallThrowPreview(state: MatchState, u: ChampionUnit, range: number, radius: number, reach: number): (ShoveOutcome & { target: Unit }) | null {
  const ax = u.aim.x - u.x;
  const az = u.aim.z - u.z;
  const al = Math.hypot(ax, az);
  const nx = al > 0.05 ? ax / al : Math.sin(u.face);
  const nz = al > 0.05 ? az / al : Math.cos(u.face);
  let first: Unit | null = null;
  let firstAt = Infinity;
  for (const t of state.units) {
    if (t.team === u.team || !onField(t) || !visibleTo(state, u.team, t)) continue;
    const along = (t.x - u.x) * nx + (t.z - u.z) * nz;
    if (along < 0 || along > range + t.radius || along >= firstAt) continue;
    if (Math.abs((t.x - u.x) * nz - (t.z - u.z) * nx) >= radius + t.radius) continue;
    first = t;
    firstAt = along;
  }
  if (!first || blocker(state, u, { x: u.x + nx * firstAt, z: u.z + nz * firstAt }, radius)) return null;
  return { ...shoveOutcome(state, first, nx, nz, reach, true), target: first };
}
