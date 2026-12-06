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
  name: "Atrax",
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
      description: "After a {0.2 s} wind-up, a slash of his hooks: {11 damage}. [empowered] after any landing of his: {24 damage}, a {40%} [slow] for {1 s}, and he heals {8 health}.",
      icon: "fang",
      cooldown: 0.3,
      castTime: 0.2,
      castMoveMultiplier: 0.85,
      range: 2.6,
      halfAngleDeg: 50,
      // Weak by design: the strike that matters is the one after a landing.
      onHit: { damage: 11 },
      // The strike after a landing feeds him (December 2026): a diver with no way to win back what a shield took.
      empoweredOnHit: { damage: 24, status: [{ id: "slow", duration: 1, amount: 0.4 }], healsCaster: 8 },
      color: SILK,
      sfx: { cast: "windup_swing", fire: "cleave", hit: "blade_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "latch.dragline",
      name: "Dragline",
      description: "A silk line ({10 m}) sticks to what it hits first. A tall wall or his *Kite*: he is pulled up to [perch] on it for {1.5 s}. An enemy: {8 damage}; he lands beside it, [empowered] for {3 s}.",
      icon: "dragline",
      cooldown: 6,
      castTime: 0.4,
      castMoveMultiplier: 0.4,
      speed: 40,
      range: 10,
      radius: 0.3,
      onHit: { damage: 8 },
      // Up to 1.5 s on the wall (only a tall one, `perchable` in the sim: not a crate); pulled to an enemy he stops
      // 1.2 m short of it. A stun on the perch knocks him off with no landing.
      tether: { perch: 1.5, stopDistance: 1.2, landed: LANDED },
      visual: { core: PALE, glow: SILK, size: 0.12 },
      color: SILK,
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "blade_hit" },
    },
    mobility: withEx<LeapAbility>(
      {
        kind: "leap",
        id: "latch.pounce",
        // Immaterial frames (ADR 0047): high in the air, the second leap too: out of reach but for the take-off and the landing.
        immaterial: { phase: "travel", skipStart: 0.08, skipEnd: 0.08 },
        name: "Pounce",
        description: "Leaps up to {6 m}, *Immaterial* in the air: {10 damage} and a fading {30%} [slow] within {2 m}. Again in {1.5 s}: a {4 m} leap, no blow, no [empowered]. Off a wall: {3 m} further, [stun] {0.7 s}.",
        icon: "pounce",
        cooldown: 8,
        maxRange: 6,
        duration: 0.4,
        landing: { radius: 1.8, onHit: { damage: 10, status: [{ id: "slow", duration: 0.8, amount: 0.3, fading: true }] }, cratePush: 6 },
        landed: LANDED,
        // A way out: the second leap is shorter, lands on nobody and does not arm the next Fang (December 2026: an escape
        // that left him empowered paid him for running). The cooldown runs from the first.
        recast: { window: 1.5, maxRange: 4 },
        // From a perch, or from beside a wall and aimed away from it.
        offWall: { within: 1.2, reach: 3, status: [{ id: "stun", duration: 0.7 }] },
        color: SILK,
        sfx: { fire: "leap", hit: "ground_slam" },
      },
      {
        id: "latch.pounce.ex",
        name: "Wallrunner",
        description: "As *Pounce*, but both leaps count as off a wall wherever he is: each reaches {3 m} further and lands with {10 damage}, the [slow] and [stun] for {0.7 s}.",
        recast: { window: 1.5, maxRange: 4, blow: true },
        offWall: { within: 1.2, reach: 3, status: [{ id: "stun", duration: 0.7 }], always: true },
      },
    ),
    q: {
      kind: "counter",
      id: "latch.backflip",
      name: "Backflip",
      description: "A [counter] stance for {0.7 s}. The next direct hit is blocked: he vaults over the attacker to land behind it, [empowered] for {3 s}. If it is past {6 m}, he hops toward his aim.",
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
      description: "A barbed line ({9 m}): {8 damage}. If something hard stands within {5 m} behind the enemy, they are thrown into it: a *Wall slam*. Otherwise a fading {30%} [slow] for {1 s}.",
      icon: "snag",
      cooldown: 9,
      castTime: 0.4,
      castMoveMultiplier: 0.1,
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
      description: "Flies up to {10 m} and hangs there for {6 s}. It blocks no body and no shot, but to him it is a wall: *Dragline* sticks to it, and a *Pounce* from it is off a wall.",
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
      description: "Flies {30 m} along his aim, *Unstoppable*, bouncing off walls up to {4} times. Each pass through an enemy: {20 damage}, {4} less each time. He lands [empowered].",
      icon: "ricochet",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.5,
      castMoveMultiplier: 0,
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
