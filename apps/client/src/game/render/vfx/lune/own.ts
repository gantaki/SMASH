// What is Lune's: the code an ability, a projectile or a companion names, and where her hand is.

import { abilityById, getChampion, type AbilitySlot } from "@smash/content";
import type { ChampionUnit, CompanionUnit, MatchState, Unit } from "@smash/sim";
import type { ChampionFx, FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import type { LuneCode } from "./codes.ts";

/** The code effect ability `id` names. */
export const codeOf = (id: string | null | undefined): string | undefined => (id ? abilityById(id)?.vfx?.code : undefined);

export const unitOf = (s: MatchState, id: number): Unit | undefined => s.units.find((u) => u.id === id);

/** Whether `u` is a champion whose kit names `code` in `slot` (its EX version keeps the base's effects). */
export function kitHas(u: Unit | undefined, slot: AbilitySlot, code: LuneCode): u is ChampionUnit {
  return u?.kind === "champion" && getChampion(u.champion).abilities[slot]?.vfx?.code === code;
}

/** Whether companion `c`'s owner's companion names `code`. */
export function petHas(s: MatchState, c: CompanionUnit, code: LuneCode): boolean {
  const o = unitOf(s, c.owner);
  return o?.kind === "champion" && getChampion(o.champion).companion?.vfx?.code === code;
}

/** Hand height (m) of a champion casting. */
export const HAND_Y = 1.25;
/** Where the casting hand is, from a champion at (x, z) facing (dx, dz): a little forward and to the right. */
export function hand(x: number, z: number, dx: number, dz: number, y = HAND_Y): { x: number; y: number; z: number } {
  return { x: x + dx * 0.5 + dz * 0.35, y, z: z + dz * 0.5 - dx * 0.35 };
}

/** The unit vector from a unit to the point it aims at (or +z). */
export function aimDir(fx: number, fz: number, tx: number, tz: number): { dx: number; dz: number } {
  const d = Math.hypot(tx - fx, tz - fz);
  return d > 1e-6 ? { dx: (tx - fx) / d, dz: (tz - fz) / d } : { dx: 0, dz: 1 };
}

/** One effect of the kit: the ChampionFx methods it uses, plus clear and warm. */
export type Part = Omit<ChampionFx, "warm"> & { warm(c: FxCtx): void };

/** A steady rate (per second) of something emitted per frame, without depending on the frame rate. */
export function count(rate: number, dt: number): number {
  const n = rate * dt;
  return Math.floor(n) + (Math.random() < n - Math.floor(n) ? 1 : 0);
}

export type { Kit };
