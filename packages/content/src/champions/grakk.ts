import { standard } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const GOLD = "#ffc93c";

/** What a Cleave that lands takes off the Axe Throw's cooldown: twice as much within his Standard's ring. */
const AXE_SOONER = { slot: "secondary", seconds: 0.5, byCompanion: { radius: 4, seconds: 1 } } as const;

export const grakk: Champion = {
  id: "grakk",
  name: "Grakk",
  role: "Warrior · melee",
  blurb: "Chains foes to his Standard and outlasts them: what his shield stops, it gives back.",
  playable: true,
  stats: { hp: 220, radius: 0.7 },
  color: GOLD,
  particles: ["#ffe073", "#d9730d"],
  companion: standard,
  bot: { style: "melee", keepRange: { min: 0, max: 2.2 } },
  abilities: {
    primary: {
      kind: "cone",
      id: "grakk.cleave",
      name: "Cleave",
      description: "A {0.3 s} wind-up, then a chop ahead ({3 m}, {12 damage}). A hit cuts *Axe Throw*'s cooldown by {0.5 s}, or by {1 s} within {4 m} of his *Standard*.",
      details: [
        "Only a hit on an enemy champion brings the axe back sooner, once a chop. The orb and an enemy's R do not count.",
        "It is Grakk who has to stand by the *Standard*, not the enemy.",
        "The chop is narrow, but hits everyone in it and breaks wood.",
      ],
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
      sfx: { cast: "strap", fire: "axe_cut", hit: "axe_bite" },
    },
    secondary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "grakk.axeThrow",
        name: "Axe Throw",
        description: "After {0.65 s}, throws his axe ({13 m}): {22 damage} and a fading {70%} [slow] for {2 s}.",
        details: [
          "While the [slow] lasts, *Shield Bash* puts [stun] on the target.",
          "The axe ends on the first enemy, their R, the orb or a wall. It flies past his own *Standard*.",
          "Every *Cleave* that hits a champion brings it back sooner.",
        ],
        icon: "axethrow",
        // The heavy hit (ADR 0062), a status row of the budget: on 5 s, and every Cleave that lands takes 0.5 s off, so
        // staying on a foe throws it every 3 s or so (Battlerite's Bakko).
        cooldown: 5,
        castTime: 0.65,
        castMoveMultiplier: 0.3,
        speed: 38,
        range: 13,
        radius: 0.45,
        // The wind-up costs him about 3 m on a runner: a slow of 60% over 1.5 s gave back just that, and caught nobody.
        // This one gives back about 4.6 m.
        onHit: { damage: 22, status: [{ id: "slow", duration: 2, amount: 0.7, fading: true }] },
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
        description: "As *Axe Throw*, but also pulls the target {3 m} closer.",
        details: [
          "A wall or his *Standard* in the way turns the pull into a *Wall slam*.",
          "The target stops against him at the latest: it is never pulled past.",
        ],
        // "Catches up and doesn't let go": the shove came back on Shield Bash, so the EX pulls instead (ADR 0021).
        onHit: { damage: 22, status: [{ id: "slow", duration: 2, amount: 0.7, fading: true }], knockback: { distance: 3, duration: 0.22, toward: true } },
      },
    ),
    mobility: {
      kind: "leap",
      id: "grakk.leap",
      name: "Leap",
      description: "Leaps up to {8 m}, *Airborne*. Can leap {11 m} to land beside his *Standard*. Deals {12 damage} within {2.4 m} on landing.",
      details: [
        "To leap to the *Standard*, put the cursor within {2 m} of it. He lands on its near side.",
        "Nothing hits him from the take-off to the landing. Walls and enemies do not stop him.",
        "A raised shield or a counter does not stop the landing blow. It neither slows nor shoves.",
      ],
      icon: "leap",
      cooldown: 8,
      maxRange: 8,
      duration: 0.55,
      // A blow and nothing held: the slow went (Atrax's Pounce lands a slow; Grakk's is on the axe). What he gets
      // instead is the reach to his Standard.
      landing: { radius: 2.4, onHit: { damage: 12 }, cratePush: 8 },
      // Back to the colours: aimed at his Standard, he reaches it from further and lands beside it (Battlerite's Shifu
      // leaps to his javelin).
      toCompanion: { reach: 11, snap: 2 },
      color: GOLD,
      // Spine landing; in code the flow of air along the arc and the cracks, dust and smoke where he lands.
      vfx: { hit: "grakk_leap_land", code: "grakk_leap" },
      sfx: { hit: "ground_slam" },
    },
    q: {
      kind: "block",
      id: "grakk.shieldWall",
      name: "Shield Wall",
      description: "Raises his shield to the cursor for {1.2 s}: hits from in front are stopped whole. When it ends, he gets a [shield] of {50%} of the damage stopped, up to {30}, for {2.5 s}.",
      details: [
        "It stops any number of hits until its time is up. Hits that get past it add nothing to the [shield].",
        "Strikes on the ground, landings, pools and burns pass it. His sides and back are open.",
        "It turns after the cursor slowly, and he walks at {70%} speed.",
        "While it is up he can't attack or use other buttons, R included.",
        "A [stun], [silence] or [fear] past it lowers it early; he keeps what it has earned. A shove moves him, but it stays up.",
      ],
      icon: "counter",
      cooldown: 9,
      // Up at once (a defence answers), but the arm is seen going up: the stance is the warning.
      castTime: 0.1,
      castMoveMultiplier: 0.7,
      duration: 1.2,
      // He advances behind it, a little slower than a run, and it turns slowly: flanked, it guards nothing.
      moveMultiplier: 0.7,
      halfAngleDeg: 60,
      turnRateDeg: 180,
      // What it stops comes back as a shield once it is down (the owner's call, in place of a stun): the harder he is
      // hit while it is up, the tougher he comes out. The cap takes 60 damage stopped: two or three heavy hits.
      stores: { share: 0.5, max: 30, duration: 2.5 },
      color: GOLD,
      // The Counter's stance and answer for now (Spine), and in code the ward of gold plates; a shield of its own is owed.
      vfx: { fire: "grakk_counter_stance", hit: "grakk_counter_hit", code: "grakk_counter" },
      sfx: { fire: "brace", hit: "shield_stop" },
    },
    e: {
      kind: "cone",
      id: "grakk.shieldBash",
      name: "Shield Bash",
      description: "A {0.25 s} wind-up, then a bash ahead for {12 damage} and *Knockback* {3 m}. Targets with [slow] also get [stun] for {0.5 s}.",
      details: [
        "Any [slow] will do: the axe's, an ally's, or that of a bump into wood.",
        "The *Standard* counts as a wall: an enemy thrown into it takes a *Wall slam*.",
        "The [stun] does not add to that of a *Wall slam*: the longer one counts.",
        "It hits everyone in front of him and throws the orb and crates too.",
      ],
      icon: "bash",
      cooldown: 8,
      castTime: 0.25,
      castMoveMultiplier: 0.6,
      range: 3,
      halfAngleDeg: 35,
      // Its stun is earned (the E button's rule 4): only on whoever his axe slowed, so the throw is what makes it hard
      // control. 1.5 s of slow leave the time to close in.
      onHit: { damage: 12, knockback: { distance: 3, duration: 0.25 }, status: [{ id: "stun", duration: 0.5, ifOn: "slow" }] },
      cratePush: 12,
      color: "#fff0b0",
      // Drawn in code alone: the shield hand filling, a wall of air over the cone, cracks on the wall a slam meets.
      vfx: { code: "grakk_bash" },
      sfx: { cast: "strap", fire: "shield_drive", hit: "shield_stop" },
    },
    companion: {
      kind: "companionCommand",
      id: "grakk.standard",
      name: "Standard",
      description: "Plants a solid standard up to {9 m} away for {5 s}. Enemies within {2.5 m} are [tied] to it for {2.5 s}: past {4 m}, [root] {0.6 s}. His side within {4 m} has a {40%} [guard].",
      details: [
        "The chain takes hold only as it lands, and ends with the *Standard*. A jump over the landing avoids it.",
        "It bars everyone's way, stops enemy shots and is a wall to slam into. Shots of his own side fly past it.",
        "It has {60 health}. An enemy's throw into it takes {20 health} off, his own side's takes nothing.",
        "Broken, even by his own slam, it leaves R off for {15 s}. An enemy gets {20} energy for breaking it.",
        "Outside the ring the [guard] is gone within {0.75 s}. An enemy's shove can move it, ring and chains with it.",
      ],
      icon: "standard",
      cooldown: 12,
      energyCost: 25,
      color: GOLD,
      sfx: { fire: "standard_unfurl" },
    },
    ultimate: {
      kind: "channel",
      id: "grakk.whirlwind",
      name: "Whirlwind",
      description: "Spins for {2.4 s} at {115%} speed, dealing {7 damage} every {0.3 s} within {3.2 m}. *Unstoppable*.",
      details: [
        "*Leap* or *Shield Wall* pressed during the spin ends it. The *Standard* can be planted without ending it.",
        "He can't use *Cleave*, *Axe Throw* or *Shield Bash* until it ends.",
        "Control and shoves do not take hold, but damage goes through.",
        "The first hit lands at once. It also hits the orb and breaks wood.",
      ],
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
      sfx: { cast: "ult_cast", fire: "whirlwind", tick: "axe_cut", hit: "axe_bite" },
    },
  },
};
