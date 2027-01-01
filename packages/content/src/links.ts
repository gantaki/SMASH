// Which of a champion's buttons work with what its R puts on the field (ADR 0036, docs/GAME_DESIGN.md §5 "R"): read
// off the data, so the interface can say it under a button's description ("Works with: Anchor") without a word of it
// in the description itself, and it cannot go stale. A link is a field of a button (or of its EX version) that does
// something with its caster's own companion; one the data cannot show (a status the companion leaves that a button
// reads in code) is named in the companion's `links`.

import { ABILITY_SLOTS, type Ability, type AbilitySlot, type Champion } from "./types.ts";

/** The fields of an ability (anywhere in it: its on-hit, a burst's last shot) that read its caster's own companion. */
export const COMPANION_LINK_FIELDS = [
  "companion", // Borza also grants her Hound haste.
  "magneticReturn",
  "throughCompanion",
  "companionEcho",
  "viaCompanion",
  "returnCompanion",
  "blowsCompanion",
  "toCompanion",
  "swapCompanion",
  "spiritResonance",
  "feedsCompanion",
  "spendsLight",
  "companionPush",
  "companionCarry",
  "kicksCompanion",
  "launchCompanion",
  "companionRise",
  "slamsIntoCompanion",
  "ringsCompanion",
  "hidesInCompanion",
  "tossesCompanion",
  "byCompanion",
  "companionCharge",
  "companionBurst",
  "throughGlass",
  "intoGlass",
  "blowsGlass",
] as const;

/** Whether `v` holds a link field with a value that is on (not false, 0 or absent), at any depth. */
function holdsLink(v: unknown): boolean {
  if (!v || typeof v !== "object") return false;
  for (const [k, x] of Object.entries(v)) {
    if ((COMPANION_LINK_FIELDS as readonly string[]).includes(k) && x !== undefined && x !== false && x !== 0) return true;
    if (holdsLink(x)) return true;
  }
  return false;
}

/** Whether a button, in either of its versions, works with its caster's own companion. */
export const abilityLinksCompanion = (a: Ability): boolean => holdsLink(a);

/** The slots of a champion's kit (never R itself) that work with what its R puts on the field, in slot order. */
export function companionLinks(c: Champion): AbilitySlot[] {
  const extra = c.companion?.links ?? [];
  return ABILITY_SLOTS.filter((s) => s !== "companion" && !!c.abilities[s] && (extra.includes(s) || abilityLinksCompanion(c.abilities[s]!)));
}

/** What the button in `slot` works with: for R, the buttons linked to it; for one of those, R; otherwise nothing. */
export function worksWith(c: Champion, slot: AbilitySlot): AbilitySlot[] {
  if (!c.abilities.companion) return [];
  const links = companionLinks(c);
  if (slot === "companion") return links;
  return links.includes(slot) ? ["companion"] : [];
}
