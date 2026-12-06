import { moon } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const LILAC = "#b9a4ff";

/**
 * Moon priestess, built on pull and push: she decides which way things fall. Her shards make the enemy light (anybody's
 * shove carries them further), her wave throws them, Moonring walls them in, her Moon draws them in and curves her
 * shots toward itself, and the Collapse pulls everything in and throws it out at once. Weak to whoever gets past
 * Repulse and stays on her: her health and her damage are low.
 */
export const lune: Champion = {
  id: "lune",
  name: "Lune",
  role: "Moon priestess · controller",
  blurb: "Decides which way things fall: makes her foe light, walls them in a ring of moonlight, throws them into it, draws them to her Moon. The most fragile.",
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
      description: "A volley of {4} shards ({10 m}), {4 damage} each; every hit leaves a stack of [light] (up to {5}, for {2 s}): each stack carries anybody's shove {10%} further.",
      icon: "shard",
      // Cooldown runs from the first shot: wind-up 0.3 + cooldown 0.7 = one volley a second.
      cooldown: 0.7,
      castTime: 0.3,
      castMoveMultiplier: 0.2,
      burst: { count: 4, interval: 0.12 },
      speed: 34,
      // 10 m since 6 December 2026 (it was 9): a playtest found her outranged by every other ranged kit.
      range: 10,
      // +0.1 m on every ranged basic shot (5 December 2026): a playtest found basic shots too hard to land.
      radius: 0.38,
      // Little damage on its own (16 a volley): what it is for is the light, which carries every shove further.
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
        description: "A moon wave ({12 m}): {14 damage} and *Knockback* {3 m} along its flight. A crate in its path flies on and hits like a thrown one.",
        icon: "ebb",
        cooldown: 7,
        castTime: 0.6,
        castMoveMultiplier: 0.2,
        speed: 36,
        range: 12,
        radius: 0.5,
        // 8 + up to 12 from the old marks before; the marks are gone, so the wave carries the damage itself.
        onHit: { damage: 14, knockback: { distance: 3, duration: 0.2 } },
        visual: { core: "#f1ecff", glow: "#8f73ff", size: 0.34, heavy: true },
        // A crate it meets is sent on hard enough to hurt whoever it reaches: the crate thrower, from 12 m.
        cratePush: 14,
        color: LILAC,
        sfx: { cast: "windup_fire", fire: "nova", hit: "hook_throw" },
        // The crest of a moon wave over a tide strip; Undertow drags it back (render/vfx/lune).
        vfx: { code: "lune_ebb" },
      },
      {
        id: "lune.ebb.ex",
        name: "Undertow",
        description: "As *Ebb*, but the wave pulls: {14 damage}, and the target is dragged {3 m} back toward Lune along its flight, never past her.",
        // Into the Moon, under the Collapse, out of cover. What the wave passed the body mostly passes too, so it rarely
        // slams: it is a tool for position, not for the wall.
        onHit: { damage: 14, knockback: { distance: 3, duration: 0.2, toward: true } },
      },
    ),
    mobility: {
      kind: "hover",
      id: "lune.flight",
      name: "Flight",
      description: "[hover] for {2 s} at {125%} speed: passes over crates and wooden barriers, and can't be knocked back or pulled. Tall walls still block. No casting; C lands at once.",
      icon: "float",
      cooldown: 7,
      // Back on the owner's request (2 December 2026; Drift, the glide the Moon carried, had replaced it).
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
      // What she keeps for herself when the diver is on her (Pyra's Flame Shield has 25; December 2026).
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
      description: "After {0.5 s}, enemies within {2.5 m} of a point up to {10 m} away take {8 damage} and are [ringed] in it for {1.5 s}: they cannot leave, and a *Knockback* into its edge is a *Wall slam*.",
      // Instead of Adrift (6 December 2026, the owner's call: no walking and a longer shove was the RMB again). She
      // brings her own wall: every throw of hers needed one near, and now Ebb, Repulse and the Collapse slam anywhere.
      // An area, not a shot (the owner's call, the same day): the circle is drawn for its delay, the ring closes on it.
      icon: "lift",
      cooldown: 9,
      castTime: 0.3,
      castMoveMultiplier: 0.3,
      maxRange: 10,
      radius: 2.5,
      delay: 0.5,
      onHit: { damage: 8, status: [{ id: "ringed", duration: 1.5 }], ring: { radius: 2.5, body: "hard" } },
      color: LILAC,
      sfx: { cast: "windup_fire", fire: "aoe_mark", hit: "hook_throw" },
      // A small moon in her hand; the ring a wall of moonlight on the floor where the circle closed (render/vfx/lune).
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
      description: "At a point up to {11 m} away, drags enemies within {4 m} to its middle for {0.9 s}, faster than they can walk, then goes off: {34 damage} and *Knockback* {4 m} outward.",
      icon: "maelstrom",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.3,
      castMoveMultiplier: 0,
      maxRange: 11,
      // 6 December 2026: r 3.5 → 4, drag 4.5 → 8 m/s (it was slower than a walk, 6.6, and people walked out of it), damage 24 → 34.
      radius: 4,
      delay: 0.9,
      drag: 8,
      // In, then out: the tide pulls them together and throws them all ways at once, into whatever stands around.
      onHit: { damage: 34, knockback: { distance: 4, duration: 0.25 } },
      cratePush: 10,
      color: "#8f73ff",
      sfx: { cast: "ult_cast", fire: "aoe_mark", hit: "meteor_impact" },
      // A spiral, a wall of tide closing in, a column of light; thrown out on the collapse (render/vfx/lune).
      vfx: { code: "lune_collapse" },
    },
  },
};
