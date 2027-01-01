// A lunge into a body (PossessAbility: Varga's Possession, ADR 0068). Three phases on one field, ChampionUnit.possess: the `lunge` (on
// the field, in everybody's way, to be struck and stopped), `in` (inside its host: UnitBase.inside, off the field for
// everything, as in a mouth or a jar) and `out` (sliding away from it, past bodies). Whatever takes the host off the
// field lets it out where the host was, so nothing else has to know that somebody is in there.

import { type Ability, type AbilitySlot } from "@smash/content";
import { applyOnHit, hittables, targetPos } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { resolveSolid } from "./geometry.ts";
import { isImmaterial } from "./immaterial.ts";
import { contactAt } from "./solids.ts";
import { abilityOf, companionOf, isDouble, onField, unitById, type ChampionUnit, type MatchState, type Unit } from "./state.ts";
import { applyStatuses, hasStatus } from "./status.ts";

type Possess = Extract<Ability, { kind: "possess" }>;

/** How finely the way out is looked along for something solid (m): numerical, not balance. */
const LOOK = 0.1;
/** Under this the cursor is on the spot itself and gives no direction (numerical). */
const AIM_EPS = 0.05;

const abilityIn = (u: ChampionUnit): Possess | undefined => {
  const a = u.possess ? abilityOf(u, u.possess.slot) : undefined;
  return a?.kind === "possess" ? a : undefined;
};

/** Who `u` is inside of by its own possession, if it is. */
export const possessedBy = (state: MatchState, u: ChampionUnit): Unit | undefined => (u.possess?.phase === "in" ? unitById(state, u.inside) : undefined);

/** Toward the cursor from (x, z), and how far it is. */
function toAim(u: ChampionUnit, x: number, z: number): { nx: number; nz: number; d: number } {
  const dx = u.aim.x - x;
  const dz = u.aim.z - z;
  const d = Math.hypot(dx, dz);
  return d > AIM_EPS ? { nx: dx / d, nz: dz / d, d } : { nx: Math.sin(u.face), nz: Math.cos(u.face), d: 0 };
}

/** The wind-up is over: it throws itself at the cursor. */
export function lunge(u: ChampionUnit, a: Possess, slot: AbilitySlot): void {
  const { nx, nz, d } = toAim(u, u.x, u.z);
  const speed = a.range / a.duration;
  const time = Math.min(a.range, Math.max(d, u.radius)) / speed;
  u.possess = { slot, phase: "lunge", vx: nx * speed, vz: nz * speed, time, total: time };
  u.mvx = u.mvz = 0;
}

/** Into `host`: whatever it was still doing of its own is over already (a lunge is all it does). */
function enter(ctx: Ctx, u: ChampionUnit, host: Unit, time: number): void {
  u.possess = { slot: u.possess!.slot, phase: "in", vx: 0, vz: 0, time, total: time, ...(host.team === u.team ? { friend: true } : {}) };
  u.inside = host.id;
  u.x = host.x;
  u.z = host.z;
  u.buffer = [];
  ctx.events.push({ t: "possessIn", unit: u.id, host: host.id, x: host.x, z: host.z });
}

/** Out of its host at (x, z); `slide`: on toward the cursor, as far as the way is clear. */
function burstOut(ctx: Ctx, u: ChampionUnit, a: Possess, x: number, z: number, slide: boolean): void {
  const host = u.inside;
  u.inside = -1;
  const p = resolveSolid(ctx.state, x, z, u.radius, { skipUnitId: u.id });
  u.x = p.x;
  u.z = p.z;
  const { nx, nz, d } = toAim(u, u.x, u.z);
  const want = slide ? Math.min(a.out.distance, d) : 0;
  let run = 0;
  while (run < want) {
    const next = Math.min(want, run + LOOK);
    if (contactAt(ctx.state, u.x + nx * next, u.z + nz * next, u.radius, { skipUnitId: u.id })) break;
    run = next;
  }
  ctx.events.push({ t: "possessOut", unit: u.id, host, x: u.x, z: u.z });
  if (run <= 0) {
    u.possess = null;
    return;
  }
  const speed = a.out.distance / a.out.duration;
  u.possess = { slot: u.possess!.slot, phase: "out", vx: nx * speed, vz: nz * speed, time: run / speed, total: run / speed };
  u.face = Math.atan2(nx, nz);
}

/**
 * A press while it is inside (tryCast asks it first): its own key lets it out of a friend or the bat; anything else, or
 * an enemy for a host, does nothing. Null when the champion is not inside anybody by itself.
 */
export function possessPress(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): boolean | null {
  if (u.possess?.phase !== "in") return null;
  const a = abilityIn(u);
  const host = possessedBy(ctx.state, u);
  if (!a || !host || host.team !== u.team || slot !== u.possess.slot || ctx.state.phase !== "fight") return false;
  burstOut(ctx, u, a, host.x, host.z, true);
  return true;
}

/** One tick of it, whichever phase. Returns whether it moved the champion (units.ts walks nobody then). */
export function updatePossess(ctx: Ctx, u: ChampionUnit): void {
  const P = u.possess;
  const a = abilityIn(u);
  if (!P || !a) {
    u.possess = null;
    u.inside = -1;
    return;
  }
  u.mvx = u.mvz = 0;
  if (P.phase === "in") return ride(ctx, u, a);
  const step = Math.min(ctx.dt, P.time);
  u.x += P.vx * step;
  u.z += P.vz * step;
  P.time -= ctx.dt;
  if (P.phase === "lunge" && ctx.state.phase === "fight" && meet(ctx, u, a)) return;
  if (u.possess !== P) return;
  // Something solid ahead ends it there (pushOut sets it beside). One it only leaves behind does not.
  const c = contactAt(ctx.state, u.x, u.z, u.radius, { skipUnitId: u.id });
  if (P.time <= 1e-9 || (c && P.vx * c.nx + P.vz * c.nz < 0)) u.possess = null;
}

/** The first body in the way of the lunge. Returns whether the lunge is over. */
function meet(ctx: Ctx, u: ChampionUnit, a: Possess): boolean {
  const { state } = ctx;
  const touches = (x: number, z: number, r: number): boolean => Math.hypot(x - u.x, z - u.z) < u.radius + r;
  const pet = a.intoCompanion ? companionOf(state, u) : undefined;
  const friend = state.units.find((t) => t.team === u.team && t !== u && onField(t) && (t.kind === "champion" ? !isImmaterial(t) : t === pet) && touches(t.x, t.z, t.radius));
  if (friend) {
    enter(ctx, u, friend, a.ally.time);
    return true;
  }
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    if (!touches(pos.x, pos.z, pos.radius)) continue;
    // A companion is only brushed past (a double is popped by it: it was nobody).
    if (t !== "orb" && t.kind === "companion") {
      if (isDouble(state, t)) applyOnHit(ctx, t, a.enemy.onHit, u, u.x - u.possess!.vx, u.z - u.possess!.vz, { directed: true, ability: a.id });
      continue;
    }
    if (t === "orb") {
      applyOnHit(ctx, t, a.enemy.onHit, u, u.x, u.z, { directed: true, ability: a.id });
      u.possess = null;
      return true;
    }
    // Taken hold of: a parry, a raised shield or a fake turns it, and one who cannot be held is only struck.
    const held = applyOnHit(ctx, t, { damage: 0, status: [{ id: "stun", duration: a.enemy.hold }] }, u, u.x, u.z, { directed: true, pierces: false, ability: a.id });
    if (held && hasStatus(t, "stun") && onField(t) && !t.forced) enter(ctx, u, t, a.enemy.hold);
    else {
      if (held) applyOnHit(ctx, t, a.enemy.onHit, u, u.x, u.z, { directed: true, ability: a.id });
      u.possess = null;
    }
    return true;
  }
  return false;
}

/** Inside: where its host is, until its time is up or the host is gone. */
function ride(ctx: Ctx, u: ChampionUnit, a: Possess): void {
  const P = u.possess!;
  const host = unitById(ctx.state, u.inside);
  // Dead, swallowed, a bat flown home: out where they were.
  if (!host || !onField(host)) return burstOut(ctx, u, a, host?.x ?? u.x, host?.z ?? u.z, false);
  u.x = host.x;
  u.z = host.z;
  u.face = host.face;
  P.time -= ctx.dt;
  if (ctx.state.phase === "fight" && host.team === u.team && host.kind === "champion") applyStatuses(ctx, host, a.ally.status, { source: u });
  if (P.time > 1e-9) return;
  burstOut(ctx, u, a, host.x, host.z, true);
  if (host.team !== u.team && ctx.state.phase === "fight") applyOnHit(ctx, host, a.enemy.onHit, u, u.x, u.z, { impactId: a.id });
}

/** What ends a lunge or a slide out from outside (a shove, a stun, being put somewhere else). Inside nobody reaches it. */
export function endLunge(u: ChampionUnit): void {
  if (u.possess && u.possess.phase !== "in") u.possess = null;
}

/** It is flying past bodies: nobody is pushed aside by it, nor pushes it. */
export const lunging = (u: ChampionUnit): boolean => !!u.possess && u.possess.phase !== "in";

