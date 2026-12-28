import { moon } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const FADE = 0.1;
const HIDDEN = 0.6;
const LILAC = "#b9a4ff";

/**
 * Moon priestess, built on pull and push: she decides which way things fall. Her shards make the enemy light (every
 * stack adds 0.5 m to anybody's shove), her wave throws them, Moonring makes them light where they stand, her Moon draws them in and
 * curves her shots toward itself, and the Collapse pulls everything in and throws it out at once. Weak to whoever gets
 * past Repulse and stays on her: her health and her damage are low.
 */
export const lune: Champion = {
  id: "lune",
  name: "Lune",
  role: "Moon priestess · controller",
  blurb: "Makes enemies lighter so her wave pushes them farther. Her Moon pulls them in.",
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
      description: "Fires {3} shards ({9 m}, {5 damage} each). Each hit adds a [light] stack (max {5}, lasts {2.5 s}). Each stack extends shoves by {0.5 m}.",
      details: [
        "Each shard flies to where the cursor is as it leaves.",
        "[light] lengthens anyone's shove, an ally's too. Each stack also makes the pull of the *Moon* and *Collapse* {10%} faster.",
        "A new hit renews the time of all stacks. A shove does not spend them.",
        "Only champions take [light]: the orb and an enemy's R do not.",
        "A [stun] or a strong shove cuts the volley short.",
      ],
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
      // Little damage on its own (15 a volley): what it is for is the light, which carries every shove further. One volley
      // that lands whole is three stacks: 1.5 m more reach on Ebb (rules.displacement).
      onHit: { damage: 5, light: { maxStacks: 5, duration: 2.5 } },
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
        description: "After {0.7 s}, a moon wave ({13 m}): {16 damage}, *Knockback* {2.5 m}. Each stack of [light] on the target adds {0.5 m}.",
        details: [
          "The stacks stay on the target after the shove.",
          "The wave ends on the first enemy, the orb or a wall.",
          "In the field of the *Moon* it curves toward it, and throws the way it flies when it hits.",
          "It throws crates: one that flies into an enemy hurts and slows them.",
        ],
        icon: "ebb",
        // The heavy hit (ADR 0062): a strong shove on a 5 s cooldown, extended by light.
        cooldown: 5,
        castTime: 0.7,
        castMoveMultiplier: 0.2,
        speed: 40,
        range: 13,
        radius: 0.5,
        // Strong even on an unlit target. Five stacks extend the throw to 5 m.
        onHit: { damage: 16, knockback: { distance: 2.5, duration: 0.35 } },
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
        description: "A wider, quicker *Ebb*: cast for {0.3 s}, base *Knockback* {3.5 m}. Applies {3} stacks of [light] before the shove. Each stack adds {0.5 m}.",
        details: [
          "The {3} stacks add to those already on the target, up to {5}, and stay for {2 s}.",
        ],
        // The three stacks count on this hit, so an unlit champion travels 5 m and one with two stacks travels 6 m.
        // Quicker to cast than Ebb (0.3 s, not 0.7): the same damage, a wider wave and a stronger shove, sooner.
        castTime: 0.3,
        radius: 0.7,
        visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.5, heavy: true },
        onHit: { damage: 16, light: { maxStacks: 5, duration: 2, stacks: 3 }, knockback: { distance: 3.5, duration: 0.2 } },
      },
    ),
    mobility: {
      kind: "blink",
      id: "lune.moonbeam",
      name: "Moonbeam",
      description: "Fades in {0.1 s}, then is *Immaterial* for {0.7 s} and appears up to {10 m} away. Beams in both spots ({2 m}, {0.8 s}) give enemies [light] on entry and every {0.5 s}.",
      details: [
        "Only the first {0.1 s} can be interrupted. After that she can't move, attack, send the *Moon* or cancel.",
        "She picks the landing with the cursor all the while she is gone. Walls do not stop her.",
        "The last {0.1 s} is her return: she is seen, but still *Immaterial*.",
        "The first beam lights as she vanishes, the second as she returns. They deal no damage and touch only enemy champions.",
      ],
      icon: "float",
      cooldown: 8.5,
      castTime: FADE + HIDDEN,
      castMoveMultiplier: 0,
      maxRange: 10,
      immaterial: { phase: "windup", skipStart: FADE, skipEnd: 0, after: FADE },
      spotlight: {
        hidden: HIDDEN, radius: 2, duration: 0.8, tickInterval: 0.5, independent: true,
        onTick: { damage: 0, light: { maxStacks: 5, duration: 2.5 } }, color: LILAC,
      },
      recovery: FADE,
      sfx: { cast: "moon_draw", fire: "flight" },
      vfx: { code: "lune_moonbeam" },
      color: LILAC,
    },
    q: {
      kind: "groundAoe",
      id: "lune.repulse",
      name: "Repulse",
      description: "Cast for {0.2 s}. After {0.45 s}, a flash up to {7 m} away deals {10 damage} within {3.5 m} and applies *Knockback* {3 m} outward.",
      details: [
        "It throws from the centre of the circle: placed behind an enemy, it throws them toward her.",
        "It can go under her own feet: she and her allies are not thrown.",
        "A raised shield or a counter does not stop it.",
        "It throws the orb and crates too.",
      ],
      icon: "surge",
      cooldown: 9,
      // The tide going out, where she puts it (Battlerite's Lucie throws her Clarity Potion): she decides which way the
      // diver falls, and an ally can be peeled too. On her own feet it is the old answer, a breath later. No shield and
      // no turned shots any more: the nova and its shield were Pyra's Flame Shield, the turned shots a third way of
      // catching shots after Chanchu's mouth and Senba's Pleat (the Space and Q pass, December 2026).
      castTime: 0.2,
      castMoveMultiplier: 0.6,
      maxRange: 7,
      radius: 3.5,
      delay: 0.45,
      onHit: { damage: 10, knockback: { distance: 3, duration: 0.3 } },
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
      description: "Cast for {0.3 s}. After {0.5 s}, a circle (radius {3 m}, range {9 m}) lights up for {3 s}. Every {0.5 s}, enemies take {4 damage} and gain [light] (up to {5} stacks, {2 s}).",
      details: [
        "The first tick comes as the circle lights up.",
        "It neither slows nor holds: enemies can walk out, but the stacks stay on them for {2 s}.",
        "The stacks are the same as from *Moonshard*: they add up, {5} at most.",
        "It hurts the orb too. Whoever leaps or is *Immaterial* is not touched.",
      ],
      // A place that makes the enemy light (the owner's call: it slowed, now every tick leaves a stack of light, so the
      // shove that follows carries further; no wall to throw them into). Not control on its own: the one E that is a
      // setup for her shoves (content.test.ts). An area, not a shot: the circle is drawn for its delay, the pool lies
      // where it closed.
      icon: "lift",
      cooldown: 9,
      castTime: 0.3,
      castMoveMultiplier: 0.3,
      maxRange: 9,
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
      description: "Flies up to {10 m}; for {3.5 s} pulls in enemies and crates within {4 m}. Up to {9} *Moonshard* shards circle it. Enemy shots circle it too and still hurt. *Ebb* curves to it.",
      details: [
        "The pull is {1.5 m} a second, so an enemy can walk out of it. Each stack of [light] makes it {10%} faster.",
        "Shards circle {2 m} from it, hit whoever they meet and fly on when it ends. It does not catch shards fired outward.",
        "Enemy shots hurt Lune and her allies while circling. When it ends, they fly on the way they were heading.",
        "*Undertow* curves to it too. Allies' shots fly as usual.",
        "{35 health}. An enemy who destroys it gets {20} energy, and R is off for {15 s}.",
      ],
      icon: "moon",
      cooldown: 13,
      energyCost: 25,
      color: LILAC,
      sfx: { fire: "moon_mark" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "lune.collapse",
      name: "Collapse",
      description: "Cast for {0.3 s}. Pulls enemies within {4 m} to a point up to {11 m} away for {1.1 s}, faster than walking speed. Then deals {30 damage} and *Knockback* {4.5 m} outward.",
      details: [
        "The pull does not stop attacks or casts. A leap or a blink gets out of it.",
        "Each stack of [light] makes the pull {10%} faster and the throw {0.5 m} longer.",
        "Once cast, it goes on even if she is under [stun].",
        "A raised shield or a counter does not stop the blast.",
        "The orb is pulled in and thrown too. Crates are only thrown.",
      ],
      icon: "maelstrom",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.3,
      castMoveMultiplier: 0,
      maxRange: 11,
      // The drag outruns a walk (7 m/s against 6.6): at a walk or less, people walked out of it. It was 8, cut with
      // the damage (34) on the owner's call: it hauled too hard for what it then dealt.
      radius: 4,
      delay: 1.1,
      drag: 7,
      // In, then out: the tide pulls them together and throws them all ways at once, into whatever stands around.
      onHit: { damage: 30, knockback: { distance: 4.5, duration: 0.4 } },
      cratePush: 10,
      color: "#8f73ff",
      sfx: { cast: "ult_cast", fire: "moon_well", hit: "moon_collapse" },
      // A spiral, a wall of tide closing in, a column of light; thrown out on the collapse (render/vfx/lune).
      vfx: { code: "lune_collapse" },
    },
  },
};
