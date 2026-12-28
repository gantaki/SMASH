import { stake } from "../companions.ts";
import type { Champion, LeapAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const SILK = "#c7a36a";
const PALE = "#f0dcae";
const BARK = "#6b4f2a";

/** What any landing of his gives him: the next Fang is the heavy one. */
const LANDED = true;

/**
 * A wiry man in the mask and fur of a jumping spider, hooks on his forearms (his fangs). Everyone throws the enemy at a
 * wall; he throws himself off one, and spins his own. The kit is played on walls and on landings: any landing of his
 * (from a Pounce, off a perch, out of the pull of his line, out of a Backflip) makes his next strike a heavy one, and a
 * plain strike is weak. A wall, for him, is something tall, and his Grapple Stake, which stands wherever he throws it. His
 * Frenzy is the end of a hunt: every strike heavy, and nothing else to press, so it is for after the enemy has spent
 * their way out (the owner's call).
 * Duel test notes in docs/champions/atrax.md.
 */
export const latch: Champion = {
  id: "latch",
  name: "Atrax",
  role: "Spider-masked assassin · melee",
  blurb: "Leaps from walls and stakes. Each landing powers up his next strike.",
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
      description: "A slash ({2.9 m}) after a {0.15 s} wind-up: {8 damage}. After any landing it is [empowered]: a {0.3 s} wind-up, {16 damage}, and he heals {8 health}.",
      details: [
        "Landings are: *Pounce*, coming off a [perch], *Dragline* to an enemy, *Backflip*. The second leap of *Pounce* does not count.",
        "A miss spends [empowered] too. It has no time limit, and landings do not add up.",
        "He heals off each enemy champion hit and off the orb, but not off an enemy's R.",
        "On a [perch] this button lets go of the wall instead.",
      ],
      icon: "fang",
      // The owner asked for 0.15, but a melee strike's moment after the cast (rules.afterCast) is 0.25 s: this is the
      // pace it is played at. Frenzy uses the empowered wind-up below.
      cooldown: 0.25,
      castTime: 0.15,
      castMoveMultiplier: 0.85,
      range: 2.9,
      halfAngleDeg: 45,
      // Weak and quick by design, one hook and then the other: the strike that matters is the one after a landing.
      onHit: { damage: 8 },
      // The strike after a landing feeds him: a diver with no way to win back what a shield took. Both
      // hooks, raised crossed and torn down apart, announced 0.3 s (the owner's call): that wind-up paces
      // a Frenzy, every strike of which is this one, to 80 damage over its 3 s.
      empoweredCastTime: 0.3,
      frenzyCastTime: 0.35,
      empoweredOnHit: { damage: 16, healsCaster: 8 },
      color: SILK,
      vfx: { code: "latch_fang" },
      sfx: { fire: "fang_cut", hit: "fang_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "latch.dragline",
      name: "Dragline",
      description: "A silk line ({10 m}) sticks to what it hits first. A tall wall: he is pulled up to [perch] on it for {1.5 s}. An enemy: {12 damage}; he lands beside it, [empowered] until used.",
      details: [
        "Coming off the [perch] is a landing with [empowered]: when it runs out, by the basic attack, or if the wall breaks.",
        "[stun], [fear] or another hard control knocks him off, and that gives no [empowered].",
        "It holds on his *Grapple Stake*. On crates, barriers, bumpers and spiked walls it just ends.",
        "On the wall he sees over other walls and is seen over them. His other abilities work from there.",
        "The orb and an enemy's R pull him in as an enemy does.",
      ],
      icon: "dragline",
      cooldown: 5,
      castTime: 0.4,
      castMoveMultiplier: 0.4,
      speed: 40,
      range: 10,
      radius: 0.3,
      onHit: { damage: 12 },
      // Up to 1.5 s on the wall (only a tall one, a stake included, `perchable` in the sim: not a crate); pulled to an enemy he stops
      // 1.2 m short of it. A stun on the perch knocks him off with no landing.
      tether: { perch: 1.5, stopDistance: 1.2, landed: LANDED },
      visual: { core: PALE, glow: SILK, size: 0.12 },
      color: SILK,
      vfx: { code: "latch_dragline" },
      sfx: { cast: "web_draw", fire: "web_fly" },
    },
    mobility: withEx<LeapAbility>(
      {
        kind: "leap",
        id: "latch.pounce",
        // Immaterial frames (ADR 0047): high in the air, the second leap too: out of reach but for the take-off and the landing.
        immaterial: { phase: "travel", skipStart: 0.08, skipEnd: 0.08 },
        name: "Pounce",
        description: "Leaps up to {6 m}, *Immaterial* midway: {10 damage} and a fading {50%} [slow] within {1.8 m}. Again in {2 s}: a {5 m} leap, no blow, no [empowered]. Off a wall: {3 m} further, [stun] {0.7 s}.",
        details: [
          "Off a wall means from a [perch], or within {1.2 m} of a tall wall and aimed away from it. Crates and barriers do not count.",
          "Aimed within {1 m} of his *Grapple Stake*, either leap ends on top of it: [perch] for {1.5 s}, no blow.",
          "The first landing gives [empowered], even if it hits nobody.",
          "The {2 s} and the cooldown run from the first leap. Pressed in the air, the second follows the landing.",
        ],
        icon: "pounce",
        cooldown: 8,
        maxRange: 6,
        duration: 0.4,
        landing: { radius: 1.8, onHit: { damage: 10, status: [{ id: "slow", duration: 0.8, amount: 0.5, fading: true }] }, cratePush: 6 },
        landed: LANDED,
        // A way out: the second leap is shorter, lands on nobody and does not arm the next Fang (an escape
        // that left him empowered would pay him for running). The cooldown runs from the first.
        recast: { window: 2, maxRange: 5 },
        // From a perch, or from beside a wall and aimed away from it.
        offWall: { within: 1.2, reach: 3, status: [{ id: "stun", duration: 0.7 }] },
        // Aimed at a stake, either leap comes down on its top (the owner's call): an aim a metre off still finds it.
        ontoTop: { snap: 1, perch: 1.5 },
        color: SILK,
        vfx: { code: "latch_pounce" },
        sfx: { fire: "web_vault" },
      },
      {
        id: "latch.pounce.ex",
        name: "Wallrunner",
        description: "Unlike *Pounce*, both leaps reach {3 m} farther even on open ground. Each deals {10 damage} and applies a {50%} [slow] for {1 s}. No wall stun.",
        details: [
          "Only the first landing gives [empowered].",
          "The second leap costs no more energy.",
          "A leap onto his *Grapple Stake* still ends in a [perch], with no blow.",
        ],
        recast: { window: 2, maxRange: 5, blow: true },
        landing: { radius: 1.8, onHit: { damage: 10, status: [{ id: "slow", duration: 1, amount: 0.5 }] }, cratePush: 6 },
        offWall: { within: 1.2, reach: 3, status: [], always: true },
      },
    ),
    q: {
      kind: "counter",
      id: "latch.backflip",
      name: "Backflip",
      description: "A [counter] stance for {0.8 s}. The next direct hit is blocked: he vaults over the attacker to land behind it, [empowered] until used. If it is past {13 m}, he hops toward his aim.",
      details: [
        "The attacker takes no damage and no [stun]: the answer is the heavy *Fang* from behind.",
        "A shot or a strike that shoves breaks the stance and lands in full. A ground strike lands and leaves it up.",
        "The hop toward his aim is {3 m} and gives [empowered] too.",
        "He cannot walk in the stance, but his other buttons work and do not end it.",
        "Unlike in *Pounce*, he can be hit in the air.",
      ],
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
      vault: { behind: 2, reach: 13, fallback: 3, duration: 0.5 },
      color: PALE,
      vfx: { code: "latch_backflip" },
      sfx: { fire: "counter_stance", hit: "counter_trigger" },
    },
    e: {
      kind: "cone",
      id: "latch.silkspray",
      name: "Silk Spray",
      description: "A {0.3 s} wind-up, then a silk cone ({8 m}) for {8 damage} and a fading {80%} [slow] for {2 s}.",
      details: [
        "It hits everyone in the cone, the orb too, through crates and walls.",
        "It works from a [perch].",
        "It moves nobody and gives no [empowered].",
      ],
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
      sfx: { cast: "web_draw", fire: "web_spray", hit: "fang_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "latch.stake",
      name: "Grapple Stake",
      description: "Throws an iron stake up to {9 m} in an arc. It is driven into the floor and stands for {5 s}, {50 health}: a wall that stops bodies and shots.",
      details: [
        "*Dragline* pulls him up onto it. *Pounce* can land on its top, and counts as off a wall from it or beside it.",
        "Whoever is thrown into it takes a *Wall slam*. The stake itself hurts nobody as it lands.",
        "It stops his own side's shots too, and blocks sight.",
        "Hits from either side wear it down, his own *Dragline* included.",
        "If it goes while he sits on it, he drops down: a landing, with [empowered].",
      ],
      icon: "stake",
      cooldown: 12,
      energyCost: 25,
      color: SILK,
      sfx: { fire: "web_fly" },
    },
    ultimate: {
      kind: "buff",
      id: "latch.frenzy",
      name: "Frenzy",
      description: "For {3 s} he runs {20%} faster and every *Fang* is [empowered] and takes {0.35 s} to wind up, but all other abilities lock. He sees every enemy champion, even hidden, and little else.",
      details: [
        "Each *Fang* deals {16 damage} and heals him for {8 health}.",
        "[stun], [root] and [slow] still work on him, and the time runs on.",
        "Only he sees the enemies, not his allies. He is not shown enemy wind-ups on the floor.",
        "A *Fang* begun before the end still lands heavy.",
      ],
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
      sfx: { fire: "frenzy" },
    },
  },
};
