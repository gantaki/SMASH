import { tuningFork } from "../companions.ts";
import type { Champion, LeapAbility, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const VIOLET = "#9b5cff";
const LILAC = "#d9c4ff";
const ROSIN = "#f3e2a8";

/**
 * A cricket with a fiddle, a quick tempo support. He hurries his side along (haste on his leap and his shield, tempo
 * from his heal and his Fork's hum, a Note that takes time off a friend's cooldowns) and holds the other side back
 * (Notes and Tacet put time on the enemy's cooldowns, Ritardando stops them for three seconds). Notes that land in a row
 * are a tune, and Aria plays it as a chord: harder and healing more for every tone. One heal, Aria, that has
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
  blurb: "Speeds up allies, delays enemies. Notes landed in a row make his healing chord stronger.",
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
      description: "A note ({11 m}, {11 damage}) adds {0.25 s} to enemy cooldowns, or cuts an ally's by {0.25 s}. Hits in a row add up to {3} tones to *Aria*. A miss or {3 s} without a hit loses them.",
      details: [
        "It changes RMB, Space, Q and E, and only while they are on cooldown: a ready button stays ready.",
        "It stops on the first ally in its way: the enemy behind is not hit.",
        "It flies on through the *Fork*, ringing it. That is no tone, but no miss either. From right beside the *Fork*, it does not ring it.",
        "On the orb or an enemy's R it deals only damage, and adds a tone. A crate, a wall or a raised shield is a miss.",
        "The {3 s} stand still while *Aria* winds up. Everyone sees the tones over his health bar.",
      ],
      icon: "note",
      // A shot every 0.7 s: 15.7 damage a second if every shot lands.
      cooldown: 0.3,
      castTime: 0.4,
      castMoveMultiplier: 0.1,
      speed: 30,
      range: 11,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.4,
      // The tempo both ways: time on the enemy's buttons, time off a friend's (the owner's call: a quarter second each).
      onHit: { damage: 11, delaysCooldowns: 0.25 },
      allyCooldown: 0.25,
      // It hits the friend, it does not pass through: a note for a friend is a note not fired at the enemy.
      stopsOnAlly: true,
      // Hits in a row are a tune, and Aria plays it as a chord. Three notes take about 2 s and Aria waits 5, so a miss
      // can be made good; the time is long enough to walk to the next shot, not to carry a chord about.
      melody: { tones: 3, within: 3 },
      throughCompanion: { kind: "ring" },
      visual: { core: ROSIN, glow: VIOLET, size: 0.14 },
      // An eighth note with the stave opening behind it; lento or tempo round what it strikes (render/vfx/trill/Note.ts).
      vfx: { code: "trill_note" },
      cratePush: 1,
      color: VIOLET,
      // The tone of a landing is the tune's (GameView, `tone`), whoever it lands on.
      sfx: { cast: "bow", fire: "trill_note" },
    },
    secondary: withEx<ProjectileAbility>({
      kind: "projectile",
      id: "trill.aria",
      name: "Aria",
      description: "A chord ({11 m}), then on to the other side within {6 m}. Enemy: {14 damage}, [lento] {30%}. Ally or he: {12 health}, [tempo] {30%}. Both {1.5 s}. Each tone of *Note*: {+2} to both.",
      details: [
        "It spends the tones as it is fired, whether it hits anybody or not.",
        "From an enemy it goes to the ally who has lost the most health, him included. From an ally, to the nearest enemy.",
        "The jump passes over walls. With nobody in reach, the chord works only on whom it hit.",
        "The orb counts as an enemy both ways. On an enemy's R it only deals damage and does not jump. It does not ring the *Fork*.",
      ],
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
      // The tune his Notes made, played at once: 20 damage and 18 health with all three. The RMB budget for a shot that
      // carries a status (18-24) is met by whoever landed his notes, not by a cold chord.
      chord: { damage: 2, heal: 2 },
      // Shares the Note's stave. The chord glyph and jump between targets are drawn by the Trill module.
      visual: { core: ROSIN, glow: VIOLET, size: 0.22 },
      vfx: { code: "trill_note" },
      color: ROSIN,
      sfx: { cast: "bow", fire: "aria", championHit: "tempo_down", allyHit: "tempo_up" },
    }, {
      id: "trill.aria.ex",
      name: "Arpeggio",
      description: "As *Aria*, but {3} hits, jumping between enemies and allies within {6 m}: {16 damage} or {14 health}, {4} less after each jump. Each tone of *Note*: {+2} to every hit.",
      details: [
        "It goes to the other side's champion first, one not hit yet if it can. Alone with an enemy: them, him, them again.",
        "With no such champion near, it goes to the orb, an enemy's R or one more of the same side.",
        "A jump takes {0.2 s} and passes over walls. An enemy who has leapt or blinked away by then is not hit, and it ends there.",
        "[lento] and [tempo] are as strong at every hit.",
      ],
      // The chord played one tone after another: every landing its own tone, each weaker. In a duel it comes back to the
      // enemy (16 + 8 damage, 10 health, against Aria's 14 and 12); in a team it is three targets.
      onHit: { damage: 16, status: [{ id: "lento", amount: 0.3, duration: 1.5 }] },
      allyHeal: 14,
      jump: { radius: 6, chain: { hits: 3, damageLoss: 4, healLoss: 4, time: 0.2 } },
      // Each landing sounds its tone (GameView, `chainHit`), in place of the one interval of a plain hit.
      sfx: { cast: "bow", fire: "aria" },
    }),
    mobility: withEx<LeapAbility>(
      {
        kind: "leap",
        id: "trill.flutter",
        sfx: { fire: "flutter" },
        name: "Flutter",
        description: "Leaps up to {7 m}, *Airborne*. Landing, he and allies within {3 m} get [haste] {25%} for {1.5 s}. Landing within {2 m} of the *Fork* rings it.",
        details: [
          "The landing itself hurts nobody. The *Fork* it rings does: {8 damage} and *Knockback* {3 m}.",
          "The *Fork* thrown just before the leap, to the same point, is down before him and rings.",
          "He gets the [haste] even alone.",
        ],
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
      },
      {
        id: "trill.flutter.ex",
        name: "Sforzando",
        shiftOnly: true,
        description: "A {0.1 s} wind-up. As *Flutter*, plus {8 damage} and *Knockback* {4 m} within {3 m} of takeoff.",
        // The shove comes as he leaves: the diver on him is thrown off and he is somewhere else. The wind-up is the
        // leap's own warning (content.test.ts), so it can be short.
        castTime: 0.1,
        castMoveMultiplier: 0.7,
        takeoff: { radius: 3, onHit: { damage: 8, knockback: { distance: 4, duration: 0.2 } }, cratePush: 7 },
        sfx: { cast: "bow", fire: "sforzando" },
      },
    ),
    q: {
      kind: "buff",
      id: "trill.allegro",
      sfx: { fire: "allegro" },
      name: "Allegro",
      description: "On the ally nearest the cursor within {8 m}, or on him: removes control and debuffs, then [haste] {25%} for {1.5 s} and a [shield] of {20} for {2 s}.",
      details: [
        "The cursor decides: it goes on him if he is nearer to it than any ally.",
        "The {8 m} are counted from him, not from the cursor. Walls do not matter.",
        "It frees an ally from a [stun], [silence] or [fear], but under one of them he cannot press it himself.",
      ],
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
    },
    e: {
      kind: "projectile",
      id: "trill.tacet",
      name: "Tacet",
      description: "A shot ({10 m}): {8 damage}, a {40%} [slow] for {2 s} and [lento] {50%} for {3 s}: their cooldowns run slower.",
      details: [
        "[lento] slows the basic attack and R too. An ultimate costs energy, so it is not delayed.",
        "It does not interrupt a wind-up and forbids no button.",
        "With the [lento] of *Aria* the stronger one counts: they do not add up.",
      ],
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
      sfx: { cast: "bow", fire: "tacet", championHit: "tempo_down" },
    },
    companion: {
      kind: "companionCommand",
      id: "trill.fork",
      name: "Fork",
      description: "Throws the *Fork* up to {9 m}; it stands {6 s}: allies within {4 m} get [tempo] {30%}. Rung, it pulses: {8 damage} and *Knockback* {3 m} within {3 m}, once per {1.5 s}.",
      details: [
        "Only *Note* flying through it and *Flutter* landing beside it ring it.",
        "The pulse throws away from the *Fork*, not from him, and moves the orb too.",
        "He gets the [tempo] too. It is gone within {0.75 s} of stepping out.",
        "He can throw it in the middle of a leap or a wind-up.",
        "It has {35 health} and can be destroyed. It blocks nobody's way.",
      ],
      icon: "tuningFork",
      cooldown: 13,
      energyCost: 25,
      color: LILAC,
      sfx: { fire: "fork_cast" },
    },
    ultimate: {
      kind: "projectile",
      id: "trill.ritardando",
      name: "Ritardando",
      description: "A {0.6 s} wind-up, then a piercing wave ({13 m}, {20 damage}). Applies {100%} [lento] for {3 s}, pausing all cooldowns but the basic attack's, and a fading {60%} [slow] for {2 s}.",
      details: [
        "A ready button can still be used, but its cooldown does not start to run until the [lento] ends.",
        "R stops too. The basic attack is not slowed at all, even if *Tacet* or *Aria* had slowed it before.",
        "The wave reaches {2 m} to each side. Stone stops all of it, even touched by the edge; crates and wood do not.",
      ],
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
          { id: "lento", amount: 1, duration: 3, sparesBasic: true },
          { id: "slow", amount: 0.6, duration: 2, fading: true },
        ],
      },
      visual: { core: ROSIN, glow: "#5c7a99", size: 0.5, heavy: true },
      // The conductor and the score written ahead; a wave with a river of notes (render/vfx/trill/Ritardando.ts).
      vfx: { code: "trill_ritardando" },
      color: ROSIN,
      sfx: { cast: "ult_cast", fire: "ritardando", championHit: "tempo_down" },
    },
  },
};
