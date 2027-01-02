import { tadpole } from "../companions.ts";
import type { OnHit } from "../types.ts";
import type { Champion, LeapAbility } from "../types.ts";
import { withEx } from "./ex.ts";

// Placeholder colours: the owner has not approved a palette for him yet (docs/ART_STYLE.md §3 is nearly full).
const POND = "#4d7dff";
const SPIT = "#aeeaff";
const MUD = "#7c6a4a";

/** What the Bog does to enemies who stand in it, put on again every tick for a little longer than a tick. */
const BOGGED: OnHit = {
  damage: 0,
  status: [
    { id: "slow", amount: 0.3, duration: 0.75 },
    { id: "ground", duration: 0.75 },
  ],
};

/**
 * A toad who swallows what comes at his friend (a shot, a crate, the friend himself), the orb too, and decides where it
 * comes out.
 * The kit is played on his mouth (Champion.mouth): it holds one thing at a time, everyone sees what, and while it is
 * full his basic attack is Spit Out and his Tongue and Open Wide cannot be used. A protector: his damage is low, his
 * one shove and his one escape are the same button, and everything he saves somebody with has to be aimed.
 * A first draft: no playtest and no bot batch yet.
 */
export const gulp: Champion = {
  id: "gulp",
  name: "Chanchu",
  role: "Toad swallower · support",
  blurb: "Swallows shots, crates or allies, then spits them out where he aims.",
  playable: true,
  stats: { hp: 210, radius: 0.75 },
  color: POND,
  particles: ["#9ab8ff", "#1f3a99"],
  companion: tadpole,
  bot: { style: "ranged", keepRange: { min: 4, max: 7 } },
  mouth: {
    // Two seconds (the owner's call; it was 4, and the orb was out of everyone's reach for too long).
    hold: 2,
    allyHold: 1.5,
    spit: {
      kind: "spit",
      id: "gulp.spitOut",
      name: "Spit Out",
      description: "Spits what he holds. A crate or the orb is thrown; an ally lands {5 m} ahead with a [shield] of {15}; the *Tadpole* flies on to bubble an enemy or ride an ally.",
      details: [
        "The *Tadpole* flies {9 m}: the enemy it hits gets [bubble] for {1.8 s}, with a shield of the health it has left, {20} at most.",
        "It rides the first ally it passes for the time it had left. On a wall, the orb or a miss it is gone.",
        "The ally flies over walls, lands without a blow and keeps the [shield] for {2 s}.",
        "A crate, a powder barrel or the orb hurts the enemy it runs into; the orb also gives *Knockback* {3 m}.",
        "Held too long, an ally, a crate or the orb drops out in front of him, and the *Tadpole* sits on him.",
      ],
      icon: "spitout",
      cooldown: 0.35,
      // Longer than a spitball's: what comes out can be a slam, a stolen ultimate or a petrify.
      castTime: 0.5,
      castMoveMultiplier: 0,
      spreadDeg: 10,
      crateSpeed: 14,
      // It slides on for about 10 m (rules.orbPush.friction), as far as a spitball flies.
      orbSpeed: 12,
      ally: { distance: 5, duration: 0.4, status: [{ id: "shield", amount: 15, duration: 2 }] },
      companion: { speed: 16, range: 9, radius: 0.4, visual: { core: "#f2fbff", glow: SPIT, size: 0.3 } },
      color: SPIT,
      sfx: { cast: "gulp_breath" },
      vfx: { code: "gulp_spitout" },
    },
  },
  abilities: {
    primary: {
      kind: "projectile",
      id: "gulp.spitball",
      name: "Spitball",
      description: "Spits up to {10 m} for {10 damage} and a fading {40%} [slow] for {0.3 s}. With a full mouth, uses *Spit Out* where aimed.",
      details: [
        "The glob is much wider than other basic shots: easier to land, but it catches on the corners of walls.",
        "If his mouth fills during the wind-up, the shot is cancelled: press again for *Spit Out*.",
        "With *Big Gulp* in his mouth the button does nothing.",
      ],
      icon: "spitball",
      // A shot every 0.75 s: 13.3 damage a second, the low end of the roster (the owner's call; it was 15.4).
      cooldown: 0.45,
      castTime: 0.3,
      castMoveMultiplier: 0.1,
      // Slower than the roster's basic shots (30–36), the price of its size: a glob to be seen coming.
      speed: 26,
      range: 10,
      // Half again the breadth of a basic shot (0.3–0.44 m), the owner's call (0.8 was too easy): easy to land in the
      // open, and the first to catch on a corner (a shot is stopped by what is solid within its radius).
      radius: 0.65,
      // Spit sticks: a moment's drag on the step, gone as it fades.
      onHit: { damage: 10, status: [{ id: "slow", amount: 0.4, duration: 0.3, fading: true }] },
      visual: { core: "#f2fbff", glow: SPIT, size: 0.28 },
      cratePush: 1,
      color: SPIT,
      sfx: { fire: "pond_pop", hit: "pond_hit" },
      vfx: { code: "gulp_spit" },
    },
    secondary: {
      kind: "projectile",
      id: "gulp.tongue",
      name: "Tongue",
      description: "A tongue ({12 m}). An enemy: {16 damage}, pulled {4 m} in; he heals {12 health}. An ally at its tip is swallowed for {1.5 s} and heals {15 health}; a crate, orb or *Tadpole*, for {2 s}.",
      details: [
        "It goes no further than the cursor. An ally is taken only within {1.2 m} of its tip, not on the way.",
        "Nothing reaches the ally inside. Their own mobility button lets them out early.",
        "It takes the *Tadpole* off an ally, and off him when aimed at his own feet.",
        "The pull stops against him. Something hard on the way is a *Wall slam*.",
        "He heals off the orb too, then swallows it; not off an enemy's R. With a full mouth the button is locked.",
      ],
      icon: "tongue",
      // A pull on ADR 0062's budget: 16 damage, a 0.6 s wind-up, 12 m; 6 s, the short end, as it saves an ally too.
      cooldown: 6,
      castTime: 0.6,
      castMoveMultiplier: 0.3,
      speed: 40,
      range: 12,
      radius: 0.4,
      // A drag, not a throw: back along the tongue, never past him. (A tug in the sim: something solid on the way is a slam.)
      // It heals him for most of what it deals (Battlerite's Claw of the Wicked; the owner's call, 12 of the 16).
      onHit: { damage: 16, knockback: { distance: 4, duration: 0.3, toward: true }, healsCaster: 12 },
      // Either way a heal: his own off an enemy, the ally's when it saves them (then a shield as they are spat out).
      tongue: { allyRadius: 1.2, allyHeal: 15 },
      visual: { core: "#ff9aa8", glow: "#d9506a", size: 0.2 },
      color: "#ff8fa3",
      sfx: { cast: "gulp_breath", fire: "pond_lash", hit: "pond_hit" },
      vfx: { code: "gulp_tongue" },
    },
    mobility: withEx<LeapAbility>(
      {
        kind: "leap",
        id: "gulp.bellyFlop",
        name: "Belly Flop",
        description: "Leaps up to {7 m}, mouth full or not, *Airborne*. The landing hits every enemy within {2.4 m}: {10 damage} and *Knockback* {3 m} away from where he lands.",
        details: [
          "Whatever is in his mouth flies with him: an ally, a crate, everyone inside *Big Gulp*.",
          "The landing strikes from below: no counter or raised shield stops it.",
          "It shoves the orb and sends crates flying as well.",
        ],
        icon: "bellyflop",
        cooldown: 8,
        maxRange: 7,
        duration: 0.55,
        // His one shove and his one escape: spent on a slam, he walks out of the next dive.
        landing: { radius: 2.4, onHit: { damage: 10, knockback: { distance: 3, duration: 0.2 } }, cratePush: 8 },
        color: POND,
        sfx: { fire: "pond_spring", hit: "pond_flop" },
        vfx: { code: "gulp_flop" },
      },
      {
        id: "gulp.bellyFlop.ex",
        name: "Hitchhiker",
        // The way in for two: a friend taken along into the fight, and both land guarded.
        description: "As *Belly Flop*, but up to {8 m}, and allies within {2 m} ride along in his mouth and land beside him; he and they get a [shield] of {20} for {2 s}.",
        details: [
          "With a full mouth he takes nobody along, but still gets the [shield].",
          "Nothing reaches the allies in his mouth on the way.",
        ],
        maxRange: 8,
        hitch: { radius: 2, status: [{ id: "shield", amount: 20, duration: 2 }] },
      },
    ),
    q: {
      kind: "maw",
      id: "gulp.openWide",
      name: "Open Wide",
      description: "Mouth open for {1 s}: every enemy shot into it is swallowed, and all are spat back along the aim as it shuts. A melee blow from in front: its dealer gets [root] for {0.8 s}.",
      details: [
        "The shots fly out as his own, with their full range again. Several leave as a fan.",
        "[stun], [silence] or [fear] shuts the mouth early, and the shots are lost.",
        "The mouth covers his front {2 m} out and turns with the cursor. Meanwhile he can only walk and send the *Tadpole*.",
        "The melee blow does nothing to him. Ground strikes and anything from behind still land.",
        "It does not open with something already in his mouth.",
      ],
      icon: "openwide",
      cooldown: 9.5,
      duration: 1,
      moveMultiplier: 0.7,
      halfAngleDeg: 60,
      // His own number (the mock-up gives the arc only): about a body's width in front of his own.
      reach: 2,
      punish: [{ id: "root", duration: 0.8 }],
      color: POND,
      sfx: { fire: "gulp_open", hit: "gulp_chomp" },
      vfx: { code: "gulp_maw" },
    },
    e: {
      kind: "groundAoe",
      id: "gulp.bog",
      name: "Bog",
      description: "Cast for {0.3 s}. After {0.5 s}, a bog (radius {3 m}, range {8 m}) lasts {3.5 s}. Enemies get a {30%} [slow] and [ground]. Stay for {1 s} and get [root] for {0.8 s}.",
      details: [
        "Stepping out starts the count over. One bog gives each enemy [root] only once.",
        "[slow] and [ground] last up to {0.75 s} more after the enemy leaves.",
        "With *Big Gulp* in his mouth he can lay it ahead and spit the enemies into it.",
        "The bog deals no damage.",
      ],
      icon: "bog",
      cooldown: 10,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      maxRange: 8,
      radius: 3,
      // It opens half a second after the cast: a diver has that long to be somewhere else.
      delay: 0.5,
      onHit: BOGGED,
      // It sucks in (the E button's rule 4, control earned): a slow that grows into a root for whoever stays a second
      // on end, once a bog. Walked straight out from its middle at the slowed pace, it takes about 0.65 s: the root is
      // for whoever stood and fought in it, and holds them for the Big Gulp.
      leaveZone: { radius: 3, duration: 3.5, tickInterval: 0.5, onTick: BOGGED, color: MUD, sink: { after: 1, status: [{ id: "root", duration: 0.8 }] } },
      color: MUD,
      sfx: { fire: "pond_bog", hit: "pond_hit" },
      vfx: { code: "gulp_bog" },
    },
    companion: {
      kind: "companionCommand",
      id: "gulp.tadpole",
      name: "Tadpole",
      description: "Rides the ally nearest the cursor, or him, for {4 s}: its {30 health} bubble takes the hits, and {50%} of what is left heals them. Spat at a foe: [bubble] {1.8 s}, shield up to {20}.",
      details: [
        "Flies to an ally up to {10 m} away and follows them.",
        "It heals only after riding its whole time: burst or taken off early, it heals nobody.",
        "Burns and zones hurt the bubble too, and the hit that bursts it goes no further. Statuses and shoves reach the ally.",
        "*Tongue* takes it off an ally, or off him when aimed at his feet. In his mouth its time stands still.",
        "Burst, it cannot be sent again for {15 s}.",
      ],
      icon: "tadpole",
      cooldown: 13,
      energyCost: 25,
      color: SPIT,
      sfx: { fire: "pond_tadpole" },
    },
    ultimate: {
      kind: "gulp",
      id: "gulp.bigGulp",
      name: "Big Gulp",
      description: "Swallows all in a cone ({4.5 m}), the orb too, for {2 s}; spits it ahead at random. Enemies: {7 damage} every {0.5 s}, then *Knockback* {5 m}, {10 damage}. Allies: [regen] {10} a second.",
      details: [
        "The same button again spits everything out early, toward the cursor.",
        "Until then he is [unstoppable], and *Belly Flop*, *Bog* and *Tadpole* still work. A leap carries everyone along.",
        "After taking {40 damage} he lets everyone out on the spot, with no *Knockback* and no [shield].",
        "Allies land in the cone ahead with a [shield] of {20} for {2 s}.",
        "Enemies in a leap or [unstoppable] are not taken. If the cone is empty, the energy is spent for nothing.",
      ],
      icon: "biggulp",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.5,
      castMoveMultiplier: 0,
      range: 4.5,
      halfAngleDeg: 45,
      hold: 2,
      swell: 1.4,
      moveMultiplier: 0.85,
      tickInterval: 0.5,
      enemyTick: 7,
      allyTick: [{ id: "regen", amount: 10, duration: 0.75 }],
      release: { damage: 10, knockback: { distance: 5, duration: 0.3 } },
      allyRelease: [{ id: "shield", amount: 20, duration: 2 }],
      // Spat out ahead at random, each its own way inside the cone: an ally lands between half its length and its end.
      allyReach: 0.5,
      allyFlight: 0.4,
      crateSpeed: 14,
      // Full, he still leaps, lays a bog and sends the Tadpole: the mouth is busy, not the toad.
      usable: ["mobility", "e", "companion"],
      cough: 40,
      color: POND,
      sfx: { cast: "ult_cast", fire: "gulp_inhale" },
      vfx: { code: "gulp_gulp" },
    },
  },
};
