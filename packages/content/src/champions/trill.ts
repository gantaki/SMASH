import { tuningFork } from "../companions.ts";
import type { BuffAbility, Champion } from "../types.ts";
import { withEx } from "./ex.ts";

const VIOLET = "#9b5cff";
const LILAC = "#d9c4ff";
const ROSIN = "#f3e2a8";

/**
 * A cricket with a fiddle, a tempo support. His ally's best moment happens twice, and their worst two seconds never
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
  blurb: "Speeds his side's cooldowns and slows the enemy's. Encore gives an ally's last button back; Da Capo undoes their last two seconds. 175 health.",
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
      description: "A note ({11 m}): {9 damage}. Through an ally, it takes {0.5 s} off their running cooldowns. Through the *Fork*, it rings it.",
      icon: "note",
      // A shot every 0.55 s: 16.4 damage a second, a little over Phalena's dust (8 was 14.5).
      cooldown: 0.25,
      castTime: 0.3,
      castMoveMultiplier: 0.2,
      speed: 30,
      range: 11,
      // +0.1 m on every ranged basic shot (5 December 2026): a playtest found basic shots too hard to land.
      radius: 0.4,
      onHit: { damage: 9 },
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
      description: "A shot ({12 m}). An ally it reaches gets their last-used button back; the *Fork*, his. None to give: cooldown {3 s}. An enemy: {12 damage}, a fading {30%} [slow], cooldown {5 s}.",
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
      // Immaterial frames (ADR 0046): high in the air: out of reach but for the take-off and the landing.
      immaterial: { phase: "travel", skipStart: 0.1, skipEnd: 0.1 },
      name: "Flutter",
      description: "Leaps up to {7 m}, *Immaterial* in the air. Landing within {2 m} of an ally, both get [haste] {25%} for {1.5 s}.",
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
        description: "Removes control and debuffs from him and allies within {5 m}; they get [haste] {30%} and a [shield] of {20} for {2 s}.",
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
        description: "As *Allegro*, plus [tempo] {30%} for {3 s}: their cooldowns run faster.",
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
      description: "A dome at a point up to {8 m} away, for {3.5 s}: within {3.5 m}, enemy shots fly at {35%} of their speed and enemies get [lento] {50%}: slower cooldowns.",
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
      description: "Throws the *Fork* up to {9 m}; it stands {6 s}: allies within {4 m} get [tempo] {30%}. A *Note* through it rings it: {6 damage} and *Knockback* {2.5 m} within {3 m}, once per {1.5 s}.",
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
      description: "After a {0.4 s} wind-up, he and allies within {7 m} go back to where they stood {2 s} ago, and to their health then, if higher. Control and debuffs come off.",
      icon: "daCapo",
      cooldown: 0,
      energyCost: 100,
      // Long enough to be stopped: a stun or a shove on the wind-up, and the bar is still his.
      castTime: 0.4,
      castMoveMultiplier: 0,
      radius: 7,
      seconds: 2,
      sampleInterval: 0.1,
      color: ROSIN,
      sfx: { cast: "ult_cast", fire: "counter_stance" },
    },
  },
};
