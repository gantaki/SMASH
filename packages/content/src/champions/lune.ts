import { moon } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const LILAC = "#b9a4ff";

/**
 * Moon priestess, built on pull and push: she decides which way things fall. Her shards make the enemy light (every
 * stack adds 0.5 m to anybody's shove, and three make her short ones strong), her wave throws them, Moonring makes them light where they stand, her Moon draws them in and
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
      description: "A volley of {3} shards ({9 m}), {4 damage} each; every hit leaves a stack of [light] (up to {5}, for {2 s}): each stack carries anybody's shove {0.5 m} further.",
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
      // Little damage on its own (12 a volley): what it is for is the light, which carries every shove further. One volley
      // that lands whole is three stacks: enough to make her 1 m Ebb strong (rules.displacement).
      onHit: { damage: 4, light: { maxStacks: 5, duration: 2 } },
      visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.12 },
      cratePush: 1,
      color: LILAC,
      sfx: { cast: "moon_draw", fire: "shard_1" },
      // Needles of light, dust left hanging; a spark orbits the target for each stack of light (render/vfx/lune).
      vfx: { code: "lune_moonshard" },
    },
    secondary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "lune.ebb",
        name: "Ebb",
        description: "A moon wave ({13 m}): {20 damage} and a {weak} *Knockback* {1 m}. Each stack of [light] on the target adds {0.5 m}; with {3} or more it is a *Wall slam*.",
        icon: "ebb",
        // The heavy hit (ADR 0062): a status row of the budget, its shove earned by the light already on the target.
        cooldown: 5,
        castTime: 0.75,
        castMoveMultiplier: 0.2,
        speed: 40,
        range: 13,
        radius: 0.5,
        // On the owner's call: a 1 m nudge on its own, which her light makes a throw. Every stack adds 0.5 m and counts
        // toward a strong shove (rules.displacement, rules.impact.minShove): two stacks are 2 m and only stop at a wall,
        // three (one full volley, or a second in her Moonring) are 2.5 m and slam, five are 3.5 m. The light stays on.
        onHit: { damage: 20, knockback: { distance: 1, duration: 0.2 } },
        visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.34, heavy: true },
        // A crate it meets is sent on hard enough to hurt whoever it reaches: the crate thrower, from 13 m.
        cratePush: 14,
        color: LILAC,
        sfx: { cast: "moon_draw", fire: "moon_ebb", hit: "moon_push" },
        // The crest of a moon wave over its curved wake. Undertow breaks in three sprays (render/vfx/lune).
        vfx: { code: "lune_ebb" },
      },
      {
        id: "lune.ebb.ex",
        name: "Undertow",
        description: "As *Ebb*, but a wider wave that leaves {3} stacks of [light] before it lands: always enough for a *Wall slam*.",
        // The owner's call (it pulled, as Grakk's Hooked Axe does: two EX that were the same change, ADR 0062): the
        // energy buys the setup her shards or her Moonring would. Three stacks first, so the 1 m nudge is 2.5 m and
        // strong (rules.displacement); more on top of light already there, up to five. Wider (0.8 m, the wave drawn
        // bigger with it) and the same damage: a surer hit and a sure throw, not a harder one.
        radius: 0.8,
        visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.5, heavy: true },
        onHit: { damage: 20, light: { maxStacks: 5, duration: 2, stacks: 3 }, knockback: { distance: 1, duration: 0.2 } },
      },
    ),
    mobility: {
      kind: "hover",
      id: "lune.flight",
      sfx: { fire: "flight" },
      vfx: { code: "lune_flight" },
      name: "Flight",
      description: "[hover] for {2 s} at {125%} speed: passes over crates and wooden barriers, and can't be knocked back or pulled. Tall walls still block. She can cast; C lands at once.",
      icon: "float",
      cooldown: 7,
      // Her escape, on the owner's request.
      duration: 2,
      moveMultiplier: 1.25,
      color: LILAC,
    },
    q: {
      kind: "groundAoe",
      id: "lune.repulse",
      name: "Repulse",
      description: "Cast for {0.1 s}. After {0.35 s}, a flash up to {7 m} away (even at her feet) deals {4 damage} within {3 m} and applies *Knockback* {2.5 m} outward.",
      icon: "surge",
      cooldown: 9,
      // The tide going out, where she puts it (Battlerite's Lucie throws her Clarity Potion): she decides which way the
      // diver falls, and an ally can be peeled too. On her own feet it is the old answer, a breath later. No shield and
      // no turned shots any more: the nova and its shield were Pyra's Flame Shield, the turned shots a third way of
      // catching shots after Chanchu's mouth and Senba's Pleat (the Space and Q pass, December 2026).
      castTime: 0.1,
      castMoveMultiplier: 0.6,
      maxRange: 7,
      radius: 3,
      // Short, as a defence must be: the circle closes in 0.35 s (a strong shove is announced, BATTLERITE_FEEL §7).
      delay: 0.35,
      // 2.5 m, strong on its own; her light adds 0.5 m a stack (5 m on five).
      onHit: { damage: 4, knockback: { distance: 2.5, duration: 0.3 } },
      cratePush: 10,
      color: "#8f73ff",
      sfx: { fire: "moon_mark", hit: "moon_push" },
      // A wall of tide rushing out from where it bursts (render/vfx/lune).
      vfx: { code: "lune_repulse" },
    },
    e: {
      kind: "groundAoe",
      id: "lune.moonring",
      name: "Moonring",
      description: "Cast for {0.3 s}. After {0.5 s}, a circle (radius {3 m}, range {8 m}) lights up for {3 s}. Every {0.5 s}, enemies take {4 damage} and gain [light] (up to {5} stacks, {2 s}).",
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
      sfx: { cast: "moon_draw", fire: "moon_mark", hit: "moon_well" },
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
      sfx: { fire: "moon_mark" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "lune.collapse",
      name: "Collapse",
      description: "Cast for {0.3 s}. Pulls enemies within {4 m} to a point up to {11 m} away for {0.9 s}, faster than walking speed. Then deals {30 damage} and *Knockback* {3 m} outward.",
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
      // 3 m (it was 4): her light adds 0.5 m a stack, and a Moonring under it is five, so 5.5 m out of a lit pool.
      onHit: { damage: 30, knockback: { distance: 3, duration: 0.25 } },
      cratePush: 10,
      color: "#8f73ff",
      sfx: { cast: "ult_cast", fire: "moon_well", hit: "moon_collapse" },
      // A spiral, a wall of tide closing in, a column of light; thrown out on the collapse (render/vfx/lune).
      vfx: { code: "lune_collapse" },
    },
  },
};
