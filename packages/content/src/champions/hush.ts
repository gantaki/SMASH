import { lanternMoth } from "../companions.ts";
import type { Champion, GroundAoeAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const FOXFIRE = "#d4e35a";
const PALE = "#f2f7b8";
const ASH = "#b9b6ae";

/**
 * A giant night moth who keeps a lantern: the roster's healer, with sleep for control. The kit is played on the light:
 * her dust passes through friends and through her Lantern Moth, so one shot can poke the enemy and feed
 * the lantern at once, and where she stands decides which; her pollen is the heal she has to land, on her ally or under
 * her own feet. Every heal of hers is held back by the heal cap (rules.healCap): she buys time, not a second health
 * bar. Weak to whoever kills the lantern, baits her wind, or pins her against a wall: she is light, and her strongest shot
 * needs her own sleep to land first.
 *
 * Her Eyespots (a fear shot on E) waits on the shelf, in packages/sim/src/testKinds.ts.
 */
export const hush: Champion = {
  id: "hush",
  name: "Phalena",
  role: "Moth of the lantern · support",
  blurb: "Heals allies with pollen and lantern light. Sings enemies to sleep.",
  playable: true,
  stats: { hp: 175, radius: 0.7 },
  color: FOXFIRE,
  particles: [PALE, "#5a6120"],
  companion: lanternMoth,
  bot: { style: "ranged", keepRange: { min: 6, max: 9 } },
  abilities: {
    primary: {
      kind: "projectile",
      id: "hush.mothdust",
      name: "Mothdust",
      description: "Bolt ({11 m}, {9 damage}) deals {20 damage} if it wakes a foe from her [sleep]. Crosses allies and charges the *Lantern Moth*.",
      details: [
        "The bonus is for champions, and only under her own [sleep], from *Lullaby* or *Vigil*.",
        "Each shot through the *Lantern Moth* adds {1} a second to its light, up to {7}, and flies on to the enemy.",
        "It heals neither the ally it passes nor the lantern itself.",
      ],
      icon: "mothdust",
      // Keep the healing cadence. A well-timed shot after Lullaby or Vigil is her heavy hit.
      cooldown: 0.25,
      castTime: 0.4,
      castMoveMultiplier: 0.2,
      speed: 30,
      range: 11,
      // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
      radius: 0.4,
      onHit: { damage: 9, wakeDamage: 20 },
      throughCompanion: { kind: "feed" },
      visual: { core: PALE, glow: FOXFIRE, size: 0.13 },
      cratePush: 1,
      color: FOXFIRE,
      sfx: { cast: "moth_draw", fire: "moth_dust", hit: "moth_touch" },
      vfx: { code: "hush_mothdust" },
    },
    secondary: withEx<GroundAoeAbility>(
      {
        kind: "groundAoe",
        id: "hush.moonpollen",
        name: "Moonpollen",
        description: "Cast {0.45 s}, delay {0.2 s}. Cloud ({10 m}, radius {2.5 m}, lasts {2.5 s}). Heal self and allies {6 health}, then grant [regen] {6}/s for {2 s}. Enemies get [blind] for {1.5 s}.",
        details: [
          "Whoever comes into the cloud gets its effect once, and keeps it after stepping out.",
          "With the *Lantern Moth* in the circle as the pollen settles, its light is full at once and it is healed.",
          "It deals no damage: a sleeping enemy sleeps on.",
          "Under [blind] an enemy sees {4 m}.",
          "No heal goes above the heal cap: {40 health} over the lowest health of the round.",
        ],
        // A placeholder until Moonpollen has an icon of its own.
        icon: "well",
        // Her heal on ADR 0062's support pass: a cloud whoever comes into gets it from, once, and keeps it when they step
        // out (GroundAoeAbility.cloud), so a friend has only to touch it. 18 health to each, 6 at once and 12 over
        // 2 s, inside the heal cap's 40 (rules.healCap); one cloud every 5.5 s, Battlerite's support heals' rhythm. An
        // enemy who comes into it is blinded (Ulric's Holy Light answers a diver so): a peel, and no damage, so it wakes no
        // sleeper. Over her hanging lantern, it feeds it as four Mothdust would: the light at its full.
        cooldown: 5.5,
        castTime: 0.45,
        castMoveMultiplier: 0.6,
        maxRange: 10,
        radius: 2.5,
        // With the wind-up, 0.65 s from the press: a blind is walked out of like any delayed circle (content.test.ts).
        delay: 0.2,
        onHit: { damage: 0, status: [{ id: "blind", amount: 4, duration: 1.5 }] },
        allies: { heal: 6, status: [{ id: "regen", amount: 6, duration: 2 }], feedsCompanion: 4 },
        cloud: { duration: 2.5 },
        color: PALE,
        sfx: { cast: "moth_draw", fire: "pollen" },
        vfx: { code: "hush_moonpollen" },
      },
      {
        id: "hush.moonpollen.ex",
        name: "Moonburst",
        description: "After {0.45 s} + {0.2 s}, blast up to {10 m} away. Within {2.5 m}, {16 damage} and *Knockback* {3 m} from centre. Drains the lantern inside for {2 damage} per charge.",
        details: [
          "The lantern has to hang in the circle as the blast goes off.",
          "The charges are spent even on a miss, and its light is back to {3}. Its time and health stay.",
          "It wakes a sleeper, without the bonus of *Mothdust*.",
          "It does not heal, blinds nobody and leaves no cloud.",
        ],
        onHit: { damage: 16, knockback: { distance: 3, duration: 0.3 } },
        spendsLight: 2,
        cratePush: 7,
        allies: undefined,
        cloud: undefined,
        color: FOXFIRE,
        sfx: { cast: "moth_draw", fire: "wing_snap" },
      },
    ),
    mobility: {
      kind: "blink",
      id: "hush.flit",
      sfx: { fire: "flit" },
      // Immaterial frames (ADR 0047): she fades out over the wind-up, gone after its first moment, and for a
      // moment more as she comes back: 0.25 s in all.
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0, after: 0.1 },
      name: "Flit",
      description: "After {0.2 s}, *Immaterial*, blinks up to {7 m}. Dust at both ends applies [blind] for {2 s} within {2.5 m}, limiting sight to {4 m}.",
      details: [
        "The dust is not a hit: it wakes nobody and does not give her away.",
        "Past the first {0.05 s} of the wind-up and for {0.1 s} after it nothing can hit or interrupt her.",
        "She blinks through walls.",
        "An enemy's R in the dust gets [blind] too.",
      ],
      icon: "flit",
      cooldown: 7,
      castTime: 0.2,
      castMoveMultiplier: 0.8,
      recovery: 0.15,
      maxRange: 7,
      // The chaser who was on top of her loses her in the fog; whoever waits where she lands is blinded too.
      departure: { radius: 2.5, status: [{ id: "blind", amount: 4, duration: 2 }], atArrival: true },
      color: FOXFIRE,
      vfx: { code: "hush_flit" },
    },
    q: {
      kind: "gust",
      id: "hush.wingbeat",
      name: "Wingbeat",
      description: "Gains a [shield] of {20}. Wind pushes enemies within {3 m} away for {1.5 s}. First contact applies {35%} [weaken] for {2.5 s} per foe.",
      details: [
        "The wind goes with her and keeps blowing while she attacks and casts.",
        "It is no *Knockback*: no damage, no *Wall slam*. It interrupts nothing and wakes nobody.",
        "It does not stop shots.",
        "If the *Lantern Moth* hangs in the wind as it rises, it is blown {5 m} toward the cursor and hangs there for its remaining time.",
        "The [shield] lasts {2.5 s}. The orb is blown away too.",
      ],
      icon: "wingbeat",
      cooldown: 9,
      // A beat to read, short enough to answer a dive with.
      castTime: 0.15,
      castMoveMultiplier: 0.5,
      // Battlerite's Gust, without turning shots: a wind she keeps round her for 1.5 s, not a shove. Faster than a walk
      // (6.6 m/s), so a diver cannot press in through it, but it carries nobody far and slams nobody into a wall (her
      // shove into a wall after a sleep was the hardest thing in her kit, and too much for a support).
      radius: 3,
      duration: 1.5,
      speed: 9,
      // Her one hard defence: what the diver does next takes a third less off. A status, not a hit: no damage, so it
      // wakes no sleeper it blows away.
      status: [{ id: "weaken", amount: 0.35, duration: 2.5 }],
      cratePush: 7,
      blowsCompanion: 5,
      // A support's defence holds something back for herself too (Battlerite's Pestilus 28, Lucie 50 on an ally; Pyra 25).
      self: [{ id: "shield", duration: 2.5, amount: 20 }],
      color: ASH,
      sfx: { cast: "moth_draw", fire: "wing_snap" },
      vfx: { code: "hush_wingbeat" },
    },
    e: {
      kind: "groundAoe",
      id: "hush.lullaby",
      name: "Lullaby",
      description: "Cast for {0.25 s}. After another {0.8 s}, enemies within {2.4 m} of a point up to {10 m} away get [sleep] for {2 s}. Any damage wakes them.",
      details: [
        "*Mothdust* wakes the sleeper for {20 damage}. *Moonburst* can throw them into a wall.",
        "An ally's hit or a tick of [burn] wakes them too.",
        "*Moonpollen*, *Wingbeat*, *Flit* and the slow of *Vigil* do not wake.",
        "An enemy's R falls asleep too. Parries and raised shields do not turn it.",
      ],
      icon: "lullaby",
      cooldown: 8,
      castTime: 0.25,
      castMoveMultiplier: 0.6,
      maxRange: 10,
      radius: 2.4,
      // The roster's longest control and the easiest to break: a filling circle to walk out of, and any damage wakes.
      delay: 0.8,
      onHit: { damage: 0, status: [{ id: "sleep", duration: 2 }] },
      color: FOXFIRE,
      sfx: { cast: "moth_draw", fire: "lull" },
      vfx: { code: "hush_lullaby" },
    },
    companion: {
      kind: "companionCommand",
      id: "hush.lanternMoth",
      name: "Lantern Moth",
      description: "Flies to a point ({10 m}) and hangs there for {6 s}: she and her ally within {3.5 m} get [regen] {3} a second, {1} more for each *Mothdust* through it, up to {7}.",
      details: [
        "[regen] from different sources does not add up: the one with more left to give works.",
        "*Moonpollen* over it fills the light at once. A tick of *Vigil* adds {1}. Both heal it.",
        "*Wingbeat* blows it {5 m} on. *Moonburst* spends its light for damage.",
        "It has {40 health} and stops enemy shots.",
        "Under a [stun] or a [sleep] it heals nobody, while its time runs on.",
      ],
      icon: "lanternMoth",
      cooldown: 14,
      energyCost: 25,
      color: FOXFIRE,
      sfx: { fire: "lantern" },
      vfx: { code: "hush_lantern" },
    },
    ultimate: {
      kind: "channel",
      id: "hush.vigil",
      name: "Vigil",
      description: "A {2.5 s} channel: allies within {5 m} get [regen] {10} a second, enemies a {40%} [slow]; enemies still inside at its end get [sleep] for {1.5 s}. Every tick feeds the *Lantern Moth*.",
      details: [
        "She is healed too, walks at {40%} speed, and the circle goes with her.",
        "A [stun], a [silence], a strong shove, C, *Flit* or *Wingbeat* ends it early, and nobody falls asleep.",
        "The *Lantern Moth* is fed only inside the circle: {1} to its light and {5 health} a tick.",
        "The [slow] does not wake sleepers.",
      ],
      icon: "vigil",
      cooldown: 0,
      energyCost: 100,
      duration: 2.5,
      moveMultiplier: 0.4,
      tickInterval: 0.5,
      radius: 5,
      // It can be stopped: a stun, a silence or a shove ends it.
      unstoppable: false,
      onTick: { damage: 0, status: [{ id: "slow", amount: 0.4, duration: 0.75 }] },
      // Against the enemy: walk out of the circle in time, slowed, or sleep where it ends (and any blow wakes them).
      // Stopped early, it puts nobody to sleep.
      finale: { damage: 0, status: [{ id: "sleep", duration: 1.5 }] },
      allyTick: [{ id: "regen", amount: 10, duration: 0.75 }],
      feedsCompanion: true,
      color: FOXFIRE,
      sfx: { cast: "ult_cast", tick: "vigil_pulse", hit: "vigil_sleep" },
      vfx: { code: "hush_vigil" },
    },
  },
};
