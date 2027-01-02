import { bat } from "../companions.ts";
import type { Champion, PossessAbility } from "../types.ts";
import { withEx } from "./ex.ts";

// Placeholders until she has a palette of her own (docs/champions/varga.md "Look").
const GARNET = "#d84a62";
const PALLOR = "#ffd9d4";

/**
 * A blood priestess: a ranged support whose hits are her heal. She ties a vein to a friend, and while it holds every orb
 * that lands feeds them. The vein is paid for in the charges her hits draw, and in her own health for what she is short of. She
 * slips into bodies: a foe's to shut it for a moment, a friend's to ride, her own bat's to fight as it. After Bloodline
 * Champions' Blood Priest and Battlerite's Pestilus. Weak to whoever steps aside from her orbs, pulls the two she ties
 * apart, and catches her after a lunge that met nobody.
 */
export const varga: Champion = {
  id: "varga",
  name: "Varga",
  role: "Blood priestess · support",
  blurb: "Ties a vein to an ally and feeds them with every hit. Short of blood, she pays with her own.",
  playable: true,
  stats: { hp: 180, radius: 0.7 },
  color: GARNET,
  particles: [GARNET, PALLOR],
  companion: bat,
  // Four hits in a row make a Vein free; one thrown with nothing costs her 20, more than it gives her back.
  blood: { max: 4, lasts: 5, price: 5 },
  bot: { style: "ranged", keepRange: { min: 5, max: 8 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "varga.orb",
      vfx: { code: "varga_orb" },
      name: "Blood Orb",
      description: "Orb ({11 m}): {10 damage}. Each hit on an enemy champion or the orb heals her {2 health} and gives her a charge of blood, {4} at most. They last {5 s} from the latest.",
      details: [
        "The charges are seen over her health bar by everyone.",
        "A miss loses none of them. An enemy R gives none.",
        "On the enemy her *Bat* hangs on, it makes the *Bat* bite at once.",
      ],
      icon: "bloodOrb",
      cooldown: 0.35,
      castTime: 0.35,
      castMoveMultiplier: 0.1,
      speed: 30,
      range: 11,
      radius: 0.42,
      onHit: { damage: 10, drawsBlood: 1, healsCaster: 2 },
      hurriesCompanion: true,
      visual: { core: PALLOR, glow: GARNET, size: 0.17 },
      cratePush: 1,
      color: GARNET,
      sfx: { fire: "wax_drop", hit: "wax_spat" },
    },
    secondary: {
      kind: "vein",
      id: "varga.vein",
      vfx: { code: "varga_vein" },
      name: "Vein",
      description: "Ties the first in line ({9 m}, {3 s}). Ally: heals {10 health}, then {5 health} per hit of hers. Enemy: {10 damage}, [slow] {20%}, her hits on them heal her {3 health}. Takes her blood.",
      details: [
        "It breaks when the two are more than {11 m} apart. Walls stop the throw, not the vein.",
        "With nobody in line it takes nothing from her, only its cooldown.",
        "Hits on an enemy champion or the orb count, and so do the *Bat*'s bites. Burns and zones do not.",
        "It takes every charge, and {5 health} for each one short of {4}. That never kills her.",
        "No heal goes above the heal cap: {40 health} over the lowest health of the round.",
      ],
      icon: "vein",
      // 10 and about three hits' worth: 25 to one friend, all but the first 10 of it earned by hitting.
      cooldown: 6,
      castTime: 0.3,
      castMoveMultiplier: 0.6,
      range: 9,
      radius: 0.6,
      heal: 10,
      drip: 5,
      time: 3,
      leash: 11,
      // (Her own share is the smaller one: alone she has to win by more than outlasting.)
      enemy: { onHit: { damage: 10 }, drip: 3, status: [{ id: "slow", amount: 0.2, duration: 0.25 }] },
      paysBlood: true,
      color: GARNET,
      sfx: { cast: "windup_fire", fire: "rope_cast", hit: "sun_heal" },
    },
    mobility: withEx<PossessAbility>(
      {
        kind: "possess",
        id: "varga.possession",
        vfx: { code: "varga_possess" },
        name: "Possession",
        description: "After {0.3 s} lunges {7 m} into the first champion. Enemy: [stun] to {0.6 s}, {10 damage} as she leaves. Ally: {1.5 s}, [guard] {40%}. *Bat*: {3.5 s}, she flies it. Again: out, {5 m}.",
        details: [
          "Inside nothing reaches her. An arrow shows where she would come out: toward the cursor.",
          "The [stun] ends as she leaves. Leaving an enemy gives a charge of blood.",
          "In the *Bat* she steers it: {9 m/s}, {40 health} more. Its basic attack fires her own *Blood Orb*; it keeps {70%} of its flight speed during the wind-up.",
          "The *Bat* killed, she is out where it was. Left, it carries home what it had bitten.",
          "An enemy who cannot be held, or the orb, is only hurt. Meeting nobody, it is a dash.",
        ],
        icon: "possession",
        // A hold on the way-out button: dear, wound up in plain sight, and her whole body is the shot.
        cooldown: 10,
        castTime: 0.3,
        castMoveMultiplier: 0.3,
        range: 7,
        duration: 0.3,
        enemy: { hold: 0.6, onHit: { damage: 10, drawsBlood: 1 } },
        ally: { time: 1.5, status: [{ id: "guard", amount: 0.4, duration: 0.3 }] },
        out: { distance: 5, duration: 0.2 },
        // A fighter's pace and blows for a while, in a body that can be shot down: her dash and her R are both spent on it.
        intoCompanion: { time: 3.5, hp: 40, speed: 9, call: 3, touch: 0.6, meetSpeed: 30, castMoveMultiplier: 0.7 },
        color: GARNET,
        sfx: { cast: "mask_wind", fire: "mask_rush", hit: "mask_strike" },
      },
      {
        id: "varga.possession.ex",
        vfx: { code: "varga_possess" },
        name: "Puppeteer",
        description: "As *Possession*, but the enemy is not stunned and not hurt: for up to {1.5 s} she walks them where she wants ([puppet]). Again: out at once.",
        details: [
          "Her movement keys walk them, at their own speed. They can't attack, cast or aim meanwhile.",
          "They walk into fire, wind and any area on the floor as on their own feet.",
          "Freed by an ally of theirs, they drop her where they stand.",
          "Into an ally or her *Bat* it goes as *Possession* does.",
        ],
        // In place of the stun, not on top of it: no blow and no blood.
        enemy: { hold: 1.5, onHit: { damage: 0 }, puppet: true },
      },
    ),
    q: {
      kind: "buff",
      id: "varga.pact",
      vfx: { code: "varga_pact" },
      name: "Blood Pact",
      description: "On the ally nearest the cursor within {8 m}, or on herself: [pact] {2.5 s}. {33%} of every hit goes back to whoever struck. On an ally, it heals her by as much.",
      details: [
        "The share that goes back is not taken by the one under [pact].",
        "Burns and zones are lessened too, but go back to nobody.",
        "Worn by an ally it heals Varga, not them. Worn by her it heals nobody.",
      ],
      icon: "bloodPact",
      cooldown: 9.5,
      radius: 0,
      target: { range: 8 },
      status: [{ id: "pact", amount: 0.33, duration: 2.5 }],
      color: GARNET,
      sfx: { fire: "seal_cool" },
    },
    e: {
      kind: "projectile",
      id: "varga.wound",
      vfx: { code: "varga_wound" },
      name: "Open Wound",
      description: "Shot ({10 m}): {8 damage}, [wound] {3 s}: whoever strikes it heals {25%} of the damage. *Knockback* {4 m} up close, down to a {weak} {1.5 m} at {8 m}.",
      details: [
        "Every champion of her side heals off the [wound], each by their own hits.",
        "Burns, zones and wall slams heal nobody.",
        "The distance is measured from where she fired.",
      ],
      icon: "openWound",
      cooldown: 8.5,
      castTime: 0.4,
      castMoveMultiplier: 0.1,
      speed: 34,
      range: 10,
      radius: 0.45,
      // Bloodline Champions' Insects: a shove that wears off with the way, so that it is a peel and not a siege.
      onHit: { damage: 8, status: [{ id: "wound", amount: 0.25, duration: 3 }], knockback: { distance: 4, duration: 0.3, falloff: { from: 2, to: 8, min: 1.5 } } },
      visual: { core: PALLOR, glow: GARNET, size: 0.24, heavy: true },
      cratePush: 8,
      color: GARNET,
      sfx: { cast: "windup_swing", fire: "gaff_sweep", hit: "hunt_bleed" },
    },
    companion: {
      kind: "companionCommand",
      id: "varga.bat",
      vfx: { code: "varga_bat" },
      name: "Bat",
      description: "Flies ({11 m}) and circles there for {5 s}. The first enemy within {4.5 m} is bitten {3} times: {5 damage}. It brings {6 health} a bite to the one of her side nearest the cursor.",
      details: [
        "Where the blood goes is chosen by the cursor as it turns back. She counts as one of her side.",
        "It has {30 health}. Shot down on the way, it brings nothing.",
        "It flies swiftly to meet her *Possession* if the lunge endpoint is within {3 m} of it and the paths are clear. A wall or another host can still stop her.",
        "After {4 s} on its prey it turns back with what it has. Finding nobody, it is gone.",
      ],
      icon: "bat",
      cooldown: 13,
      energyCost: 25,
      color: GARNET,
      sfx: { fire: "wisp_call" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "varga.rite",
      vfx: { code: "varga_rite" },
      name: "Blood Rite",
      description: "After {0.3 s} a sign of blood opens round her ({6 m}). {1 s} later enemies in it take {30 damage}, and {3} spheres fly out of each to her side within {9 m}: {6 health} a sphere.",
      details: [
        "The sign stays where she cast it; she is free to walk.",
        "Each sphere picks by lot one of her side within {9 m} of that enemy, herself included.",
        "The orb and an enemy R only take the damage.",
      ],
      icon: "bloodRite",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.3,
      castMoveMultiplier: 0,
      maxRange: 0,
      radius: 6,
      // Time to walk out of it: the ones it strikes are held there, by her lunge or by a friend.
      delay: 1,
      onHit: { damage: 30 },
      spheres: { count: 3, heal: 6, radius: 9, speed: 10 },
      cratePush: 8,
      color: GARNET,
      sfx: { cast: "ult_cast", fire: "moon_collapse", hit: "moon_ebb" },
    },
  },
};
