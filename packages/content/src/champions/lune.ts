import { moon } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const LILAC = "#b9a4ff";

/** Moon priestess. Marks her foe from range and cashes the marks in with what she moves: the enemy, the crates, herself. */
export const lune: Champion = {
  id: "lune",
  name: "Lune",
  role: "Moon priestess · controller",
  blurb: "Marks her foe with shards and cashes the marks in with Ebb, crates and Maelstrom. Shoves from range and swallows shots. The most fragile.",
  playable: true,
  stats: { hp: 170, moveSpeed: 6.5, radius: 0.7, weight: 0.85 },
  color: LILAC,
  particles: ["#e6dcff", "#5b3fb3"],
  companion: moon,
  bot: { style: "ranged", keepRange: { min: 5, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "lune.moonshard",
      name: "Moonshard",
      description: "A volley of {3} shards, {3 damage} each; every hit adds a [mark] stack (up to {3}, for {3 s}). Lune's next blow (*Ebb*, a crate, *Maelstrom*) spends them: {+4 damage} each.",
      icon: "shard",
      // Cooldown runs from the first shot: wind-up 0.2 + cooldown 0.34 = one volley every 0.54 s.
      cooldown: 0.34,
      castTime: 0.2,
      castMoveMultiplier: 0.65,
      burst: { count: 3, interval: 0.08 },
      speed: 26,
      range: 11,
      radius: 0.28,
      // Little on its own (9 a volley); the marks are what it is for: a full volley turns her next blow into +12.
      onHit: { damage: 3, status: [{ id: "slow", duration: 0.5, amount: 0.25, fading: true }], mark: { maxStacks: 3, duration: 3, burstDamage: 4 } },
      visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.12 },
      cratePush: 1,
      color: LILAC,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
    },
    secondary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "lune.ebb",
        name: "Ebb",
        description: "A heavy moon wave ({12 m}): {8 damage} and *Knockback* {3 m} along its flight; spends [mark] stacks. A crate in its path flies on and hits like a thrown one.",
        icon: "ebb",
        cooldown: 5.5,
        castTime: 0.35,
        castMoveMultiplier: 0.5,
        speed: 19,
        range: 12,
        radius: 0.5,
        // Her ranged answer to a melee dive and her way to cash in the marks at range (8 + 12 after a full volley).
        onHit: { damage: 8, knockback: { distance: 3, duration: 0.2 } },
        visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.34, heavy: true },
        // A crate it meets is sent on hard enough to hurt whoever it reaches: the crate thrower, from 12 m.
        cratePush: 16,
        color: LILAC,
        sfx: { cast: "windup_fire", fire: "nova", hit: "hook_throw" },
      },
      {
        id: "lune.ebb.ex",
        name: "Undertow",
        description: "The wave drags instead: {8 damage} and the target is pulled {3 m} toward Lune, back along its flight, never past her; spends [mark] stacks.",
        // The only pull in the roster: out of cover, off a wall, into the Moon, the Maelstrom or a rift. What the wave
        // passed the body mostly passes too, so it rarely slams: it is a tool for position, not for the wall.
        onHit: { damage: 8, knockback: { distance: 3, duration: 0.2, toward: true } },
      },
    ),
    mobility: {
      kind: "hover",
      id: "lune.flight",
      name: "Flight",
      description: "[hover] for {1.5 s} at {125%} speed: passes over crates and wooden barriers and can't be knocked back or pulled. Tall walls still block. No casting meanwhile.",
      icon: "float",
      cooldown: 7,
      duration: 1.5,
      moveMultiplier: 1.25,
      color: LILAC,
      sfx: { fire: "counter_stance" },
    },
    q: {
      kind: "gravityWell",
      id: "lune.gravityWell",
      name: "Gravity Well",
      description: "Opens a well ahead for {2 s} that swallows every enemy projectile flying into it. Her own shots pass through.",
      icon: "well",
      cooldown: 9.5,
      distance: 2.6,
      radius: 1.8,
      duration: 2,
      color: "#8f73ff",
      sfx: { fire: "aoe_mark" },
    },
    companion: {
      kind: "companionCommand",
      id: "lune.moon",
      name: "Moon",
      description: "Companion. Flies to the point and for {3 s} pulls everything within {5 m} toward itself: enemies slowly, crates fast.",
      icon: "moon",
      cooldown: 6,
      energyCost: 25,
      color: LILAC,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "lune.maelstrom",
      name: "Maelstrom",
      description: "Ultimate. Drags everyone within {3.5 m} to the point for {0.9 s}, then {26 damage}, [root] for {0.6 s} and [silence] for {1 s}.",
      icon: "maelstrom",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.3,
      castMoveMultiplier: 0.5,
      maxRange: 11,
      radius: 3.5,
      delay: 0.9,
      drag: 4.5,
      // The tide closes over them: held for a moment and, a little longer, with no button to answer what she cashes in
      // (a basic attack still works). Announced for more than a second, on the whole energy bar.
      onHit: { damage: 26, status: [{ id: "root", duration: 0.6 }, { id: "silence", duration: 1 }] },
      color: "#8f73ff",
      sfx: { cast: "ult_cast", fire: "aoe_mark", hit: "meteor_impact" },
    },
  },
};
