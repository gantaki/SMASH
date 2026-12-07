import { tadpole } from "../companions.ts";
import type { OnHit } from "../types.ts";
import type { Champion, MawAbility } from "../types.ts";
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
 * A toad who swallows what comes at his friend (a shot, a crate, the friend himself) and decides where it comes out.
 * The kit is played on his mouth (Champion.mouth): it holds one thing at a time, everyone sees what, and while it is
 * full his basic attack is Spit Out and his Tongue and Open Wide cannot be used. A protector: his damage is low, his
 * one shove and his one escape are the same button, and everything he saves somebody with has to be aimed.
 * A first draft: no playtest and no bot batch yet.
 */
export const gulp: Champion = {
  id: "gulp",
  name: "Chanchu",
  role: "Toad swallower · support",
  blurb: "Swallows what comes at his friend, a shot, a crate or the friend himself, and decides where it comes out. A slow hitter with average health.",
  playable: true,
  stats: { hp: 215, radius: 0.75 },
  color: POND,
  particles: ["#9ab8ff", "#1f3a99"],
  companion: tadpole,
  bot: { style: "ranged", keepRange: { min: 4, max: 7 } },
  mouth: {
    hold: 4,
    allyHold: 1.5,
    spit: {
      kind: "spit",
      id: "gulp.spitOut",
      name: "Spit Out",
      description: "Spits what he holds. A shot flies on as his own; a crate is thrown; an ally lands {5 m} ahead with a [shield] of {15}; the *Tadpole* flies on to bubble an enemy or ride an ally.",
      icon: "spitout",
      cooldown: 0.35,
      // Longer than a spitball's: what comes out can be a slam, a stolen ultimate or a petrify.
      castTime: 0.5,
      castMoveMultiplier: 0,
      spreadDeg: 10,
      crateSpeed: 14,
      ally: { distance: 5, duration: 0.4, status: [{ id: "shield", amount: 15, duration: 2 }] },
      companion: { speed: 16, range: 9, radius: 0.4, visual: { core: "#f2fbff", glow: SPIT, size: 0.3 } },
      color: SPIT,
      sfx: { cast: "windup_bash", fire: "shield_bash" },
    },
  },
  abilities: {
    primary: {
      kind: "projectile",
      id: "gulp.spitball",
      name: "Spitball",
      description: "A spitball ({10 m}): {10 damage}. With his mouth full this button is *Spit Out*: what he holds flies out along the aim.",
      icon: "spitball",
      // A shot every 0.65 s: 15.4 damage a second (9 was 13.8, the low end of the roster).
      cooldown: 0.35,
      castTime: 0.3,
      castMoveMultiplier: 0.1,
      speed: 30,
      range: 10,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.4,
      onHit: { damage: 10 },
      visual: { core: "#f2fbff", glow: SPIT, size: 0.14 },
      cratePush: 1,
      color: SPIT,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "gulp.tongue",
      name: "Tongue",
      description: "A tongue ({9 m}). An enemy: {12 damage}, pulled {3 m} in; he heals {12 health}. An ally at its tip is swallowed for {1.5 s} and heals {15 health}; a crate or his *Tadpole*, for {4 s}.",
      icon: "tongue",
      cooldown: 6,
      castTime: 0.45,
      castMoveMultiplier: 0.35,
      speed: 36,
      range: 9,
      radius: 0.4,
      // A drag, not a throw: back along the tongue, never past him. (A tug in the sim: something solid on the way is a slam.)
      // It heals him for what it deals: Battlerite's Claw of the Wicked.
      onHit: { damage: 12, knockback: { distance: 3, duration: 0.25, toward: true }, healsCaster: 12 },
      // Either way a heal: his own off an enemy, the ally's when it saves them (then a shield as they are spat out).
      tongue: { allyRadius: 1.2, allyHeal: 15 },
      visual: { core: "#ff9aa8", glow: "#d9506a", size: 0.2 },
      color: "#ff8fa3",
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "hook_hit" },
    },
    mobility: {
      kind: "leap",
      id: "gulp.bellyFlop",
      // Immaterial frames (ADR 0047): high in the air: out of reach but for the take-off and the landing.
      immaterial: { phase: "travel", skipStart: 0.1, skipEnd: 0.1 },
      name: "Belly Flop",
      description: "Leaps up to {7 m}, mouth full or not, *Immaterial* in the air. The landing hits every enemy within {2.5 m}: {10 damage} and *Knockback* {3 m} away from where he lands.",
      icon: "bellyflop",
      cooldown: 8,
      maxRange: 7,
      duration: 0.55,
      // His one shove and his one escape: spent on a slam, he walks out of the next dive.
      landing: { radius: 2.4, onHit: { damage: 10, knockback: { distance: 3, duration: 0.2 } }, cratePush: 8 },
      color: POND,
      sfx: { fire: "leap", hit: "ground_slam" },
    },
    q: withEx<MawAbility>(
      {
        kind: "maw",
        id: "gulp.openWide",
        name: "Open Wide",
        description: "Mouth open toward the aim for {0.8 s}. The first enemy shot into it is swallowed, to spit back. A melee blow from in front is swallowed too: its dealer gets [root] for {0.8 s}.",
        icon: "openwide",
        cooldown: 9.5,
        duration: 0.8,
        moveMultiplier: 0.7,
        halfAngleDeg: 60,
        // His own number (the mock-up gives the arc only): about a body's width in front of his own.
        reach: 2,
        punish: [{ id: "root", duration: 0.8 }],
        color: POND,
        sfx: { fire: "counter_stance", hit: "counter_trigger" },
      },
      {
        id: "gulp.openWide.ex",
        name: "Wide Open",
        description: "As *Open Wide*, but for {1.2 s}, and every enemy shot into it is swallowed, not only the first: spat back together as a fan.",
        duration: 1.2,
        every: true,
      },
    ),
    e: {
      kind: "groundAoe",
      id: "gulp.bog",
      name: "Bog",
      description: "After {0.5 s} a bog opens within {3 m} of a point up to {8 m} away, for {3.5 s}. Enemies standing in it get a {30%} [slow] and [ground]: no blink, leap or dash out of it.",
      icon: "bog",
      cooldown: 10,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      maxRange: 8,
      radius: 3,
      // It opens half a second after the cast: a diver has that long to be somewhere else.
      delay: 0.5,
      onHit: BOGGED,
      leaveZone: { radius: 3, duration: 3.5, tickInterval: 0.5, onTick: BOGGED, color: MUD },
      color: MUD,
      sfx: { cast: "windup_fire", fire: "aoe_mark" },
    },
    companion: {
      kind: "companionCommand",
      id: "gulp.tadpole",
      name: "Tadpole",
      description: "Rides the ally nearest the cursor, or him, for {5 s}: its {35 health} bubble takes the hits; what is left heals them, up to {15}. Spat at a foe: [bubble] {1.8 s}, shield up to {20}.",
      icon: "tadpole",
      cooldown: 13,
      energyCost: 25,
      color: SPIT,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "gulp",
      id: "gulp.bigGulp",
      name: "Big Gulp",
      description: "Swallows champions in a cone ({4 m}) for {2 s}. Enemies take {7 damage} every {0.5 s}, then *Knockback* {5 m} and {10 damage}. Allies are safe: [regen] {10} a second.",
      icon: "biggulp",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.5,
      castMoveMultiplier: 0,
      range: 4,
      halfAngleDeg: 45,
      hold: 2,
      swell: 1.4,
      moveMultiplier: 0.85,
      tickInterval: 0.5,
      enemyTick: 7,
      allyTick: [{ id: "regen", amount: 10, duration: 0.75 }],
      release: { damage: 10, knockback: { distance: 5, duration: 0.3 } },
      allyRelease: [{ id: "shield", amount: 20, duration: 2 }],
      cough: 40,
      color: POND,
      sfx: { cast: "ult_cast", fire: "ground_slam" },
    },
  },
};
