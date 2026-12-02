import { hoglet } from "../companions.ts";
import type { StatusSpec } from "../statuses.ts";
import type { BarbsSpec, BristleAbility, Champion, FanSpec, ProjectileSpec } from "../types.ts";
import { withEx } from "./ex.ts";

const VENOM = "#e455c8";
const BONE = "#f4f0dc";

/** The light snare every short quill carries, like the other basic attacks. */
const SNARE: StatusSpec = { id: "slow", amount: 0.25, duration: 0.6, fading: true };

/**
 * The quills he leaves stuck in an enemy: every hit of his adds one (a whole spray counts once), up to five, and the
 * next time he throws them into something solid the slam drives them all in. Five stacks: +15 damage, +0.3 s of stun.
 */
const BARBS: BarbsSpec = { maxStacks: 5, duration: 4, slamDamage: 3, slamStun: 0.06 };

/** One short quill: what the Quill Spray fans out, and what a hit in the back is answered with. */
const SHORT_QUILL: ProjectileSpec = {
  speed: 22,
  range: 7,
  radius: 0.18,
  onHit: { damage: 4, status: [SNARE], barbs: 1 },
  visual: { core: BONE, glow: VENOM, size: 0.065, shape: "quill", length: 0.75 },
  cratePush: 0.5,
};

/** The Long Quill: what RMB throws, and what the Barbed Bristle (the EX stance) answers a hit in the back with. */
const LONG_QUILL: ProjectileSpec = {
  speed: 22,
  range: 11,
  radius: 0.3,
  onHit: { damage: 14, knockback: { distance: 3, duration: 0.2, slamStun: 1 }, barbs: 1 },
  visual: { core: BONE, glow: VENOM, size: 0.11, heavy: true, shape: "quill", length: 1.5 },
  cratePush: 8,
};

/** The fan the short quills fly in: five of them, nine degrees apart. */
const SPRAY: FanSpec = { count: 5, spreadDeg: 9 };

/** What the curled-up Hoglet fires when the Quillburst goes off: a smaller ring of its own, a second centre. */
const ECHO_QUILL: ProjectileSpec = {
  speed: 24,
  range: 8,
  radius: 0.3,
  onHit: { damage: 14, knockback: { distance: 3.5, duration: 0.3, slamStun: 1 }, barbs: 1 },
  visual: { core: BONE, glow: VENOM, size: 0.09, heavy: true, shape: "quill", length: 1.1 },
  cratePush: 8,
};

/**
 * Porcupine bruiser. Backs into the enemy: at arm's length a fan of quills lands whole, a long quill nails them to
 * whatever is behind them, and a hit in his bristling back takes half and is answered with a volley. Two of his
 * buttons cut damage, none of them stops a shove: he is hard to burn down and as easy to throw as anyone. Weak to
 * being kited (one quill of five reaches at range) and to ground strikes (they come from below the quills).
 * Every hit leaves a quill stuck in the enemy (up to five): the next time he throws them into a wall, they are driven in.
 */
export const quill: Champion = {
  id: "quill",
  name: "Quill",
  role: "Porcupine bruiser · melee",
  blurb: "Backs into his foe: quills them up close, nails them to a wall with a long quill and answers a hit in the back with a volley.",
  playable: true,
  stats: { hp: 205, moveSpeed: 6, radius: 0.7, weight: 1 },
  color: VENOM,
  particles: ["#f6b3ea", "#7a1a68"],
  companion: hoglet,
  barbs: BARBS,
  bot: { style: "melee", keepRange: { min: 0, max: 1.7 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "quill.quillSpray",
      name: "Quill Spray",
      description: "A fan of {5} short quills ({7 m}): {4 damage} and a fading [slow] each. Point-blank all five hit, at mid range three, far off one. Every hit sticks a [quills] in.",
      icon: "spray",
      cooldown: 0.45,
      castTime: 0.3,
      castMoveMultiplier: 0.75,
      ...SHORT_QUILL,
      fan: SPRAY,
      color: VENOM,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "blade_hit" },
      vfx: { code: "quill_spray" },
    },
    secondary: {
      kind: "projectile",
      id: "quill.longQuill",
      name: "Long Quill",
      description: "A long quill ({11 m}): {14 damage} and *Knockback* {3 m}. Into a wall, a crate or the *Hoglet*: nailed, [stun] for {1 s}, and every stuck [quills] is driven in.",
      icon: "needle",
      cooldown: 5.5,
      castTime: 0.4,
      castMoveMultiplier: 0.5,
      ...LONG_QUILL,
      color: VENOM,
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "heavy_hit" },
      vfx: { code: "quill_long" },
    },
    mobility: {
      kind: "roll",
      id: "quill.tumble",
      name: "Tumble",
      description: "Spins for {0.6 s}, then rolls up to {8 m}, under [guard] ({50%} less damage) all along. First enemy hit: {12 damage} and *Knockback* {3 m}. Launches a curled *Hoglet*.",
      icon: "tumble",
      cooldown: 8,
      recovery: 0.1,
      windup: 0.6,
      minRange: 3,
      maxRange: 8,
      duration: 0.4,
      guard: 0.5,
      onHit: { damage: 12, knockback: { distance: 3, duration: 0.2, slamStun: 0.8 }, barbs: 1 },
      cratePush: 9,
      launchCompanion: true,
      color: VENOM,
      sfx: { fire: "windup_bash", hit: "shield_bash" },
      vfx: { code: "quill_tumble" },
    },
    q: withEx<BristleAbility>(
      {
        kind: "bristle",
        id: "quill.bristle",
        name: "Bristle",
        description: "Turns his back to the cursor and bristles ([bristle]) for {1.5 s}: hits from behind deal {50%} less and are answered with a *Quill Spray*. Can't attack; C drops it.",
        icon: "bristle",
        cooldown: 9.5,
        castTime: 0.3,
        castMoveMultiplier: 0.6,
        duration: 1.5,
        moveMultiplier: 0.6,
        halfAngleDeg: 75,
        reduction: 0.5,
        turnRateDeg: 100,
        retaliate: { interval: 0.3, fan: SPRAY, projectile: SHORT_QUILL },
        color: BONE,
        sfx: { cast: "windup_swing", fire: "counter_stance", hit: "counter_trigger" },
        vfx: { code: "quill_bristle" },
      },
      {
        id: "quill.bristle.ex",
        name: "Barbed Bristle",
        description: "The same stance, but a hit from behind is answered with a *Long Quill* ({11 m}): {14 damage} and *Knockback* {3 m}, once every {0.6 s}. Into a wall: nailed, [stun] for {1 s}.",
        // An answer that reaches whoever shot him: the spray's seven meters were never enough against a ranged champion.
        retaliate: { interval: 0.6, projectile: LONG_QUILL },
      },
    ),
    e: {
      kind: "groundAoe",
      id: "quill.quillRain",
      name: "Quill Rain",
      description: "Turns his back and fires a sheaf of quills up into the air; {0.9 s} later they rain on a circle of {2.2 m} up to {6.5 m} away: {12 damage}, [root] for {1 s} and a quill.",
      icon: "quillrain",
      // 9 s at first: the batch of 1 December 2026 had Cairn and Grakk winning 83–85% against him on both arenas.
      cooldown: 8,
      castTime: 0.35,
      castMoveMultiplier: 0.5,
      // Short of a kiter's range (they keep 7–11 m): his kit's defence names the kiter as what it does not cover, and
      // the rest of the kit must not cover it either (design guide, §3).
      maxRange: 6.5,
      radius: 2.2,
      delay: 0.9,
      onHit: { damage: 12, status: [{ id: "root", duration: 1 }], barbs: 1 },
      cratePush: 3,
      // Not animated in flight: they leave his back upward, and new ones come down on the circle (the owner's direction).
      falling: "quills",
      color: VENOM,
      sfx: { cast: "windup_swing", fire: "hook_throw", hit: "blade_hit" },
      vfx: { code: "quill_rain" },
    },
    companion: {
      kind: "companionCommand",
      id: "quill.hoglet",
      name: "Hoglet",
      description: "Companion. Runs to the point (up to {9 m}) and curls up as cover for {5 s}. A foe slammed into it takes {+15 damage}. *Tumble* launches it; with *Quillburst* it fires {8} quills.",
      icon: "hoglet",
      cooldown: 6,
      energyCost: 25,
      color: "#c9b48a",
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "projectile",
      id: "quill.quillburst",
      name: "Quillburst",
      description: "Ultimate. Spins for {1 s}, then {16} long quills fly {10 m}: {24 damage} and *Knockback* {4.5 m}, one per target. *Wall slam*: [stun] for {1.4 s} and {+15 damage}.",
      icon: "quillburst",
      cooldown: 0,
      energyCost: 100,
      castTime: 1,
      castMoveMultiplier: 0.2,
      speed: 24,
      range: 10,
      radius: 0.3,
      fan: { count: 16, spreadDeg: 22.5, onePerTarget: true },
      onHit: { damage: 24, knockback: { distance: 4.5, duration: 0.3, slamStun: 1.4, slamDamage: 15 }, barbs: 1 },
      companionEcho: { fan: { count: 8, spreadDeg: 45, onePerTarget: true }, projectile: ECHO_QUILL },
      visual: { core: BONE, glow: VENOM, size: 0.12, heavy: true, shape: "quill", length: 1.65 },
      cratePush: 10,
      color: VENOM,
      sfx: { cast: "ult_cast", fire: "hook_throw", hit: "heavy_hit" },
      vfx: { code: "quill_burst" },
    },
  },
};
