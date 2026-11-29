// Test data only, imported by the sim's tests. The Harpoon left Grakk's kit when Axe Throw took his right click; the
// hook (`hook`, `onHit.pull`, `throughCompanion: pullCaster`) stays in the game and is tested on him with this spec,
// the Harpoon's last numbers.
import { grakk, type Ability } from "@smash/content";

export const harpoon = {
  kind: "projectile",
  id: "test.harpoon",
  name: "Harpoon",
  nameRu: "Гарпун",
  descriptionRu: "",
  icon: "hook",
  cooldown: 6,
  castTime: 0.35,
  castMoveMultiplier: 0.4,
  speed: 17.4,
  range: 11,
  radius: 0.45,
  onHit: { damage: 10, pull: { stopDistance: 1.5, duration: 0.24 } },
  visual: { core: "#fff3c4", glow: "#ffc93c", size: 0.26 },
  hook: true,
  throughCompanion: { kind: "pullCaster", stopDistance: 1.3 },
  color: "#ffc93c",
} satisfies Ability;

/** Puts the Harpoon in Grakk's right click; returns what puts his own back. */
export function lendHarpoon(): () => void {
  const kit = grakk.abilities as { secondary?: Ability };
  const own = kit.secondary;
  kit.secondary = harpoon;
  return () => void (kit.secondary = own);
}
