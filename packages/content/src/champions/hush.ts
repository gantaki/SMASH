import { lanternMoth } from "../companions.ts";
import type { Champion, ProjectileAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const FOXFIRE = "#d4e35a";
const PALE = "#f2f7b8";
const ASH = "#b9b6ae";

/**
 * A giant night moth who keeps a lantern: the roster's healer, with sleep for control. The kit is played on the light:
 * her dust passes through friends and through her Lantern Moth, so one shot can poke the enemy, heal the ally and feed
 * the lantern at once, and where she stands decides which; her pollen is the heal she has to land, on her ally or under
 * her own feet. Every heal of hers is held back by the heal cap (rules.healCap): she buys time, not a second health
 * bar. Weak to whoever kills the lantern, baits her one shove, or pins her against a wall: she is light, and her damage
 * is the lowest in the roster.
 *
 * Her Eyespots (a fear shot on E) waits on the shelf, in packages/sim/src/testKinds.ts.
 */
export const hush: Champion = {
  id: "hush",
  name: "Phalena",
  role: "Moth of the lantern · support",
  blurb: "The healer: her dust heals the friends it passes, her pollen heals where it lands, her lantern heals in its light. Sings foes to sleep. 175 health.",
  playable: true,
  stats: { hp: 175, radius: 0.7 },
  color: FOXFIRE,
  particles: [PALE, "#5a6120"],
  companion: lanternMoth,
  bot: { style: "ranged", keepRange: { min: 6, max: 9 } },
  abilities: {
    primary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "hush.mothdust",
        name: "Mothdust",
        description: "A dust bolt ({11 m}): {8 damage}, and she heals {2 health}. It passes through her ally, who heals {4 health}, and through the *Lantern Moth*, which it feeds.",
        icon: "mothdust",
        // A shot every 0.65 s: about 12 damage a second (a support has to be able to duel, as Battlerite's did, but she
        // was too strong a support at 0.55 s).
        cooldown: 0.25,
        castTime: 0.4,
        castMoveMultiplier: 0.2,
        speed: 30,
        range: 11,
        // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
        radius: 0.4,
        // Every dust that lands gives her a little back (Battlerite's Pestilus: 3 a moth).
        onHit: { damage: 8, healsCaster: 2 },
        // A heal at once, every dust that passes (a regen did not add up: a stream of dust was 4 a second, no more).
        allyHeal: 4,
        throughCompanion: { kind: "feed" },
        visual: { core: PALE, glow: FOXFIRE, size: 0.13 },
        cratePush: 1,
        color: FOXFIRE,
        sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "fire_hit" },
        vfx: { code: "hush_mothdust" },
      },
      {
        id: "hush.mothdust.ex",
        name: "Swarm",
        description: "As *Mothdust*, but {5} dusts at once, {8°} apart. An ally they pass heals {6 health}, once; each dust through the *Lantern Moth* feeds it.",
        castTime: 0.35,
        castMoveMultiplier: 0.2,
        // A shotgun: what lands is the damage. One heal an ally, however many dusts pass it (one volley).
        fan: { count: 5, spreadDeg: 8, onePerTarget: true },
        allyHeal: 6,
      },
    ),
    secondary: {
      kind: "groundAoe",
      id: "hush.moonpollen",
      name: "Moonpollen",
      description: "A cloud up to {10 m} away settles within {2.5 m} after {0.2 s} and hangs {2.5 s}. An ally who touches it: {8 health} and [regen] {8} a second for {2 s}; an enemy: [blind] {1.5 s}.",
      // A placeholder until Moonpollen has an icon of its own.
      icon: "well",
      // Her heal on ADR 0062's support pass: a cloud whoever comes into gets it from, once, and keeps it when they step
      // out (GroundAoeAbility.cloud), so a friend has only to touch it. 24 health to a friend, 8 at once and 16 over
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
      allies: { heal: 8, status: [{ id: "regen", amount: 8, duration: 2 }], feedsCompanion: 4 },
      cloud: { duration: 2.5 },
      color: PALE,
      sfx: { cast: "windup_fire", fire: "blink", hit: "counter_stance" },
      vfx: { code: "hush_moonpollen" },
    },
    mobility: {
      kind: "blink",
      id: "hush.flit",
      // Immaterial frames (ADR 0047): she fades out over the wind-up, gone after its first moment.
      immaterial: { phase: "windup", skipStart: 0.05, skipEnd: 0 },
      name: "Flit",
      description: "After a {0.2 s} wind-up, blinks up to {7 m}, *Immaterial*. A puff of dust where she was and where she lands: enemies within {2.5 m} get [blind] for {2 s} and see only {4 m}.",
      icon: "flit",
      cooldown: 7,
      castTime: 0.2,
      castMoveMultiplier: 0.8,
      recovery: 0.15,
      maxRange: 7,
      // The chaser who was on top of her loses her in the fog; whoever waits where she lands is blinded too.
      departure: { radius: 2.5, status: [{ id: "blind", amount: 4, duration: 2 }], atArrival: true },
      color: FOXFIRE,
      sfx: { fire: "blink" },
      vfx: { code: "hush_flit" },
    },
    q: {
      kind: "gust",
      id: "hush.wingbeat",
      name: "Wingbeat",
      description: "For {1.5 s} a wind round her ({3 m}) blows enemies away; each one it first catches gets [weaken] {35%} for {2.5 s}. She gets a [shield] of {25}.",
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
      self: [{ id: "shield", duration: 2.5, amount: 25 }],
      color: ASH,
      sfx: { cast: "windup_bash", fire: "shield_bash" },
      vfx: { code: "hush_wingbeat" },
    },
    e: {
      kind: "groundAoe",
      id: "hush.lullaby",
      name: "Lullaby",
      description: "After {0.8 s}, enemies within {2.5 m} of a point up to {10 m} away get [sleep] for {2 s}. Any damage wakes them.",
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
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "counter_stance" },
      vfx: { code: "hush_lullaby" },
    },
    companion: {
      kind: "companionCommand",
      id: "hush.lanternMoth",
      name: "Lantern Moth",
      description: "Flies to a point ({10 m}) and hangs there for {6 s}: she and her ally within {3.5 m} get [regen] {3} a second, {1} more for each *Mothdust* through it, up to {7}.",
      icon: "lanternMoth",
      cooldown: 14,
      energyCost: 25,
      color: FOXFIRE,
      sfx: { fire: "companion_command" },
      vfx: { code: "hush_lantern" },
    },
    ultimate: {
      kind: "channel",
      id: "hush.vigil",
      name: "Vigil",
      description: "A {2.5 s} channel: allies within {5 m} get [regen] {10} a second, enemies a {40%} [slow]; enemies still inside at its end get [sleep] for {1.5 s}. Every tick feeds the *Lantern Moth*.",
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
      sfx: { cast: "ult_cast", fire: "counter_stance" },
      vfx: { code: "hush_vigil" },
    },
  },
};
