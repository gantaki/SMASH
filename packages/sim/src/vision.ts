// Fog of war: what a team can see. Pure queries over the match state; nothing here changes it.
// The rule lives in the sim so that bots, the client and (later) the server's per-player filtering all use the same one.

import { OBSTACLES, getChampion, rules } from "@smash/content";
import { segmentHitsObstacle } from "./geometry.ts";
import type { Vec2 } from "./math.ts";
import { championById, isAirborne, onField, seemsChampion, unitById, type MatchState, type Obstacle, type Team, type Trap, type Unit } from "./state.ts";
import { hasStatus, seesEnemies, overWalls, sightRange, veilOf } from "./status.ts";
import { surfaceAt } from "./surfaces.ts";

/** True for what cuts a line of sight: what is tall (OBSTACLES: concrete, pillars), and (rules.vision) walls raised by abilities. */
export const blocksSight = (o: Obstacle): boolean => o.alive && OBSTACLES[o.kind].tall && (o.kind !== "wall" || rules.vision.raisedWallsBlock);

/** A straight line of sight between two points: nothing opaque on it. */
export function sightLine(state: MatchState, a: Vec2, b: Vec2): boolean {
  for (const o of state.obstacles) if (blocksSight(o) && segmentHitsObstacle(o, a, b, 0)) return false;
  return true;
}

/**
 * This eye sees the point: it is within the eye's reach (rules.vision.range; less while the unit is blinded: status
 * `blind`) and nothing opaque is in between, unless the eye is up above the walls (`overWalls`: up on a perch), or
 * what it looks at is (`high`), when the reach alone limits it.
 */
export const eyeSees = (state: MatchState, w: Unit, p: Vec2, high = false): boolean =>
  Math.hypot(w.x - p.x, w.z - p.z) <= sightRange(w) && (high || overWalls(w) || sightLine(state, w, p));

/** The eyes of a team: its champions and companions that are on the field (one inside another unit sees nothing). */
export const watchers = (state: MatchState, team: Team): Unit[] => state.units.filter((u) => u.team === team && onField(u));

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
 * Whether `team` sees a trap (TrapAbility). Its own side always; the enemy while it arms (it is set in plain sight),
 * and after that only from within its reveal range. Unlike a unit it is not seen from afar along a line of sight:
 * hidden is the point of it.
 */
export function trapVisibleTo(state: MatchState, team: Team, t: Trap): boolean {
  if (t.team === team || t.age < t.armTime) return true;
  return closeEye(state, team, t, t.revealRange);
}

/**
 * A veiled champion (VeilAbility) is out of sight of every enemy eye, however close, line of sight or not: standing
 * next to it does not give it away. Only an eye that misses nothing (a companion's CompanionDef.revealRange) sees it
 * within its reach. Its own team always sees it. A `revealed` status cuts through the veil.
 */
export function veiledFrom(state: MatchState, team: Team, u: Unit): boolean {
  if (u.team === team || u.dead || hasStatus(u, "revealed")) return false;
  if (!veilOf(u)) return false;
  return !watchers(state, team).some((w) => {
    const keen = revealReach(state, w, 0);
    return keen > 0 && Math.hypot(w.x - u.x, w.z - u.z) <= keen;
  });
}

/**
 * An enemy champion (or a double, which passes for one) that `who` sees wherever it is, by itself: it is on the field
 * under a status that sees enemies (`seesEnemies`: Atrax's Frenzy). Fog, grass and a veil do not hide it from `who`;
 * its side is not told (this is not `visibleTo`, which is a side's).
 */
export function scented(state: MatchState, who: Unit, u: Unit): boolean {
  if (u.team === who.team || u.dead || !seemsChampion(state, u)) return false;
  return onField(who) && seesEnemies(who);
}

/** Whether `who` sees `u`: what its side sees, and what it smells by itself (`scented`). For one unit's eyes, a bot's or the viewer's. */
export function seenBy(state: MatchState, who: Unit, u: Unit): boolean {
  return scented(state, who, u) || visibleTo(state, who.team, u);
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
export function visibleTo(state: MatchState, team: Team, u: Unit, opts: { throughVeil?: boolean } = {}): boolean {
  if (u.team === team) return true;
  // Inside another unit (swallowed, a rider on its host): seen exactly when that one is.
  const holder = u.inside >= 0 ? unitById(state, u.inside) : undefined;
  if (holder) return visibleTo(state, team, holder, opts);
  const eyes = watchers(state, team);
  if (eyes.length === 0) return true;
  // `throughVeil`: as if the veil were not there (what holds on to somebody already in hand, an effigy's victim): the
  // fog, the grass and the line of sight still count.
  if (!opts.throughVeil && veiledFrom(state, team, u)) return false;
  if (state.roundTime < u.revealUntil || hasStatus(u, "revealed")) return true;
  if (hiddenInGrass(state, team, u)) return false;
  // Up above the walls (on a perch), it is seen over them by every eye within reach.
  const high = overWalls(u);
  return eyes.some((w) => eyeSees(state, w, u, high));
}

/** Any point on the floor, for drawing the fog. */
export function pointVisibleTo(state: MatchState, team: Team, p: Vec2): boolean {
  const eyes = watchers(state, team);
  return eyes.length === 0 || eyes.some((w) => eyeSees(state, w, p));
}
