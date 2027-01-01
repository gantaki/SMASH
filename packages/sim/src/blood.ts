// Blood (Champion.blood, Varga): the charges her hits draw off the enemy, and what is paid for with them.

import { getChampion, rules } from "@smash/content";
import type { Ctx } from "./context.ts";
import type { ChampionUnit } from "./state.ts";

/** The charges a champion may hold, or 0 for a kit without blood. */
export const bloodMax = (champion: string): number => getChampion(champion).blood?.max ?? 0;

/** A hit of `u`'s drew blood (OnHit.drawsBlood): `n` charges more, up to its most, and all of them last from now. */
export function drawBlood(ctx: Ctx, u: ChampionUnit, n: number): void {
  const spec = getChampion(u.champion).blood;
  if (!spec || u.dead || ctx.state.phase !== "fight") return;
  u.blood = { charges: Math.min(spec.max, u.blood.charges + n), time: spec.lasts };
  ctx.events.push({ t: "blood", unit: u.id, charges: u.blood.charges, x: u.x, z: u.z });
}

/**
 * Something is paid for in blood (ProjectileAbility.paysBlood): every charge goes, and `price` health for each it was
 * short of the full count. Health given up is no damage (nobody dealt it, no shield takes it), but the heal cap follows it
 * down as it follows any loss. The last of it is never taken.
 */
export function payBlood(ctx: Ctx, u: ChampionUnit): void {
  const spec = getChampion(u.champion).blood;
  if (!spec) return;
  const short = spec.max - u.blood.charges;
  const health = Math.min(short * spec.price, Math.max(0, u.hp - 1));
  const charges = u.blood.charges;
  u.blood = { charges: 0, time: 0 };
  u.hp -= health;
  u.healCap = Math.min(u.healCap, u.hp + rules.healCap.margin);
  ctx.events.push({ t: "bloodPaid", unit: u.id, charges, health, x: u.x, z: u.z });
}

/** Every tick: the charges held run out together. */
export function updateBlood(ctx: Ctx, u: ChampionUnit): void {
  if (u.blood.charges <= 0) return;
  u.blood.time -= ctx.dt;
  if (u.blood.time <= 1e-9) u.blood = { charges: 0, time: 0 };
}
