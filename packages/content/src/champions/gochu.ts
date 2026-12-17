import { kimchiJar } from "../companions.ts";
import type { Champion, ConeAbility, DashAbility } from "../types.ts";
import { rules } from "../arena.ts";

const CHILI = "#ff5c8a";
const BROTH = "#ff3d73";

const pinchToss: ConeAbility = {
  kind: "cone",
  id: "gochu.pinchToss",
  name: "Pinch Toss",
  description: "Grabs an enemy ahead ({2.8 m}): {14 damage}, and throws them over himself, {3 m} behind him. The *Kimchi Jar* he throws {7 m}: {12 damage} and [stun] for {0.6 s} to the first enemy hit.",
  icon: "spicycrab",
  // At 12 damage on 8 s he lost to almost everyone in a bot batch.
  cooldown: 7,
  castTime: 0.2,
  castMoveMultiplier: 0.6,
  range: 2.8,
  halfAngleDeg: 40,
  // A throw: the orb is thrown over him too, and whatever a shove moves of the other side (a companion that can be
  // shoved), as the enemy is.
  onHit: { damage: 14, knockback: { distance: 0, duration: 0.25, over: 2.8 } },
  // His jar in the cone is thrown over him too (the jar's `toss`).
  tossesCompanion: true,
  cratePush: 9,
  color: CHILI,
  // In code (vfx/gochu/pinch.ts: both claws heat up, the jaws close, sparks follow the throw).
  vfx: { code: "gochu_toss" },
  sfx: { cast: "sizzle", fire: "claw_grab", hit: "claw_catch" },
};

/**
 * Pinch Toss's EX, of another kind: a slide forward that catches the first body in its way and throws it over him,
 * 1.5 m further than the plain toss (a charge whose hit throws over: DashAbility, OnHit.knockback.over).
 */
const crabSlide: DashAbility = {
  kind: "dash",
  id: "gochu.pinchToss.ex",
  name: "Crab Slide",
  description: "Slides up to {4 m} ahead. The first enemy in his way: {14 damage}, and thrown over him, {4.5 m} behind him.",
  icon: pinchToss.icon,
  cooldown: pinchToss.cooldown,
  energyCost: rules.energy.exCost,
  castTime: pinchToss.castTime,
  castMoveMultiplier: pinchToss.castMoveMultiplier,
  minRange: 1.5,
  maxRange: 4,
  duration: 0.25,
  onHit: { damage: 14, knockback: { distance: 0, duration: 0.3, over: 4.3 } },
  cratePush: 9,
  color: CHILI,
  vfx: pinchToss.vfx,
  sfx: pinchToss.sfx,
};

/**
 * Agile, elusive chili-crab skirmisher who escaped the boiling pot. Plays by ambush: burns from range, vanishes in
 * broth steam, comes out with an empowered pinch and slips away sideways. His Kimchi Jar is a place to hide in and a thing
 * to throw; his shove is the Pinch Toss that throws a foe over him into what is behind him.
 */
export const gochu: Champion = {
  id: "gochu",
  name: "Gochu",
  role: "Crab infiltrator · melee",
  blurb: "A rebel crab who escaped the boiling pot: vanishes in broth steam, strikes from ambush and scuttles off sideways on a spicy trail.",
  playable: true,
  stats: { hp: 195, radius: 0.7 },
  color: CHILI,
  particles: ["#ff8fb3", "#b8144a"],
  companion: kimchiJar,
  bot: { style: "melee", keepRange: { min: 1.6, max: 2.5 } },
  abilities: {
    primary: {
      kind: "cone",
      id: "gochu.searClaw",
      name: "Sear Claw",
      description: "Two quick pinches within {3 m}, {7 damage} each, then a blow of both claws: {14 damage}. The first pinch out of *Broth Steam* is an ambush: {20 damage} and a {45%} [slow] for {1 s}.",
      icon: "claw",
      // A run of three after Battlerite's Jamila: right claw, left claw, then both at once on a longer wind-up (the
      // pause before it is the read). 28 a run of three in about 1.5 s, the old single pinch's rate. Every number is in
      // the training range's Kit table, to set the timings by hand.
      cooldown: 0.25,
      castTime: 0.15,
      // The melee basic attack's moment after it (rules.afterCast), written out to be set in the Kit table.
      recovery: 0.25,
      castMoveMultiplier: 0.85,
      range: 3,
      halfAngleDeg: 55,
      onHit: { damage: 7 },
      combo: { every: 3, window: 1.2, castTime: 0.45, onHit: { damage: 14 } },
      empoweredOnHit: { damage: 20, status: [{ id: "slow", duration: 1.0, amount: 0.45 }] },
      cratePush: 5,
      color: CHILI,
      // In code (vfx/gochu/pinch.ts: two jaws closing, a snap, a sear and steam; the ambush hotter).
      vfx: { code: "gochu_claw" },
      sfx: { cast: "windup_swing", fire: "claw", hit: "sizzle" },
    },
    secondary: {
      kind: "projectile",
      id: "gochu.tteokbokki",
      name: "Spicy Tteokbokki",
      description: "Throws a scalding tteokbokki ({12.5 m}). Where it hits an enemy or a wall, all enemies within {2 m}: {14 damage} and [burn] for {3 s} ({4 damage} a second).",
      icon: "tteok",
      // The heavy hit (ADR 0062), and the one RMB that splashes (the owner's call): it bursts where it stops on an
      // enemy or a wall, so a group or a body against cover all burn. An area hit carries less than a single one: 14 and
      // the burn (26 a target) under the status row's 30. Slower than a mage's shot (36 m/s, not 38–48): he is melee,
      // and his ranged hit is not to be better than Pyra's.
      cooldown: 6,
      castTime: 0.6,
      castMoveMultiplier: 0.2,
      speed: 36,
      range: 12.5,
      radius: 0.4,
      onHit: { damage: 14, status: [{ id: "burn", duration: 3, amount: 4 }] },
      splash: { radius: 2 },
      throughCompanion: { kind: "spill" },
      visual: { core: "#fff0d6", glow: "#ff4f79", size: 0.28, heavy: true },
      cratePush: 4,
      color: CHILI,
      // In code (vfx/gochu/tteokbokki.ts: the glazed cake, a ribbon of heat, a splat of sauce).
      vfx: { code: "gochu_tteok" },
      sfx: { cast: "sizzle", fire: "broth_cast", hit: "brine" },
    },
    mobility: {
      kind: "scurry",
      id: "gochu.scuttle",
      sfx: { fire: "scuttle" },
      // Immaterial frames (ADR 0047): a scuttle that only gets away: out of reach in the middle of it.
      immaterial: { phase: "travel", skipStart: 0.05, skipEnd: 0.05 },
      name: "Side Scuttle",
      description: "Dashes {3 m} to {8 m}, slipping past fighters, *Immaterial* on the way. Leaves a chili trail for {3 s}: [slow] and [burn] every {0.5 s}.",
      icon: "scuttle",
      cooldown: 6,
      recovery: 0.1,
      // Into his standing jar, he goes in (the jar's `hide`).
      hidesInCompanion: true,
      // No shield of its own (wave C of the Space pass): what he dives in with is his jar and his trail.
      minRange: 3,
      maxRange: 8,
      duration: 0.28,
      trail: {
        count: 3,
        zone: {
          radius: 1.3,
          duration: 3.0,
          tickInterval: 0.5,
          // No damage of its own: a floor to keep off, its slow and burn are what it does.
          onTick: { damage: 0, status: [{ id: "slow", duration: 0.6, amount: 0.25 }, { id: "burn", duration: 1.5, amount: 3 }] },
          color: CHILI,
        },
      },
      color: CHILI,
      // In code (vfx/gochu/scuttle.ts: a glossy strip of chili sauce laid down behind him).
      vfx: { code: "gochu_scuttle" },
    },
    q: {
      kind: "veil",
      id: "gochu.brothSteam",
      sfx: { fire: "steam" },
      name: "Broth Steam",
      description: "[veil] for {2.5 s}: unseen by enemies however close, runs at {120%} speed, and the next pinch is an ambush ([empowered]). Any ability or direct hit ends the veil.",
      icon: "steam",
      cooldown: 9,
      duration: 2.5,
      moveMultiplier: 1.2,
      color: "#ffe3ec",
      // In code (vfx/gochu/steam.ts): a cloud where he vanished, a wake of steam.
      vfx: { code: "gochu_steam" },
    },
    e: { ...pinchToss, ex: crabSlide },
    companion: {
      kind: "companionCommand",
      id: "gochu.kimchiJar",
      name: "Kimchi Jar",
      description: "Throws a jar up to {8 m}: cover for {4 s}. *Side Scuttle* into it hides him untouched, healing {4} every {0.5 s}; Space again climbs out in *Broth Steam*. Broken, it spills brine.",
      icon: "kimchi",
      cooldown: 12,
      energyCost: 25,
      color: CHILI,
      // In code (vfx/gochu/jar.ts, the jar's own effects).
      vfx: { code: "gochu_jar" },
      sfx: { fire: "jar_lid" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "gochu.crabRamen",
      name: "Crab Ramen",
      description: "Cast for {0.3 s}. After {0.8 s}, a pot lands up to {11 m} away for {28 damage} and [burn] within {3.4 m}. Broth lasts {3.5 s}: {6 damage} every {0.5 s}, [slow] and [burn].",
      icon: "ramen",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.3,
      castMoveMultiplier: 0,
      maxRange: 11,
      radius: 3.4,
      delay: 0.8,
      onHit: { damage: 28, status: [{ id: "burn", duration: 3, amount: 5 }] },
      cratePush: 9,
      falling: true,
      leaveZone: {
        radius: 3.4,
        duration: 3.5,
        tickInterval: 0.5,
        onTick: { damage: 6, status: [{ id: "slow", duration: 0.7, amount: 0.35 }, { id: "burn", duration: 2, amount: 4 }] },
        color: BROTH,
      },
      color: BROTH,
      // In code (vfx/gochu/crabRamen.ts: a pot of cast iron falls, rings count down, the broth pool).
      vfx: { code: "gochu_ramen" },
      sfx: { cast: "ult_cast", fire: "broth_cast", hit: "boil" },
    },
  },
};
