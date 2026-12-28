import { hound } from "../companions.ts";
import type { StatusSpec } from "../statuses.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

// Fox orange: her fur cap and the Hound's coat (docs/ART_STYLE.md, Borza's palette).
const FOX = "#f5913e";
const RUSSET = "#c8632c";

/** The quarry's mark: every hit on it, from anybody, deals 15% more, for 3 s. */
const PREY: StatusSpec = { id: "prey", duration: 3, amount: 0.15 };
/** A bleeding wound for 3 s: `amount` damage a second standing, twice that while it walks (the status's `walking`). */
const bleed = (amount: number): StatusSpec => ({ id: "bleed", duration: 3, amount });

/**
 * Borza, the huntress: a crossbow, a jaw trap and a hound. Her kit is a hunt: whatever she lands marks the quarry
 * (PREY), the Hound drives it (FEAR), the Snare holds it (ROOT), her barbs bleed it the more it runs (BLEED), she runs
 * it down (HASTE), and the full draw of her Windlass shoves it into a wall.
 */
export const borza: Champion = {
  id: "borza",
  name: "Borza",
  role: "Hunter · ranged",
  blurb: "Marks prey with bolts, sets traps and sends her Hound after the target.",
  playable: true,
  stats: { hp: 185, radius: 0.65 },
  color: FOX,
  particles: ["#ffb36b", "#8a3a14"],
  companion: hound,
  bot: { style: "ranged", keepRange: { min: 6, max: 10 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "borza.bolt",
      vfx: { code: "borza_bolt" },
      name: "Bolt",
      description: "A {0.35 s} wind-up, then a bolt ({10 m}, {12 damage}). Every third hit on one foe applies [prey] for {3 s}. Max gap {3 s}. *Hound* bites count.",
      details: [
        "[prey] makes every hit on it, from anyone, deal {15%} more. Each next third hit renews it.",
        "A hit on another enemy or on an enemy's R starts the count again. The orb does not count.",
        "*Windlass*, the pounce of the *Hound* and the hounds of *Run to Ground* do not count.",
      ],
      icon: "crossbolt",
      cooldown: 0.5,
      // Keep the planted shot. Landing the streak and timing the hound still amplify follow-ups.
      castTime: 0.35,
      castMoveMultiplier: 0,
      speed: 34,
      range: 10,
      radius: 0.36,
      onHit: { damage: 12 },
      // Every third in a row on the same enemy, each within 3 s of the one before, marks it (again): kept up, the run
      // keeps the mark on (her own bolts and the Hound's bites count; anybody else, or a longer gap, starts it again).
      streak: { hits: 3, within: 3, status: [PREY] },
      visual: { core: "#f2e4c4", glow: FOX, size: 0.14, shape: "bullet", length: 0.9 },
      cratePush: 3,
      color: FOX,
      sfx: { cast: "hunt_draw", fire: "hunt_bolt", hit: "hunt_hit" },
    },
    secondary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "borza.windlass",
        vfx: { code: "borza_windlass" },
        name: "Windlass",
        description: "Held to draw, up to {1.2 s}: a bolt of {15 damage} at {10 m} up to {22 damage} at {15 m}. Fully drawn it goes through enemies: *Knockback* {2.5 m}.",
        details: [
          "The shortest draw is {0.3 s}. Drawn in full, it fires by itself.",
          "Fully drawn it goes through {2} targets and stops in the next. Each takes {4 damage} less than the one before.",
          "Short of a full draw it stops in the first target and pushes nobody.",
          "She can send the *Hound*, or turn it to a new point, while she draws.",
        ],
        icon: "windlass",
        cooldown: 6,
        // The shortest draw: a tap still winds the crank this long.
        castTime: 0.3,
        // She all but stands while she winds it.
        castMoveMultiplier: 0.2,
        speed: 38,
        range: 15,
        radius: 0.4,
        onHit: { damage: 22 },
        charge: {
          time: 1.2,
          range: { min: 10 },
          // A tap still hits harder than a Bolt (RMB is the heavy hit).
          damage: { min: 15 },
          // The full draw: a shove strong enough to slam (2.5 m, over rules.impact.minShove), through whoever it hits.
          full: { damage: 22, knockback: { distance: 2.5, duration: 0.18 } },
          fullPierce: { count: 2, damageLoss: 4 },
        },
        visual: { core: "#fff0d2", glow: RUSSET, size: 0.2, shape: "bullet", length: 1.6 },
        cratePush: 8,
        color: RUSSET,
        sfx: { cast: "hunt_tension", fire: "hunt_loose", hit: "hunt_hit" },
      },
      {
        id: "borza.windlass.ex",
        vfx: { code: "borza_barbed" },
        name: "Barbed Bolt",
        description: "A {0.4 s} wind-up, no draw. Barbed bolt ({12 m}, {8 damage}) inflicts [bleed] for {3 s} at {4 damage} per second, doubled while walking.",
        details: [
          "Walking in [fear] doubles it too. A leap, a dash or a blink does not.",
          "It does not add to the [bleed] of the *Snare*: the one with more damage left stays.",
        ],
        icon: "netbolt",
        castTime: 0.4,
        castMoveMultiplier: 0.2,
        range: 12,
        // Fast and never drawn: as far as it goes at once.
        speed: 52,
        radius: 0.4,
        charge: undefined,
        sfx: { cast: "hunt_draw", fire: "hunt_barb", hit: "hunt_hit" },
        // Barbs in the wound: 12 more standing still over its 3 s, up to 24 for one who runs (8 + 12..24 in all).
        onHit: { damage: 8, status: [bleed(4)] },
        visual: { core: "#f4d8c8", glow: "#b0142c", size: 0.18, shape: "bullet", length: 1.4 },
      },
    ),
    mobility: {
      kind: "leap",
      id: "borza.bound",
      vfx: { code: "borza_bound" },
      // Immaterial frames (ADR 0047): high in the air, out of reach but for the take-off and the landing.
      immaterial: { phase: "travel", skipStart: 0.1, skipEnd: 0.1 },
      name: "Bound",
      description: "Leaps up to {8 m}, *Immaterial* midway. Where she takes off she leaves caltrops for {3 s}: enemies within {2.5 m} take {2 damage} and a {35%} [slow] every {0.5 s}.",
      details: [
        "The landing hurts nobody.",
        "Whoever stands there when she leaps is struck at once.",
        "The caltrops hurt the orb and an enemy's R on the ground too. Whoever is in the air is not touched.",
      ],
      icon: "bound",
      cooldown: 8,
      maxRange: 8,
      duration: 0.5,
      // A way out: no blow where she lands.
      landing: { radius: 0, onHit: { damage: 0 } },
      // Whoever follows her steps into them.
      takeoffZone: { radius: 2.5, duration: 3, tickInterval: 0.5, onTick: { damage: 2, status: [{ id: "slow", duration: 0.6, amount: 0.35 }] }, color: "#8a7a5a" },
      color: FOX,
      sfx: { fire: "hunt_bound" },
    },
    q: {
      kind: "buff",
      id: "borza.giveChase",
      vfx: { code: "borza_chase" },
      name: "Give Chase",
      description: "Throws off what slows or roots her. She and the *Hound* get a {40%} [haste] for {1.5 s}, or {2.5 s} with an enemy in [prey] within {10 m}.",
      details: [
        "It takes off [slow], [root] and [ground], from the *Hound* too. The distance to it does not matter.",
        "The enemy in [prey] has to be in sight of her or an ally.",
        "Under a [stun], [silence] or [fear] she cannot press it.",
      ],
      icon: "chase",
      cooldown: 10,
      // At once (no wind-up): an answer to a snare, and the start of a run.
      radius: 0,
      frees: true,
      companion: true,
      status: [{ id: "haste", duration: 1.5, amount: 0.4 }],
      // A quarry marked near: the chase is on, and runs longer.
      longerNear: { on: "prey", range: 10, duration: 2.5 },
      color: FOX,
      sfx: { fire: "hunt_chase" },
    },
    e: {
      kind: "trap",
      id: "borza.snare",
      vfx: { code: "borza_snare" },
      name: "Snare",
      description: "Sets a trap ({8 m}, radius {1.2 m}) in {0.3 s}. Arms and hides after {0.6 s}. First enemy: {6 damage}, [root] {1 s}, [bleed] {3 s} ({3 damage} a second). Two at most.",
      details: [
        "It lies for {20 s}. A third trap removes the oldest.",
        "Once it is armed, the enemy sees it only from {2.5 m}.",
        "A push or a [fear] can drive an enemy onto it. A leap passes over it.",
        "The orb and an enemy's R on the ground spring it too.",
        "[bleed] hurts twice as often while the enemy walks, so most of it comes after the [root].",
      ],
      icon: "snare",
      cooldown: 8,
      castTime: 0.3,
      castMoveMultiplier: 0.5,
      maxRange: 8,
      radius: 1.2,
      armTime: 0.6,
      duration: 20,
      revealRange: 2.5,
      maxActive: 2,
      // Earned control (the E button's rule 4): it holds whoever walks onto it, and the wound bleeds the faster once
      // the root lets go and it runs (6 + 3 rooted + up to 12 after: 21 at most).
      onHit: { damage: 6, status: [{ id: "root", duration: 1 }, bleed(3)] },
      color: "#b8a27a",
      sfx: { fire: "hunt_set", hit: "hunt_snap" },
    },
    companion: {
      kind: "companionCommand",
      id: "borza.hound",
      name: "Hound",
      description: "Runs up to {12 m} and pounces: {4 damage} plus {1 damage} a metre run (max {14 damage}), [fear] {0.8 s}. Then bites, {4 damage} a second. R again in {5 s}: to a new point.",
      details: [
        "It pounces on the first enemy champion it touches. If it gets there without one, it goes for the nearest in {5 m} and only bites.",
        "R again is free and works once: the run counts from the start, and the pounce gives [fear] again.",
        "It hunts its target for {4 s}. It leaves sooner if the target dies or if it gets {14 m} away from her.",
        "The [fear] drives the enemy away from her, not from the *Hound*.",
        "It has {35 health} and can be destroyed. It runs around walls.",
      ],
      icon: "paw",
      cooldown: 12,
      energyCost: 25,
      color: RUSSET,
      sfx: { fire: "hunt_whistle" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "borza.runToGround",
      vfx: { code: "borza_pack" },
      name: "Run to Ground",
      description: "Mark a point ({9 m}) in {0.4 s}. After {0.6 s}, foes within {4 m} get [fear] for {1.5 s}, [prey] and [maul] for {3 s}. Hounds chase and bite for {4 damage} every {0.5 s} up close.",
      details: [
        "Each enemy gets a hound of its own. These hounds cannot be hit and do not need the *Hound*.",
        "A bite lands only up close. Outrunning the hound, a blink, a leap or a wall between them saves from it.",
        "The circle deals no damage. [prey] adds {15%} to the bites and to every other hit.",
        "The [fear] drives the enemies away from her.",
      ],
      icon: "pack",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.4,
      castMoveMultiplier: 0,
      maxRange: 9,
      radius: 4,
      delay: 0.6,
      // Each quarry gets its own pursuer. A bite lands only if the hound is still in reach.
      onHit: { damage: 0, status: [{ id: "fear", duration: 1.5 }, PREY, { id: "maul", duration: 3, amount: 8 }] },
      color: RUSSET,
      sfx: { cast: "ult_cast", fire: "hunt_horn", hit: "wolf_pack" },
    },
  },
};
