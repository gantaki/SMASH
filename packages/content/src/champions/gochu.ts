import { kimchiJar } from "../companions.ts";
import type { Champion, VeilAbility } from "../types.ts";
import { withEx } from "./ex.ts";

const CHILI = "#ff5c8a";
const BROTH = "#ff3d73";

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
  stats: { hp: 180, radius: 0.7 },
  color: CHILI,
  particles: ["#ff8fb3", "#b8144a"],
  companion: kimchiJar,
  bot: { style: "melee", keepRange: { min: 1.6, max: 2.5 } },
  abilities: {
    primary: {
      kind: "cone",
      id: "gochu.searClaw",
      name: "Sear Claw",
      description: "A quick pinch: {10 damage}. The first pinch out of *Broth Steam* is an ambush: {20 damage} and a {45%} [slow] for {1 s}.",
      icon: "claw",
      cooldown: 0.3,
      castTime: 0.25,
      castMoveMultiplier: 0.85,
      range: 2.75,
      halfAngleDeg: 55,
      onHit: { damage: 10 },
      empoweredOnHit: { damage: 20, status: [{ id: "slow", duration: 1.0, amount: 0.45 }] },
      cratePush: 5,
      color: CHILI,
      // In code (vfx/gochu/pinch.ts: two jaws closing, a snap, a sear and steam; the ambush hotter).
      vfx: { code: "gochu_claw" },
      sfx: { cast: "windup_swing", fire: "cleave", hit: "fire_hit" },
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
      sfx: { cast: "windup_fire", fire: "fire_bolt", hit: "fire_explosion" },
    },
    mobility: {
      kind: "scurry",
      id: "gochu.scuttle",
      // Immaterial frames (ADR 0047): a scuttle that only gets away: out of reach in the middle of it.
      immaterial: { phase: "travel", skipStart: 0.05, skipEnd: 0.05 },
      name: "Side Scuttle",
      description: "Dashes {3 m} to {7 m}, slipping past fighters, *Immaterial* on the way, with a [shield] of {20} for {2 s}. Leaves a chili trail for {3 s}: [slow] and [burn] every {0.5 s}.",
      icon: "scuttle",
      cooldown: 7,
      recovery: 0.1,
      // Into his standing jar, he goes in (the jar's `hide`).
      hidesInCompanion: true,
      // His shell: what he dives in with is a shield, not health.
      self: [{ id: "shield", duration: 2, amount: 20 }],
      minRange: 3,
      maxRange: 7,
      duration: 0.28,
      trail: {
        count: 3,
        zone: {
          radius: 1.5,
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
      sfx: { fire: "leap" },
    },
    q: withEx<VeilAbility>(
      {
        kind: "veil",
        id: "gochu.brothSteam",
        name: "Broth Steam",
        description: "[veil] for {2.2 s}: unseen by enemies farther than {2.5 m}, runs at {125%} speed, and the next pinch is an ambush ([empowered]). Any ability or direct hit ends it.",
        icon: "steam",
        cooldown: 9,
        duration: 2.2,
        moveMultiplier: 1.25,
        revealRange: 2.5,
        empowerDuration: 3.5,
        color: "#ffe3ec",
        // In code (vfx/gochu/steam.ts): a cloud where he vanished, a wake of steam; Pepper Ambush's chili and haze.
        vfx: { code: "gochu_steam" },
        sfx: { fire: "counter_stance" },
      },
      {
        id: "gochu.brothSteam.ex",
        name: "Pepper Ambush",
        description: "As *Broth Steam*, but its ambush pinch deals {18 damage} and [blind] for {2.5 s} instead: they see only {4 m}.",
        // Was the Crab Ambush, a lunge that shoved: with Pinch Toss on E it would be his second shove (ADR 0021). Less
        // damage than the ambush pinch, and a blind: for a second veil, or for a jar they do not see coming.
        ambush: { damage: 18, status: [{ id: "blind", duration: 2.5, amount: 4 }] },
      },
    ),
    e: {
      kind: "cone",
      id: "gochu.pinchToss",
      name: "Pinch Toss",
      description: "Grabs an enemy ahead ({3 m}): {14 damage}, and throws them over himself, {3 m} behind him. The *Kimchi Jar* he throws {7 m}: {12 damage} and [stun] for {0.6 s} to the first enemy hit.",
      icon: "spicycrab",
      // At 12 damage on 8 s he lost to almost everyone in a bot batch.
      cooldown: 7,
      castTime: 0.2,
      castMoveMultiplier: 0.6,
      range: 2.8,
      halfAngleDeg: 40,
      onHit: { damage: 14, knockback: { distance: 0, duration: 0.25, over: 2.8 } },
      // His jar in the cone is thrown over him too (the jar's `toss`).
      tossesCompanion: true,
      cratePush: 9,
      color: CHILI,
      // In code (vfx/gochu/pinch.ts: both claws heat up, the jaws close, sparks follow the throw).
      vfx: { code: "gochu_toss" },
      sfx: { cast: "windup_swing", fire: "shield_bash", hit: "heavy_hit" },
    },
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
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "groundAoe",
      id: "gochu.crabRamen",
      name: "Crab Ramen",
      description: "After {0.8 s}, a boiling pot lands up to {11 m} away: {28 damage} and [burn] within {3.5 m}. The broth pool stays {3.5 s}: {6 damage} every {0.5 s}, [slow] and [burn].",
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
      sfx: { cast: "ult_cast", fire: "meteor_fall", hit: "fire_explosion" },
    },
  },
};
