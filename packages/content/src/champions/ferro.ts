import type { BlinkAbility, Champion, CompanionDef } from "../types.ts";
import { withEx } from "./ex.ts";

const FIELD = "#18efd8";
const COPPER = "#ff9657";
const core: CompanionDef = {
  id: "lodestone", name: "Core", hp: 30, radius: 0.56, moveSpeed: 12, commandSpeed: 28, flying: true,
  follow: { angleDeg: 0, distance: 0 }, attack: { kind: "none" },
  command: { kind: "magnet", maxRange: 10, duration: 5 }, color: FIELD,
};

export const ferro: Champion = {
  id: "ferro", name: "Ferro", role: "Magnetic automaton · ranged",
  blurb: "Sends discs through enemies and moves to catch them on the way back. His Core draws them to a new point. The heavy disc shoves on its return.",
  playable: true, stats: { hp: 190, radius: 0.7 }, color: FIELD, particles: [FIELD, COPPER],
  companion: core, bot: { style: "ranged", keepRange: { min: 5, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile", id: "ferro.disc", name: "Disc", icon: "ferroDisc",
      description: "A disc flies through enemies up to {10 m} for {6 damage}. After {0.25 s} it returns to him or his *Core* for {4 damage}.",
      cooldown: 0.3, castTime: 0.3, castMoveMultiplier: 0.1,
      speed: 32, range: 10, radius: 0.36, onHit: { damage: 6 },
      magneticReturn: { pause: 0.25, warning: 0, onHit: { damage: 4 } },
      visual: { core: COPPER, glow: FIELD, size: 0.33 }, color: FIELD,
      sfx: { fire: "ferro_disc", hit: "ferro_hit", return: "ferro_return", catch: "ferro_catch" },
    },
    secondary: {
      kind: "projectile", id: "ferro.polarity", name: "Polarity", icon: "polarity",
      description: "A disc flies through enemies up to {13 m} for {8 damage}. After {0.45 s} it marks its return path for {0.3 s}, then deals {12 damage} with *Knockback* {3.5 m}.",
      cooldown: 6.5, castTime: 0.7, castMoveMultiplier: 0.25,
      speed: 40, range: 13, radius: 0.5, onHit: { damage: 8 },
      magneticReturn: { pause: 0.45, warning: 0.3, onHit: { damage: 12, knockback: { distance: 3.5, duration: 0.2 } } },
      visual: { core: COPPER, glow: FIELD, size: 0.48, heavy: true }, color: COPPER,
      sfx: { cast: "ferro_wind", fire: "ferro_heavy", hit: "ferro_slam", lock: "ferro_lock", return: "ferro_return", catch: "ferro_catch" },
    },
    mobility: withEx<BlinkAbility>({
      kind: "blink", id: "ferro.disassemble", name: "Disassemble", icon: "disassemble",
      description: "Blinks up to {6 m}. *Immaterial* during the {0.35 s} wind-up.",
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
      cooldown: 7, castTime: 0.35, castMoveMultiplier: 0, maxRange: 6, color: FIELD,
      sfx: { cast: "ferro_split", fire: "ferro_blink" },
    }, {
      id: "ferro.disassemble.ex", name: "Remanence", icon: "remanence",
      description: "As *Disassemble*. For {2 s}, discs already out whose return path is still open turn back to where he left.",
      remanence: 2, sfx: { cast: "ferro_split", fire: "ferro_echo" },
    }),
    q: {
      kind: "buff", id: "ferro.plating", name: "Plating", icon: "plating",
      description: "Gains a [shield] of {14} for {1.5 s}. Each disc he catches adds {6} to that shield, up to {2} times.",
      cooldown: 9, radius: 0, status: [{ id: "shield", amount: 14, duration: 1.5 }],
      reinforce: { amount: 6, limit: 2 }, color: COPPER, sfx: { fire: "ferro_armor" },
    },
    e: {
      kind: "firewall", id: "ferro.flux", name: "Flux", icon: "ferroFlux",
      description: "A field {6 m} across, up to {8 m} away, lasts {3 s}. On first contact each enemy gets [ground] for {1.2 s} and a {50%} [slow] for {1 s}.",
      cooldown: 9, castTime: 0.5, castMoveMultiplier: 0.2, maxRange: 8,
      halfLength: 3, halfWidth: 0.4, duration: 3, tickInterval: 0.5, once: true,
      onTick: { damage: 0, status: [{ id: "ground", duration: 1.2 }, { id: "slow", amount: 0.5, duration: 1 }] },
      color: FIELD, sfx: { fire: "ferro_flux" },
    },
    companion: {
      kind: "companionCommand", id: "ferro.core", name: "Core", icon: "lodestone",
      description: "Sends his *Core* up to {10 m} away for {5 s}. Discs turn toward it. Press R again to recall it.",
      cooldown: 12, energyCost: 25, color: FIELD, sfx: { fire: "ferro_core", recall: "ferro_recall" },
    },
    ultimate: {
      kind: "projectile", id: "ferro.singularity", name: "Singularity", icon: "singularity",
      description: "A fan of {5} discs flies {11 m}. After {1 s} they return. The first to hit each enemy deals {30 damage} and [root] for {0.6 s}, the rest {8 damage} each.",
      cooldown: 0, energyCost: 100, castTime: 0.55, castMoveMultiplier: 0,
      fan: { count: 5, spreadDeg: 19 }, speed: 34, range: 11, radius: 0.6, onHit: { damage: 0 },
      magneticReturn: { pause: 0.6, warning: 0.4, onHit: { damage: 30, status: [{ id: "root", duration: 0.6 }] }, repeatDamage: 8 },
      visual: { core: COPPER, glow: FIELD, size: 0.58, heavy: true }, color: FIELD,
      sfx: { cast: "ferro_charge", fire: "ferro_fan", hit: "ferro_slam", lock: "ferro_lock", return: "ferro_collapse", catch: "ferro_catch" },
    },
  },
};
