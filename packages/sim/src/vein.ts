// A vein (VeinAbility: Varga's Vein): a tie to a friend, or to its caster, that feeds them for every hit the caster lands.

import { abilityById } from "@smash/content";
import type { Ability, AbilitySlot } from "@smash/content";
import { heal } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { isImmaterial } from "./immaterial.ts";
import { championById, champions, onField, type ChampionUnit, type MatchState } from "./state.ts";
import { sightLine } from "./vision.ts";

type Vein = Extract<Ability, { kind: "vein" }>;

/** The first allied champion along the line to the cursor it would take hold of now, if there is one. Read-only. */
export function veinCatch(state: MatchState, u: ChampionUnit, a: Vein, aim: { x: number; z: number } = u.aim): ChampionUnit | undefined {
  const d = Math.hypot(aim.x - u.x, aim.z - u.z);
  const nx = d > 1e-6 ? (aim.x - u.x) / d : Math.sin(u.face);
  const nz = d > 1e-6 ? (aim.z - u.z) / d : Math.cos(u.face);
  let best: ChampionUnit | undefined;
  let bestAlong = Infinity;
  for (const t of champions(state)) {
    if (t.team !== u.team || t === u || !onField(t) || isImmaterial(t)) continue;
    const along = (t.x - u.x) * nx + (t.z - u.z) * nz;
    const aside = Math.abs((t.x - u.x) * nz - (t.z - u.z) * nx);
    if (along < 0 || along > a.range + t.radius || aside >= a.radius + t.radius || along >= bestAlong || !sightLine(state, u, t)) continue;
    best = t;
    bestAlong = along;
  }
  return best;
}

/** The wind-up is over: it takes hold, and whoever it holds is healed at once. */
export function throwVein(ctx: Ctx, u: ChampionUnit, a: Vein, slot: AbilitySlot): void {
  const friend = veinCatch(ctx.state, u, a);
  const held = friend ? (a.both ? [friend, u] : [friend]) : [u];
  u.vein = { abilityId: a.id, slot, to: held.map((t) => t.id), time: a.time };
  for (const t of held) {
    heal(ctx, t, a.heal, u, slot);
    ctx.events.push({ t: "vein", unit: u.id, to: t.id, x: t.x, z: t.z, abilityId: a.id });
  }
}

/** A hit of `u`'s landed on an enemy champion or the orb: everybody its vein holds is fed. */
export function drip(ctx: Ctx, u: ChampionUnit): void {
  const a = u.vein ? abilityById(u.vein.abilityId) : undefined;
  if (!u.vein || a?.kind !== "vein" || ctx.state.phase !== "fight") return;
  for (const id of u.vein.to) {
    const t = championById(ctx.state, id);
    if (!t || t.dead) continue;
    heal(ctx, t, a.drip, u, u.vein.slot);
    ctx.events.push({ t: "veinDrip", unit: u.id, to: t.id, x: t.x, z: t.z });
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
  v.to = v.to.filter((id) => {
    if (id === u.id) return true;
    const t = championById(ctx.state, id);
    return !!t && onField(t) && Math.hypot(t.x - u.x, t.z - u.z) <= a.leash;
  });
  if (!v.to.length) u.vein = null;
}
