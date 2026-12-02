import { moon } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const LILAC = "#b9a4ff";

/**
 * Moon priestess, built on pull and push: she decides which way things fall. Her shards make the enemy light (anybody's
 * shove carries them further), her wave throws them, Adrift leaves them hanging, her Moon draws them in and curves her
 * shots toward itself, and the Collapse pulls everything in and throws it out at once. Weak to whoever gets past
 * Repulse and stays on her: she is the lightest in the roster, and her damage is low.
 */
export const lune: Champion = {
  id: "lune",
  name: "Lune",
  role: "Moon priestess · controller",
  blurb: "Decides which way things fall: makes her foe light, throws them, leaves them adrift and draws them into her Moon. The most fragile.",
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
      description: "A volley of {3} shards, {3 damage} each; every hit leaves a stack of [light] (up to {3}, for {3 s}): each takes {10%} off their weight, for anybody's shove.",
      icon: "shard",
      // Cooldown runs from the first shot: wind-up 0.2 + cooldown 0.34 = one volley every 0.54 s.
      cooldown: 0.34,
      castTime: 0.2,
      castMoveMultiplier: 0.65,
      burst: { count: 3, interval: 0.08 },
      speed: 26,
      range: 11,
      radius: 0.28,
      // Little damage on its own (9 a volley): what it is for is the light, which carries every shove further.
      onHit: { damage: 3, status: [{ id: "slow", duration: 0.5, amount: 0.25, fading: true }], light: { maxStacks: 3, duration: 3 } },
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
        description: "A heavy moon wave ({12 m}): {14 damage} and *Knockback* {3 m} along its flight. A crate in its path flies on and hits like a thrown one.",
        icon: "ebb",
        cooldown: 5.5,
        castTime: 0.35,
        castMoveMultiplier: 0.5,
        speed: 19,
        range: 12,
        radius: 0.5,
        // 8 + up to 12 from the old marks before; the marks are gone, so the wave carries the damage itself.
        onHit: { damage: 14, knockback: { distance: 3, duration: 0.2 } },
        visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.34, heavy: true },
        // A crate it meets is sent on hard enough to hurt whoever it reaches: the crate thrower, from 12 m.
        cratePush: 16,
        color: LILAC,
        sfx: { cast: "windup_fire", fire: "nova", hit: "hook_throw" },
        // The crest of a moon wave over a tide strip; Undertow drags it back (render/vfx/lune).
        vfx: { code: "lune_ebb" },
      },
      {
        id: "lune.ebb.ex",
        name: "Undertow",
        description: "The wave drags instead: {14 damage} and the target is pulled {3 m} toward Lune, back along its flight, never past her.",
        // Into the Moon, under the Collapse, out of cover. What the wave passed the body mostly passes too, so it rarely
        // slams: it is a tool for position, not for the wall.
        onHit: { damage: 14, knockback: { distance: 3, duration: 0.2, toward: true } },
      },
    ),
    mobility: {
      kind: "scurry",
      id: "lune.drift",
      name: "Drift",
      description: "Glides up to {6 m}; nothing can shove, pull or hold her on the way. Through her *Moon*'s pull she is carried {4 m} further.",
      icon: "float",
      cooldown: 7,
      recovery: 0.1,
      minRange: 2.5,
      maxRange: 6,
      duration: 0.32,
      companionCarry: 4,
      // Unstoppable for the glide (and the Moon's carry after it): no shove, pull, drag or control takes hold.
      self: [{ id: "unstoppable", duration: 0.55 }],
      color: LILAC,
      sfx: { fire: "counter_stance" },
      // A faint tide on the floor behind her, dust hanging, a bubble while unstoppable (render/vfx/lune).
      vfx: { code: "lune_drift" },
    },
    q: {
      kind: "nova",
      id: "lune.repulse",
      name: "Repulse",
      description: "Throws enemies within {3 m} back {2.5 m} ({4 damage}), and for {0.4 s} turns away every enemy shot that comes within {3.5 m}. *Wall slam*: [stun] for {0.6 s} and {+10 damage}.",
      icon: "surge",
      cooldown: 9.5,
      recovery: 0.15,
      radius: 3,
      // Instant and without a telegraph, so the shove is short (the defensive Q's rule, content.test.ts).
      onHit: { damage: 4, knockback: { distance: 2.5, duration: 0.18 } },
      deflect: { radius: 3.5, duration: 0.4 },
      cratePush: 10,
      color: "#8f73ff",
      sfx: { fire: "nova" },
      // A wall of tide rushing out, a dome of moonlight that turns shots (render/vfx/lune).
      vfx: { code: "lune_repulse" },
    },
    e: {
      kind: "projectile",
      id: "lune.adrift",
      name: "Adrift",
      description: "A shot of moonlight ({10 m}): {6 damage} and the enemy is [adrift] for {1 s}: they cannot walk, and every shove, pull or drag carries them {50%} further.",
      icon: "lift",
      cooldown: 9,
      castTime: 0.35,
      castMoveMultiplier: 0.5,
      speed: 20,
      range: 10,
      radius: 0.35,
      onHit: { damage: 6, status: [{ id: "adrift", duration: 1, amount: 0.5 }] },
      visual: { core: "#f1ecff", glow: "#7f6bff", size: 0.24 },
      cratePush: 2,
      color: LILAC,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "hook_throw" },
      // A soft ball with drifting wisps; the adrift float in a bubble over a halo (render/vfx/lune).
      vfx: { code: "lune_adrift" },
    },
    companion: {
      kind: "companionCommand",
      id: "lune.moon",
      name: "Moon",
      description: "Companion. Flies to the point and for {3 s} pulls everything within {5 m} toward itself, enemies slowly, crates fast; her shots in its pull curve toward it.",
      icon: "moon",
      cooldown: 6,
      energyCost: 25,
      color: LILAC,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "lune.collapse",
      name: "Collapse",
      description: "Ultimate. Drags everyone within {3.5 m} to the point for {0.9 s}, then collapses: {24 damage} and *Knockback* {4 m} out from its middle. *Wall slam*: [stun] for {1 s}.",
      icon: "maelstrom",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.3,
      castMoveMultiplier: 0.5,
      maxRange: 11,
      radius: 3.5,
      delay: 0.9,
      drag: 4.5,
      // In, then out: the tide pulls them together and throws them all ways at once, into whatever stands around.
      onHit: { damage: 24, knockback: { distance: 4, duration: 0.25, slamStun: 1 } },
      color: "#8f73ff",
      sfx: { cast: "ult_cast", fire: "aoe_mark", hit: "meteor_impact" },
      // A spiral, a wall of tide closing in, a column of light; thrown out on the collapse (render/vfx/lune).
      vfx: { code: "lune_collapse" },
    },
  },
};
