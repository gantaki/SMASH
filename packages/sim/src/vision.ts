// Fog of war: what a team can see. Pure queries over the match state; nothing here changes it.
// The rule lives in the sim so that bots, the client and (later) the server's per-player filtering all use the same one.

import { getChampion, rules } from "@smash/content";
import { segmentHitsObstacle } from "./geometry.ts";
import type { Vec2 } from "./math.ts";
import { championById, isAirborne, type MatchState, type Obstacle, type Team, type Trap, type Unit } from "./state.ts";
import { hasStatus, stanceAbility } from "./status.ts";
import { surfaceAt } from "./surfaces.ts";

/** True for what cuts a line of sight: concrete, pillars, and (rules.vision) walls raised by abilities. */
export const blocksSight = (o: Obstacle): boolean =>
  o.alive && (o.kind === "concrete" || o.kind === "stone" || (o.kind === "wall" && rules.vision.raisedWallsBlock));

/** A straight line of sight between two points: nothing opaque on it. */
export function sightLine(state: MatchState, a: Vec2, b: Vec2): boolean {
  for (const o of state.obstacles) if (blocksSight(o) && segmentHitsObstacle(o, a, b, 0)) return false;
  return true;
}

/** The eyes of a team: its champions and companions that are on the field. */
export const watchers = (state: MatchState, team: Team): Unit[] => state.units.filter((u) => u.team === team && !u.dead);

/** How close this eye has to be to make out something hidden that shows itself within `range`: farther for a companion that misses nothing (CompanionDef.revealRange). */
function revealReach(state: MatchState, w: Unit, range: number): number {
  if (w.kind !== "companion") return range;
  const owner = championById(state, w.owner);
  const extra = owner ? getChampion(owner.champion).companion?.revealRange : undefined;
  return Math.max(range, extra ?? 0);
}

/** Some eye of `team` is close enough to make out a hidden thing at `p` that shows itself within `range`. */
const closeEye = (state: MatchState, team: Team, p: Vec2, range: number): boolean =>
  watchers(state, team).some((w) => Math.hypot(w.x - p.x, w.z - p.z) <= revealReach(state, w, range));

/**
 * A veiled champion (VeilAbility) is out of sight of every eye further than the veil's reveal range, line of sight or
 * not. Its own team always sees it. A `revealed` status cuts through the veil.
 */
export function veiledFrom(state: MatchState, team: Team, u: Unit): boolean {
  if (u.team === team || u.dead || hasStatus(u, "revealed")) return false;
  const a = stanceAbility(u, "veil");
  if (!a) return false;
  return !closeEye(state, team, u, a.revealRange);
}

/**
 * Whether `team` sees a trap (TrapAbility). Its own always; the enemy while it arms (it is set in plain sight), and
 * after that only from within its reveal range. Unlike units it is not seen from afar along a line of sight: hidden
 * is the point of it.
 */
export function trapVisibleTo(state: MatchState, team: Team, t: Trap): boolean {
  if (t.team === team || t.age < t.armTime) return true;
  return closeEye(state, team, t, t.revealRange);
}

/** Standing in tall grass (mechanics lab): unseen by every eye further than the grass's hide range. */
export function hiddenInGrass(state: MatchState, team: Team, u: Unit): boolean {
  if (u.team === team || u.dead || isAirborne(state, u)) return false;
  const range = surfaceAt(state, u.x, u.z).hideRange;
  if (range === undefined) return false;
  return !watchers(state, team).some((w) => Math.hypot(w.x - u.x, w.z - u.z) <= range);
}

/**
 * Whether `team` sees the unit. Its own units always; an enemy when any of the team's eyes has a line of sight to it,
 * for rules.vision.revealTime after the enemy dealt or took damage, or while it is `revealed`. A veil hides it even then (a burn ticking on a
 * veiled champion must not give it away; a direct hit ends the veil). A team with nobody left on the field sees
 * everything (it is watching, not playing).
 */
export function visibleTo(state: MatchState, team: Team, u: Unit): boolean {
  if (u.team === team) return true;
  const eyes = watchers(state, team);
  if (eyes.length === 0) return true;
  if (veiledFrom(state, team, u)) return false;
  if (state.roundTime < u.revealUntil || hasStatus(u, "revealed")) return true;
  if (hiddenInGrass(state, team, u)) return false;
  return eyes.some((w) => sightLine(state, w, u));
}

/** Any point on the floor, for drawing the fog. */
export function pointVisibleTo(state: MatchState, team: Team, p: Vec2): boolean {
  const eyes = watchers(state, team);
  return eyes.length === 0 || eyes.some((w) => sightLine(state, w, p));
}
