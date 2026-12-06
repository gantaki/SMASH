// What is solid on the field, to a body: obstacles, what a kit left lying as cover, the arena wall. One query for all
// three, so that "what does this body touch, and what is that made of" is asked in one way everywhere: by a shove
// that runs into something (impact.ts), by its forecast (preview.ts), by a body set down inside something (Fold Over),
// by a slide looking for what stops it. What each thing is made of is content's to say (Body: OBSTACLES, ARENA_WALL,
// CompanionDef.cover, EffigyAbility.cover); nothing here, or anywhere in the sim, names an obstacle kind to ask it.

import { ARENA_WALL, OBSTACLES, arena, getChampion, rules, type Body, type SolidTraits } from "@smash/content";
import { spikedWall, wallPenetration } from "./floor.ts";
import { obstaclePenetration, type Penetration } from "./geometry.ts";
import { ringContact } from "./rings.ts";
import { championById, effigyAbilityOf, isEffigy, liesAsCover, type CompanionUnit, type MatchState, type MoonRing, type Obstacle, type Unit } from "./state.ts";

/** Something solid: an obstacle, a unit lying as cover, or the arena wall. */
export type Solid = { what: "obstacle"; obstacle: Obstacle } | { what: "unit"; unit: CompanionUnit } | { what: "wall" } | { what: "ring"; ring: MoonRing };

/** A body touching something solid: how to push it out (Penetration), what it touches and what that is made of. */
export interface Contact extends Penetration {
  solid: Solid;
  body: Body;
  /** A slam into it is a spiked one (rules.spikes). */
  spiked: boolean;
}

export interface SolidsQuery {
  /** A unit that is not in the way (the body itself, when it is one that lies as cover). */
  skipUnitId?: number;
  /** The unit whose body this is: a ring that holds it in (rings.ts) is solid to it, and to nothing else. */
  bodyId?: number;
  /** What throws aside whatever a body sends off (a crate): that is not in its way (OBSTACLES: `movable`). */
  skipMovable?: boolean;
  /**
   * Which contact of several is the answer. "deepest" (the default): the one the body is furthest into, which is the
   * one a body in motion ran into. "hardest": the hardest thing touched (for a body put down, with no way it came).
   */
  pick?: "deepest" | "hardest";
}

/**
 * Whether a shove of `distance` meters, as its ability gives it, makes an impact on what it runs into
 * (rules.impact.minShove): a weak one is only stopped. What carries or throws a body (`carried`) always does.
 */
export const shoveImpacts = (distance: number, carried = false): boolean => carried || distance >= rules.impact.minShove;

/** What has no cover of its own to name is as hard as the wall. content.test.ts sees that every companion that lies names one. */
const UNDECLARED: SolidTraits = ARENA_WALL;

/** What a unit lying as cover is to a body thrown into it: its own `cover` (a companion's, an effigy's ability's). */
export function coverTraits(state: MatchState, c: CompanionUnit): SolidTraits {
  const owner = championById(state, c.owner);
  if (!owner) return UNDECLARED;
  if (isEffigy(c)) return effigyAbilityOf(owner.champion)?.cover ?? UNDECLARED;
  return getChampion(owner.champion).companion?.cover ?? UNDECLARED;
}

/** Hard before soft before springy: which of two things touched at once a body is taken to have hit. */
const HARDNESS: Readonly<Record<Body, number>> = { hard: 2, soft: 1, springy: 0 };

/** Two depths this close are the same depth (numerical). */
const SAME_DEPTH = 1e-6;
const EPS = 1e-4;

const better = (c: Contact, best: Contact | null, pick: "deepest" | "hardest"): boolean => {
  if (!best) return true;
  const harder = HARDNESS[c.body] - HARDNESS[best.body];
  if (pick === "hardest") return harder > 0 || (harder === 0 && c.depth > best.depth + SAME_DEPTH);
  return c.depth > best.depth + SAME_DEPTH || (Math.abs(c.depth - best.depth) <= SAME_DEPTH && harder > 0);
};

/** A circle at (x, z) touching one unit, if that unit lies as cover; null when it does not, or is not touched. */
export function coverContact(state: MatchState, u: Unit, x: number, z: number, radius: number): Contact | null {
  if (u.kind !== "companion" || !liesAsCover(u)) return null;
  const dx = x - u.x;
  const dz = z - u.z;
  const d = Math.hypot(dx, dz);
  const min = u.radius + radius;
  if (d >= min) return null;
  const traits = coverTraits(state, u);
  return { nx: d > EPS ? dx / d : 1, nz: d > EPS ? dz / d : 0, depth: min - d, solid: { what: "unit", unit: u }, body: traits.body, spiked: !!traits.spiked };
}

/**
 * What a circle at (x, z) touches of all that is solid: the obstacles that stand, the units lying as cover, the ring
 * holding the body asked about (`bodyId`), the arena wall. Null when it touches nothing. Of several it is the one the query picks; of equals, the first in the order
 * obstacles, units, wall, so the answer is the same on every machine.
 */
export function contactAt(state: MatchState, x: number, z: number, radius: number, q: SolidsQuery = {}): Contact | null {
  const pick = q.pick ?? "deepest";
  let best: Contact | null = null;
  for (const o of state.obstacles) {
    const traits = OBSTACLES[o.kind];
    if (q.skipMovable && traits.movable) continue;
    const pen = obstaclePenetration(o, x, z, radius);
    if (!pen) continue;
    const c: Contact = { ...pen, solid: { what: "obstacle", obstacle: o }, body: traits.body, spiked: !!traits.spiked };
    if (better(c, best, pick)) best = c;
  }
  for (const u of state.units) {
    if (u.id === q.skipUnitId) continue;
    const c = coverContact(state, u, x, z, radius);
    if (c && better(c, best, pick)) best = c;
  }
  if (q.bodyId !== undefined) {
    const c = ringContact(state, q.bodyId, x, z, radius);
    if (c && better(c, best, pick)) best = c;
  }
  const wall = wallPenetration(state, x, z, arena.wallMargin);
  if (wall) {
    const c: Contact = { ...wall, solid: { what: "wall" }, body: ARENA_WALL.body, spiked: spikedWall(state) || !!ARENA_WALL.spiked };
    if (better(c, best, pick)) best = c;
  }
  return best;
}
