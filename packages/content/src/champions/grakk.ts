import { hound } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const GOLD = "#ffc93c";

/** What a Cleave that lands takes off the Axe Throw's cooldown. */
const AXE_SOONER = { slot: "secondary", seconds: 0.5 } as const;

export const grakk: Champion = {
  id: "grakk",
  name: "Grakk",
  role: "Warrior · melee",
  blurb: "Sends his hound after a runner and leaps to whoever it scents, cuts them down with a thrown axe, stops the answer with a raised shield. High health.",
  playable: true,
  stats: { hp: 205, radius: 0.7 },
  color: GOLD,
  particles: ["#ffe073", "#d9730d"],
  companion: hound,
  bot: { style: "melee", keepRange: { min: 0, max: 2.2 } },
  abilities: {
    primary: {
      kind: "cone",
      id: "grakk.cleave",
      name: "Cleave",
      description: "After a {0.3 s} wind-up, an axe chop straight ahead: {12 damage}, and *Axe Throw* is back {0.5 s} sooner.",
      icon: "cleave",
      // A chop every 0.7 s: wind-up 0.3 + cooldown 0.4.
      cooldown: 0.4,
      castTime: 0.3,
      castMoveMultiplier: 0.8,
      // A chop, not a sweep: a narrow wedge (was ±60°, 2.9 m).
      range: 3,
      halfAngleDeg: 25,
      // Every chop that lands brings the axe back sooner (Battlerite's Bakko): staying on a foe is how he throws again.
      onHit: { damage: 12, cutsCooldown: AXE_SOONER },
      color: GOLD,
      // Spine slash and hit; in code a crescent on the floor.
      vfx: { fire: "grakk_cleave_slash", hit: "grakk_cleave_hit", code: "grakk_cleave" },
      sfx: { cast: "windup_swing", fire: "cleave", hit: "blade_hit" },
    },
    secondary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "grakk.axeThrow",
        name: "Axe Throw",
        description: "Throws his axe ({13 m}): {22 damage} and a fading {60%} [slow] for {1.5 s}. The *Hound*, if it is on the field, goes for whoever the axe hits.",
        icon: "axethrow",
        // The heavy hit (ADR 0062), a status row of the budget: on 5 s, and every Cleave that lands takes 0.5 s off, so
        // staying on a foe throws it every 3 s or so (Battlerite's Bakko).
        cooldown: 5,
        castTime: 0.65,
        castMoveMultiplier: 0.3,
        speed: 38,
        range: 13,
        radius: 0.45,
        // The axe points the Hound, if it is out, at whoever it hits (no second pin a command).
        onHit: { damage: 22, status: [{ id: "slow", duration: 1.5, amount: 0.6, fading: true }], sendsCompanion: true },
        // Grakk's own axe, twice as large as in his hand (1.1 m drawn): seen from the tilted camera it lies flat and
        // looks shorter than it is, and it has to read at a glance as it spins.
        visual: { core: "#dfe6f0", glow: GOLD, size: 2.2, shape: "prop", prop: "grakk_axe" },
        cratePush: 7,
        color: GOLD,
        // Spine throw and hit; in code a streak of air behind the axe and, for the EX, the chain that hauls.
        vfx: { fire: "grakk_axe_throw", hit: "grakk_axe_hit", code: "grakk_axe" },
        sfx: { cast: "hook_windup", fire: "hook_throw", hit: "blade_hit" },
      },
      {
        id: "grakk.axeThrow.ex",
        name: "Hooked Axe",
        description: "As *Axe Throw*; the axe also pulls whoever it hits {3 m} toward him.",
        // "Catches up and doesn't let go": the shove came back on Shield Bash, so the EX pulls instead (ADR 0021).
        onHit: { damage: 22, status: [{ id: "slow", duration: 1.5, amount: 0.6, fading: true }], knockback: { distance: 3, duration: 0.22, toward: true }, sendsCompanion: true },
      },
    ),
    mobility: {
      kind: "leap",
      id: "grakk.leap",
      // Immaterial frames (ADR 0047): high in the air: out of reach but for the take-off and the landing.
      immaterial: { phase: "travel", skipStart: 0.1, skipEnd: 0.1 },
      name: "Leap",
      description: "Leaps up to {8 m}, *Immaterial* in the air. At an enemy the *Hound* has [revealed], up to {11 m}: he lands beside it. The landing: {12 damage} to every enemy within {2.5 m}.",
      icon: "leap",
      cooldown: 8,
      maxRange: 8,
      duration: 0.55,
      // A blow and nothing held: the slow went (Atrax's Pounce lands a slow; Grakk's is on the axe). What he gets
      // instead is the reach to the Hound's quarry.
      landing: { radius: 2.4, onHit: { damage: 12 }, cratePush: 8 },
      // "Catches up": the Hound takes the scent (its pounce, or a bite the axe or the shield sent it to), and he leaps
      // to whoever carries it (Battlerite's Raigon leaps to the enemy he knocked up, Shifu to his javelin's mark).
      quarry: { status: "revealed", reach: 11, snap: 2 },
      color: GOLD,
      // Spine landing; in code the flow of air along the arc and the cracks, dust and smoke where he lands.
      vfx: { hit: "grakk_leap_land", code: "grakk_leap" },
      sfx: { fire: "leap", hit: "ground_slam" },
    },
    q: {
      kind: "block",
      id: "grakk.shieldWall",
      name: "Shield Wall",
      description: "Raises his shield to the cursor for {1.2 s}: hits from in front stop on it whole. A blow on it, not a shot: [stun] for {0.5 s} to its dealer, and the *Hound* goes for them.",
      icon: "counter",
      cooldown: 9,
      // Up at once (a defence answers), but the arm is seen going up: the stance is the warning.
      castTime: 0.1,
      castMoveMultiplier: 0.4,
      duration: 1.2,
      // He walks behind it at a crawl, and it turns slowly: flanked, it guards nothing (Battlerite's Bulwark).
      moveMultiplier: 0.4,
      halfAngleDeg: 60,
      turnRateDeg: 180,
      // A shield-line sergeant: the one who swings into the shield is held there, the Hound sent on him. A shot only
      // stops. Short and free of damage: it can land more than once in the 1.2 s.
      punish: { damage: 0, status: [{ id: "stun", duration: 0.5 }], sendsCompanion: true },
      color: GOLD,
      // The Counter's stance and answer for now (Spine), and in code the ward of gold plates; a shield of its own is owed.
      vfx: { fire: "grakk_counter_stance", hit: "grakk_counter_hit", code: "grakk_counter" },
      sfx: { fire: "counter_stance", hit: "counter_trigger" },
    },
    e: {
      kind: "cone",
      id: "grakk.shieldBash",
      name: "Shield Bash",
      description: "After a {0.25 s} wind-up, a shield blow straight ahead: {12 damage} and *Knockback* {3 m}. An enemy the *Hound* has [revealed] is also [stun] for {0.5 s}.",
      icon: "bash",
      cooldown: 8,
      castTime: 0.25,
      castMoveMultiplier: 0.6,
      range: 3,
      halfAngleDeg: 35,
      // Its stun is earned (the E button's rule 4): only on the Hound's quarry, so the hunt is what makes it hard
      // control. The Hound's root (1 s) has ended by then if the Leap was spent first; 4 s of scent leave the time.
      onHit: { damage: 12, knockback: { distance: 3, duration: 0.25 }, status: [{ id: "stun", duration: 0.5, ifOn: "revealed" }] },
      cratePush: 12,
      color: "#fff0b0",
      // Drawn in code alone: the shield hand filling, a wall of air over the cone, cracks on the wall a slam meets.
      vfx: { code: "grakk_bash" },
      sfx: { cast: "windup_bash", fire: "shield_bash", hit: "heavy_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "grakk.hound",
      name: "Hound",
      description: "Runs to the point ({10 m}) and pounces on the nearest enemy within {5 m}: {5 damage}, [root] for {1 s}, [revealed] for {4 s}. Then bites, {5 damage} a second for {4 s}.",
      icon: "paw",
      cooldown: 11,
      energyCost: 25,
      color: GOLD,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "channel",
      id: "grakk.whirlwind",
      name: "Whirlwind",
      description: "Spins for {2.4 s} at {115%} speed: {7 damage} every {0.3 s} to every enemy within {3 m}. *Unstoppable*: no control can stop him.",
      icon: "whirl",
      cooldown: 0,
      energyCost: 100,
      duration: 2.4,
      moveMultiplier: 1.15,
      tickInterval: 0.3,
      radius: 3.2,
      unstoppable: true,
      onTick: { damage: 7 },
      color: GOLD,
      // Spine loop, tick and end; in code the low wall of wind at the edge and a ring on each tick.
      vfx: { loop: "grakk_whirlwind_loop", tick: "grakk_whirlwind_tick", end: "grakk_whirlwind_end", code: "grakk_whirl" },
      sfx: { cast: "ult_cast", fire: "whirlwind", hit: "blade_hit" },
    },
  },
};
