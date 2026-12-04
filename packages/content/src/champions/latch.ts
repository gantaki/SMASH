import { kite } from "../companions.ts";
import type { StatusSpec } from "../statuses.ts";
import type { Champion, LeapAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const SILK = "#c7a36a";
const PALE = "#f0dcae";
const BARK = "#6b4f2a";

/** What any landing of his gives him: the next Fang is the heavy one. */
const LANDED: readonly StatusSpec[] = [{ id: "empowered", duration: 3 }];

/**
 * A wiry man in the mask and fur of a jumping spider, hooks on his forearms (his fangs). Everyone throws the enemy at a wall; he throws himself off one. The kit is played on walls and on
 * landings: any landing of his (from a Pounce, off a perch, out of the pull of his line, out of a Backflip, at the end
 * of a Ricochet) makes his next strike a heavy one, and a plain strike is weak. A wall, for him, is anything solid a body
 * can be slammed into, and his own Kite, which is a wall to nobody else.
 * A first draft: no playtest and no bot batch yet (GAME_DESIGN §3).
 */
export const latch: Champion = {
  id: "latch",
  name: "Latch",
  role: "Spider-masked assassin · melee",
  blurb: "Everyone throws you at a wall; he throws himself off one. Perches on his line, pounces off walls, and every landing makes his next strike heavy.",
  playable: true,
  stats: { hp: 190, radius: 0.7 },
  color: SILK,
  particles: [PALE, BARK],
  companion: kite,
  bot: { style: "melee", keepRange: { min: 0, max: 2 } },
  abilities: {
    primary: {
      kind: "cone",
      id: "latch.fang",
      name: "Fang",
      description: "After a {0.2 s} wind-up, a slash of his hooks: {11 damage} and a fading {25%} [slow]. [empowered] by any landing of his: {24 damage}, a {40%} [slow] for {1 s}, and he heals {8}.",
      icon: "fang",
      cooldown: 0.3,
      castTime: 0.2,
      castMoveMultiplier: 0.85,
      range: 2.6,
      halfAngleDeg: 50,
      // Weak by design: the strike that matters is the one after a landing.
      onHit: { damage: 11, status: [{ id: "slow", duration: 0.6, amount: 0.25, fading: true }] },
      // The strike after a landing feeds him (December 2026): a diver with no way to win back what a shield took.
      empoweredOnHit: { damage: 24, status: [{ id: "slow", duration: 1, amount: 0.4 }], healsCaster: 8 },
      color: SILK,
      sfx: { cast: "windup_swing", fire: "cleave", hit: "blade_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "latch.dragline",
      name: "Dragline",
      description: "A silk line ({long range}) sticks to the first thing it meets. A wall: he is pulled up to [perch] on it for {1.5 s}. An enemy: {8 damage}, and he lands beside it, [empowered] for {3 s}.",
      icon: "dragline",
      cooldown: 6,
      castTime: 0.4,
      castMoveMultiplier: 0.4,
      speed: 40,
      range: 10,
      radius: 0.3,
      onHit: { damage: 8 },
      // Up to 1.5 s on the wall; pulled to an enemy he stops 1.2 m short of it.
      tether: { perch: 1.5, stopDistance: 1.2, landed: LANDED },
      visual: { core: PALE, glow: SILK, size: 0.12 },
      color: SILK,
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "blade_hit" },
    },
    mobility: withEx<LeapAbility>(
      {
        kind: "leap",
        id: "latch.pounce",
        name: "Pounce",
        description: "Leaps {a short way}: {10 damage} and a fading {30%} [slow] {close by}. A second press within {1.5 s}: one more leap, no blow. Off a wall: further, and [stun] for {0.7 s}.",
        icon: "pounce",
        cooldown: 8,
        maxRange: 6,
        duration: 0.4,
        landing: { radius: 1.8, onHit: { damage: 10, status: [{ id: "slow", duration: 0.8, amount: 0.3, fading: true }] }, cratePush: 6 },
        landed: LANDED,
        // A way out: the second leap is shorter and lands on nobody. The cooldown runs from the first.
        recast: { window: 1.5, maxRange: 4 },
        // From a perch, or from beside a wall and aimed away from it.
        offWall: { within: 1.2, reach: 3, status: [{ id: "stun", duration: 0.7 }] },
        color: SILK,
        sfx: { fire: "leap", hit: "ground_slam" },
      },
      {
        id: "latch.pounce.ex",
        name: "Wallrunner",
        description: "Both leaps count as off a wall, wherever he is: each reaches further and lands with {10 damage}, the [slow] and [stun] for {0.7 s}.",
        recast: { window: 1.5, maxRange: 4, blow: true },
        offWall: { within: 1.2, reach: 3, status: [{ id: "stun", duration: 0.7 }], always: true },
      },
    ),
    q: {
      kind: "counter",
      id: "latch.backflip",
      name: "Backflip",
      description: "A [counter] stance for {0.7 s}. The next direct hit is blocked and he vaults over the attacker, to land behind it, [empowered] for {3 s}. From past {short range}: a hop toward his aim.",
      icon: "backflip",
      cooldown: 10,
      duration: 0.7,
      moveMultiplier: 0.8,
      // The vault is the whole answer: the attacker is neither hurt nor stunned.
      punishRange: 0,
      punish: { damage: 0 },
      empowerDuration: 3,
      vault: { behind: 2, reach: 6, fallback: 3, duration: 0.3 },
      color: PALE,
      sfx: { fire: "counter_stance", hit: "counter_trigger" },
    },
    e: {
      kind: "projectile",
      id: "latch.snag",
      name: "Snag",
      description: "A barbed line ({mid range}): {8 damage}. With something hard {a short way} behind the enemy, they are thrown to it: a *Wall slam*. Otherwise a fading {30%} [slow] for {1 s}.",
      icon: "snag",
      cooldown: 9,
      castTime: 0.4,
      castMoveMultiplier: 0.35,
      speed: 34,
      range: 9,
      radius: 0.35,
      // A shove that needs a wall: with none within reach behind them it only slows.
      onHit: { damage: 8, wallThrow: { reach: 5, speed: 16, otherwise: [{ id: "slow", duration: 1, amount: 0.3, fading: true }] } },
      visual: { core: PALE, glow: BARK, size: 0.16 },
      cratePush: 6,
      color: BARK,
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "heavy_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "latch.kite",
      name: "Kite",
      description: "Companion. Hangs at the point for {6 s}. It stops nobody and no shot; it is his wall in the open: *Dragline* sticks to it, and a *Pounce* from it is off a wall.",
      icon: "kite",
      cooldown: 12,
      energyCost: 25,
      color: SILK,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "ricochet",
      id: "latch.ricochet",
      name: "Ricochet",
      description: "Ultimate. Flies along his aim, *Unstoppable*, bouncing off walls up to {4} times ({very long range}). Each pass through an enemy: {20 damage}, {4} less each time. He lands [empowered].",
      icon: "ricochet",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.5,
      castMoveMultiplier: 0.3,
      speed: 22,
      distance: 30,
      bounces: 4,
      // At each bounce the mirror direction can be turned toward the cursor.
      steerDeg: 60,
      onHit: { damage: 20 },
      passLoss: 4,
      cratePush: 10,
      landed: LANDED,
      color: SILK,
      sfx: { cast: "ult_cast", fire: "leap", hit: "blade_hit" },
    },
  },
};
