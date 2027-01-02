// A lunge into a body (PossessAbility: Varga's Possession, ADR 0073). Three phases on one field, ChampionUnit.possess: the `lunge` (on
// the field, in everybody's way, to be struck and stopped), `in` (inside its host: UnitBase.inside, off the field for
// everything, as in a mouth or a jar) and `out` (sliding away from it, past bodies). Whatever takes the host off the
// field lets it out where the host was, so nothing else has to know that somebody is in there.

import { type Ability, type AbilitySlot, type StatusSpec } from "@smash/content";
import { canTouchBat, castRiddenOrb, dismountBat, flyMeetup, mountBat } from "./bat.ts";
import { applyOnHit, hittables, targetPos } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { resolveSolid } from "./geometry.ts";
import { isImmaterial } from "./immaterial.ts";
import { contactAt } from "./solids.ts";
import { abilityOf, champions, companionOf, isDouble, onField, unitById, type ChampionUnit, type MatchState, type Unit } from "./state.ts";
import { applyStatuses, hasStatus, removeStatus, statusOf } from "./status.ts";

type Possess = Extract<Ability, { kind: "possess" }>;

/** How finely the way out is looked along for something solid (m): numerical, not balance. */
const LOOK = 0.1;
/** Under this the cursor is on the spot itself and gives no direction (numerical). */
const AIM_EPS = 0.05;

const abilityIn = (u: ChampionUnit): Possess | undefined => {
  const a = u.possess ? abilityOf(u, u.possess.slot) : undefined;
  return a?.kind === "possess" ? a : undefined;
};

/** What it holds an enemy with while it is inside: a stun, or its own steps (PossessAbility.enemy.puppet). */
const holdOf = (a: Possess): StatusSpec => ({ id: a.enemy.puppet ? "puppet" : "stun", duration: a.enemy.hold });
/** Whether leaving an enemy is a blow at all. */
const hurts = (a: Possess): boolean => a.enemy.onHit.damage > 0;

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
  u.possess = { slot: u.possess!.slot, phase: "in", vx: 0, vz: 0, time, total: time };
  u.inside = host.id;
  u.x = host.x;
  u.z = host.z;
  u.buffer = [];
  const into = abilityIn(u)?.intoCompanion;
  if (host.kind === "companion" && into) mountBat(host, into);
  ctx.events.push({ t: "possessIn", unit: u.id, host: host.id, x: host.x, z: host.z });
}

/** The way out from (x, z) toward the cursor: where it starts (beside what is solid), which way, and how far it is clear. */
function wayFrom(state: MatchState, u: ChampionUnit, a: Possess, x: number, z: number): { x: number; z: number; nx: number; nz: number; run: number } {
  const p = resolveSolid(state, x, z, u.radius, { skipUnitId: u.id });
  const { nx, nz, d } = toAim(u, p.x, p.z);
  const want = Math.min(a.out.distance, d);
  let run = 0;
  while (run < want) {
    const next = Math.min(want, run + LOOK);
    if (contactAt(state, p.x + nx * next, p.z + nz * next, u.radius, { skipUnitId: u.id })) break;
    run = next;
  }
  return { x: p.x, z: p.z, nx, nz, run };
}

/** Where it would come out if it left its host now (the arrow its player sees), or undefined when it is inside nobody. Read-only. */
export function possessExit(state: MatchState, u: ChampionUnit): { x: number; z: number; nx: number; nz: number; run: number } | undefined {
  const a = abilityIn(u);
  const host = possessedBy(state, u);
  return a && host ? wayFrom(state, u, a, host.x, host.z) : undefined;
}

/** Out of its host at (x, z); `slide`: on toward the cursor, as far as the way is clear. */
function burstOut(ctx: Ctx, u: ChampionUnit, a: Possess, x: number, z: number, slide: boolean): void {
  const host = u.inside;
  u.inside = -1;
  const ridden = unitById(ctx.state, host);
  if (ridden?.kind === "companion" && a.intoCompanion) dismountBat(ctx, ridden, u, a.intoCompanion);
  const way = wayFrom(ctx.state, u, a, x, z);
  u.x = way.x;
  u.z = way.z;
  const { nx, nz } = way;
  const run = slide ? way.run : 0;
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
 * It leaves its host, by its key or because its time is up. An enemy is let go (the hold it came with ends there) and
 * takes the blow of it.
 */
function quit(ctx: Ctx, u: ChampionUnit, a: Possess, host: Unit): void {
  const left = u.possess!.time;
  burstOut(ctx, u, a, host.x, host.z, true);
  if (host.team === u.team || ctx.state.phase !== "fight") return;
  // Only its own hold: a longer one of somebody else's stays.
  const { id } = holdOf(a);
  const held = statusOf(host, id);
  if (held && held.source === u.id && held.time <= left + 2 * ctx.dt) removeStatus(ctx, host, id, "expired");
  if (hurts(a)) applyOnHit(ctx, host, a.enemy.onHit, u, u.x, u.z, { impactId: a.id });
}

/**
 * A press while it is inside (tryCast asks it first): its own key lets it out at once, whoever the host is; in its bat
 * the basic attack fires its normal Blood Orb; anything else does nothing. Null when the champion is not inside anybody by itself.
 */
export function possessPress(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): boolean | null {
  if (u.possess?.phase !== "in") return null;
  const a = abilityIn(u);
  const host = possessedBy(ctx.state, u);
  if (a?.intoCompanion && host?.kind === "companion" && slot === "primary") return castRiddenOrb(ctx, host, u);
  if (!a || !host || slot !== u.possess.slot || ctx.state.phase !== "fight") return false;
  quit(ctx, u, a, host);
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
  // Ordinary contact priority comes first. If nothing on the way takes the lunge, the bat may fly to the fixed
  // endpoint; the champion then tests physical contact again. The lunge itself never changes its direction or range.
  if (P.phase === "lunge" && ctx.state.phase === "fight" && meet(ctx, u, a)) return;
  if (u.possess !== P) return;
  // Something solid ahead ends it there (pushOut sets it beside). One it only leaves behind does not.
  const c = contactAt(ctx.state, u.x, u.z, u.radius, { skipUnitId: u.id });
  if (c && P.vx * c.nx + P.vz * c.nz < 0) {
    u.possess = null;
    return;
  }
  const pet = P.phase === "lunge" && a.intoCompanion && companionOf(ctx.state, u);
  if (pet && flyMeetup(ctx, pet, u) && meet(ctx, u, a)) return;
  if (P.time <= 1e-9) u.possess = null;
}

/** The first body in the way of the lunge. Returns whether the lunge is over. */
function meet(ctx: Ctx, u: ChampionUnit, a: Possess): boolean {
  const { state } = ctx;
  const touches = (x: number, z: number, r: number): boolean => Math.hypot(x - u.x, z - u.z) < u.radius + r;
  const pet = a.intoCompanion ? companionOf(state, u) : undefined;
  const friend = state.units.find((t) => t.team === u.team && t !== u && onField(t) && (t.kind === "champion" ? !isImmaterial(t) && touches(t.x, t.z, t.radius) : t === pet && canTouchBat(state, pet, u) && touches(t.x, t.z, t.radius + a.intoCompanion!.touch)));
  if (friend) {
    enter(ctx, u, friend, friend.kind === "companion" ? a.intoCompanion!.time : a.ally.time);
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
      if (hurts(a)) applyOnHit(ctx, t, a.enemy.onHit, u, u.x, u.z, { directed: true, ability: a.id });
      u.possess = null;
      return true;
    }
    // Taken hold of: a parry, a raised shield or a fake turns it, and one who cannot be held is only struck.
    const held = applyOnHit(ctx, t, { damage: 0, status: [holdOf(a)] }, u, u.x, u.z, { directed: true, grasps: true, ability: a.id });
    if (held && hasStatus(t, holdOf(a).id) && onField(t) && !t.forced) enter(ctx, u, t, a.enemy.hold);
    else {
      if (held && hurts(a)) applyOnHit(ctx, t, a.enemy.onHit, u, u.x, u.z, { directed: true, ability: a.id });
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
  // (In its bat it is the one who steers: bat.ts flyRidden.)
  u.x = host.x;
  u.z = host.z;
  u.face = host.face;
  P.time -= ctx.dt;
  if (ctx.state.phase === "fight" && host.team === u.team && host.kind === "champion") applyStatuses(ctx, host, a.ally.status, { source: u });
  // Its time is up, or somebody has freed an enemy of the hold.
  if (P.time <= 1e-9 || (host.team !== u.team && !hasStatus(host, holdOf(a).id))) quit(ctx, u, a, host);
}

/** `host` has died (a champion, or its own bat): whoever was in there by its own lunge is out, where it lies, in the same tick. */
export function leaveDead(ctx: Ctx, host: Unit): void {
  for (const u of champions(ctx.state)) {
    if (u.possess?.phase !== "in" || u.inside !== host.id) continue;
    const a = abilityIn(u);
    if (a) burstOut(ctx, u, a, host.x, host.z, false);
  }
}

/** What ends a lunge or a slide out from outside (a shove, a stun, being put somewhere else). Inside nobody reaches it. */
export function endLunge(u: ChampionUnit): void {
  if (u.possess && u.possess.phase !== "in") u.possess = null;
}

/** It is flying past bodies: nobody is pushed aside by it, nor pushes it. */
export const lunging = (u: ChampionUnit): boolean => !!u.possess && u.possess.phase !== "in";

