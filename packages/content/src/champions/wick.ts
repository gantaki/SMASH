import { snuffer } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const WAX = "#f3e3b3";
const FLAME = "#ffb347";
const SOOT = "#5b4a3a";
const HEX = "#9dff00";

/**
 * A candle witch, a hexer. She puts a clock on the enemy: a candle over their head that bursts and throws them when it
 * burns down, a circle round their feet they must not cross, a jinx on their next button; then she waits for the
 * mistake. Her damage is low and comes late: the candle's burst (fed by her drips, snuffed early by her jinx) and
 * whatever wall she has lined up behind its bearer. Weak to whoever is on top of her: her one defence takes her out of
 * the fight for a second and hurts nobody, her escape is short, and a cleanse puts her candle out.
 */
export const wick: Champion = {
  id: "wick",
  name: "Tenebra",
  role: "Candle witch · hexer",
  blurb: "Puts a clock on you: a candle that bursts and throws, a circle you must not cross, a jinx on your next button. Then she waits for the mistake.",
  playable: true,
  stats: { hp: 175, radius: 0.7 },
  color: WAX,
  particles: [WAX, SOOT],
  companion: snuffer,
  bot: { style: "ranged", keepRange: { min: 6, max: 9.5 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "wick.drip",
      name: "Drip",
      description: "A drop of hot wax ({10.5 m}): {10 damage}. On an enemy under her *Hex Candle*, adds {4 damage} to the candle's burst, up to {3} times.",
      icon: "drip",
      // A shot every 0.7 s: 14.3 damage a second; what it is for is the candle it feeds.
      cooldown: 0.4,
      castTime: 0.3,
      castMoveMultiplier: 0.1,
      speed: 30,
      range: 10.5,
      // +0.1 m on every ranged basic shot (5 December 2026): a playtest found basic shots too hard to land.
      radius: 0.4,
      onHit: { damage: 10, feedsDoom: { damage: 4, times: 3 } },
      visual: { core: "#fff6dc", glow: WAX, size: 0.14 },
      cratePush: 1,
      color: WAX,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
    },
    secondary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "wick.hexCandle",
        name: "Hex Candle",
        description: "Lights a candle over the enemy it hits ({12 m}): {6 damage} and [doom] for {3 s}. Then it bursts: {16 damage}; if she can cast then, they are thrown {3.5 m} away from her.",
        icon: "hexCandle",
        cooldown: 7.5,
        castTime: 0.6,
        castMoveMultiplier: 0.3,
        speed: 36,
        range: 12,
        radius: 0.4,
        // The clock: three seconds for both of them to walk. Where she stands when it runs out is where it throws from,
        // and if she cannot cast then (stunned, silenced, dead) it only burns.
        onHit: { damage: 6, status: [{ id: "doom", duration: 3, amount: 16, throws: { distance: 3.5, duration: 0.25 } }] },
        visual: { core: "#fff6dc", glow: FLAME, size: 0.24, heavy: true },
        cratePush: 2,
        // Shot at her Snuffer, it is stamped on everyone the circle holds.
        throughCompanion: { kind: "stamp" },
        color: FLAME,
        sfx: { cast: "windup_fire", fire: "fire_bolt", hit: "fire_hit" },
      },
      {
        id: "wick.hexCandle.ex",
        name: "Short Wick",
        description: "As *Hex Candle*, but [doom] lasts {1.5 s}.",
        onHit: { damage: 6, status: [{ id: "doom", duration: 1.5, amount: 16, throws: { distance: 3.5, duration: 0.25 } }] },
      },
    ),
    mobility: {
      kind: "melt",
      id: "wick.smoke",
      name: "Smoke",
      description: "Turns to smoke for {1.75 s}: twice as fast, [unstoppable], cannot cast; slows and roots come off. Re-forming: {14 damage}, [stun] {0.25 s} within {2.5 m}. Press again to re-form sooner.",
      icon: "smoke",
      // Battlerite's Burrow, the owner's pick (4 December 2026): a long way out, not a hop. It was a 0.35 s glide on 7 s.
      cooldown: 8,
      duration: 1.75,
      moveMultiplier: 2,
      radius: 2.5,
      onRise: { damage: 14, status: [{ id: "stun", duration: 0.25 }] },
      // A wisp, not a puddle: it can be hit on the way, but nothing shoves, pulls or holds it.
      invulnerable: false,
      frees: true,
      recastAfter: 0.25,
      self: [{ id: "unstoppable", duration: 1.75 }],
      color: "#cfc6b4",
      sfx: { fire: "blink" },
    },
    q: {
      kind: "melt",
      id: "wick.melt",
      name: "Melt",
      description: "Sinks into a puddle of wax for {0.9 s}: [invulnerable], crawls. Rising: enemies within {2.5 m} get [disarm] {1.6 s} and a fading {30%} [slow]. Rises at her *Snuffer* if it is within {10 m}.",
      icon: "melt",
      cooldown: 10,
      duration: 0.9,
      moveMultiplier: 0.6,
      radius: 2.5,
      // A touch, not a blow: it takes the next swing out of whoever stood over the puddle, and hurts nobody.
      onRise: { damage: 0, status: [{ id: "disarm", duration: 1.6 }, { id: "slow", amount: 0.3, duration: 1, fading: true }] },
      companionRise: 10,
      color: WAX,
      sfx: { fire: "counter_stance" },
    },
    e: {
      kind: "projectile",
      id: "wick.jinx",
      name: "Jinx",
      description: "A hex ({9 m}): {10 damage} and [jinx] for {0.8 s}: the next ability they start fails, its cooldown is {3 s}, and they get [silence] {1.2 s}. Bursts her *Hex Candle* on them at once.",
      icon: "jinx",
      cooldown: 9,
      castTime: 0.3,
      castMoveMultiplier: 0.2,
      speed: 34,
      range: 9,
      radius: 0.35,
      // The enemy's own mistake is what silences (the control budget's rule 4): a jinx nobody presses into does nothing.
      onHit: { damage: 10, status: [{ id: "jinx", duration: 0.8, fizzle: { cooldown: 3, silence: 1.2 } }], snuffsDoom: true },
      visual: { core: "#f4ffd0", glow: HEX, size: 0.2 },
      cratePush: 1,
      color: HEX,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "hook_hit" },
    },
    companion: {
      kind: "companionCommand",
      id: "wick.snuffer",
      name: "Snuffer",
      description: "The *Snuffer* flies up to {10 m} and draws a wax circle within {3 m}, closed in {0.6 s}, for {3 s}. First enemy across it: [stun] {0.8 s}. *Hex Candle* on it hits all inside.",
      icon: "snuffer",
      cooldown: 12,
      energyCost: 25,
      color: WAX,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "effigy",
      id: "wick.effigy",
      name: "Effigy",
      description: "An effigy of the enemy nearest the cursor ({14 m}) for {4 s}. What her side does to it, they take: {75%} of the damage, every status and shove. Enemies can break it.",
      icon: "effigy",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.5,
      castMoveMultiplier: 0,
      range: 14,
      distance: 2.5,
      duration: 4,
      hp: 50,
      radius: 0.7,
      share: 0.75,
      // Wax, but it stands like a wall: a body thrown into it is slammed (the owner's call, 4 December 2026).
      cover: { body: "hard" },
      color: WAX,
      sfx: { cast: "ult_cast", fire: "counter_trigger" },
    },
  },
};
