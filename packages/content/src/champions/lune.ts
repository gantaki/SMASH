import { moon } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const LILAC = "#b9a4ff";

/**
 * Moon priestess, built on pull and push: she decides which way things fall. Her shards make the enemy light (anybody's
 * shove carries them further), her wave throws them, Moonring makes them light where they stand, her Moon draws them in and
 * curves her shots toward itself, and the Collapse pulls everything in and throws it out at once. Weak to whoever gets
 * past Repulse and stays on her: her health and her damage are low.
 */
export const lune: Champion = {
  id: "lune",
  name: "Lune",
  role: "Moon priestess · controller",
  blurb: "Decides which way things fall: makes her foe light with shards and moonlight, throws them with her wave, draws them to her Moon. The most fragile.",
  playable: true,
  stats: { hp: 170, radius: 0.7 },
  color: LILAC,
  particles: ["#e6dcff", "#5b3fb3"],
  companion: moon,
  bot: { style: "ranged", keepRange: { min: 5, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "lune.moonshard",
      name: "Moonshard",
      description: "A volley of {3} shards ({9 m}), {4 damage} each; every hit leaves a stack of [light] (up to {5}, for {2 s}): each stack carries anybody's shove {10%} further.",
      icon: "shard",
      // Cooldown runs from the first shot: wind-up 0.2 + cooldown 0.7 = a volley every 0.9 s.
      cooldown: 0.7,
      castTime: 0.2,
      castMoveMultiplier: 0.2,
      burst: { count: 3, interval: 0.12 },
      speed: 30,
      // 9 m, on the owner's call (it was 10: at less than that a playtest had found her outranged by every other
      // ranged kit; the light Moonring now leaves makes up for it).
      range: 9,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.38,
      // Little damage on its own (12 a volley): what it is for is the light, which carries every shove further.
      onHit: { damage: 4, light: { maxStacks: 5, duration: 2 } },
      visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.12 },
      cratePush: 1,
      color: LILAC,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
      // Needles of light, dust left hanging; a spark orbits the target for each stack of light (render/vfx/lune).
      vfx: { code: "lune_moonshard" },
    },
    secondary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "lune.ebb",
        name: "Ebb",
        description: "A moon wave ({13 m}): {18 damage}. On {3} or more stacks of her [light], it spends them: {2 damage} more each and *Knockback* {3 m}.",
        icon: "ebb",
        // The heavy hit (ADR 0062): a status row of the budget, the shove earned by light already on the target.
        cooldown: 5,
        castTime: 0.75,
        castMoveMultiplier: 0.2,
        speed: 40,
        range: 13,
        radius: 0.5,
        // Two steps on one button (Battlerite's Storm Mace): a heavy wave on its own; on a body she has made light (three
        // stacks: one full volley, or a second in her Moonring) it spends the light for damage and throws, the light
        // carrying the throw further as it goes (3.9 m on three stacks, 4.5 m on five).
        onHit: { damage: 18, spendsLight: { min: 3, damagePerStack: 2, knockback: { distance: 3, duration: 0.2 } } },
        visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.34, heavy: true },
        // A crate it meets is sent on hard enough to hurt whoever it reaches: the crate thrower, from 13 m.
        cratePush: 14,
        color: LILAC,
        sfx: { cast: "windup_fire", fire: "nova", hit: "hook_throw" },
        // The crest of a moon wave over a tide strip; Undertow drags it back (render/vfx/lune).
        vfx: { code: "lune_ebb" },
      },
      {
        id: "lune.ebb.ex",
        name: "Undertow",
        description: "As *Ebb*, but the wave always pulls: the target is dragged {3 m} back toward Lune along its flight, never past her. Her [light] still adds damage.",
        // Into the Moon, under the Collapse, out of cover. What the wave passed the body mostly passes too, so it rarely
        // slams: it is a tool for position, not for the wall. The energy buys the move without the light; the light it
        // spends adds damage and carries the drag further.
        onHit: { damage: 18, knockback: { distance: 3, duration: 0.2, toward: true }, spendsLight: { min: 3, damagePerStack: 2 } },
      },
    ),
    mobility: {
      kind: "hover",
      id: "lune.flight",
      name: "Flight",
      description: "[hover] for {2 s} at {125%} speed: passes over crates and wooden barriers, and can't be knocked back or pulled. Tall walls still block. No casting; C lands at once.",
      icon: "float",
      cooldown: 7,
      // Her escape, on the owner's request.
      duration: 2,
      moveMultiplier: 1.25,
      color: LILAC,
      sfx: { fire: "counter_stance" },
    },
    q: {
      kind: "nova",
      id: "lune.repulse",
      name: "Repulse",
      description: "Enemies within {4 m}: {4 damage} and *Knockback* {3.5 m}. She gets a [shield] of {20} for {2.5 s}. For {0.4 s}, enemy shots that come within {3.5 m} turn away and become hers.",
      icon: "surge",
      cooldown: 9.5,
      recovery: 0.15,
      radius: 4,
      // Instant and without a telegraph, so the shove is short (the defensive Q's rule, content.test.ts).
      onHit: { damage: 4, knockback: { distance: 3.5, duration: 0.3 } },
      // What she keeps for herself when the diver is on her (Pyra's Flame Shield has 25).
      self: [{ id: "shield", duration: 2.5, amount: 20 }],
      deflect: { radius: 3.5, duration: 0.4 },
      cratePush: 10,
      color: "#8f73ff",
      sfx: { fire: "nova" },
      // A wall of tide rushing out, a dome of moonlight that turns shots (render/vfx/lune).
      vfx: { code: "lune_repulse" },
    },
    e: {
      kind: "groundAoe",
      id: "lune.moonring",
      name: "Moonring",
      description: "After {0.5 s}, moonlight covers the floor within {3 m} of a point up to {8 m} away, for {3 s}. Enemies in it take {4 damage} and a stack of [light] every {0.5 s} (up to {5}, for {2 s}).",
      // A place that makes the enemy light (the owner's call: it slowed, now every tick leaves a stack of light, so the
      // shove that follows carries further; no wall to throw them into). Not control on its own: the one E that is a
      // setup for her shoves (content.test.ts). An area, not a shot: the circle is drawn for its delay, the pool lies
      // where it closed.
      icon: "lift",
      cooldown: 9,
      castTime: 0.3,
      castMoveMultiplier: 0.3,
      maxRange: 8,
      radius: 3,
      delay: 0.5,
      // Nothing of its own when it goes off: the pool's first tick lands on the same tick (updateZones runs after the
      // burst), so the damage and the light are all the pool's.
      onHit: { damage: 0 },
      // The same light as her shards' (one pool of stacks): a stack a tick, five in two seconds of standing in it.
      leaveZone: { radius: 3, duration: 3, tickInterval: 0.5, onTick: { damage: 4, light: { maxStacks: 5, duration: 2 } }, color: LILAC },
      color: LILAC,
      sfx: { cast: "windup_fire", fire: "aoe_mark" },
      // A small moon in her hand; a pool of moonlight on the floor for as long as it lasts (render/vfx/lune).
      vfx: { code: "lune_moonring" },
    },
    companion: {
      kind: "companionCommand",
      id: "lune.moon",
      name: "Moon",
      description: "Flies up to {11 m} away and for {4 s} pulls all within {5 m} in, enemies slowly, crates fast. Her shards in its pull circle it, up to {8}; her other shots curve to it.",
      icon: "moon",
      cooldown: 12,
      energyCost: 25,
      color: LILAC,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "lune.collapse",
      name: "Collapse",
      description: "At a point up to {11 m} away, drags enemies within {4 m} to its middle for {0.9 s}, faster than they can walk, then goes off: {30 damage} and *Knockback* {4 m} outward.",
      icon: "maelstrom",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.3,
      castMoveMultiplier: 0,
      maxRange: 11,
      // The drag outruns a walk (7 m/s against 6.6): at a walk or less, people walked out of it. It was 8, cut with
      // the damage (34) on the owner's call: it hauled too hard for what it then dealt.
      radius: 4,
      delay: 0.9,
      drag: 7,
      // In, then out: the tide pulls them together and throws them all ways at once, into whatever stands around.
      onHit: { damage: 30, knockback: { distance: 4, duration: 0.25 } },
      cratePush: 10,
      color: "#8f73ff",
      sfx: { cast: "ult_cast", fire: "aoe_mark", hit: "meteor_impact" },
      // A spiral, a wall of tide closing in, a column of light; thrown out on the collapse (render/vfx/lune).
      vfx: { code: "lune_collapse" },
    },
  },
};
