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
  blurb: "Closes the gap with a leap, cuts you down with a thrown axe and doesn't let go: counters a hit, sends his hound after a runner. High health.",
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
      description: "Leaps up to {8 m}, *Immaterial* in the air. The landing hits every enemy within {2.5 m}: {12 damage} and a {40%} [slow] for {1.5 s}.",
      icon: "leap",
      cooldown: 8,
      maxRange: 8,
      duration: 0.55,
      landing: { radius: 2.4, onHit: { damage: 12, status: [{ id: "slow", duration: 1.5, amount: 0.4 }] }, cratePush: 8 },
      color: GOLD,
      // Spine landing; in code the flow of air along the arc and the cracks, dust and smoke where he lands.
      vfx: { hit: "grakk_leap_land", code: "grakk_leap" },
      sfx: { fire: "leap", hit: "ground_slam" },
    },
    q: {
      kind: "counter",
      id: "grakk.counter",
      name: "Counter",
      description: "A [counter] stance for {1 s}. The next direct hit is blocked: an attacker within {8 m} takes {12 damage} and [stun] for {0.75 s}, and the *Hound* goes for it.",
      icon: "counter",
      cooldown: 9.5,
      // Every counter: a tenth of a second to raise, rooted through it and the stance (rules.counter).
      castTime: 0.1,
      castMoveMultiplier: 0,
      duration: 1,
      moveMultiplier: 0,
      punishRange: 8,
      punish: { damage: 12, status: [{ id: "stun", duration: 0.75 }] },
      // Nothing to empower: the punish and the Hound are the answer.
      empowerDuration: 0,
      sendsCompanion: true,
      color: GOLD,
      // Spine stance and answer; in code the ward of gold plates, its burst and the cut to the attacker.
      vfx: { fire: "grakk_counter_stance", hit: "grakk_counter_hit", code: "grakk_counter" },
      sfx: { fire: "counter_stance", hit: "counter_trigger" },
    },
    e: {
      kind: "cone",
      id: "grakk.shieldBash",
      name: "Shield Bash",
      description: "After a {0.25 s} wind-up, a shield blow straight ahead: {12 damage} and *Knockback* {3 m}.",
      icon: "bash",
      cooldown: 8,
      castTime: 0.25,
      castMoveMultiplier: 0.6,
      range: 3,
      halfAngleDeg: 35,
      // Back from the cut (ADR 0021) without the 0.5 s stun of its own: the Hound's pin and Counter's punish hold already.
      onHit: { damage: 12, knockback: { distance: 3, duration: 0.25 } },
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
