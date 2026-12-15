import type { Champion, GroundAoeAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const ROSE = "#f23877";
const GOLD = "#ffdb75";
const shot = {
  speed: 32, range: 10, radius: 0.36, onHit: { damage: 9 },
  visual: { core: ROSE, glow: "#fff4dc", size: 0.085, shape: "quill" as const, length: 1.3 },
};
const unravel = {
  range: 8, interval: 0.1, travel: 0.2, hits: 2, status: { id: "weaken", amount: 0.35, duration: 2.5 },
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
      description: "Cast for {0.3 s}. After another {0.25 s}, pins launch {0.1 s} apart toward the cursor ({10 m}). Each travels up to {8 m} in {0.2 s} for {7 damage}. At {2} hits, apply [weaken] {35%} for {2.5 s}.",
      cooldown: 6, castTime: 0.3, castMoveMultiplier: 0.25, maxRange: 10, radius: 0.42, delay: 0.25,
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
      kind: "counter", id: "nagi.snare", vfx: { code: "nagi_silk" }, name: "Tight Knot", icon: "nagiSnare",
      description: "[counter] for {0.8 s}. On block, gain {40%} [haste] for {1 s} and tie the attacker for {2 s}. Move {2 m} farther apart to plant a pin, deal {8 damage} and [silence] for {1 s}.",
      cooldown: 10, castTime: 0.1, castMoveMultiplier: 0, duration: 0.8, moveMultiplier: 0,
      answered: [{ id: "haste", amount: 0.4, duration: 1 }],
      knot: { duration: 2, distance: 2 }, punishRange: 0, punish: { damage: 8, status: [{ id: "silence", duration: 1 }] },
      empowerDuration: 0, color: GOLD, sfx: { fire: "counter_stance", hit: "counter_trigger" },
    },
    e: {
      kind: "groundAoe", id: "nagi.seam", vfx: { code: "nagi_silk" }, name: "Sealed Lips", icon: "nagiSeam",
      description: "Cast for {0.2 s}. Bend a thread ({9 m}) around {2} pins. Recast or wait {1.5 s} for {8 damage} and [silence] for {0.7 s}. Spend [weaken] for {1.2 s} of silence and a {3 m} pull.",
      cooldown: 9, castTime: 0.2, castMoveMultiplier: 0.5, maxRange: 9, radius: 0.45, delay: 1.5,
      seam: { bends: 2, viaCompanion: true, silence: 1.2, distance: 3, pullDuration: 0.25 },
      onHit: { damage: 8, status: [{ id: "silence", duration: 0.7 }] },
      color: GOLD, sfx: { cast: "silk_wind", fire: "thread_pull", hit: "thread_snap" },
    },
    companion: {
      kind: "companionCommand", id: "nagi.spool", vfx: { code: "nagi_silk" }, name: "Shuttle", icon: "nagiSpool",
      description: "The *Shuttle* ({9 m}, {35 health}, {6 s}) blocks foes and bends *Sealed Lips*. Shoot through it for {2} needles. *Unravel* pins return after {0.5 s} for {4 damage} each.",
      cooldown: 12, energyCost: 25, color: GOLD, sfx: { fire: "pluck" },
    },
    ultimate: {
      kind: "groundAoe", id: "nagi.cut", vfx: { code: "nagi_silk" }, name: "Embroidery", icon: "nagiCut",
      description: "Draw a closed loop with {4} pins at the cursor ({10 m}) over {1.6 s}. After {0.5 s} each line pulls and deals {24 damage}, up to {2} hits per foe. The pins stay.",
      cooldown: 0, energyCost: 100, castTime: 1.6, castMoveMultiplier: 0,
      maxRange: 10, radius: 0.55, delay: 0.5, embroidery: { count: 4, maxHits: 2 },
      onHit: { damage: 24, pull: { duration: 0.2, stopDistance: 0 } },
      color: ROSE, sfx: { cast: "ult_cast", hit: "thread_snap" },
    },
  },
};
