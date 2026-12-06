// Rings that hold one champion in (OnHit.ring, Lune's Moonring): a circle on the floor round where the champion stood
// when it was hit (or round the area's middle), standing exactly as long as the hit's `ringed` status holds it: what
// takes the ring down ends the status, and the other way round. To that champion alone it is a wall: it cannot walk
// out, whatever drags or pulls it is stopped at the edge, and a shove into the edge ends as a shove into anything else
// solid of its `body` (contactAt asks ringContact for the body it is asked about). To everyone else, and to every
// shot, it is nothing.

import { rules, type OnHit } from "@smash/content";
import type { Ctx } from "./context.ts";
import { resolveSolid } from "./geometry.ts";
import type { Contact } from "./solids.ts";
import { endRoll, hasStatus, removeStatus } from "./status.ts";
import { onField, unitById, type ChampionUnit, type MatchState, type MoonRing, type Unit } from "./state.ts";

/** Below this distance from the middle the way out is taken to be any way (numerical). */
const EPS = 1e-4;
/** Rounds of "back inside the ring, then out of what is solid" a prisoner is put through (numerical: it settles in two). */
const SETTLE = 3;

/**
 * Raises the ring an on-hit asks for round `t`, its middle at `at` (the area's, or where `t` stands), if the hit put it
 * in `ringed` (an enemy champion: a companion or the orb is never ringed). A ring it already has is taken down first.
 * Whatever mobility was carrying it ends (a leap, a dash, a scurry, a roll, a ricochet: the ring blocks mobility, and
 * what is under way does not carry it through the wall); one caught at the edge of an area (its body reaching in) is
 * drawn in at once to stand inside.
 */
export function raiseRing(ctx: Ctx, t: Unit, spec: NonNullable<OnHit["ring"]>, source: Unit | null, at: { x: number; z: number }): void {
  if (t.kind !== "champion" || !hasStatus(t, "ringed")) return;
  const { state } = ctx;
  state.rings = state.rings.filter((r) => r.target !== t.id);
  const id = state.nextId++;
  const ring: MoonRing = { id, owner: source?.id ?? -1, team: source ? source.team : t.team === 0 ? 1 : 0, target: t.id, x: at.x, z: at.z, radius: spec.radius, body: spec.body };
  state.rings.push(ring);
  ctx.events.push({ t: "ringHold", id, unit: t.id, x: at.x, z: at.z, radius: spec.radius });
  stopMobility(ctx, t);
  settleInside(state, t);
}

/** What a champion's own mobility had under way ends where it is (no landing, no payoff). */
function stopMobility(ctx: Ctx, t: ChampionUnit): void {
  endRoll(ctx, t);
  t.leap = null;
  t.dash = null;
  t.scurry = null;
  t.ricochet = null;
}

/** The ring holding `bodyId`, if one does. */
export const ringOf = (state: MatchState, bodyId: number) => state.rings.find((r) => r.target === bodyId);

/**
 * What a circle at (x, z) of `radius` touches of the ring that holds `bodyId`: the edge, from inside, pushing it back
 * toward the middle. Null when no ring holds it or it is clear of the edge.
 */
export function ringContact(state: MatchState, bodyId: number, x: number, z: number, radius: number): Contact | null {
  const ring = ringOf(state, bodyId);
  if (!ring) return null;
  const dx = x - ring.x;
  const dz = z - ring.z;
  const d = Math.hypot(dx, dz);
  const depth = d + radius - ring.radius;
  if (depth <= 0) return null;
  return { nx: d > EPS ? -dx / d : -1, nz: d > EPS ? -dz / d : 0, depth, solid: { what: "ring", ring }, body: ring.body, spiked: false };
}

/**
 * Sets the prisoner back inside its ring without leaving it in an obstacle (a pillar or a crate across the edge): back
 * in, then out of what is solid, until both hold. Where they cannot both hold, what is solid wins.
 */
function settleInside(state: MatchState, t: Unit): void {
  for (let i = 0; i < SETTLE; i++) {
    const c = ringContact(state, t.id, t.x, t.z, t.radius);
    if (!c) return;
    t.x += c.nx * c.depth;
    t.z += c.nz * c.depth;
    const p = resolveSolid(state, t.x, t.z, t.radius, { skipUnitId: t.id });
    t.x = p.x;
    t.z = p.z;
  }
}

/**
 * Rings whose hold is over come down, and their status with them: the status gone, the champion down or off the field
 * (swallowed), or put far outside its ring all at once (rules.ring.letGo: a portal, a Fold Over, a swap). Whoever a ring
 * still holds and is outside it (walked, dragged or pulled there this tick) is set back on its edge. Not a shove: no slam.
 */
export function holdInRings(ctx: Ctx): void {
  const { state } = ctx;
  if (state.rings.length === 0) return;
  state.rings = state.rings.filter((r) => {
    const t = unitById(state, r.target);
    const away = !!t && Math.hypot(t.x - r.x, t.z - r.z) + t.radius - r.radius > rules.ring.letGo;
    const holds = !!t && t.kind === "champion" && !t.dead && onField(t) && hasStatus(t, "ringed") && !away;
    if (holds) return true;
    // The ring and its status go together: one never outlives the other.
    if (t && hasStatus(t, "ringed")) removeStatus(ctx, t, "ringed", "consumed");
    ctx.events.push({ t: "ringHoldEnd", id: r.id, unit: r.target });
    return false;
  });
  for (const r of state.rings) settleInside(state, unitById(state, r.target)!);
}
