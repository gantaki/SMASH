import type { StatusSpec } from "../statuses.ts";
import type { Champion, CompanionDef, FirewallAbility, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const FIELD = "#18efd8";
const COPPER = "#ff9657";
const MAGNET = "#ff2e9a";
/** Pulls his returning discs onto whoever wears it (STATUSES.magnet): Crosscut, Disassemble, Flux and Flux Gate put it on. */
const magnet: StatusSpec = { id: "magnet", duration: 2.5 };
const core: CompanionDef = {
  id: "lodestone", name: "Core", hp: 30, radius: 0.56, moveSpeed: 12, commandSpeed: 28, flying: true,
  follow: { angleDeg: 0, distance: 0 }, attack: { kind: "none" },
  command: { kind: "magnet", maxRange: 10, duration: 5,
    radius: 4, innerRadius: 1, innerSlow: 0.6, edgeSlow: 0.3, interval: 0.1,
    shieldPerDisc: 4, shieldDuration: 3 }, color: FIELD,
};

export const ferro: Champion = {
  id: "ferro", name: "Ferro", role: "Magnetic automaton · ranged",
  blurb: "Sends discs through enemies that fly back to him or his Core. An enemy he magnetises pulls them in instead. The heavy disc shoves on its return.",
  playable: true, stats: { hp: 190, radius: 0.7 }, color: FIELD, particles: [FIELD, COPPER],
  companion: core, bot: { style: "ranged", keepRange: { min: 5, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile", id: "ferro.disc", name: "Disc", icon: "ferroDisc",
      description: "A disc flies through enemies up to {10.5 m} for {8 damage}. After {0.25 s} it returns to him, his *Core* or a [magnet] enemy for {6 damage}.",
      cooldown: 0.4, castTime: 0.3, castMoveMultiplier: 0.1,
      speed: 32, range: 10.5, radius: 0.36, onHit: { damage: 8 },
      magneticReturn: { pause: 0.25, warning: 0, onHit: { damage: 6 } },
      visual: { core: COPPER, glow: FIELD, size: 0.33 }, color: FIELD,
      sfx: { fire: "ferro_disc", hit: "ferro_hit", return: "ferro_return", catch: "ferro_catch" },
    },
    secondary: withEx<ProjectileAbility>({
      kind: "projectile", id: "ferro.polarity", name: "Polarity", icon: "polarity",
      description: "A disc flies through enemies up to {13 m} for {8 damage}. After {0.45 s} it marks its return path for {0.3 s}, then deals {12 damage} with *Knockback* {3.5 m}.",
      cooldown: 6.5, castTime: 0.7, castMoveMultiplier: 0.25,
      speed: 40, range: 13, radius: 0.5, onHit: { damage: 8 },
      magneticReturn: { pause: 0.45, warning: 0.3, onHit: { damage: 12, knockback: { distance: 3.5, duration: 0.2 } } },
      visual: { core: COPPER, glow: FIELD, size: 0.48, heavy: true }, color: COPPER,
      sfx: { cast: "ferro_wind", fire: "ferro_heavy", hit: "ferro_slam", lock: "ferro_lock", return: "ferro_return", catch: "ferro_catch" },
    }, {
      id: "ferro.polarity.ex", name: "Crosscut",
      description: "Two discs arc up to {13 m} for {10 damage} each. Hit with both on the way out: [magnet] for {3 s}. After {0.45 s} they return for {4 damage} each.",
      onHit: { damage: 10 },
      magneticReturn: { cross: { width: 2, widthRatio: 1 / 6, status: { id: "magnet", duration: 3 } }, pause: 0.45, warning: 0, onHit: { damage: 4 } },
      color: MAGNET,
    }),
    mobility: {
      kind: "blink", id: "ferro.disassemble", name: "Disassemble", icon: "disassemble",
      description: "Blinks up to {6 m}. *Immaterial* during the {0.35 s} wind-up. Enemies within {3 m} of where he left get [magnet] for {2.5 s}.",
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
      cooldown: 7, castTime: 0.35, castMoveMultiplier: 0, maxRange: 6,
      departure: { radius: 3, status: [magnet] }, color: FIELD,
      sfx: { cast: "ferro_split", fire: "ferro_blink" },
    },
    q: {
      kind: "buff", id: "ferro.plating", name: "Plating", icon: "plating",
      description: "Gains a [shield] of {12} for {3 s}. Enemies within {2.5 m} get a {weak} *Knockback* {1.5 m}. Each disc he catches adds {4} to the shield, up to {3} times.",
      cooldown: 9, radius: 0, status: [{ id: "shield", amount: 12, duration: 3 }],
      blast: { radius: 2.5, onHit: { damage: 0, knockback: { distance: 1.5, duration: 0.15 } }, cratePush: 4 },
      reinforce: { amount: 4, limit: 3 }, color: COPPER, sfx: { fire: "ferro_armor" },
    },
    e: withEx<FirewallAbility>({
      kind: "firewall", id: "ferro.flux", name: "Flux", icon: "ferroFlux",
      description: "A field {6 m} across, up to {8 m} away, lasts {3 s}. On first contact each enemy gets a {50%} [slow] for {1 s} and [magnet] for {2.5 s}.",
      cooldown: 9, castTime: 0.5, castMoveMultiplier: 0.2, maxRange: 8,
      halfLength: 3, halfWidth: 0.4, duration: 3, tickInterval: 0.5, once: true,
      onTick: { damage: 0, status: [{ id: "slow", amount: 0.5, duration: 1 }, magnet] },
      color: FIELD, sfx: { fire: "ferro_flux" },
    }, {
      id: "ferro.flux.ex", shiftOnly: true, name: "Flux Gate",
      description: "As *Flux*, {8 m} across, plus [ground] for {1.2 s}. Allies crossing it, him too, get a [shield] of {10} for {2 s}. His discs through it deal {3} more and put on [magnet].",
      halfLength: 4, halfWidth: 0.6,
      onTick: { damage: 0, status: [{ id: "ground", duration: 1.2 }, { id: "slow", amount: 0.5, duration: 1 }, magnet] },
      allies: [{ id: "shield", amount: 10, duration: 2 }],
      shotBoost: { damage: 3, status: [magnet] },
      color: MAGNET, sfx: { fire: "ferro_echo" },
    }),
    companion: {
      kind: "companionCommand", id: "ferro.core", name: "Core", icon: "lodestone",
      description: "His *Core* ({10 m}, {5 s}) draws discs. Within {4 m}: [slow] from {30%} to {60%} near the centre. On return (or R again): {4} [shield] per catch for {3 s}.",
      cooldown: 12, energyCost: 25, color: FIELD, sfx: { fire: "ferro_core", recall: "ferro_recall" },
    },
    ultimate: {
      kind: "projectile", id: "ferro.singularity", name: "Singularity", icon: "singularity",
      description: "A fan of {5} discs flies {12 m}. After {1 s} they return. The first to hit each enemy deals {28 damage} and [root] for {0.6 s}, the rest {6 damage} each.",
      cooldown: 0, energyCost: 100, castTime: 0.55, castMoveMultiplier: 0,
      fan: { count: 5, spreadDeg: 20 }, speed: 34, range: 12, radius: 0.6, onHit: { damage: 0 },
      magneticReturn: { pause: 0.6, warning: 0.4, onHit: { damage: 28, status: [{ id: "root", duration: 0.6 }] }, repeatDamage: 6 },
      visual: { core: COPPER, glow: FIELD, size: 0.58, heavy: true }, color: FIELD,
      sfx: { cast: "ferro_charge", fire: "ferro_fan", hit: "ferro_slam", lock: "ferro_lock", return: "ferro_collapse", catch: "ferro_catch" },
    },
  },
};
