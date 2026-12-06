// Rings that hold one champion in (OnHit.ring, Lune's Moonring): a circle on the floor round where the champion stood
// when it was hit, standing as long as the hit's `ringed` status holds it. To that champion alone it is a wall: it
// cannot walk out, whatever drags or pulls it is stopped at the edge, and a shove into the edge ends as a shove into
// anything else solid of its `body` (contactAt asks ringContact for the body it is asked about). To everyone else, and
// to every shot, it is nothing.

import type { OnHit } from "@smash/content";
import type { Ctx } from "./context.ts";
import type { Contact } from "./solids.ts";
import { hasStatus, removeStatus } from "./status.ts";
import { onField, unitById, type MatchState, type Unit } from "./state.ts";

/** Below this distance from the middle the way out is taken to be any way (numerical). */
const EPS = 1e-4;
/**
 * Further out of its ring than this (m), the prisoner was not walked or dragged there this tick, but put there all at
 * once (a portal, a Fold Over, a swap): the ring lets go instead of pulling it back. Numerical: well over a tick's walk
 * or drag, well under any jump.
 */
const PUT_ELSEWHERE = 1;

/**
 * Raises the ring an on-hit asks for round `t`, its middle at `at` (the area's, or where `t` stands), if the hit put it
 * in `ringed` (an enemy champion: a companion or the orb is never ringed). A ring it already has is taken down first.
 * One caught at the edge of an area (its body reaching in) is drawn in at once to stand inside.
 */
export function raiseRing(ctx: Ctx, t: Unit, spec: NonNullable<OnHit["ring"]>, source: Unit | null, at: { x: number; z: number }): void {
  if (t.kind !== "champion" || !hasStatus(t, "ringed")) return;
  const { state } = ctx;
  state.rings = state.rings.filter((r) => r.target !== t.id);
  const id = state.nextId++;
  state.rings.push({ id, owner: source?.id ?? -1, team: source ? source.team : t.team === 0 ? 1 : 0, target: t.id, x: at.x, z: at.z, radius: spec.radius, body: spec.body });
  ctx.events.push({ t: "ringHold", id, unit: t.id, x: at.x, z: at.z, radius: spec.radius });
  const c = ringContact(state, t.id, t.x, t.z, t.radius);
  if (c) {
    t.x += c.nx * c.depth;
    t.z += c.nz * c.depth;
  }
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
 * Rings whose hold is over (the status gone, the champion down or off the field) come down; whoever a ring holds and
 * is outside it (walked, dragged or pulled there this tick) is set back on its edge. Not a shove: no slam. One put far
 * outside it all at once is let go: the status ends, and the ring with it.
 */
export function holdInRings(ctx: Ctx): void {
  const { state } = ctx;
  if (state.rings.length === 0) return;
  for (const r of state.rings) {
    const t = unitById(state, r.target);
    if (t && Math.hypot(t.x - r.x, t.z - r.z) + t.radius - r.radius > PUT_ELSEWHERE) removeStatus(ctx, t, "ringed", "consumed");
  }
  state.rings = state.rings.filter((r) => {
    const t = unitById(state, r.target);
    const holds = !!t && t.kind === "champion" && !t.dead && onField(t) && hasStatus(t, "ringed");
    if (!holds) ctx.events.push({ t: "ringHoldEnd", id: r.id, unit: r.target });
    return holds;
  });
  for (const r of state.rings) {
    const t = unitById(state, r.target)!;
    const c = ringContact(state, t.id, t.x, t.z, t.radius);
    if (!c) continue;
    t.x += c.nx * c.depth;
    t.z += c.nz * c.depth;
  }
}
