// A run of hits on one enemy (ProjectileAbility.streak, Borza's Bolt): from the `hits`-th hit in a row on the same
// enemy, each no more than `within` seconds after the one before, every hit puts the spec's statuses on it. Her own
// shots count, and so do her companion's bites when its def says so (CompanionDef.streak). A counted hit on anybody
// else starts the run again on that one.

import { abilityById, getChampion, type StreakSpec } from "@smash/content";
import type { Ctx } from "./context.ts";
import type { ChampionUnit, Unit } from "./state.ts";
import { TICK_DT } from "./tick.ts";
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
 * A counted hit of `u`'s landed on `target`: one more in the run on it (the first, on anybody new or after too long a
 * gap), and from the run's `hits`-th on, the statuses go on it again with every hit. The orb holds no status: it is not
 * counted.
 */
export function countStreak(ctx: Ctx, u: ChampionUnit | undefined, target: Unit, spec: StreakSpec | undefined): void {
  if (!u || !spec || target.dead || target.team === u.team) return;
  const s = u.streak;
  const tick = ctx.state.tick;
  const inRun = s.target === target.id && (tick - s.tick) * TICK_DT <= spec.within + 1e-9;
  s.count = inRun ? s.count + 1 : 1;
  s.target = target.id;
  s.tick = tick;
  if (s.count < spec.hits) return;
  applyStatuses(ctx, target, spec.status, { source: u, slot: "primary" });
  // The run's own hit that marks it is told once (its effect); the hits that keep the mark on are not.
  if (s.count === spec.hits) ctx.events.push({ t: "streak", unit: u.id, target: target.id, x: target.x, z: target.z });
}
