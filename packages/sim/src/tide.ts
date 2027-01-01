// A wave out and back (TideAbility: Varga's Red Tide): a front that strikes as it reaches, then a tug and a heal as it flows back.

import { abilityById, rules } from "@smash/content";
import { applyOnHit, damageStructuresInArea, heal, hittables, pushCrates, targetPos } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { champions, onField, seemsChampion, unitById, type ChampionUnit } from "./state.ts";

export function startTide(ctx: Ctx, u: ChampionUnit, a: { id: string; radius: number; duration: number }): void {
  const id = ctx.state.nextId++;
  ctx.state.tides.push({ id, owner: u.id, team: u.team, x: u.x, z: u.z, t: 0, struck: [], foes: 0, out: false, abilityId: a.id });
  ctx.events.push({ t: "tide", owner: u.id, x: u.x, z: u.z, radius: a.radius, back: false, abilityId: a.id });
}

/** How far the front is: out to the radius, a wait there, and it is over as it flows back. */
export function updateTides(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.tides.length - 1; i >= 0; i--) {
    const w = state.tides[i]!;
    const a = abilityById(w.abilityId);
    const owner = unitById(state, w.owner) ?? null;
    w.t += dt;
    if (a?.kind !== "tide" || state.phase !== "fight") {
      state.tides.splice(i, 1);
      continue;
    }
    const inReach = (pos: { x: number; z: number; radius: number }, r: number): boolean => Math.hypot(pos.x - w.x, pos.z - w.z) < r + pos.radius * rules.areaBodyFactor;
    if (!w.out) {
      const front = a.radius * Math.min(1, w.t / a.duration);
      for (const t of hittables(ctx, w.team)) {
        const key = t === "orb" ? -1 : t.id;
        if (w.struck.includes(key) || !inReach(targetPos(ctx, t), front)) continue;
        if (!applyOnHit(ctx, t, a.onHit, owner, w.x, w.z, { ability: a.id })) continue;
        w.struck.push(key);
        if (t !== "orb" && seemsChampion(state, t)) w.foes += 1;
      }
      if (w.t < a.duration - 1e-9) continue;
      w.out = true;
      damageStructuresInArea(ctx, w.x, w.z, a.radius, a.onHit.damage, owner);
      if (a.cratePush && owner) pushCrates(ctx, w.x, w.z, a.radius, a.cratePush, owner);
      continue;
    }
    if (w.t < a.duration + a.ebb.after - 1e-9) continue;
    state.tides.splice(i, 1);
    // No source for where it is tugged to: toward the middle of the wave, wherever its caster is by now.
    for (const t of hittables(ctx, w.team)) {
      const key = t === "orb" ? -1 : t.id;
      if (w.struck.includes(key) && inReach(targetPos(ctx, t), a.radius)) applyOnHit(ctx, t, a.ebb.onHit, owner, w.x, w.z, { impactId: a.id });
    }
    for (const u of champions(state)) if (u.team === w.team && onField(u) && inReach(u, a.radius)) heal(ctx, u, a.ebb.heal + a.ebb.perEnemy * w.foes, owner, "ultimate");
    ctx.events.push({ t: "tide", owner: w.owner, x: w.x, z: w.z, radius: a.radius, back: true, abilityId: a.id });
  }
}
