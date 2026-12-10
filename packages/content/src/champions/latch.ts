import { stake } from "../companions.ts";
import type { StatusSpec } from "../statuses.ts";
import type { Champion, LeapAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const SILK = "#c7a36a";
const PALE = "#f0dcae";
const BARK = "#6b4f2a";

/** What any landing of his gives him: the next Fang is the heavy one. */
const LANDED: readonly StatusSpec[] = [{ id: "empowered", duration: 3 }];

/**
 * A wiry man in the mask and fur of a jumping spider, hooks on his forearms (his fangs). Everyone throws the enemy at a
 * wall; he throws himself off one, and spins his own. The kit is played on walls and on landings: any landing of his
 * (from a Pounce, off a perch, out of the pull of his line, out of a Backflip) makes his next strike a heavy one, and a
 * plain strike is weak. A wall, for him, is something tall, and his Grapple Stake, which stands wherever he throws it. His
 * Frenzy is the end of a hunt: every strike heavy, and nothing else to press, so it is for after the enemy has spent
 * their way out (the owner's call).
 * A first draft: no playtest and no bot batch yet (docs/champions/atrax.md).
 */
export const latch: Champion = {
  id: "latch",
  name: "Atrax",
  role: "Spider-masked assassin · melee",
  blurb: "Everyone throws you at a wall; he drives his own. Perches on his line, pounces off walls and stakes, and every landing makes his next strike heavy.",
  playable: true,
  stats: { hp: 190, radius: 0.7 },
  color: SILK,
  particles: [PALE, BARK],
  companion: stake,
  bot: { style: "melee", keepRange: { min: 0, max: 2 } },
  abilities: {
    primary: {
      kind: "cone",
      id: "latch.fang",
      name: "Fang",
      description: "After a {0.15 s} wind-up, a slash of one hook: {7 damage}. [empowered] after any landing: a {0.3 s} wind-up, both hooks for {18 damage}, a {40%} [slow] for {1 s}, and he heals {8 health}.",
      icon: "fang",
      // The owner asked for 0.15, but a melee strike's moment after the cast (rules.afterCast) is 0.25 s: this is the
      // pace it is played at. Faster than 0.15 would also let a Frenzy past its 100 damage.
      cooldown: 0.25,
      castTime: 0.15,
      castMoveMultiplier: 0.85,
      range: 2.6,
      halfAngleDeg: 45,
      // Weak and quick by design, one hook and then the other: the strike that matters is the one after a landing.
      onHit: { damage: 7 },
      // The strike after a landing feeds him: a diver with no way to win back what a shield took. Both
      // hooks, raised crossed and torn down apart, announced 0.3 s (the owner's call): that wind-up paces
      // a Frenzy, every strike of which is this one, to about 100 damage over its 3 s.
      empoweredCastTime: 0.3,
      empoweredOnHit: { damage: 18, status: [{ id: "slow", duration: 1, amount: 0.4 }], healsCaster: 8 },
      color: SILK,
      vfx: { code: "latch_fang" },
      sfx: { cast: "windup_swing", fire: "cleave", hit: "blade_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "latch.dragline",
      name: "Dragline",
      description: "A silk line ({10 m}) sticks to what it hits first. A tall wall: he is pulled up to [perch] on it for {1.5 s}. An enemy: {8 damage}; he lands beside it, [empowered] for {3 s}.",
      icon: "dragline",
      cooldown: 6,
      castTime: 0.4,
      castMoveMultiplier: 0.4,
      speed: 40,
      range: 10,
      radius: 0.3,
      onHit: { damage: 8 },
      // Up to 1.5 s on the wall (only a tall one, a stake included, `perchable` in the sim: not a crate); pulled to an enemy he stops
      // 1.2 m short of it. A stun on the perch knocks him off with no landing.
      tether: { perch: 1.5, stopDistance: 1.2, landed: LANDED },
      visual: { core: PALE, glow: SILK, size: 0.12 },
      color: SILK,
      vfx: { code: "latch_dragline" },
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "blade_hit" },
    },
    mobility: withEx<LeapAbility>(
      {
        kind: "leap",
        id: "latch.pounce",
        // Immaterial frames (ADR 0047): high in the air, the second leap too: out of reach but for the take-off and the landing.
        immaterial: { phase: "travel", skipStart: 0.08, skipEnd: 0.08 },
        name: "Pounce",
        description: "Leaps up to {6 m}, *Immaterial* in the air: {10 damage} and a fading {50%} [slow] within {2 m}. Again in {1.5 s}: a {5 m} leap, no blow, no [empowered]. Off a wall: {3 m} further, [stun] {0.7 s}.",
        icon: "pounce",
        cooldown: 8,
        maxRange: 6,
        duration: 0.4,
        landing: { radius: 1.8, onHit: { damage: 10, status: [{ id: "slow", duration: 0.8, amount: 0.5, fading: true }] }, cratePush: 6 },
        landed: LANDED,
        // A way out: the second leap is shorter, lands on nobody and does not arm the next Fang (an escape
        // that left him empowered would pay him for running). The cooldown runs from the first.
        recast: { window: 1.5, maxRange: 5 },
        // From a perch, or from beside a wall and aimed away from it.
        offWall: { within: 1.2, reach: 3, status: [{ id: "stun", duration: 0.7 }] },
        // Aimed at a stake, either leap comes down on its top (the owner's call): an aim a metre off still finds it.
        ontoTop: { snap: 1, perch: 1.5 },
        color: SILK,
        vfx: { code: "latch_pounce" },
        sfx: { fire: "leap", hit: "ground_slam" },
      },
      {
        id: "latch.pounce.ex",
        name: "Wallrunner",
        description: "As *Pounce*, but both leaps count as off a wall wherever he is: each reaches {3 m} further and lands with {10 damage}, the [slow] and [stun] for {0.7 s}.",
        recast: { window: 1.5, maxRange: 5, blow: true },
        offWall: { within: 1.2, reach: 3, status: [{ id: "stun", duration: 0.7 }], always: true },
      },
    ),
    q: {
      kind: "counter",
      id: "latch.backflip",
      name: "Backflip",
      description: "A [counter] stance for {0.8 s}. The next direct hit is blocked: he vaults over the attacker to land behind it, [empowered] for {3 s}. If it is past {13 m}, he hops toward his aim.",
      icon: "backflip",
      cooldown: 11,
      // Every counter: a tenth of a second to raise, rooted through it and the stance (rules.counter).
      castTime: 0.1,
      castMoveMultiplier: 0,
      duration: 0.8,
      moveMultiplier: 0,
      // The vault is the whole answer: the attacker is neither hurt nor stunned.
      punishRange: 0,
      punish: { damage: 0 },
      empowerDuration: 3,
      vault: { behind: 2, reach: 13, fallback: 3, duration: 0.5 },
      color: PALE,
      vfx: { code: "latch_backflip" },
      sfx: { fire: "counter_stance", hit: "counter_trigger" },
    },
    e: {
      kind: "cone",
      id: "latch.silkspray",
      name: "Silk Spray",
      description: "After a {0.3 s} wind-up, sprays silk in a cone ({8 m}) ahead: {8 damage} and a fading {80%} [slow] for {2 s}.",
      icon: "silkspray",
      cooldown: 9,
      castTime: 0.3,
      castMoveMultiplier: 0.5,
      range: 8,
      halfAngleDeg: 25,
      // Control that holds nobody (the owner's call): it slows the runner down for the Pounce and the
      // Frenzy to catch, and leaves the stun to the Pounce off a wall.
      onHit: { damage: 8, status: [{ id: "slow", duration: 2, amount: 0.8, fading: true }] },
      color: PALE,
      vfx: { code: "latch_silkspray" },
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "blade_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "latch.stake",
      name: "Grapple Stake",
      description: "Throws an iron stake up to {9 m} in an arc. It is driven into the floor and stands for {5 s}, {50 health}: a wall that stops bodies and shots.",
      icon: "stake",
      cooldown: 12,
      energyCost: 25,
      color: SILK,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "buff",
      id: "latch.frenzy",
      name: "Frenzy",
      description: "For {3 s} he runs {20%} faster and every *Fang* is [empowered], but no other button of his works. He sees every enemy champion, even hidden, and little else.",
      icon: "frenzy",
      cooldown: 0,
      energyCost: 100,
      radius: 0,
      // The end of a hunt (the owner's call): every strike heavy, and nothing else to press, not even a
      // leap away. It is for after the enemy has spent their way out. He smells them wherever they are, and sees little
      // else (the owner's call: 3 s, the screen dark but for the enemy champions; 20% faster).
      status: [{ id: "frenzy", duration: 3, amount: 0.2 }],
      color: SILK,
      vfx: { code: "latch_frenzy" },
      sfx: { fire: "ult_cast" },
    },
  },
};
