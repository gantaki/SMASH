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
  blurb: "Marks her quarry with a run of bolts, sets a jaw trap where it runs and sends her hound after it; a full draw of her crossbow slams it.",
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
      description: "After a {0.35 s} wind-up, a bolt ({10 m}): {14 damage}. Every third hit in a row on one enemy, each within {3 s} of the last, *Hound* bites too: [prey] for {3 s}.",
      icon: "crossbolt",
      cooldown: 0.5,
      // A crossbow: slower to loose than a bow, and heavier; at 14 damage she stands to shoot (content.test.ts).
      castTime: 0.35,
      castMoveMultiplier: 0,
      speed: 34,
      range: 10,
      radius: 0.36,
      onHit: { damage: 14 },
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
        description: "Held to draw, up to {1.2 s}: a bolt of {15 damage} at {10 m} up to {22 damage} at {15 m}. Fully drawn it goes through enemies and *Knockback* {2.5 m}.",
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
        description: "After a {0.4 s} wind-up, a fast barbed bolt ({12 m}, not drawn): {8 damage} and [bleed] for {3 s}: {4 damage} a second, twice that while it walks.",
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
      description: "Leaps up to {8 m}, *Immaterial* in the air. Where she takes off she leaves caltrops for {3 s}: enemies within {2.5 m} take {2 damage} and a {35%} [slow] every {0.5 s}.",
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
      description: "Runs to the point ({12 m}), pounces on the nearest enemy: {6 damage}, {1 damage} more a metre run, up to {16 damage}, and [fear] {0.8 s}. R again within {5 s}: a new point.",
      icon: "paw",
      cooldown: 11,
      energyCost: 25,
      color: RUSSET,
      sfx: { fire: "hunt_whistle" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "borza.runToGround",
      vfx: { code: "borza_pack" },
      name: "Run to Ground",
      description: "After a {0.4 s} wind-up, a circle up to {9 m} away goes off in {0.6 s}. Enemies within {4 m}: [fear] {1.5 s}, [prey] and [maul] for {3 s}. A hound bites for {5 damage} every {0.5 s}.",
      icon: "pack",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.4,
      castMoveMultiplier: 0,
      maxRange: 9,
      radius: 4,
      delay: 0.6,
      // The hounds burst up from the ground: whoever is inside runs from her, marked, with a hound at its side biting
      // wherever it runs (the [maul] is drawn as the hound, render/Fx.ts).
      onHit: { damage: 0, status: [{ id: "fear", duration: 1.5 }, PREY, { id: "maul", duration: 3, amount: 10 }] },
      color: RUSSET,
      sfx: { cast: "ult_cast", fire: "hunt_horn", hit: "hunt_pack" },
    },
  },
};
