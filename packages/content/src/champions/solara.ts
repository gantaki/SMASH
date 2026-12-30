import { rules } from "../arena.ts";
import type { Champion, CompanionDef, LeapAbility, ProjectileAbility } from "../types.ts";

const sun = "#ffcd44";
const light = "#fff6bc";
const blue = "#528cff";
/** An ally she dashes through, or her thrown hammer, gives the dash back once in this many seconds. */
const AGAIN = { wait: 4 };
const disc: CompanionDef = {
  id: "sunDisc",
  name: "Second Sun",
  hp: 35,
  // Its button's cooldown is the only wait, broken or not.
  respawn: 0,
  radius: 0.55,
  moveSpeed: 0,
  commandSpeed: 24,
  follow: { angleDeg: 0, distance: 1 },
  flying: false,
  attack: { kind: "none" },
  // Duller than her own gold: the ring that counts its time down lies on the floor for seconds.
  color: "#b98f3c",
  // It stands and takes half of what hurts her side near it: Solara is one of them, no more.
  command: { kind: "sanctuary", maxRange: 8, duration: 7, radius: 4, share: 0.5 },
};

/** RMB's cooldown, shared with its EX. */
const BLOOM_COOLDOWN = 6;
/** Space's, shared with its EX. */
const RISE_COOLDOWN = 7;

/**
 * Shift + RMB, Comet: Dawnbreaker's Celestial Hammer. Her reach, and what it costs her: while the hammer is out there is
 * no Sun Sweep. Where it lies decides whom it brings to her on the way back.
 */
const comet: ProjectileAbility = {
  kind: "projectile",
  vfx: { code: "solara_sun" },
  id: "solara.gift.ex",
  name: "Comet",
  icon: "giftOfLife",
  description:
    "Throws the hammer to the cursor (up to {10 m}, {12 damage}). It lies there for {2 s}, then flies back to her: {14 damage}, *Knockback* {3 m} toward her. No *Sun Sweep* until then.",
  details: [
    "It spends a charge of *Solar Bloom* and flies through everyone, the orb too. A wall or a raised shield stops it: it lies there.",
    "On the way back it follows her, flies through walls and can hit the same enemy again.",
    "*Sunrise* through the lying hammer works as through an ally, and she takes it up. It resets *Sunrise* once in {4 s}.",
    "She has one hammer: no second throw until it is back. *Sunfall* and *Second Dawn* leave it where it lies.",
    "If she dies, or an enemy swallows or turns it, it is in her hand again.",
  ],
  cooldown: BLOOM_COOLDOWN,
  energyCost: rules.energy.exCost,
  castTime: 0.35,
  castMoveMultiplier: 0.35,
  speed: 30,
  range: 10,
  radius: 0.55,
  onHit: { damage: 12 },
  thrown: { lies: 2, speed: 24, onHit: { damage: 14, knockback: { distance: 3, duration: 0.2 } } },
  cratePush: 6,
  visual: { core: sun, glow: sun, size: 0.5, heavy: true },
  color: sun,
  sfx: { cast: "windup_swing", fire: "sun_sweep", hit: "sun_touch", lie: "sun_land", return: "sun_return", catch: "sun_disc" },
};

/** Shift + Space, Sunfall, for half the bar: a way in that lands as a blow, out of reach until it does. */
const sunfall: LeapAbility = {
  kind: "leap",
  vfx: { code: "solara_sun" },
  id: "solara.rise.ex",
  name: "Sunfall",
  // F throws the hammer.
  shiftOnly: true,
  icon: "sunrise",
  description:
    "After {0.2 s} leaps up to {9 m}, *Airborne* for {0.6 s}, and strikes the ground: {20 damage} within {3 m} and *Knockback* {3 m} away from the landing.",
  details: [
    "She lands where the cursor is when the wind-up ends.",
    "Unlike *Sunrise*, it heals nobody, and passing over an ally does nothing.",
    "A hammer thrown with *Comet* stays where it lies and flies back to her as always.",
    "It neither gives nor spends [empowered]. The orb and an enemy's R are hit too.",
  ],
  cooldown: RISE_COOLDOWN,
  energyCost: rules.energy.dearExCost,
  castTime: 0.2,
  castMoveMultiplier: 0.3,
  maxRange: 9,
  duration: 0.6,
  landing: { radius: 3, onHit: { damage: 20, knockback: { distance: 3, duration: 0.25 } }, cratePush: 8 },
  color: sun,
  sfx: { cast: "windup_swing", fire: "leap", hit: "sun_land" },
};

export const solara: Champion = {
  id: "solara",
  name: "Solara",
  role: "Sun paladin · melee support",
  blurb:
    "Heals and shields allies from the front line. Her disc takes half of what hurts them.",
  playable: true,
  stats: { hp: 190, radius: 0.7 },
  color: sun,
  particles: [light, blue],
  companion: disc,
  bot: { style: "melee", keepRange: { min: 0, max: 2.1 } },
  abilities: {
    primary: {
      kind: "cone",
      vfx: { code: "solara_sun" },
      id: "solara.spark",
      name: "Sun Sweep",
      icon: "solarSpark",
      description:
        "Swings a sun hammer over a {100°} arc ({2.8 m}): {12 damage}. [empowered] after *Sunrise* passes through anyone: after {0.5 s}, {22 damage} and [stun] for {0.5 s}.",
      details: [
        "Hits everyone in the arc, the orb and an enemy's R too.",
        "[empowered] waits for the next swing with no time limit, and a miss spends it. It does not add up.",
        "It heals nobody: her health comes back from *Solar Bloom* and *Sunrise*.",
      ],
      cooldown: 0.35,
      castTime: 0.3,
      castMoveMultiplier: 0.8,
      range: 2.8,
      halfAngleDeg: 50,
      onHit: { damage: 12 },
      // The charged hammer: announced longer, as every hard control is.
      empoweredOnHit: { damage: 22, status: [{ id: "stun", duration: 0.5 }] },
      empoweredCastTime: 0.5,
      color: sun,
      sfx: { cast: "windup_swing", fire: "sun_sweep", hit: "sun_touch" },
    },
    secondary: {
      kind: "groundAoe",
      vfx: { code: "solara_sun" },
      id: "solara.gift",
      name: "Solar Bloom",
      icon: "giftOfLife",
      description:
        "Heals her and allies for {11} in a {2.5 m} radius up to {9 m} away. Hold {0.8 s} to heal {16} in {3.5 m}. Excess gives up to {7} [shield]. {2} charges, one every {6 s}.",
      details: [
        "It heals her only if she stands in the circle: aim it between her and an ally.",
        "Let go early, it is the small heal. At full charge it goes off by itself.",
        "Her disc in the circle is healed as an ally is, but gets no [shield].",
        "The small heal's excess gives [shield] too. A stronger [shield] stays in place.",
      ],
      cooldown: BLOOM_COOLDOWN,
      uses: 2,
      ex: comet,
      castTime: 0.25,
      castMoveMultiplier: 0.45,
      maxRange: 9,
      radius: 2.5,
      delay: 0,
      allies: {
        heal: 11,
        // 16 (was 22, when it cost her 10 health): free, it was worth waiting for every time.
        bloom: { time: 0.8, heal: 16, radius: 3.5, shield: 7, duration: 2 },
        companion: true,
      },
      onHit: { damage: 0 },
      color: blue,
      sfx: { cast: "sun_gather", fire: "sun_bloom" },
    },
    mobility: {
      // Battlerite's Intervene (Ulric): through a friend it heals both and comes back, through anybody it charges the
      // hammer. Her hammer lying where she threw it is a friend to it, so the kit turns over in a duel too.
      kind: "scurry",
      vfx: { code: "solara_sun" },
      id: "solara.rise",
      name: "Sunrise",
      icon: "sunrise",
      description:
        "Dashes up to {7 m} through everyone, *Immaterial*: enemies take {10 damage}, an ally and she heal {8}. An ally on the way resets it. Then *Sun Sweep* is [empowered].",
      details: [
        "Her thrown hammer counts as an ally: a dash through it heals her and resets *Sunrise*. Her disc is only healed.",
        "The same ally, or the hammer, resets it again only after {4 s}. They are still healed each time.",
        "Touching a body is enough to count as passing it. The dash ends at the cursor, but goes at least {3 m}.",
        "Passing through the orb or an enemy's R hurts them and gives [empowered] too.",
        "Only walls and obstacles stop it: not the orb, nor what an R has left standing.",
      ],
      // Out of reach the whole way (the owner's call): the orb and every body on it are gone through.
      immaterial: { phase: "travel", skipStart: 0, skipEnd: 0 },
      minRange: 3,
      maxRange: 7,
      duration: 0.35,
      cooldown: RISE_COOLDOWN,
      ex: sunfall,
      through: { onHit: { damage: 10 }, allies: { heal: 8 }, companion: true, weapon: true, again: AGAIN, empowers: true },
      color: sun,
      sfx: { fire: "sun_land" },
    },
    q: {
      kind: "buff",
      vfx: { code: "solara_sun" },
      id: "solara.cover",
      name: "I've Got You",
      icon: "solarCover",
      cooldown: 10,
      description: "An ally takes {40%} less damage for {2.5 s}. Range {8 m}, the link breaks beyond {11 m}. On herself, a [shield] of {18} for {2 s}.",
      details: [
        "Goes to whoever is nearest the cursor: an ally in range or herself. An ally gets no [shield].",
        "The ally's own [shield] is spent first; only the rest is made less. She pays nothing for it.",
        "Beside her disc both work: the disc takes its half of what the link has left.",
        "A broken link does not come back when they close in again.",
      ],
      radius: 0,
      target: { range: 8 },
      ward: { share: 0.4, range: 11, duration: 2.5 },
      status: [{ id: "shield", duration: 2, amount: 18 }],
      color: light,
      sfx: { fire: "sun_guard" },
    },
    e: {
      kind: "groundAoe",
      vfx: { code: "solara_sun" },
      id: "solara.flare",
      name: "Solar Flare",
      icon: "solarFlare",
      description:
        "Cast for {0.25 s}. After {0.5 s}, a flash up to {9 m} away deals {10 damage} within {2.5 m} and [blind] for {1.5 s} (sight {2.5 m}).",
      details: [
        "The spot is set when the wind-up ends: enemies have {0.5 s} to step out.",
        "The orb and an enemy's R in the flash take the damage too.",
      ],
      maxRange: 9,
      radius: 2.5,
      castTime: 0.25,
      castMoveMultiplier: 0.35,
      delay: 0.5,
      cooldown: 8,
      onHit: { damage: 10, status: [{ id: "blind", duration: 1.5, amount: 2.5 }] },
      color: light,
      sfx: { cast: "sun_gather", fire: "sun_flare", hit: "sun_touch" },
    },
    companion: {
      kind: "companionCommand",
      vfx: { code: "solara_sun" },
      id: "solara.disc",
      name: "Second Sun",
      icon: "secondSun",
      cooldown: 13,
      energyCost: 25,
      description: "Sends her disc up to {8 m} for {7 s}. It links to allies and her within {4 m} and takes {50%} of their damage on its own {35 health}.",
      details: [
        "A [shield] is spent first: the disc takes its share of what gets past it.",
        "*Solar Bloom* and *Sunrise* heal it. It cannot be given a [shield].",
        "If its share is more than the health it has left, the rest stays with whoever was hit.",
        "Enemies can strike it too. Destroyed, it adds no wait: only this button's cooldown.",
        "It does not block the way.",
      ],
      color: sun,
      sfx: { fire: "sun_disc", recall: "sun_return" },
    },
    ultimate: {
      // Dota's Dawnbreaker (Solar Guardian): to a friend wherever they are, and down beside them.
      kind: "leap",
      vfx: { code: "solara_sun" },
      id: "solara.dawn",
      name: "Second Dawn",
      icon: "secondDawn",
      cooldown: 0,
      energyCost: 100,
      description:
        "After {0.75 s} flies to an ally anywhere, *Airborne* for {0.5 s}. Within {6 m} allies heal {15}, they and she get [shield] {25} for {2.5 s}, enemies take {25 damage} and *Knockback* {5 m}.",
      details: [
        "The ally nearest the cursor. With the cursor within {2.5 m} of her, or no ally left, she lands where she stood.",
        "The ally is chosen when the wind-up ends, and the landing stays where it was marked then.",
        "Whole within {1.5 m} of the landing, less further out: {6} healing, {10 damage} and {2.5 m} at the edge.",
        "The [shield] is the same anywhere in the circle. The landing does not heal her.",
        "The orb and an enemy's R are hit too. A hammer thrown with *Comet* stays where it lies.",
      ],
      castTime: 0.75,
      castMoveMultiplier: 0,
      maxRange: 0,
      duration: 0.5,
      toAlly: { self: 2.5 },
      landing: {
        radius: 6,
        onHit: { damage: 25, knockback: { distance: 5, duration: 0.3 } },
        heal: 15,
        edge: { from: 1.5, onHit: { damage: 10, knockback: { distance: 2.5, duration: 0.2 } }, heal: 6 },
        allies: [{ id: "shield", amount: 25, duration: 2.5 }],
        cratePush: 10,
      },
      color: sun,
      sfx: { cast: "ult_cast", fire: "leap", hit: "second_dawn" },
    },
  },
};
