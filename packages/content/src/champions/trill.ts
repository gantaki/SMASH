import { tuningFork } from "../companions.ts";
import type { BuffAbility, Champion } from "../types.ts";
import { withEx } from "./ex.ts";

const VIOLET = "#9b5cff";
const LILAC = "#d9c4ff";
const ROSIN = "#f3e2a8";

/**
 * A cricket with a fiddle, a tempo support. His ally's best moment happens twice, and their worst three seconds never
 * happened. The kit is played on cooldowns: he speeds his side's (`tempo`: his Fork's hum, Presto), slows the
 * enemy's (`lento`, inside his Fermata), hurries an ally's along with every Note that passes through them, and gives
 * one button back with an Encore. His damage is low, his one shove is the Fork's pulse (small, and only when a Note
 * rings it), and he has no hard control at all: he is beaten by killing the Fork, by diving him while Flutter and
 * Allegro are down, and by a stun on Da Capo's wind-up.
 */
export const trill: Champion = {
  id: "trill",
  name: "Trill",
  role: "Cricket fiddler · tempo support",
  blurb: "Speeds his side's cooldowns and slows the enemy's. Encore gives an ally's last button back; Da Capo undoes their last three seconds. 175 health.",
  playable: true,
  stats: { hp: 175, radius: 0.7 },
  color: VIOLET,
  particles: [LILAC, "#3d1f7a"],
  companion: tuningFork,
  // What he would have to get back for the whole bar: about a health block for his side.
  bot: { style: "ranged", keepRange: { min: 6, max: 9 }, rewindWorth: 45 },
  abilities: {
    primary: {
      kind: "projectile",
      id: "trill.note",
      name: "Note",
      description: "A note: {9 damage} and a fading {20%} [slow]. Through your ally, their running cooldowns jump {0.5 s} on. Through the *Fork*, it rings it.",
      icon: "note",
      // A shot every 0.55 s: 16.4 damage a second, a little over Hush's dust (8 was 14.5).
      cooldown: 0.25,
      castTime: 0.3,
      castMoveMultiplier: 0.5,
      speed: 30,
      range: 11,
      radius: 0.3,
      onHit: { damage: 9, status: [{ id: "slow", amount: 0.2, duration: 0.5, fading: true }] },
      // An ally in the line of fire plays a little faster: every note takes half a second off what they are waiting for.
      allyCooldown: 0.5,
      throughCompanion: { kind: "ring" },
      visual: { core: ROSIN, glow: VIOLET, size: 0.14 },
      cratePush: 1,
      color: VIOLET,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
    },
    secondary: {
      kind: "encore",
      id: "trill.encore",
      name: "Encore",
      description: "A shot ({long range}). Caught by an ally: their last button is ready again; by the *Fork*, yours (none: cooldown {3 s}). An enemy: {12 damage}, a fading {30%} [slow], cooldown {5 s}.",
      icon: "encore",
      cooldown: 11,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      speed: 32,
      range: 12,
      // Wide: it is thrown to a friend, who wants to catch it.
      radius: 0.4,
      emptyCooldown: 3,
      // In a duel there is nobody to give to: it is his blow (Battlerite's Ulric, whose heal turns into one; December 2026).
      onEnemy: { onHit: { damage: 12, status: [{ id: "slow", amount: 0.3, duration: 1, fading: true }] }, cooldown: 5 },
      visual: { core: "#ffffff", glow: ROSIN, size: 0.2 },
      color: ROSIN,
      sfx: { cast: "windup_fire", fire: "blink", hit: "counter_stance" },
    },
    mobility: {
      kind: "leap",
      id: "trill.flutter",
      name: "Flutter",
      description: "Leaps {a short way}. Landing {close} to an ally, both get [haste] {25%} for {1.5 s}.",
      icon: "flutter",
      cooldown: 7.5,
      maxRange: 7,
      duration: 0.5,
      // No blow where he lands: the circle is only how near an ally has to be.
      landing: { radius: 2, onHit: { damage: 0 }, allies: [{ id: "haste", amount: 0.25, duration: 1.5 }] },
      color: VIOLET,
      sfx: { fire: "blink" },
    },
    q: withEx<BuffAbility>(
      {
        kind: "buff",
        id: "trill.allegro",
        name: "Allegro",
        description: "He and allies in {a wide circle} around him throw off control and debuffs and get [haste] {30%} and a [shield] of {20} for {2 s}.",
        icon: "allegro",
        cooldown: 9.5,
        radius: 5,
        // The shield: a support's team defence, as Battlerite's (December 2026).
        status: [{ id: "haste", amount: 0.3, duration: 2 }, { id: "shield", amount: 20, duration: 2 }],
        cleanse: true,
        color: LILAC,
        sfx: { fire: "counter_stance" },
      },
      {
        id: "trill.allegro.ex",
        name: "Presto",
        description: "He and allies in {a wide circle} around him throw off control and debuffs and get [haste] {30%} and a [shield] of {20} for {2 s}, and [tempo] {30%} for {3 s}: their cooldowns run faster.",
        status: [
          { id: "haste", amount: 0.3, duration: 2 },
          { id: "shield", amount: 20, duration: 2 },
          { id: "tempo", amount: 0.3, duration: 3 },
        ],
      },
    ),
    e: {
      kind: "slowDome",
      id: "trill.fermata",
      name: "Fermata",
      description: "A dome {around} a point at {mid range}, for {3.5 s}: enemy shots inside fly at {35%} of their speed, and enemies inside are under [lento] {50%}: slower cooldowns.",
      icon: "fermata",
      cooldown: 10,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      maxRange: 8,
      radius: 3.5,
      duration: 3.5,
      // Control of shots (the control budget's rule 6): a bolt that takes three times as long to arrive is walked round.
      shotSpeed: 0.35,
      tickInterval: 0.5,
      // Put on again every half second, for a little longer than that: step out of the dome and it is soon over.
      status: [{ id: "lento", amount: 0.5, duration: 0.75 }],
      color: "#5c7a99",
      sfx: { cast: "windup_fire", fire: "counter_stance" },
    },
    companion: {
      kind: "companionCommand",
      id: "trill.fork",
      name: "Fork",
      description: "Companion. Stands {6 s}: allies in {a wide circle} get [tempo] {30%}. A *Note* rings it: {6 damage} and *Knockback* {around} it, once per {1.5 s}.",
      icon: "tuningFork",
      cooldown: 13,
      energyCost: 25,
      color: LILAC,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "rewind",
      id: "trill.daCapo",
      name: "Da Capo",
      description: "Ultimate. After {0.4 s}, he and allies in {a wide circle} go back to where they stood and the health they had {3 s} ago; control and debuffs fall off.",
      icon: "daCapo",
      cooldown: 0,
      energyCost: 100,
      // Long enough to be stopped: a stun or a shove on the wind-up, and the bar is still his.
      castTime: 0.4,
      castMoveMultiplier: 0.4,
      radius: 7,
      seconds: 3,
      sampleInterval: 0.1,
      color: ROSIN,
      sfx: { cast: "ult_cast", fire: "counter_stance" },
    },
  },
};
