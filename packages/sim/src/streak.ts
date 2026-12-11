// A run of hits on one enemy (ProjectileAbility.streak, Borza's Bolt): every `every`-th hit in a row on the same enemy
// puts the spec's statuses on it. Her own shots count, and so do her companion's bites when its def says so
// (CompanionDef.streak). A counted hit on anybody else starts the run again on that one.

import { abilityById, getChampion, type StreakSpec } from "@smash/content";
import type { Ctx } from "./context.ts";
import type { ChampionUnit, Unit } from "./state.ts";
import { applyStatuses } from "./status.ts";

/** The run the champion's basic attack counts, if it has one. */
export function streakOf(u: ChampionUnit): StreakSpec | undefined {
  const a = getChampion(u.champion).abilities.primary;
  return a?.kind === "projectile" ? a.streak : undefined;
}

/** The run an ability's hits count toward, by its id (a shot carries the id of what fired it). */
export function streakOfAbility(abilityId: string | null): StreakSpec | undefined {
  const a = abilityId ? abilityById(abilityId) : undefined;
  return a?.kind === "projectile" ? a.streak : undefined;
}

/**
 * A counted hit of `u`'s landed on `target`: one more in the run on it (the first, on anybody new), and on the run's
 * `every`-th the statuses go on and the count starts again. The orb holds no status: it is not counted.
 */
export function countStreak(ctx: Ctx, u: ChampionUnit | undefined, target: Unit, spec: StreakSpec | undefined): void {
  if (!u || !spec || target.dead || target.team === u.team) return;
  const s = u.streak;
  s.count = s.target === target.id ? s.count + 1 : 1;
  s.target = target.id;
  if (s.count < spec.every) return;
  s.count = 0;
  applyStatuses(ctx, target, spec.status, { source: u, slot: "primary" });
  ctx.events.push({ t: "streak", unit: u.id, target: target.id, x: target.x, z: target.z });
}
