import { SPIRIT_LEASH, spirit } from "../companions.ts";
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
 * steadied friend. Low damage, no heal: she wins by position.
 */
export const efua: Champion = {
  id: "efua",
  name: "Efua",
  role: "Spirit sorceress · controller",
  blurb: "Sends a spirit to protect allies or weaken enemies. Fear drives foes away from her.",
  playable: true,
  stats: { hp: 175, radius: 0.65 },
  color: TURQUOISE,
  particles: ["#8ff2f5", "#0b6f78"],
  companion: spirit,
  // Inside the Cowrie's 10 m.
  bot: { style: "ranged", keepRange: { min: 6, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "efua.cowrie",
      name: "Cowrie",
      description: "After {0.35 s}, fires a shell ({10 m}, {9 damage}). Hits on *Spirit*'s foe add {0.5 s} to it (max {10 s}) and cut *Spirit Rush* by {0.5 s}. On an ally or her, it gains from any hit.",
      icon: "cowrie",
      // A shell every 0.8 s: 11 damage a second, the low end of the ranged kits, for one that weakens as it shoots.
      cooldown: 0.45,
      castTime: 0.35,
      castMoveMultiplier: 0.1,
      speed: 34,
      range: 10,
      radius: 0.5,
      // Solid ranged poke: keeps the Spirit on and cuts Spirit Rush's cooldown (`feed`).
      onHit: { damage: 9 },
      visual: { core: "#fdfbf0", glow: TURQUOISE, size: 0.22 },
      cratePush: 3,
      color: TURQUOISE,
      vfx: { code: "efua_cowrie" },
      sfx: { cast: "mask_draw", fire: "mask_shell", hit: "mask_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "efua.spiritRush",
      name: "Spirit Rush",
      description: "After {0.75 s} ({0.35 s} if it sits on her), the *Spirit* flies {12 m} at the cursor: {18 damage}, *Knockback* {2.5 m}, and sits on whom it hits. On a foe or not out: she shoots it.",
      icon: "spiritRush",
      cooldown: 5.5,
      castTime: 0.75,
      selfSpiritCastTime: 0.35,
      castMoveMultiplier: 0.2,
      speed: 38,
      range: 12,
      radius: 0.5,
      // Strong (rules.impact.minShove): into a wall it is a slam, as the R -> R yank is.
      onHit: { damage: 18, knockback: { distance: 2.5, duration: 0.25 } },
      companionCharge: true,
      visual: { core: "#101018", glow: TURQUOISE, size: 0.3, heavy: true },
      cratePush: 10,
      color: TURQUOISE,
      vfx: { code: "efua_rush" },
      sfx: { cast: "mask_wind", fire: "mask_rush", hit: "mask_strike" },
    },
    mobility: {
      kind: "blink",
      id: "efua.shroud",
      // Immaterial frames (ADR 0047): she fades out over the wind-up, gone after its first moment.
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
      name: "Shroud",
      description: "After {0.2 s}, *Immaterial*, blinks {7.5 m} and leaves {40%} [slow] ({1.2 s}) on enemies within {2.8 m}. Aimed at the *Spirit*: blinks to it ({15 m}); if it hangs, they swap.",
      icon: "shroud",
      cooldown: 7,
      castTime: 0.2,
      castMoveMultiplier: 0.8,
      recovery: 0.15,
      maxRange: 7.5,
      // Wherever it is, while the link holds.
      swapCompanion: { range: SPIRIT_LEASH.range, snap: 2.2 },
      departure: { radius: 2.8, status: [{ id: "slow", amount: 0.4, duration: 1.2 }] },
      color: SUNFLOWER,
      vfx: { code: "efua_shroud" },
      sfx: { fire: "mask_shroud" },
    },
    q: withEx<NovaAbility>(
      {
        kind: "nova",
        id: "efua.dread",
        name: "Dread",
        description: "After {0.35 s}, gets a [shield] of {25} ({2.5 s}); enemies within {3.5 m} get [fear] for {1 s}. The *Spirit* bursts too ({3.5 m}), hanging or on a foe, who fears {30%} longer.",
        icon: "dread",
        // The slot's own range (9 to 10 s), as Pyra's Flame Shield, the same shield with a shove: at 8.5 it was the shortest Q
        // in the roster, on a kit whose circle takes 1.5 s off it besides.
        cooldown: 9.5,
        // Read and answered, no longer a reflex: it deals nothing (nor does Terror), it only drives away.
        castTime: 0.35,
        castMoveMultiplier: 0.6,
        radius: 3.5,
        self: [{ id: "shield", amount: 25, duration: 2.5 }],
        onHit: { damage: 0, status: [{ id: "fear", duration: 1 }] },
        companionBurst: { radius: 3.5 },
        color: COWRIE,
        vfx: { code: "efua_dread" },
        sfx: { fire: "mask_dread" },
      },
      {
        id: "efua.dread.ex",
        name: "Terror",
        sfx: { fire: "mask_terror" },
        description: "As *Dread*, but within {4.5 m} of her and {5 m} of the *Spirit*, and the [fear] lasts {1.3 s}.",
        radius: 4.5,
        onHit: { damage: 0, status: [{ id: "fear", duration: 1.3 }] },
        companionBurst: { radius: 5 },
      },
    ),
    e: {
      kind: "groundAoe",
      id: "efua.maskCircle",
      name: "Mask Circle",
      description: "After {0.3 s}, circle ({11 m}) bursts in {0.7 s} ({2.8 m}): {14 damage}, {40%} [slow] ({1.5 s}), {40%} [lento] ({2.5 s}). On *Spirit*'s foe: +{10} energy, -{1.5 s} *Shroud*/*Dread*.",
      icon: "maskCircle",
      cooldown: 7.5,
      castTime: 0.3,
      castMoveMultiplier: 0.5,
      maxRange: 11,
      radius: 2.8,
      // 1 s from the press: hexes enemies with slow + slower cooldowns rather than locking them in place.
      delay: 0.7,
      spiritResonance: { slots: ["mobility", "q"], cutCooldown: 1.5, energy: 10 },
      onHit: { damage: 14, status: [{ id: "slow", amount: 0.4, duration: 1.5 }, { id: "lento", amount: 0.4, duration: 2.5 }] },
      color: SUNFLOWER,
      vfx: { code: "efua_circle" },
      sfx: { cast: "mask_lift", fire: "mask_circle", hit: "mask_crush" },
    },
    companion: {
      kind: "companionCommand",
      id: "efua.spirit",
      name: "Spirit",
      description: "Sends *Spirit* ({11 m}, {6 s}); past {15 m} it is gone. Sits on an ally or her: [unstoppable], {25%} [haste]; or a foe within {3 m}: {30%} [weaken], R again ({0.5 s}): {14 damage}, *Knockback* {4 m}.",
      icon: "spirit",
      cooldown: 10,
      energyCost: 25,
      color: TURQUOISE,
      vfx: { code: "efua_spirit" },
      sfx: { fire: "mask_send" },
    },
    ultimate: {
      kind: "nova",
      id: "efua.masquerade",
      name: "Masquerade",
      description: "After {1.2 s}, a wave runs {8 m} in {0.6 s}: {30 damage}, {60%} fading [slow] ({5 s}), {60%} [lento] ({5 s}), [silence] ({2.5 s}). Past {2 m} damage and times fall, to {30%} at the edge.",
      icon: "masquerade",
      cooldown: 0,
      energyCost: 100,
      castTime: 1.2,
      castMoveMultiplier: 0,
      radius: 8,
      // It runs out of her (Dota's Requiem of Souls): all of it in arm's reach, 30% of it at the edge. Nothing for
      // her own side.
      wave: { duration: 0.6, falloff: { from: 2, min: 0.3 } },
      onHit: {
        damage: 30,
        status: [
          { id: "slow", duration: 5, amount: 0.6, fading: true },
          { id: "lento", duration: 5, amount: 0.6 },
          { id: "silence", duration: 2.5 },
        ],
      },
      color: TURQUOISE,
      vfx: { code: "efua_masquerade" },
      sfx: { cast: "ult_cast", fire: "masquerade" },
    },
  },
};
