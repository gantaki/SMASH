// Test data only, imported by the sim's tests. Kinds and mechanics that no champion plays right now stay in the game and
// are tested with these specs: the Gravity Well (`gravityWell`) and Drift (a scurry the companion's well carries on,
// `companionCarry`), Lune's last numbers for them; and a Flight (`hover`) of her first numbers, which her own (back
// since December 2026) has since outgrown.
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

export const drift = {
  kind: "scurry",
  id: "test.drift",
  name: "Drift",
  description: "",
  icon: "float",
  cooldown: 7,
  recovery: 0.1,
  minRange: 2.5,
  maxRange: 6,
  duration: 0.32,
  companionCarry: 4,
  self: [{ id: "unstoppable", duration: 0.55 }],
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
