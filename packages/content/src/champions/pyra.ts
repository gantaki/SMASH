import { wisp } from "../companions.ts";
import type { BlinkAbility, Champion } from "../types.ts";
import { withEx } from "./ex.ts";

const FIRE = "#ff7a2b";

/** What her shots and her Wisp's sparks add when they cross her Firewall: a small burn. */
const KINDLE_BURN = { id: "burn", duration: 2, amount: 2 } as const;

export const pyra: Champion = {
  id: "pyra",
  name: "Pyra",
  role: "Fire mage · ranged",
  blurb: "Keeps her distance and sets foes alight: bolts that slow, fireballs that burn, a wall of fire to shoot through. Blinks out of reach. Low health.",
  playable: true,
  stats: { hp: 170, moveSpeed: 6, radius: 0.7, weight: 0.9 },
  color: FIRE,
  particles: ["#ff9e33", "#cc2405"],
  companion: wisp,
  bot: { style: "ranged", keepRange: { min: 7, max: 11 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "pyra.fireBolt",
      name: "Fire Bolt",
      description: "After a {0.3 s} wind-up, a bolt: {11 damage} and a fading {25%} [slow] for {0.7 s}.",
      icon: "bolt",
      cooldown: 0.31,
      castTime: 0.3,
      castMoveMultiplier: 0.55,
      speed: 19.3,
      range: 13,
      radius: 0.34,
      onHit: { damage: 11, status: [{ id: "slow", duration: 0.7, amount: 0.25, fading: true }] },
      // Through her Firewall: a small burn on top (burns do not add up: it counts only while no bigger one runs).
      kindled: { onHit: { damage: 11, status: [{ id: "slow", duration: 0.7, amount: 0.25, fading: true }, KINDLE_BURN] } },
      visual: { core: "#ffe2a0", glow: FIRE, size: 0.24 },
      cratePush: 2.5,
      color: FIRE,
      // A hybrid: Spine flashes where she casts and where it lands; in flight a ball of fire and a ribbon in code.
      vfx: { fire: "pyra_cast", hit: "pyra_bolt_hit", code: "pyra_fire_bolt" },
      sfx: { cast: "windup_fire", fire: "fire_bolt", hit: "fire_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "pyra.fireball",
      name: "Fireball",
      description: "After a {0.6 s} wind-up: {20 damage} and [burn] for {3 s} ({4 damage} a second). Through the *Wisp* it splits into {3} of {12 damage}; through the *Firewall* it burns {6} a second.",
      icon: "orb",
      cooldown: 4.4,
      castTime: 0.6,
      castMoveMultiplier: 0.4,
      speed: 14.5,
      range: 15,
      radius: 0.62,
      onHit: { damage: 20, status: [{ id: "burn", duration: 3, amount: 4 }] },
      // Through her Firewall: easier to land, and it burns harder.
      kindled: { radius: 0.8, onHit: { damage: 20, status: [{ id: "burn", duration: 3, amount: 6 }] } },
      visual: { core: "#fff0c0", glow: "#ff5a1f", size: 0.44, heavy: true },
      cratePush: 2.5,
      throughCompanion: {
        kind: "split",
        count: 3,
        spreadDeg: 18,
        projectile: {
          speed: 14.5,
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
      sfx: { cast: "fire_charge", fire: "fireball", hit: "fire_explosion" },
    },
    mobility: withEx<BlinkAbility>(
      {
        kind: "blink",
        id: "pyra.blink",
        name: "Blink",
        description: "After a {0.2 s} wind-up, teleports to the cursor, up to {7 m} away.",
        icon: "blink",
        cooldown: 7,
        // A beat to place the cursor (and, for the EX, for the enemy to see it coming): it can be interrupted.
        castTime: 0.2,
        castMoveMultiplier: 0.8,
        recovery: 0.15,
        maxRange: 7,
        color: FIRE,
        // A hybrid: Spine flashes where she leaves and lands; in code three ribbons of fire braided along the jump, and the
        // ring of flames Flash Fire arrives in.
        vfx: { fire: "pyra_blink_out", hit: "pyra_blink_in", code: "pyra_blink" },
        sfx: { fire: "blink" },
      },
      {
        id: "pyra.blink.ex",
        name: "Flash Fire",
        description: "The same teleport, and she arrives in a blast: enemies within {2.5 m} take {6 damage} and *Knockback* {3 m} away from her. *Wall slam*: [stun] for {0.6 s} and {+10 damage}.",
        // The mage's own slam, and it costs her the escape: she has to land next to them, on the side away from the wall.
        arrival: { radius: 2.5, onHit: { damage: 6, knockback: { distance: 3, duration: 0.2 } }, cratePush: 10 },
        sfx: { fire: "blink", hit: "nova" },
      },
    ),
    q: {
      kind: "nova",
      id: "pyra.flameShield",
      name: "Flame Shield",
      description: "Blasts enemies within {3.4 m} back {3 m} ({6 damage}) and scatters crates; a [shield] of {25} for {2.5 s}. *Wall slam*: [stun] for {0.6 s} and {+10 damage}.",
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
      description: "A {6 m} wall of fire across the aim for {3.5 s}: enemies in it [burn] and are slowed {30%}. Her shots through it are kindled; the *Wisp* through it shoots faster.",
      icon: "ring",
      cooldown: 9,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      maxRange: 10,
      halfLength: 3,
      halfWidth: 0.4,
      duration: 3.5,
      tickInterval: 0.5,
      // Put on again every half second while they stand in it: stepping out ends the slow within a second.
      onTick: { damage: 0, status: [{ id: "burn", duration: 2, amount: 3 }, { id: "slow", duration: 1, amount: 0.3, fading: true }] },
      color: "#ff6a1a",
      sfx: { cast: "windup_fire", fire: "fireball", hit: "fire_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "pyra.wisp",
      name: "Wisp",
      description: "Companion. Flies to the point (up to {11 m}) and holds it for {6 s}, shooting sparks at enemies within {9 m}: {4 damage} every {0.8 s}.",
      icon: "wisp",
      cooldown: 4.4,
      energyCost: 25,
      color: FIRE,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "pyra.meteor",
      name: "Meteor",
      description: "Ultimate. A meteor strikes the point {1.2 s} later: {45 damage} and [stun] for {0.5 s} within {3.6 m}.",
      icon: "meteor",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.3,
      castMoveMultiplier: 0.5,
      maxRange: 13,
      radius: 3.6,
      delay: 1.2,
      onHit: { damage: 45, status: [{ id: "stun", duration: 0.5 }] },
      cratePush: 11,
      falling: true,
      color: "#ff4a1a",
      // Drawn in code from the cast to the smoke (render/vfx/Meteor.ts): its warning and impact are no Spine effects.
      sfx: { cast: "ult_cast", fire: "meteor_fall", hit: "meteor_impact" },
    },
  },
};
