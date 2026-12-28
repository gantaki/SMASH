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
  blurb: "Plants needles behind enemies, then draws them together to weaken and silence foes.",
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
      description: "Fires a needle ({10 m}, {9 damage}) that stays {2 m} behind its target or at the end of its path. Up to {4} last {4 s}. Shots push them ahead. *Shuttle* splits a shot in two.",
      details: [
        "Both needles from the *Shuttle* fly a full {10 m} from it and stay on the floor. Both can hit one enemy.",
        "A shot that passes over a standing needle pushes it {2 m} along its flight, once. A wall stops the needle.",
        "Enemies cannot remove needles. One more than {4} removes the oldest.",
        "Walls and wood stop the shot: the needle stays in front of them.",
      ],
      cooldown: 0.3, castTime: 0.3, castMoveMultiplier: 0.2, ...shot,
      needle: { limit: 4, duration: 4, distance: 2, push: 2, radius: 0.32 },
      throughCompanion: { kind: "split", count: 2, spreadDeg: 14, projectile: shot },
      color: ROSE, sfx: { fire: "porcelain", hit: "thread_snap" },
    },
    secondary: withEx<GroundAoeAbility>({
      kind: "groundAoe", id: "nagi.baste", vfx: { code: "nagi_silk" }, name: "Unravel", icon: "nagiBaste",
      description: "After {0.25 s}, planted needles rise. {0.27 s} later they fly, {0.1 s} apart, to the cursor ({10 m}): up to {9 m} in {0.25 s}, {7 damage}. {2} hits give {35%} [weaken] for {2.5 s}.",
      details: [
        "With no needle planted it does not start.",
        "Needles stop at the cursor: aim past the enemy so that they fly through them.",
        "They fly through walls and damage wood and the orb on the way.",
        "The needles are spent. If the *Shuttle* stands, wherever it is, they fly back and stand on the floor again.",
        "Each needle hits an enemy once. Hits after the second do not renew [weaken], nor does the flight back.",
      ],
      cooldown: 5.5, castTime: 0.25, castMoveMultiplier: 0.25, maxRange: 10, radius: 0.42, delay: 0.27,
      unravel, onHit: { damage: 7 }, color: GOLD, sfx: { cast: "silk_wind", fire: "thread_pull", hit: "thread_snap" },
    }, {
      id: "nagi.baste.ex", name: "Cross Stitch",
      description: "As *Unravel*, plus {2} temporary needles on opposite sides of the cursor. Works even with none planted.",
      details: [
        "The two start {4 m} to either side of the cursor and meet at it: an enemy there gets [weaken] from them alone.",
        "The *Shuttle* does not send them back.",
      ],
      unravel: { ...unravel, extras: 2 },
    }),
    mobility: {
      kind: "blink", id: "nagi.backstitch", vfx: { code: "nagi_silk" }, name: "Slip Stitch", icon: "nagiBackstitch",
      description: "Blinks up to {7 m}, *Immaterial*, planting needles at both ends. A blink to a planted one leaves a thread ({8 m}, {1.5 s}): the first foe on it takes {6 damage}, {50%} [slow] for {1 s}.",
      details: [
        "To blink to a needle, aim within {1.1 m} of it. It must be no further than {7 m} from her; its {4 s} start over.",
        "The thread catches whoever is on it at once or crosses it later, one target: the orb and an enemy's R count.",
        "It breaks if either needle is gone (*Unravel* takes them) or if shots push them further than {8 m} apart.",
        "Aimed at the *Shuttle*, she lands beside it: a needle at both ends, but no thread.",
      ],
      cooldown: 8, maxRange: 7, castTime: 0.2, castMoveMultiplier: 0,
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0, after: 0.1 },
      needleStep: { range: 8, snap: 1.1, duration: 1.5, radius: 0.4, viaCompanion: true,
        onHit: { damage: 6, status: [{ id: "slow", amount: 0.5, duration: 1 }] } },
      color: GOLD, sfx: { fire: "silk_step" },
    },
    q: {
      kind: "buff", id: "nagi.snare", vfx: { code: "nagi_silk" }, name: "Silk Mantle", icon: "nagiSnare",
      description: "Plants a needle at her feet. Gets a [shield] of {20} for {2 s} and {35%} [haste] for {1.5 s}.",
      details: [
        "The needle hurts nobody by itself: run, then pull it through the pursuer with *Unravel*.",
        "*Slip Stitch* back to this needle stretches a thread.",
        "If {4} needles already stand, the oldest is gone.",
      ],
      cooldown: 10, radius: 0, plantPin: true,
      status: [{ id: "shield", amount: 20, duration: 2 }, { id: "haste", amount: 0.35, duration: 1.5 }],
      color: GOLD, sfx: { fire: "silk_step" },
    },
    e: {
      kind: "groundAoe", id: "nagi.seam", vfx: { code: "nagi_silk" }, name: "Sealed Lips", icon: "nagiSeam",
      description: "After a {0.2 s} wind-up, marks a circle ({9 m}). {0.45 s} later a needle lands in its centre. Within {2 m}: {8 damage}, *Knockback* {2.5 m} away from it and [silence] for {1 s}.",
      details: [
        "The needle stays even if the circle catches nobody.",
        "Aim behind an enemy to push them toward her. One exactly in the centre is pushed away from her.",
        "The push is enough for a *Wall slam*, against the *Shuttle* too.",
      ],
      cooldown: 9, castTime: 0.2, castMoveMultiplier: 0.5, maxRange: 9, radius: 2, delay: 0.45, plantPins: 1,
      cratePush: 5,
      onHit: { damage: 8, knockback: { distance: 2.5, duration: 0.2 }, status: [{ id: "silence", duration: 1 }] },
      color: GOLD, sfx: { cast: "silk_wind", fire: "thread_pull", hit: "thread_snap" },
    },
    companion: {
      kind: "companionCommand", id: "nagi.spool", vfx: { code: "nagi_silk" }, name: "Shuttle", icon: "nagiSpool",
      description: "Throws the *Shuttle* ({9 m}, {35 health}, {6 s}), solid cover. A shot through it becomes {2} needles. While it stands, *Unravel* needles fly back after {0.5 s} for {4 damage} each.",
      details: [
        "It blocks everyone's way, hers too, and stops enemy shots. Allies' shots fly through.",
        "An enemy pushed into it gets a *Wall slam*. Her side's pushes do not hurt it, an enemy's cost it {20 health}.",
        "Needles fly back wherever it stands and stay on the floor for another {4 s}. If it is gone, those still flying back are lost.",
        "*Slip Stitch* aimed at it lands beside it.",
      ],
      cooldown: 12, energyCost: 25, color: GOLD, sfx: { fire: "pluck" },
    },
    ultimate: {
      kind: "groundAoe", id: "nagi.cut", vfx: { code: "nagi_silk" }, name: "Needlefall", icon: "nagiCut",
      description: "After a {0.45 s} wind-up, marks a circle ({10 m}). {0.55 s} later it pulls foes within {3.5 m} to its centre: {26 damage} and [root] for {0.8 s}. {4} needles stay on its rim.",
      details: [
        "The needles land even if nobody is caught. They replace all that stood before.",
        "*Unravel* aimed at the centre brings all {4} together there.",
        "The orb is hurt and pulled in too.",
      ],
      cooldown: 0, energyCost: 100, castTime: 0.45, castMoveMultiplier: 0,
      maxRange: 10, radius: 3.5, delay: 0.55, plantPins: 4,
      onHit: { damage: 26, pull: { duration: 0.25, stopDistance: 0 }, status: [{ id: "root", duration: 0.8 }] },
      color: ROSE, sfx: { cast: "ult_cast", hit: "needlefall" },
    },
  },
};
