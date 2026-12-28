import { hoglet } from "../companions.ts";
import type { BarbsSpec, BristleAbility, Champion, FanSpec, ProjectileSpec } from "../types.ts";
import { withEx } from "./ex.ts";

const VENOM = "#e455c8";
const BONE = "#f4f0dc";

/**
 * The quills he leaves stuck in an enemy: every hit of his adds one (a whole spray counts once), up to five, and the
 * next time he throws them into something solid (a slam, or a bump into wood) they are all driven in. Five stacks: +10
 * damage, +0.3 s of stun (on a bump, the only stun).
 */
const BARBS: BarbsSpec = { maxStacks: 5, duration: 4, slamDamage: 2, slamStun: 0.06 };

/** One short quill: what the Quill Spray fans out, and what a hit in the back is answered with. */
const SHORT_QUILL: ProjectileSpec = {
  speed: 32,
  range: 7,
  radius: 0.18,
  onHit: { damage: 3, barbs: 1 },
  visual: { core: BONE, glow: VENOM, size: 0.065, shape: "quill", length: 0.75 },
  cratePush: 0.5,
};

/**
 * The Long Quill: what RMB throws, and what the Barbed Bristle (the EX stance) answers a hit in the back with. It
 * shoves nobody (the owner's call, ADR 0062): it nails. Anything solid within 2.5 m behind whoever it hits, they are
 * driven into it, a slam with its own stun (OnHit.pin); with nothing there it only hurts.
 */
const LONG_QUILL: ProjectileSpec = {
  speed: 40,
  range: 11,
  radius: 0.3,
  onHit: { damage: 20, pin: { reach: 2.5, duration: 0.15, stun: 0.9 }, barbs: 1 },
  visual: { core: BONE, glow: VENOM, size: 0.11, heavy: true, shape: "quill", length: 1.5 },
  cratePush: 8,
};

/** The fan the short quills fly in: five of them, six degrees apart (tight: three still land at full reach). */
const SPRAY: FanSpec = { count: 5, spreadDeg: 6 };

/** What the curled-up Hoglet fires when the Quillburst goes off: a smaller ring of its own, a second centre. */
const ECHO_QUILL: ProjectileSpec = {
  speed: 36,
  range: 8,
  radius: 0.3,
  onHit: { damage: 14, knockback: { distance: 3.5, duration: 0.3 }, barbs: 1 },
  visual: { core: BONE, glow: VENOM, size: 0.09, heavy: true, shape: "quill", length: 1.1 },
  cratePush: 8,
};

/**
 * Porcupine bruiser. Backs into the enemy: at arm's length a fan of quills lands whole, a long quill nails them to
 * whatever is behind them, and a hit in his bristling back takes a quarter and is answered with a volley. Two of his
 * buttons cut damage, none of them stops a shove: he is hard to burn down and as easy to throw as anyone. Weak to
 * being kited (his spray stops at 7 m) and to ground strikes (they come from below the quills).
 * Every hit leaves a quill stuck in the enemy (up to five): the next time he throws them into a wall or wood, they are driven in.
 */
export const quill: Champion = {
  id: "quill",
  name: "Hystrix",
  role: "Porcupine bruiser · melee",
  blurb: "Pins foes to walls and fires a volley when hit in the back.",
  playable: true,
  stats: { hp: 205, radius: 0.7 },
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
      description: "Fires {5} quills ({7 m}, {3 damage} each). All five hit up close, three at range. Adds one [quills] stack per target.",
      details: [
        "[quills] stay for {4 s}, up to {5} on one enemy; every new hit starts their time over.",
        "The next time he throws the enemy into a wall or wood, all are spent: {2 damage} and {0.06 s} of [stun] more for each.",
        "Only his own shoves drive them in, the *Hoglet*'s included. The orb and an enemy's R take none.",
      ],
      icon: "spray",
      cooldown: 0.45,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      ...SHORT_QUILL,
      fan: SPRAY,
      color: VENOM,
      sfx: { cast: "spine_draw", fire: "spine_fan" },
      vfx: { code: "quill_spray" },
    },
    secondary: {
      kind: "projectile",
      id: "quill.longQuill",
      name: "Long Quill",
      description: "A long quill ({11 m}): {20 damage}. With a wall or the *Hoglet* up to {2.5 m} behind the target, it is nailed to it: a *Wall slam*, [stun] {0.9 s}, every stuck [quills] driven in.",
      details: [
        "With nothing behind the target it only deals damage: no push, and it does not interrupt a wind-up.",
        "Behind means along the quill's flight. Wood counts, but gives way: {5 damage}, [slow], and only the [stun] of the stuck [quills].",
        "The spikes of the *Hoglet* add {10 damage} to the slam.",
        "The quill this hit leaves is driven in by the same slam.",
      ],
      icon: "needle",
      // The heavy hit (ADR 0062): 20 (was 14), wind-up 0.7 s (was 0.6), 5 s (was 5.5), and a nail in place of a shove.
      cooldown: 5,
      castTime: 0.7,
      castMoveMultiplier: 0.2,
      ...LONG_QUILL,
      color: VENOM,
      sfx: { cast: "spine_draw", fire: "spine_long", hit: "spine_hit" },
      vfx: { code: "quill_long" },
    },
    mobility: {
      kind: "roll",
      id: "quill.tumble",
      name: "Tumble",
      description: "Spins for {0.2 s}, then rolls up to {10 m} under [guard] ({50%} less damage). First enemy hit: {12 damage} and *Knockback* {3 m}. Rolling into the curled *Hoglet* launches it.",
      details: [
        "He rolls toward where the cursor is when the spin ends, at least {3 m}.",
        "The roll ends at the first enemy, at the orb or at anything solid.",
        "The launched *Hoglet* rolls {8 m} ahead over everyone: {10 damage}, *Knockback* {3.5 m} and a [quills] each. Then it is cover again.",
        "[guard] does not stop shoves or control. A [stun] or a [root] during the spin ends it, and the cooldown is spent.",
      ],
      icon: "tumble",
      cooldown: 8,
      recovery: 0.2,
      windup: 0.2,
      minRange: 3,
      maxRange: 10,
      duration: 0.5,
      guard: 0.5,
      onHit: { damage: 12, knockback: { distance: 3, duration: 0.2 }, barbs: 1 },
      cratePush: 9,
      launchCompanion: true,
      color: VENOM,
      sfx: { hit: "spine_hit" },
      vfx: { code: "quill_tumble" },
    },
    q: withEx<BristleAbility>(
      {
        kind: "bristle",
        id: "quill.bristle",
        name: "Bristle",
        description: "[bristle] for {1.5 s}, his back turned to the cursor: hits from behind deal {75%} less damage and are answered with a *Quill Spray*. Can't attack or cast; C ends it.",
        details: [
          "He bristles after {0.3 s}; until then hits deal full damage.",
          "One answer at most every {0.3 s}. It flies the way his back faces, {7 m}, and leaves a [quills].",
          "Burns, zones, slams and strikes from the ground are neither reduced nor answered.",
          "He walks at {60%} speed and turns slowly, {100°} a second: an enemy can get round to his front.",
          "A [stun] or a [silence] ends it. A shove does not, but throws him as far as ever.",
        ],
        icon: "bristle",
        cooldown: 9.5,
        castTime: 0.3,
        castMoveMultiplier: 0.6,
        duration: 1.5,
        moveMultiplier: 0.6,
        halfAngleDeg: 75,
        reduction: 0.75,
        turnRateDeg: 100,
        retaliate: { interval: 0.3, fan: SPRAY, projectile: SHORT_QUILL },
        color: BONE,
        sfx: { cast: "spine_draw", hit: "spine_fan" },
        vfx: { code: "quill_bristle" },
      },
      {
        id: "quill.bristle.ex",
        name: "Barbed Bristle",
        description: "As *Bristle*, but hits from behind deal {90%} less and are answered with a *Long Quill*: {14 damage}, once every {0.6 s}; with a wall up to {2.5 m} behind, nailed to it: [stun] {0.9 s}.",
        details: [
          "The answer flies {11 m}, and the *Hoglet* counts as a wall for it.",
        ],
        // Nearly shut (the owner's call): 90%, not all of it, so a reduction stays a reduction and focus still tells.
        reduction: 0.9,
        // An answer that reaches whoever shot him: the spray's seven meters were never enough against a ranged champion.
        // The same nail as his RMB, at the old 14: an answer every 0.6 s is not to hit like the heavy hit.
        retaliate: { interval: 0.6, projectile: { ...LONG_QUILL, onHit: { ...LONG_QUILL.onHit, damage: 14 } } },
      },
    ),
    e: {
      kind: "groundAoe",
      id: "quill.quillRain",
      name: "Quill Rain",
      description: "Cast for {0.35 s}. Quills land {0.9 s} later up to {10 m} away. Enemies within {2.5 m} take {14 damage}, [root] for {1 s} and [quills].",
      details: [
        "Walls do not stop the quills. The circle is seen on the floor before they land.",
        "It does not interrupt: an enemy in a wind-up finishes it.",
        "Parries, raised shields and stances do not turn it: it strikes from the ground.",
        "An enemy's R takes the damage and the [root] too.",
      ],
      icon: "quillrain",
      // At 9 s, Krom and Grakk won 83–85% against him in a bot batch on both arenas.
      cooldown: 8,
      castTime: 0.35,
      castMoveMultiplier: 0.4,
      maxRange: 10,
      radius: 2.5,
      delay: 0.9,
      onHit: { damage: 14, status: [{ id: "root", duration: 1 }], barbs: 1 },
      cratePush: 3,
      // Not animated in flight: they leave his back upward, and new ones come down on the circle (the owner's direction).
      falling: "quills",
      color: VENOM,
      sfx: { cast: "spine_draw", fire: "spine_long", hit: "spine_rain" },
      vfx: { code: "quill_rain" },
    },
    companion: {
      kind: "companionCommand",
      id: "quill.hoglet",
      name: "Hoglet",
      description: "Runs up to {9 m} and provides cover for {5 s}. Slamming foes into it deals {+10 damage}. *Tumble* launches it. *Quillburst* makes it fire {18} quills.",
      details: [
        "It has {40 health} and stops enemy shots. His own shots and his ally's fly through it.",
        "It is a wall only once it has curled up, not on the way there.",
        "A body thrown into it by an enemy costs it {20 damage}. His own side's throws do not hurt it.",
        "Enemies can throw him or his ally into it too, and the spikes hurt them as much.",
        "Its quills at *Quillburst*: {14 damage} and *Knockback* {3.5 m}, up to {8 m} away, one per target.",
      ],
      icon: "hoglet",
      cooldown: 13,
      energyCost: 25,
      color: "#c9b48a",
      sfx: { fire: "hoglet" },
    },
    ultimate: {
      kind: "projectile",
      id: "quill.quillburst",
      name: "Quillburst",
      description: "Spins for {1 s}, then {16} long quills fly out all round ({10 m}): {28 damage} and *Knockback* {4.5 m}, one per target. Each leaves a [quills].",
      details: [
        "The curled *Hoglet* fires a ring of its own ({8 m}): {14 damage}, *Knockback* {3.5 m}. Both rings can hit the same enemy.",
        "If the throw ends in a wall, the quill it has just left is driven in too.",
        "A [stun], a [silence] or a strong shove during the spin stops it, and no energy is spent.",
        "The further from him, the wider the gaps between the quills.",
      ],
      icon: "quillburst",
      cooldown: 0,
      energyCost: 100,
      castTime: 1,
      castMoveMultiplier: 0,
      speed: 36,
      range: 10,
      radius: 0.3,
      fan: { count: 16, spreadDeg: 22.5, onePerTarget: true },
      onHit: { damage: 28, knockback: { distance: 4.5, duration: 0.3 }, barbs: 1 },
      companionEcho: { fan: { count: 18, spreadDeg: 20, onePerTarget: true }, projectile: ECHO_QUILL },
      visual: { core: BONE, glow: VENOM, size: 0.12, heavy: true, shape: "quill", length: 1.65 },
      cratePush: 10,
      color: VENOM,
      sfx: { cast: "ult_cast", fire: "quillburst", hit: "spine_hit" },
      vfx: { code: "quill_burst" },
    },
  },
};
