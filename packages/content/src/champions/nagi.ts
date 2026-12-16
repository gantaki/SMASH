import type { Champion, GroundAoeAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const ROSE = "#f23877";
const GOLD = "#ffdb75";
const shot = {
  speed: 32, range: 10, radius: 0.36, onHit: { damage: 9 },
  visual: { core: ROSE, glow: "#fff4dc", size: 0.085, shape: "quill" as const, length: 1.3 },
};
const unravel = {
  range: 9, interval: 0.1, travel: 0.25, hits: 2, status: { id: "weaken", amount: 0.35, duration: 2.5 },
  distance: 4, returnCompanion: { delay: 0.5, damage: 4 },
} as const;

export const nagi: Champion = {
  id: "nagi", name: "Zari", role: "Seamstress · ranged control",
  blurb: "A porcelain seamstress who plants needles behind her foes. She draws them together to weaken her targets, then stitches their lips shut.",
  playable: true, stats: { hp: 175, radius: 0.7 }, color: ROSE, particles: [ROSE, GOLD],
  companion: {
    id: "shuttle", name: "Shuttle", hp: 35, radius: 0.5, moveSpeed: 0, commandSpeed: 22, flying: false,
    follow: { angleDeg: 0, distance: 0.9 }, attack: { kind: "none" },
    command: { kind: "post", maxRange: 9, thrown: true, coverTime: 6 },
    cover: { body: "hard" }, color: GOLD,
  },
  bot: { style: "ranged", keepRange: { min: 5, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile", id: "nagi.needle", vfx: { code: "nagi_needle" }, name: "Needlework", icon: "nagiNeedle",
      description: "Shoots a needle ({10 m}, {9 damage}). Pins it {2 m} behind a hit or at flight’s end. Keeps up to {4} for {4 s}. Shots push pins ahead. *Shuttle* splits the shot in two.",
      cooldown: 0.3, castTime: 0.3, castMoveMultiplier: 0.2, ...shot,
      needle: { limit: 4, duration: 4, distance: 2, push: 2, radius: 0.32 },
      throughCompanion: { kind: "split", count: 2, spreadDeg: 14, projectile: shot },
      color: ROSE, sfx: { fire: "porcelain", hit: "thread_snap" },
    },
    secondary: withEx<GroundAoeAbility>({
      kind: "groundAoe", id: "nagi.baste", vfx: { code: "nagi_silk" }, name: "Unravel", icon: "nagiBaste",
      description: "Cast for {0.25 s}. After {0.27 s}, pins launch {0.1 s} apart toward the cursor ({10 m}). Each travels up to {9 m} in {0.25 s} for {7 damage}. At {2} hits, apply [weaken] {35%} for {2.5 s}.",
      cooldown: 5.5, castTime: 0.25, castMoveMultiplier: 0.25, maxRange: 10, radius: 0.42, delay: 0.27,
      unravel, onHit: { damage: 7 }, color: GOLD, sfx: { cast: "silk_wind", fire: "thread_pull", hit: "thread_snap" },
    }, {
      id: "nagi.baste.ex", name: "Cross Stitch",
      description: "As *Unravel*. Adds {2} temporary needles on opposite sides of the cursor, even with no pins.",
      unravel: { ...unravel, extras: 2 },
    }),
    mobility: {
      kind: "blink", id: "nagi.backstitch", vfx: { code: "nagi_silk" }, name: "Slip Stitch", icon: "nagiBackstitch",
      description: "Blinks up to {7 m}, *Immaterial*. Pins both ends. Blink to an existing pin for a thread ({8 m}, {1.5 s}). First foe takes {6 damage} and {50%} [slow] for {1 s}.",
      cooldown: 8, maxRange: 7, castTime: 0.2, castMoveMultiplier: 0,
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
      needleStep: { range: 8, snap: 1.1, duration: 1.5, radius: 0.4, viaCompanion: true,
        onHit: { damage: 6, status: [{ id: "slow", amount: 0.5, duration: 1 }] } },
      color: GOLD, sfx: { fire: "silk_step" },
    },
    q: {
      kind: "buff", id: "nagi.snare", vfx: { code: "nagi_silk" }, name: "Silk Mantle", icon: "nagiSnare",
      description: "Plant a needle at your feet. Gain a [shield] of {16} for {2 s} and {35%} [haste] for {1.5 s}.",
      cooldown: 10, radius: 0, plantPin: true,
      status: [{ id: "shield", amount: 16, duration: 2 }, { id: "haste", amount: 0.35, duration: 1.5 }],
      color: GOLD, sfx: { fire: "silk_step" },
    },
    e: {
      kind: "groundAoe", id: "nagi.seam", vfx: { code: "nagi_silk" }, name: "Sealed Lips", icon: "nagiSeam",
      description: "Aim within {9 m}. Cast for {0.2 s}. After {0.45 s}, plant a needle. Within {2 m}, deal {8 damage}, push foes {2.5 m} away from the needle and [silence] for {1 s}.",
      cooldown: 9, castTime: 0.2, castMoveMultiplier: 0.5, maxRange: 9, radius: 2, delay: 0.45, plantPins: 1,
      cratePush: 5,
      onHit: { damage: 8, knockback: { distance: 2.5, duration: 0.2 }, status: [{ id: "silence", duration: 1 }] },
      color: GOLD, sfx: { cast: "silk_wind", fire: "thread_pull", hit: "thread_snap" },
    },
    companion: {
      kind: "companionCommand", id: "nagi.spool", vfx: { code: "nagi_silk" }, name: "Shuttle", icon: "nagiSpool",
      description: "The *Shuttle* ({9 m}, {35 health}, {6 s}) blocks foes. Shoot through it for {2} needles. *Unravel* pins return after {0.5 s} for {4 damage} each.",
      cooldown: 12, energyCost: 25, color: GOLD, sfx: { fire: "pluck" },
    },
    ultimate: {
      kind: "groundAoe", id: "nagi.cut", vfx: { code: "nagi_silk" }, name: "Needlefall", icon: "nagiCut",
      description: "Aim within {10 m}. Cast for {0.45 s}. After {0.55 s}, pull foes to centre ({3.5 m}), deal {26 damage} and [root] for {0.8 s}. Plant {4} needles on the rim.",
      cooldown: 0, energyCost: 100, castTime: 0.45, castMoveMultiplier: 0,
      maxRange: 10, radius: 3.5, delay: 0.55, plantPins: 4,
      onHit: { damage: 26, pull: { duration: 0.25, stopDistance: 0 }, status: [{ id: "root", duration: 0.8 }] },
      color: ROSE, sfx: { cast: "ult_cast", hit: "thread_snap" },
    },
  },
};
