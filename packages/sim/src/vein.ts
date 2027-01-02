// A vein (VeinAbility: Varga's Vein): a tie to a friend that feeds them for every hit the
// caster lands; or to an enemy, off whom such hits feed the caster.

import { abilityById } from "@smash/content";
import type { Ability, AbilitySlot } from "@smash/content";
import { applyOnHit, heal } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { isImmaterial } from "./immaterial.ts";
import { championById, champions, onField, type ChampionUnit, type MatchState } from "./state.ts";
import { applyStatuses } from "./status.ts";
import { sightLine } from "./vision.ts";

type Vein = Extract<Ability, { kind: "vein" }>;

/** Whom a vein can take hold of: a champion of either side, or the orb. */
type Held = ChampionUnit | "orb";
const keyOf = (t: Held): number => (t === "orb" ? -1 : t.id);

/** The first along the line to the cursor it would take hold of now, friend or foe, if there is one. Read-only. */
export function veinCatch(state: MatchState, u: ChampionUnit, a: Vein, aim: { x: number; z: number } = u.aim): Held | undefined {
  const d = Math.hypot(aim.x - u.x, aim.z - u.z);
  const nx = d > 1e-6 ? (aim.x - u.x) / d : Math.sin(u.face);
  const nz = d > 1e-6 ? (aim.z - u.z) / d : Math.cos(u.face);
  const all: Held[] = champions(state).filter((t) => t !== u && onField(t) && !isImmaterial(t));
  if (state.orb.alive) all.push("orb");
  let best: Held | undefined;
  let bestAlong = Infinity;
  for (const t of all) {
    const at = t === "orb" ? state.orb : t;
    const along = (at.x - u.x) * nx + (at.z - u.z) * nz;
    const aside = Math.abs((at.x - u.x) * nz - (at.z - u.z) * nx);
    if (along < 0 || along > a.range + at.radius || aside >= a.radius + at.radius || along >= bestAlong || !sightLine(state, u, at)) continue;
    best = t;
    bestAlong = along;
  }
  return best;
}

/** The wind-up is over: it takes hold. A friend is healed at once, an enemy struck. */
export function throwVein(ctx: Ctx, u: ChampionUnit, a: Vein, slot: AbilitySlot): void {
  // (What the last one held is let go first: the throw's own blow feeds nobody.)
  u.vein = null;
  const met = veinCatch(ctx.state, u, a);
  if (!met) return;
  if (met === "orb" || met.team !== u.team) {
    const at = met === "orb" ? ctx.state.orb : met;
    if (!applyOnHit(ctx, met, a.enemy.onHit, u, u.x, u.z, { directed: true, ability: a.id }) || u.dead) return;
    if (met !== "orb" && !onField(met)) return;
    u.vein = { abilityId: a.id, slot, to: [u.id], from: keyOf(met), time: a.time };
    ctx.events.push({ t: "vein", unit: u.id, to: keyOf(met), x: at.x, z: at.z, abilityId: a.id });
    return;
  }
  u.vein = { abilityId: a.id, slot, to: [met.id], time: a.time };
  heal(ctx, met, a.heal, u, slot);
  ctx.events.push({ t: "vein", unit: u.id, to: met.id, x: met.x, z: met.z, abilityId: a.id });
}

/** A hit of `u`'s landed on `on` (an enemy champion's id, -1 the orb): its vein feeds whom it feeds. Tied to an enemy, only hits on them do. */
export function drip(ctx: Ctx, u: ChampionUnit, on: number): void {
  const a = u.vein ? abilityById(u.vein.abilityId) : undefined;
  if (!u.vein || a?.kind !== "vein" || ctx.state.phase !== "fight" || (u.vein.from !== undefined && u.vein.from !== on)) return;
  for (const id of u.vein.to) {
    const t = championById(ctx.state, id);
    if (!t || t.dead) continue;
    heal(ctx, t, u.vein.from === undefined ? a.drip : a.enemy.drip, u, u.vein.slot);
    ctx.events.push({ t: "veinDrip", unit: u.id, to: t.id, from: u.vein.from ?? null, x: t.x, z: t.z });
  }
}

/** Every tick: its time runs, and it lets go of whoever is too far or off the field. */
export function updateVein(ctx: Ctx, u: ChampionUnit): void {
  const v = u.vein;
  if (!v) return;
  const a = abilityById(v.abilityId);
  v.time -= ctx.dt;
  // (Swallowed, she holds nobody; in a body of her own choosing she goes on.)
  if (a?.kind !== "vein" || v.time <= 1e-9 || u.dead || (!onField(u) && u.possess?.phase !== "in")) {
    u.vein = null;
    return;
  }
  const reaches = (id: number): boolean => {
    if (id === u.id) return true;
    const t = id === -1 ? ctx.state.orb : championById(ctx.state, id);
    return !!t && ("alive" in t ? t.alive : onField(t)) && Math.hypot(t.x - u.x, t.z - u.z) <= a.leash;
  };
  v.to = v.to.filter(reaches);
  if (!v.to.length || (v.from !== undefined && !reaches(v.from))) u.vein = null;
  else if (v.from !== undefined && v.from >= 0) {
    const t = championById(ctx.state, v.from);
    if (t && ctx.state.phase === "fight") applyStatuses(ctx, t, a.enemy.status, { source: u });
  }
}
