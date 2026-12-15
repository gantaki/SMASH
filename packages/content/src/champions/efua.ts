import { spirit } from "../companions.ts";
import type { Champion, NovaAbility } from "../types.ts";
import { withEx } from "./ex.ts";

// Turquoise cloth with a sunflower-yellow pattern, white cowrie (docs/champions/efua.md, "Look"): ebony is too dark
// to read as an icon or on the floor.
const TURQUOISE = "#19d3da";
const SUNFLOWER = "#f2c230";
const COWRIE = "#f6efe0";

/**
 * Efua, the spirit sorceress: she decides where another's body goes. Her Spirit hangs where she sent it, and then her
 * fear and her charge both drive the enemy away from it, or sits on a fighter and changes them: a weakened enemy, a
 * steadied friend. Low damage, no heal, no shield: she wins by position.
 */
export const efua: Champion = {
  id: "efua",
  name: "Efua",
  role: "Spirit sorceress · controller",
  blurb: "Sends a mask spirit to hang or sit on a fighter: it weakens a foe or steadies a friend, and her fear drives enemies away from it. Frail: 170 health.",
  playable: true,
  stats: { hp: 170, radius: 0.65 },
  color: TURQUOISE,
  particles: ["#8ff2f5", "#0b6f78"],
  companion: spirit,
  // Inside the Cowrie's 9 m.
  bot: { style: "ranged", keepRange: { min: 5.5, max: 8.5 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "efua.cowrie",
      name: "Cowrie",
      description: "After a {0.3 s} wind-up, a shell ({9 m}): {8 damage}. A hit on the enemy the *Spirit* sits on keeps it out {0.5 s} longer, {10 s} in all at most.",
      icon: "cowrie",
      cooldown: 0.45,
      castTime: 0.3,
      castMoveMultiplier: 0.2,
      speed: 30,
      range: 9,
      radius: 0.4,
      // Low on purpose: what her shots are for is keeping the Spirit on (the `spirit` command's `feed`).
      onHit: { damage: 8 },
      visual: { core: "#fdfbf0", glow: TURQUOISE, size: 0.18 },
      cratePush: 3,
      color: TURQUOISE,
      sfx: { fire: "wisp_shot", hit: "hook_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "efua.spiritRush",
      name: "Spirit Rush",
      description: "After {0.6 s} the *Spirit* flies {9 m} from its place toward the cursor: the first enemy takes {12 damage}, *Knockback* {3 m}, and it sits on them. No *Spirit* out: she shoots it.",
      icon: "spiritRush",
      cooldown: 6,
      // Wound up standing still: the warning of a shove that slams, and it comes from where the Spirit is, not from her.
      castTime: 0.6,
      castMoveMultiplier: 0,
      speed: 32,
      range: 9,
      radius: 0.5,
      // Thrown the way it flies: a strong shove (3 m), a slam into what is hard.
      onHit: { damage: 12, knockback: { distance: 3, duration: 0.2 } },
      companionCharge: true,
      visual: { core: "#101018", glow: TURQUOISE, size: 0.3, heavy: true },
      cratePush: 8,
      color: TURQUOISE,
      sfx: { cast: "fire_charge", fire: "hook_throw", hit: "heavy_hit" },
    },
    mobility: {
      kind: "blink",
      id: "efua.shroud",
      // Immaterial frames (ADR 0047): she fades out over the wind-up, gone after its first moment.
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
      name: "Shroud",
      description: "After a {0.2 s} wind-up, blinks to the cursor, up to {5 m}, *Immaterial* as she fades out.",
      icon: "shroud",
      cooldown: 9,
      castTime: 0.2,
      castMoveMultiplier: 0.8,
      recovery: 0.15,
      // Short: one escape, and nothing to do with the Spirit.
      maxRange: 5,
      color: SUNFLOWER,
      sfx: { fire: "blink" },
    },
    q: withEx<NovaAbility>(
      {
        kind: "nova",
        id: "efua.dread",
        name: "Dread",
        description: "After a {0.2 s} wind-up, [fear] {0.8 s} on enemies within {3 m}. A hanging *Spirit* bursts too: enemies within {3.5 m} of it flee it. On the enemy it sits on, [fear] lasts {50%} longer.",
        icon: "dread",
        cooldown: 10,
        // A beat shown on the floor, round her and round the hanging Spirit.
        castTime: 0.2,
        castMoveMultiplier: 0.8,
        radius: 3,
        // No damage and no shove: whoever is caught runs from the middle of the burst that caught it.
        onHit: { damage: 0, status: [{ id: "fear", duration: 0.8 }] },
        companionBurst: { radius: 3.5 },
        color: COWRIE,
        sfx: { fire: "nova" },
      },
      {
        id: "efua.dread.ex",
        name: "Terror",
        description: "As *Dread*, but within {4.5 m} of her and {5 m} of the hanging *Spirit*, and the [fear] lasts {1.3 s}.",
        radius: 4.5,
        onHit: { damage: 0, status: [{ id: "fear", duration: 1.3 }] },
        companionBurst: { radius: 5 },
      },
    ),
    e: {
      kind: "groundAoe",
      id: "efua.maskCircle",
      name: "Mask Circle",
      description: "After a {0.3 s} wind-up, a circle up to {9 m} away goes off in {0.9 s}: enemies within {2.5 m} take {14 damage} and [root] for {1 s}.",
      icon: "maskCircle",
      cooldown: 8,
      castTime: 0.3,
      castMoveMultiplier: 0.5,
      maxRange: 9,
      radius: 2.5,
      // 1.2 s from the press: walked out of unless something holds the enemy in it (her Dread drives them into it).
      delay: 0.9,
      onHit: { damage: 14, status: [{ id: "root", duration: 1 }] },
      color: SUNFLOWER,
      sfx: { cast: "windup_fire", fire: "aoe_mark" },
    },
    companion: {
      kind: "companionCommand",
      id: "efua.spirit",
      name: "Spirit",
      description: "Flies to a point ({10 m}), out {6 s}. Sits on a fighter within {1 m} of it or who touches it, or hangs. On an enemy: {25%} [weaken]. On an ally or her: [unstoppable] {1.5 s}, {25%} [haste].",
      icon: "spirit",
      cooldown: 12,
      energyCost: 25,
      color: TURQUOISE,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "buff",
      id: "efua.masquerade",
      name: "Masquerade",
      description: "After a {1 s} wind-up, within {6 m}: enemies get a {25%} [weaken] for {4 s} and [silence] for {2 s}; she and her allies get [unstoppable] for {2 s} and a {25%} [haste] for {3 s}.",
      icon: "masquerade",
      cooldown: 0,
      energyCost: 100,
      castTime: 1,
      castMoveMultiplier: 0,
      radius: 6,
      status: [{ id: "unstoppable", duration: 2 }, { id: "haste", duration: 3, amount: 0.25 }],
      // A small spirit on every enemy in the circle (drawn, not a unit): weakened for 4 s, shut for the first 2.
      blast: { radius: 6, onHit: { damage: 0, status: [{ id: "weaken", duration: 4, amount: 0.25 }, { id: "silence", duration: 2 }] } },
      color: TURQUOISE,
      sfx: { cast: "ult_cast", fire: "nova" },
    },
  },
};
