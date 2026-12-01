// Test data only, imported by the sim's tests. Kinds that no champion plays right now stay in the game and are tested
// with these specs: Lune's Flight (`hover`) and Gravity Well (`gravityWell`), their last numbers before her kit was
// rebuilt around pull and push (ADR 0020).
import { getChampion, type Ability, type AbilitySlot } from "@smash/content";

export const flight = {
  kind: "hover",
  id: "test.flight",
  name: "Flight",
  description: "",
  icon: "float",
  cooldown: 7,
  duration: 1.5,
  moveMultiplier: 1.25,
  color: "#b9a4ff",
} satisfies Ability;

export const gravityWell = {
  kind: "gravityWell",
  id: "test.gravityWell",
  name: "Gravity Well",
  description: "",
  icon: "well",
  cooldown: 9.5,
  distance: 2.6,
  radius: 1.8,
  duration: 2,
  color: "#8f73ff",
} satisfies Ability;

/** Puts `ability` in a champion's slot; returns what puts its own back. */
export function lend(champion: string, slot: AbilitySlot, ability: Ability): () => void {
  const kit = getChampion(champion).abilities as Partial<Record<AbilitySlot, Ability>>;
  const own = kit[slot];
  kit[slot] = ability;
  return () => void (kit[slot] = own);
}
