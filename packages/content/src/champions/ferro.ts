import type { StatusSpec } from "../statuses.ts";
import type { Champion, CompanionDef, BlinkAbility, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const FIELD = "#18efd8";
const COPPER = "#ff9657";
const MAGNET = "#ff2e9a";
/** Pulls his returning discs onto whoever wears it (STATUSES.magnet): Disassemble, Remanence and Flux put it on. */
const magnet: StatusSpec = { id: "magnet", duration: 2.5 };
const pulse: NonNullable<BlinkAbility["arrival"]> = {
  radius: 3, onHit: { damage: 0, status: [magnet], knockback: { distance: 2.5, duration: 0.2 } }, cratePush: 6,
};
const core: CompanionDef = {
  id: "lodestone", name: "Core", hp: 30, radius: 0.56, moveSpeed: 12, commandSpeed: 28, flying: true,
  follow: { angleDeg: 0, distance: 0 }, attack: { kind: "none" },
  command: { kind: "magnet", maxRange: 10, duration: 5,
    radius: 4, innerRadius: 1, innerSlow: 0.6, edgeSlow: 0.3, interval: 0.1,
    shieldPerDisc: 3, shieldDuration: 3 }, color: FIELD,
};

export const ferro: Champion = {
  id: "ferro", name: "Ferro", role: "Magnetic automaton · ranged",
  blurb: "Throws discs that return to him or his Core. Magnetised foes draw them in instead.",
  playable: true, stats: { hp: 190, radius: 0.7 }, color: FIELD, particles: [FIELD, COPPER],
  companion: core, bot: { style: "ranged", keepRange: { min: 5, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile", id: "ferro.disc", name: "Disc", icon: "ferroDisc",
      description: "Pierces enemies ({10.5 m}, {8 damage}). After {0.25 s}, returns to him, his *Core* or a foe with [magnet] for {6 damage}.",
      details: [
        "On turning back it picks in this order: the nearest enemy with [magnet], the *Core*, him. Distance does not matter.",
        "It flies to where its target stood at that moment. He or the *Core* catches it only by still being there.",
        "A disc drawn by [magnet] is caught by nobody.",
        "It flies through wood and damages it. Any other wall stops it: on the way out it returns from there, on the way back it is lost.",
        "It hits an enemy once on each way, the orb too.",
      ],
      cooldown: 0.4, castTime: 0.3, castMoveMultiplier: 0.1,
      speed: 32, range: 10.5, radius: 0.36, onHit: { damage: 8 },
      magneticReturn: { pause: 0.25, warning: 0, onHit: { damage: 6 } },
      visual: { core: COPPER, glow: FIELD, size: 0.33 }, color: FIELD,
      sfx: { fire: "ferro_disc", hit: "ferro_hit", return: "ferro_return", catch: "ferro_catch" },
    },
    secondary: withEx<ProjectileAbility>({
      kind: "projectile", id: "ferro.polarity", name: "Polarity", icon: "polarity",
      description: "A disc flies {13 m} through enemies for {8 damage}. After {0.45 s} it picks where to return, and {0.3 s} later flies back for {12 damage} and *Knockback* {3.5 m}.",
      details: [
        "It returns to the same targets as *Disc*. The spot is fixed for the last {0.3 s}, so a target can step aside.",
        "The *Knockback* goes the way the disc flies back: toward him, the *Core* or the enemy with [magnet].",
        "On the way out it pushes nobody.",
      ],
      cooldown: 6.5, castTime: 0.7, castMoveMultiplier: 0.25,
      speed: 40, range: 13, radius: 0.5, onHit: { damage: 8 },
      magneticReturn: { pause: 0.45, warning: 0.3, onHit: { damage: 12, knockback: { distance: 3.5, duration: 0.2 } } },
      visual: { core: COPPER, glow: FIELD, size: 0.48, heavy: true }, color: COPPER,
      sfx: { cast: "ferro_wind", fire: "ferro_heavy", hit: "ferro_slam", lock: "ferro_lock", return: "ferro_return", catch: "ferro_catch" },
    }, {
      id: "ferro.polarity.ex", name: "Crosscut",
      description: "Two discs deal {10 damage} each and meet at the cursor (up to {13 m}). After {0.45 s} they return for {4 damage} each.",
      details: [
        "An enemy at the point where they meet is hit by both discs.",
        "They return as *Disc* does, without *Knockback*, and each is a catch of its own.",
      ],
      onHit: { damage: 10 },
      magneticReturn: { toCursor: true, cross: { width: 2, widthRatio: 1 / 6 }, pause: 0.45, warning: 0, onHit: { damage: 4 } },
      visual: { core: "#bd75ff", glow: "#bd75ff", size: 0.48, heavy: true }, color: "#bd75ff",
    }),
    mobility: withEx<BlinkAbility>({
      kind: "blink", id: "ferro.disassemble", name: "Disassemble", icon: "disassemble",
      description: "Blinks up to {8 m}. *Immaterial* for the last {0.3 s} of the {0.35 s} wind-up. Foes within {3 m} of the starting point get [magnet] for {2.5 s}.",
      details: [
        "[magnet] draws every disc of his that turns back while it lasts: *Disc*, *Polarity*, *Singularity*.",
        "Only enemy champions get it: not the orb, not an enemy's R.",
        "Blinks over walls. Enemies at the landing get nothing.",
      ],
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
      cooldown: 7, castTime: 0.35, castMoveMultiplier: 0, maxRange: 8,
      departure: { radius: 3, status: [magnet] }, color: FIELD,
      sfx: { cast: "ferro_split", fire: "ferro_blink" },
    }, {
      id: "ferro.disassemble.ex", name: "Remanence", shiftOnly: true,
      description: "As *Disassemble*. Both at departure and arrival, enemies within {3 m} get [magnet] for {2.5 s} and *Knockback* {2.5 m}. Can cause a *Wall slam*.",
      details: [
        "The blasts deal no damage. They push the orb and crates too.",
      ],
      departure: undefined, takeoff: pulse, arrival: pulse, color: MAGNET,
    }),
    q: {
      kind: "buff", id: "ferro.plating", name: "Plating", icon: "plating",
      description: "Gains a [shield] of {12} for {3 s}. Enemies within {2.5 m} get a {weak} *Knockback* {1.5 m}. Each disc he catches adds {3} to the shield, up to {3} times.",
      details: [
        "Only discs that come back to him count: not those the *Core* or an enemy with [magnet] has drawn.",
        "To catch one he has to be where he stood when it turned back.",
        "Catches also grow the [shield] from the *Core*. They never make a [shield] last longer.",
        "The push deals no damage and moves the orb too.",
      ],
      cooldown: 9, radius: 0, status: [{ id: "shield", amount: 12, duration: 3 }],
      blast: { radius: 2.5, onHit: { damage: 0, knockback: { distance: 1.5, duration: 0.15 } }, cratePush: 4 },
      reinforce: { amount: 3, limit: 3 }, color: COPPER, sfx: { fire: "ferro_armor" },
    },
    e: {
      kind: "firewall", id: "ferro.flux", name: "Flux", icon: "ferroFlux",
      description: "Creates a {6 m} field up to {8 m} away for {3 s}. First contact per enemy applies {50%} [slow] for {1 s} and [magnet] for {2.5 s}.",
      details: [
        "The field lies across the aim. It stops neither bodies nor shots and deals no damage.",
        "An enemy pushed into it is caught too; one leaping over it is not.",
        "The orb passes through it freely.",
      ],
      cooldown: 9, castTime: 0.5, castMoveMultiplier: 0.2, maxRange: 8,
      halfLength: 3, halfWidth: 0.4, duration: 3, tickInterval: 0.5, once: true,
      onTick: { damage: 0, status: [{ id: "slow", amount: 0.5, duration: 1 }, magnet] },
      color: FIELD, sfx: { fire: "ferro_flux" },
    },
    companion: {
      kind: "companionCommand", id: "ferro.core", name: "Core", icon: "lodestone",
      description: "His *Core* ({10 m}, {5 s}) draws discs. Within {4 m}: [slow] from {30%} to {60%} near the centre. On return (or R again): {3} [shield] per catch for {3 s}.",
      details: [
        "Every disc that reaches it is a catch, from *Crosscut* and *Singularity* too. Their number has no limit.",
        "An enemy with [magnet] draws discs away from it.",
        "R again is free and works at any moment, even while the *Core* flies out.",
        "Enemies can destroy it ({30 health}): the catches are lost, and it cannot be sent again for {15 s}.",
        "Its [shield] replaces the one he has, even a larger one. With no catches, his own stays.",
      ],
      cooldown: 12, energyCost: 25, color: FIELD, sfx: { fire: "ferro_core", recall: "ferro_recall" },
    },
    ultimate: {
      kind: "projectile", id: "ferro.singularity", name: "Singularity", icon: "singularity",
      description: "A fan of {5} discs flies {12 m}. After {1 s} they return. The first to hit each enemy deals {28 damage} and [root] for {0.6 s}, the rest {6 damage} each.",
      details: [
        "On the way out the discs do nothing to enemies: only the return hits.",
        "They return as *Disc* does, all to one point: an enemy there can be hit by all {5}.",
        "Each one caught counts, for the *Core* or for *Plating*.",
        "The whole fan turns back at once, even if a wall stopped some of it early.",
      ],
      cooldown: 0, energyCost: 100, castTime: 0.55, castMoveMultiplier: 0,
      fan: { count: 5, spreadDeg: 20 }, speed: 34, range: 12, radius: 0.6, onHit: { damage: 0 },
      magneticReturn: { pause: 0.6, warning: 0.4, onHit: { damage: 28, status: [{ id: "root", duration: 0.6 }] }, repeatDamage: 6 },
      visual: { core: COPPER, glow: FIELD, size: 0.58, heavy: true }, color: FIELD,
      sfx: { cast: "ferro_charge", fire: "ferro_fan", hit: "ferro_slam", lock: "ferro_lock", return: "ferro_collapse", catch: "ferro_catch" },
    },
  },
};
