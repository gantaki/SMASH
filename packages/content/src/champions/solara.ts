import { rules } from "../arena.ts";
import type { Champion, CompanionDef, LeapAbility, ProjectileAbility } from "../types.ts";

const sun = "#ffcd44";
const light = "#fff6bc";
const blue = "#528cff";
/** An ally she dashes through, or her disc, gives the dash back once in this many seconds. */
const AGAIN = { wait: 4 };
const disc: CompanionDef = {
  id: "sunDisc",
  name: "Second Sun",
  hp: 35,
  radius: 0.55,
  moveSpeed: 0,
  commandSpeed: 24,
  follow: { angleDeg: 0, distance: 1 },
  flying: false,
  attack: { kind: "none" },
  color: sun,
  links: ["secondary", "q", "ultimate"],
  // A stationary aura like Trill's, spent on demand. No periodic status or triggered pulse.
  command: { kind: "sanctuary", maxRange: 8, duration: 7, radius: 4 },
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
    "*Sunfall* calls it into her hand at once. She has one hammer: no second throw until it is back.",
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
    "After {0.2 s} leaps up to {9 m}, *Airborne* for {0.6 s}, and brings the hammer down: {20 damage} within {3 m} and *Knockback* {3 m} away from the landing.",
  details: [
    "Unlike *Sunrise*, it heals nobody, and passing over an ally or her disc does nothing.",
    "A hammer thrown with *Comet* is back in her hand as she takes off.",
    "It neither gives nor spends [empowered]. The orb and an enemy's R are hit too.",
  ],
  cooldown: RISE_COOLDOWN,
  energyCost: rules.energy.dearExCost,
  castTime: 0.2,
  castMoveMultiplier: 0.3,
  maxRange: 9,
  duration: 0.6,
  recallsWeapon: true,
  landing: { radius: 3, onHit: { damage: 20, knockback: { distance: 3, duration: 0.25 } }, cratePush: 8 },
  color: sun,
  sfx: { cast: "windup_swing", fire: "leap", hit: "sun_land" },
};

export const solara: Champion = {
  id: "solara",
  name: "Solara",
  role: "Sun paladin · melee support",
  blurb:
    "Spends health to heal and protect allies. Her disc pays the cost while she’s in its light.",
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
        "Heals her and allies for {11} in a {2.5 m} radius up to {9 m} away. Hold {0.8 s}: spend {10 health} to heal {22} in {3.5 m}. Excess gives up to {7} [shield]. {2} charges, one every {6 s}.",
      details: [
        "It heals her only if she stands in the circle: aim it between her and an ally.",
        "Let go early, it is the small heal, for free. At full charge it goes off by itself.",
        "Within {4 m} of her disc, the disc pays first. The price is paid even if nobody is healed.",
        "If the price would take her last health, a full charge gives the small heal.",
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
        bloom: { time: 0.8, cost: 10, heal: 22, radius: 3.5, shield: 7, duration: 2 },
      },
      onHit: { damage: 0 },
      color: blue,
      sfx: { cast: "sun_gather", fire: "sun_bloom" },
    },
    mobility: {
      // Battlerite's Intervene (Ulric): through a friend it heals both and comes back, through anybody it charges the
      // hammer. Her disc is a friend to it, so the kit turns over in a duel too.
      kind: "scurry",
      vfx: { code: "solara_sun" },
      id: "solara.rise",
      name: "Sunrise",
      icon: "sunrise",
      description:
        "Dashes up to {7 m} through everyone, *Immaterial*: enemies take {10 damage}, an ally and she heal {8}. An ally or her disc on the way resets it. Then *Sun Sweep* is [empowered].",
      details: [
        "Her disc and her thrown hammer count as allies: a dash through one heals her and resets *Sunrise*.",
        "The same ally, the disc or the hammer, resets it again only after {4 s}. They are still healed each time.",
        "Touching a body is enough to count as passing it. The dash ends at the cursor, but goes at least {3 m}.",
        "Passing through the orb or an enemy's R hurts them and gives [empowered] too.",
        "Walls and obstacles stop it.",
      ],
      immaterial: { phase: "travel", skipStart: 0.05, skipEnd: 0.05 },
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
      description: "Takes {50%} of an ally's damage for {2.5 s}. Her disc pays first if nearby. Range {8 m}, breaks beyond {11 m}. On herself, a [shield] of {18} for {2 s}.",
      details: [
        "Goes to whoever is nearest the cursor: an ally in range or herself. An ally gets no [shield].",
        "The ally's own [shield] is spent first; only the rest is shared.",
        "Her part goes past her own [shield], but it cannot kill her: what she cannot pay stays with the ally.",
        "The disc pays if she is within {4 m} of it when the hit lands. Where the ally stands does not matter.",
        "A broken link does not come back when they close in again.",
      ],
      radius: 0,
      target: { range: 8 },
      redirect: { share: 0.5, reduction: 0, range: 11, duration: 2.5 },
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
      description: "Sends her disc up to {8 m} for {7 s}. While she is within {4 m} of it, its {35 health} pays her costs and the damage she takes for an ally first.",
      details: [
        "It pays for a charged *Solar Bloom*, for *Second Dawn* and for her part of *I've Got You*. Hits on her it does not take.",
        "With it nearby she can use them even when her own health is too low for the price.",
        "It heals and shields nobody by itself, and does not block the way.",
        "Enemies can destroy it: then it cannot be sent again for {15 s}. Spent on her costs, it adds no wait.",
      ],
      color: sun,
      sfx: { fire: "sun_disc", recall: "sun_return" },
    },
    ultimate: {
      kind: "nova",
      vfx: { code: "solara_sun" },
      id: "solara.dawn",
      name: "Second Dawn",
      icon: "secondDawn",
      cooldown: 0,
      energyCost: 100,
      description:
        "After {0.75 s}, spends {30 health}. A wave ({7 m}) cleanses allies and her, heals allies for {32}, gives her a [shield] of {23} for {3 s}. Enemies take {30 damage} and *Knockback* {5 m}.",
      details: [
        "Within {4 m} of her disc, the disc pays first.",
        "If the price would take her last health, it does not go off and spends nothing, energy included.",
        "The wave runs from where she stood at release and does not follow her. It reaches its edge in {0.4 s}.",
        "It does not heal her. The orb is hurt and pushed too.",
      ],
      castTime: 0.75,
      castMoveMultiplier: 0,
      radius: 7,
      wave: { duration: 0.4, cost: 30, heal: 32 },
      self: [{ id: "shield", amount: 23, duration: 3 }],
      // 30 (was 24, less than some heavy hits): it takes the whole bar and 30 of her own health.
      onHit: { damage: 30, knockback: { distance: 5, duration: 0.3 } },
      cratePush: 10,
      color: sun,
      sfx: { cast: "ult_cast", fire: "second_dawn" },
    },
  },
};
