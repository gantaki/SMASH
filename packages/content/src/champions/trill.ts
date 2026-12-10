import { tuningFork } from "../companions.ts";
import type { Champion, LeapAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const VIOLET = "#9b5cff";
const LILAC = "#d9c4ff";
const ROSIN = "#f3e2a8";

/**
 * A cricket with a fiddle, a quick tempo support. He hurries his side along (haste on his leap and his shield, tempo
 * from his heal and his Fork's hum, a Note that takes time off a friend's cooldowns) and holds the other side back
 * (Notes and Tacet put time on the enemy's cooldowns, Ritardando stops them for three seconds). One heal, Aria, that has
 * to be landed; one shield, Allegro, that the cursor puts on whoever it is nearest, himself included. His damage is low
 * and his shoves are the Fork's pulse and his EX leap: he is beaten by killing the Fork, by diving him while Flutter
 * and Allegro are down, and by keeping him away from his friends, so Aria's chord has nobody to jump to.
 *
 * His first kit (an Encore that gave a button back, a Fermata dome that slowed shots, the Da Capo undo, a Note that
 * flew on through friends) waits on the shelf, in packages/sim/src/testKinds.ts.
 */
export const trill: Champion = {
  id: "trill",
  name: "Trill",
  role: "Cricket fiddler · tempo support",
  blurb: "Hurries his side along: haste, tempo, a shield the cursor puts on a friend, a heal he must land. Puts time on the enemy's cooldowns. 175 health.",
  playable: true,
  stats: { hp: 175, radius: 0.7 },
  color: VIOLET,
  particles: [LILAC, "#3d1f7a"],
  companion: tuningFork,
  bot: { style: "ranged", keepRange: { min: 6, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "trill.note",
      name: "Note",
      description: "A note ({11 m}): {10 damage}, and the enemy's running cooldowns are {0.25 s} longer. It stops on an ally and takes {0.25 s} off theirs. Through the *Fork*, it rings it.",
      icon: "note",
      // A shot every 0.7 s: 14.3 damage a second, about Phalena's dust (14.5).
      cooldown: 0.3,
      castTime: 0.4,
      castMoveMultiplier: 0.1,
      speed: 30,
      range: 11,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.4,
      // The tempo both ways: time on the enemy's buttons, time off a friend's (the owner's call: a quarter second each).
      onHit: { damage: 10, delaysCooldowns: 0.25 },
      allyCooldown: 0.25,
      // It hits the friend, it does not pass through: a note for a friend is a note not fired at the enemy.
      stopsOnAlly: true,
      throughCompanion: { kind: "ring" },
      visual: { core: ROSIN, glow: VIOLET, size: 0.14 },
      // An eighth note with the stave opening behind it; lento or tempo round what it strikes (render/vfx/trill/Note.ts).
      vfx: { code: "trill_note" },
      cratePush: 1,
      color: VIOLET,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
    },
    secondary: {
      kind: "projectile",
      id: "trill.aria",
      name: "Aria",
      description: "A chord ({11 m}): the first champion it meets, then one of the other side within {6 m}. Enemy: {14 damage}, [lento] {30%}; ally or he: {12 health}, [tempo] {30%}. Both {1.5 s}.",
      // A placeholder until Aria has an icon of its own.
      icon: "encore",
      // Battlerite's Blood Kunai on a support: one shot that strikes one side and heals the other. Off an enemy it
      // jumps to the most hurt friend near them, himself too; stopped on a friend, to the enemy nearest them. In a 2v2
      // the friend is mostly at the enemy, so most chords do both. 12 health every 5 s, the hit 14.
      cooldown: 5,
      castTime: 0.5,
      castMoveMultiplier: 0.3,
      speed: 38,
      range: 11,
      radius: 0.45,
      onHit: { damage: 14, status: [{ id: "lento", amount: 0.3, duration: 1.5 }] },
      allyHeal: 12,
      throughAlly: [{ id: "tempo", amount: 0.3, duration: 1.5 }],
      stopsOnAlly: true,
      jump: { radius: 6 },
      // The Note's own look, larger, until the chord has its own (a separate task).
      visual: { core: ROSIN, glow: VIOLET, size: 0.22 },
      vfx: { code: "trill_note" },
      color: ROSIN,
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
    },
    mobility: withEx<LeapAbility>(
      {
        kind: "leap",
        id: "trill.flutter",
        // Immaterial frames (ADR 0047): high in the air: out of reach but for the take-off and the landing.
        immaterial: { phase: "travel", skipStart: 0.1, skipEnd: 0.1 },
        name: "Flutter",
        description: "Leaps up to {7 m}, *Immaterial* in the air. Landing, he and allies within {3 m} get [haste] {25%} for {1.5 s}. Landing within {2 m} of the *Fork* rings it.",
        icon: "flutter",
        cooldown: 6,
        maxRange: 7,
        duration: 0.5,
        // No blow where he lands; he is an ally of his own, so the haste is his wherever he comes down.
        landing: { radius: 3, onHit: { damage: 0 }, allies: [{ id: "haste", amount: 0.25, duration: 1.5 }] },
        ringsCompanion: 2,
        // Wings of light; haste on landing; Sforzando's sound wave (render/vfx/trill/Flutter.ts; the EX keeps it).
        vfx: { code: "trill_flutter" },
        color: VIOLET,
        sfx: { fire: "blink" },
      },
      {
        id: "trill.flutter.ex",
        name: "Sforzando",
        description: "After a {0.1 s} wind-up, as *Flutter*, but enemies within {3 m} of where he takes off take {8 damage} and *Knockback* {4 m}.",
        // The shove comes as he leaves: the diver on him is thrown off and he is somewhere else. The wind-up is the
        // leap's own warning (content.test.ts), so it can be short.
        castTime: 0.1,
        castMoveMultiplier: 0.7,
        takeoff: { radius: 3, onHit: { damage: 8, knockback: { distance: 4, duration: 0.2 } }, cratePush: 7 },
        sfx: { cast: "windup_bash", fire: "shield_bash", hit: "heavy_hit" },
      },
    ),
    q: {
      kind: "buff",
      id: "trill.allegro",
      name: "Allegro",
      description: "On the ally nearest the cursor within {8 m}, or on him: removes control and debuffs, then [haste] {25%} for {1.5 s} and a [shield] of {20} for {2 s}.",
      icon: "allegro",
      cooldown: 9.5,
      radius: 0,
      // Battlerite's ally shields: no aim to land, the cursor picks the friend (himself when nobody is nearer).
      target: { range: 8 },
      status: [{ id: "haste", amount: 0.25, duration: 1.5 }, { id: "shield", amount: 20, duration: 2 }],
      cleanse: true,
      // A run of notes to the friend; the shield's cage of the stave, in place of the plain bubble (render/vfx/trill/Allegro.ts).
      vfx: { code: "trill_allegro" },
      color: LILAC,
      sfx: { fire: "counter_stance" },
    },
    e: {
      kind: "projectile",
      id: "trill.tacet",
      name: "Tacet",
      description: "A shot ({10 m}): {8 damage}, a {40%} [slow] for {2 s} and [lento] {50%} for {3 s}: their cooldowns run slower.",
      // A placeholder until Tacet has an icon of its own.
      icon: "fermata",
      cooldown: 9,
      castTime: 0.35,
      castMoveMultiplier: 0.2,
      speed: 34,
      range: 10,
      radius: 0.4,
      // Control without a hold: a slow for the legs and a lento for the buttons (the owner's call: no silence).
      onHit: {
        damage: 8,
        status: [
          { id: "slow", amount: 0.4, duration: 2 },
          { id: "lento", amount: 0.5, duration: 3 },
        ],
      },
      visual: { core: "#ffffff", glow: "#5c7a99", size: 0.18 },
      // A rest in flight; the sound shut off round the enemy, notes hanging still (render/vfx/trill/Tacet.ts).
      vfx: { code: "trill_tacet" },
      color: "#5c7a99",
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "counter_stance" },
    },
    companion: {
      kind: "companionCommand",
      id: "trill.fork",
      name: "Fork",
      description: "Throws the *Fork* up to {9 m}; it stands {6 s}: allies within {4 m} get [tempo] {30%}. Rung, it pulses: {8 damage} and *Knockback* {3 m} within {3 m}, once per {1.5 s}.",
      icon: "tuningFork",
      cooldown: 13,
      energyCost: 25,
      color: LILAC,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "projectile",
      id: "trill.ritardando",
      name: "Ritardando",
      description: "After a {0.6 s} wind-up, a broad wave ({13 m}) passes through enemies: {20 damage}, [lento] {100%} for {3 s}, so their cooldowns stop, and a fading {60%} [slow] for {2 s}.",
      // A placeholder until Ritardando has an icon of its own.
      icon: "daCapo",
      cooldown: 0,
      energyCost: 100,
      // Long enough to be read and stepped out of: a wave as wide as a corridor, not a shot.
      castTime: 0.6,
      castMoveMultiplier: 0,
      speed: 20,
      range: 13,
      radius: 2,
      // Through every enemy on its way, the last as hard as the first.
      pierce: { count: 6, damageLoss: 0 },
      // His kit hurries his side; the ultimate stops theirs. What was ready stays ready.
      onHit: {
        damage: 20,
        status: [
          { id: "lento", amount: 1, duration: 3 },
          { id: "slow", amount: 0.6, duration: 2, fading: true },
        ],
      },
      visual: { core: ROSIN, glow: "#5c7a99", size: 0.5, heavy: true },
      // The conductor and the score written ahead; a wave with a river of notes (render/vfx/trill/Ritardando.ts).
      vfx: { code: "trill_ritardando" },
      color: ROSIN,
      sfx: { cast: "ult_cast", fire: "counter_stance", hit: "heavy_hit" },
    },
  },
};
