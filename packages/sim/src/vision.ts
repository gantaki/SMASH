// Fog of war: what a team can see. Pure queries over the match state; nothing here changes it.
// The rule lives in the sim so that bots, the client and (later) the server's per-player filtering all use the same one.

import { rules } from "@smash/content";
import { segmentHitsObstacle } from "./geometry.ts";
import type { Vec2 } from "./math.ts";
import type { MatchState, Obstacle, Team, Unit } from "./state.ts";

/** True for what cuts a line of sight: concrete, pillars, and (rules.vision) walls raised by abilities. */
export const blocksSight = (o: Obstacle): boolean =>
  o.alive && (o.kind === "concrete" || o.kind === "stone" || (o.kind === "wall" && rules.vision.raisedWallsBlock));

/** Too tall to fly over: the same things that are too tall to see over, raised walls included whatever the vision rule says. */
export const tall = (o: Obstacle): boolean => o.kind === "concrete" || o.kind === "stone" || o.kind === "wall";

/** A straight line of sight between two points: nothing opaque on it. */
export function sightLine(state: MatchState, a: Vec2, b: Vec2): boolean {
  for (const o of state.obstacles) if (blocksSight(o) && segmentHitsObstacle(o, a, b, 0)) return false;
  return true;
}

/** The eyes of a team: its champions and companions that are on the field. */
export const watchers = (state: MatchState, team: Team): Unit[] => state.units.filter((u) => u.team === team && !u.dead);

/**
 * Whether `team` sees the unit. Its own units always; an enemy when any of the team's eyes has a line of sight to it,
 * or for rules.vision.revealTime after the enemy dealt or took damage. A team with nobody left on the field sees
 * everything (it is watching, not playing).
 */
export function visibleTo(state: MatchState, team: Team, u: Unit): boolean {
  if (u.team === team || state.roundTime < u.revealUntil) return true;
  const eyes = watchers(state, team);
  return eyes.length === 0 || eyes.some((w) => sightLine(state, w, u));
}

/** Any point on the floor, for drawing the fog. */
export function pointVisibleTo(state: MatchState, team: Team, p: Vec2): boolean {
  const eyes = watchers(state, team);
  return eyes.length === 0 || eyes.some((w) => sightLine(state, w, p));
}
