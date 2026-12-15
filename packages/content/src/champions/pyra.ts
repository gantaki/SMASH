import { wisp } from "../companions.ts";
import type { BlinkAbility, Champion } from "../types.ts";
import { withEx } from "./ex.ts";

const FIRE = "#ff7a2b";

/** What her shots and her Wisp's sparks add when they cross her Firewall: a small burn. */
const KINDLE_BURN = { id: "burn", duration: 2, amount: 2 } as const;
/** A Fire Bolt into a foe that burns: the burn runs this much longer, never past its full length. */
const KEEP_BURNING = { id: "burn", seconds: 1 } as const;

export const pyra: Champion = {
  id: "pyra",
  name: "Pyra",
  role: "Fire mage · ranged",
  blurb: "Keeps her distance and sets enemies alight: bolts that feed a burn, fireballs that burn, a wall of fire to shoot through. Blinks away. Low health.",
  playable: true,
  stats: { hp: 170, radius: 0.7 },
  color: FIRE,
  particles: ["#ff9e33", "#cc2405"],
  companion: wisp,
  // Inside the Fire Bolt's 11 m, so her bolts land rather than fade at the target.
  bot: { style: "ranged", keepRange: { min: 6, max: 9.5 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "pyra.fireBolt",
      name: "Fire Bolt",
      description: "After a {0.35 s} wind-up, a bolt ({11 m}): {11 damage}. On an enemy that burns, the [burn] runs {1 s} longer, never past its full length.",
      icon: "bolt",
      cooldown: 0.4,
      castTime: 0.35,
      castMoveMultiplier: 0.1,
      speed: 30,
      range: 11,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.44,
      // Keeps a burn going (Battlerite's Ashka): what her Fireball, Firewall and Wisp lit, her bolts keep alight.
      onHit: { damage: 11, prolongs: KEEP_BURNING },
      // Through her Firewall: a small burn on top (burns do not add up: it counts only while no bigger one runs).
      kindled: { onHit: { damage: 11, prolongs: KEEP_BURNING, status: [KINDLE_BURN] } },
      visual: { core: "#ffe2a0", glow: FIRE, size: 0.24 },
      cratePush: 3,
      color: FIRE,
      // A hybrid: Spine flashes where she casts and where it lands; in flight a ball of fire and a ribbon in code.
      vfx: { fire: "pyra_cast", hit: "pyra_bolt_hit", code: "pyra_fire_bolt" },
      sfx: { cast: "ember_draw", fire: "ember_bolt", hit: "fire_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "pyra.fireball",
      name: "Fireball",
      description: "After a {0.75 s} wind-up, fires {13 m} for {20 damage} and [burn] for {3 s} ({4 damage} a second). *Wisp* splits it into {3} of {12 damage}. *Firewall* raises burn to {6} a second.",
      icon: "orb",
      cooldown: 5,
      castTime: 0.75,
      castMoveMultiplier: 0.25,
      speed: 38,
      range: 13,
      radius: 0.62,
      onHit: { damage: 20, status: [{ id: "burn", duration: 3, amount: 4 }] },
      // Through her Firewall: easier to land, and it burns harder.
      kindled: { radius: 0.8, onHit: { damage: 20, status: [{ id: "burn", duration: 3, amount: 6 }] } },
      visual: { core: "#fff0c0", glow: "#ff5a1f", size: 0.44, heavy: true },
      cratePush: 8,
      throughCompanion: {
        kind: "split",
        count: 3,
        spreadDeg: 18,
        projectile: {
          speed: 38,
          range: 9,
          radius: 0.45,
          onHit: { damage: 12, status: [{ id: "burn", duration: 2, amount: 3 }] },
          kindled: { onHit: { damage: 12, status: [{ id: "burn", duration: 2, amount: 4 }] } },
          visual: { core: "#fff0c0", glow: "#ff5a1f", size: 0.32, heavy: true },
          cratePush: 2.5,
        },
      },
      color: "#ff5a1f",
      // A hybrid: the Spine flash of the release; the ball gathered in her hand, its flight and its blast in code.
      vfx: { fire: "pyra_cast_big", code: "pyra_fireball" },
      sfx: { cast: "inferno_draw", fire: "inferno", split: "wisp_split", hit: "fire_explosion" },
    },
    mobility: withEx<BlinkAbility>(
      {
        kind: "blink",
        id: "pyra.blink",
        sfx: { fire: "ember_step" },
        // Immaterial frames (ADR 0047): she fades out over the wind-up, gone after its first moment.
        immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
        name: "Blink",
        description: "After a {0.2 s} wind-up, blinks to the cursor, up to {8 m}, *Immaterial* as she fades out.",
        icon: "blink",
        cooldown: 7,
        // A beat to place the cursor (and, for the EX, for the enemy to see it coming): it can be interrupted.
        castTime: 0.2,
        castMoveMultiplier: 0.8,
        recovery: 0.15,
        maxRange: 8,
        color: FIRE,
        // A hybrid: Spine flashes where she leaves and lands; in code three ribbons of fire braided along the jump, and the
        // ring of flames Flash Fire arrives in.
        vfx: { fire: "pyra_blink_out", hit: "pyra_blink_in", code: "pyra_blink" },
      },
      {
        id: "pyra.blink.ex",
        name: "Flash Fire",
        description: "As *Blink*, and she lands in a blast: enemies within {2.5 m} take {6 damage} and *Knockback* {3 m} away from her.",
        // The mage's own slam, and it costs her the escape: she has to land next to them, on the side away from the wall.
        arrival: { radius: 2.5, onHit: { damage: 6, knockback: { distance: 3, duration: 0.2 } }, cratePush: 10 },
        sfx: { hit: "nova" },
      },
    ),
    q: {
      kind: "nova",
      id: "pyra.flameShield",
      name: "Flame Shield",
      description: "Enemies within {3.4 m}: {6 damage} and *Knockback* {3 m}; crates are thrown too. She gets a [shield] of {25} for {2.5 s}.",
      icon: "shield",
      cooldown: 9.5,
      recovery: 0.2,
      radius: 3.4,
      // Instant and without a telegraph, so the shove is a short one: enough to make room, not to cross the arena.
      onHit: { damage: 6, knockback: { distance: 3, duration: 0.2 } },
      self: [{ id: "shield", duration: 2.5, amount: 25 }],
      cratePush: 14,
      color: FIRE,
      // In code: a ring of low flames rushing out, a shell of heat while the shield holds.
      vfx: { code: "pyra_flame_shield" },
      sfx: { fire: "nova" },
    },
    e: {
      kind: "firewall",
      id: "pyra.firewall",
      name: "Firewall",
      description: "A wall of fire {6 m} long across her aim, up to {4 m} away, for {3.5 s}: enemies in it [burn] and are slowed {50%}. Her shots through it burn harder; a *Wisp* in it shoots faster.",
      icon: "ring",
      cooldown: 10,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      maxRange: 4,
      halfLength: 3,
      halfWidth: 0.4,
      duration: 3.5,
      tickInterval: 0.5,
      // Put on again every half second while they stand in it: stepping out ends the slow within a second.
      onTick: { damage: 0, status: [{ id: "burn", duration: 2, amount: 3 }, { id: "slow", duration: 1, amount: 0.5, fading: true }] },
      color: "#ff6a1a",
      sfx: { cast: "ember_draw", fire: "flame_front", hit: "fire_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "pyra.wisp",
      name: "Wisp",
      description: "Flies to a point up to {11 m} away and holds it for {6 s}, shooting sparks at enemies within {6 m}: {4 damage} every {0.8 s}.",
      icon: "wisp",
      cooldown: 11,
      energyCost: 25,
      color: FIRE,
      sfx: { fire: "wisp_call" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "pyra.meteor",
      name: "Meteor",
      description: "Cast for {0.2 s}. After another {1 s}, a meteor strikes a point up to {13 m} away: {45 damage} and [stun] for {0.8 s} to enemies within {4 m}.",
      icon: "meteor",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.2,
      castMoveMultiplier: 0,
      maxRange: 13,
      radius: 4,
      delay: 1,
      onHit: { damage: 45, status: [{ id: "stun", duration: 0.8 }] },
      cratePush: 14,
      falling: true,
      color: "#ff4a1a",
      // Drawn in code from the cast to the smoke (render/vfx/Meteor.ts): its warning and impact are no Spine effects.
      sfx: { cast: "ult_cast", fire: "meteor_fall", hit: "meteor_impact" },
    },
  },
};
