import { rules } from "../arena.ts";
import type { Ability } from "../types.ts";

/**
 * `base` with an EX version (AbilityCommon.ex): the base ability with `changes` laid over it, at the price of an EX
 * (rules.energy.exCost). The EX keeps the base's cooldown, icon, colour, effects and sounds unless it changes them,
 * and has an id, a name and a description of its own.
 */
export const withEx = <A extends Ability>(base: A, changes: Partial<Omit<A, "kind" | "ex" | "energyCost">> & Pick<A, "id" | "name" | "description">): A => ({
  ...base,
  // The base's details are the base's: an EX says its own, or none.
  ex: { ...base, details: undefined, ...changes, energyCost: rules.energy.exCost },
});
