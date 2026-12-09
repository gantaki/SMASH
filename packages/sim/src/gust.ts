// A wind round its caster that blows enemies away for a while (GustAbility; Phalena's Wingbeat). Kept in match state
// (MatchState.gusts), so snapshots carry it, and blown every tick before bodies are separated from what is solid
// (`collide`), as a gravity well's drag is: it moves a body, it is not a shove, so it slams nothing.

import { abilityById, rules, type GustAbility } from "@smash/content";
import { blowOrb, movable, pushCrates } from "./combat.ts";
import { blowCompanion } from "./companions.ts";
import type { Ctx } from "./context.ts";
import { companionOf, enemiesOf, isAirborne, liesAsCover, onField, unitById, type ChampionUnit } from "./state.ts";
import { applyStatuses, displacementFactor } from "./status.ts";

/** Meters: a body closer than this to the middle of the wind is blown along its owner's facing (it has no "away"). */
const GUST_CORE = 0.05;

/** The wind rises round `u`: it starts blowing on the next tick, its lantern and the crates in it go at once. */
export function startGust(ctx: Ctx, u: ChampionUnit, a: GustAbility): void {
  const { state } = ctx;
  // Her own lantern in the wind is blown on along the aim.
  const pet = a.blowsCompanion ? companionOf(state, u) : undefined;
  if (pet && !pet.dead && a.blowsCompanion && Math.hypot(pet.x - u.x, pet.z - u.z) <= a.radius + pet.radius) {
    blowCompanion(ctx, u, Math.sin(u.face), Math.cos(u.face), a.blowsCompanion);
  }
  if (a.cratePush) pushCrates(ctx, u.x, u.z, a.radius, a.cratePush, u);
  const id = state.nextId++;
  state.gusts.push({ id, owner: u.id, team: u.team, radius: a.radius, speed: a.speed, time: a.duration, duration: a.duration, touched: [], abilityId: a.id });
  ctx.events.push({ t: "gust", id, unit: u.id, x: u.x, z: u.z, radius: a.radius, duration: a.duration, abilityId: a.id });
}

/** One tick of every wind: enemies inside are blown away from its owner; it ends with its time or with its owner. */
export function updateGusts(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.gusts.length - 1; i >= 0; i--) {
    const g = state.gusts[i]!;
    const owner = unitById(state, g.owner);
    g.time -= dt;
    if (g.time < -1e-9 || !owner || owner.kind !== "champion" || !onField(owner)) {
      state.gusts.splice(i, 1);
      continue;
    }
    if (state.phase !== "fight") continue;
    // The orb belongs to no side: it is blown off too.
    blowOrb(ctx, owner.x, owner.z, g.radius, g.speed, owner);
    const a = abilityById(g.abilityId);
    const status = a?.kind === "gust" ? a.status : undefined;
    for (const t of enemiesOf(state, g.team)) {
      if (isAirborne(state, t) || liesAsCover(t)) continue;
      const dx = t.x - owner.x;
      const dz = t.z - owner.z;
      const d = Math.hypot(dx, dz);
      if (d >= g.radius + t.radius * rules.areaBodyFactor) continue;
      // Caught in the wind: weakened once, whether or not it can be moved (a perched or hovering champion is not).
      if (status && t.kind === "champion" && !g.touched.includes(t.id)) {
        g.touched.push(t.id);
        applyStatuses(ctx, t, status, { source: owner });
      }
      if (!movable(t)) continue;
      // Straight away from her; right on top of her, along where she faces.
      const nx = d > GUST_CORE ? dx / d : Math.sin(owner.face);
      const nz = d > GUST_CORE ? dz / d : Math.cos(owner.face);
      // Never blown past the edge of the wind in one tick.
      const move = Math.min(g.radius + t.radius * rules.areaBodyFactor - d, g.speed * displacementFactor(t) * dt);
      t.x += nx * move;
      t.z += nz * move;
    }
  }
}
