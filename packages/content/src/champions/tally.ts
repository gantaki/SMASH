import { ticker } from "../companions.ts";
import type { Champion, CompanionInteraction, MagazineSpec, ProjectileAbility, ProjectileSpec } from "../types.ts";
import { withEx } from "./ex.ts";

const PATINA = "#40d9a0";
const BRASS = "#d9b358";
const POWDER = "#fff3c4";

/** The drum of her revolver: six rounds, under a second to reload, topped up when she has not fired for a moment. */
const DRUM: MagazineSpec = { rounds: 6, reload: 0.8, idle: 1 };

/**
 * What her bullets do to her own Ticker: they knock it on along the shot, a meter and a half a bullet, without waking
 * it. A drum walks it nine meters: the mine goes where she shoots it.
 */
const NUDGE: CompanionInteraction = { kind: "nudge", distance: 1.5, speed: 14 };

/**
 * One revolver bullet: fast and narrow, and it does not slow. Her way of keeping a distance is the Kickback, not the
 * basic attack: six snares in a row would never let go of whoever they hit.
 */
const BULLET: ProjectileSpec = {
  speed: 30,
  range: 9,
  radius: 0.2,
  onHit: { damage: 6 },
  // A bullet, not a ball of light: a bright point and a short tracer.
  visual: { core: POWDER, glow: BRASS, size: 0.045, shape: "bullet", length: 1.1 },
  cratePush: 0.8,
};

/**
 * Clockwork sheriff. Counts to six: six bullets, then a beat in which she cannot shoot, and everyone can see it.
 * From afar she has the rifle; up close she blasts the enemy into the wall behind them and is thrown the other way,
 * a rifle shot's length from a stunned target. She never stuns by herself, has no shield and no damage reduction:
 * her defence takes the enemy's basic attack away for a moment, and nothing else. Weak to whoever comes at her on
 * the seventh count with her Kickback spent, and to champions that outrange the revolver.
 */
export const tally: Champion = {
  id: "tally",
  name: "Tally",
  role: "Clockwork sheriff · ranged",
  blurb: "Six bullets, then a beat to reload. Blasts a foe into the wall and is thrown back a rifle shot away; her guns herd a wind-up mine.",
  playable: true,
  stats: { hp: 180, moveSpeed: 6, radius: 0.7, weight: 0.95 },
  color: PATINA,
  particles: ["#c8ffe9", "#14694e"],
  companion: ticker,
  bot: { style: "ranged", keepRange: { min: 5, max: 8 } },
  abilities: {
    primary: withEx<ProjectileAbility>(
      {
        kind: "projectile",
        id: "tally.sixShooter",
        name: "Six-Shooter",
        description: "A drum of {6} fast bullets ({9 m}): {6 damage} each. Empty, it takes {0.8 s} to fill again ([reload]): no basic attack meanwhile. *Kickback* fills it at once.",
        icon: "bullet",
        // A shot every 0.18 s: the drum is out in about a second.
        cooldown: 0.1,
        castTime: 0.08,
        castMoveMultiplier: 0.7,
        ...BULLET,
        magazine: DRUM,
        throughCompanion: NUDGE,
        color: BRASS,
        sfx: { fire: "wisp_shot", hit: "blade_hit" },
      },
      {
        id: "tally.sixShooter.ex",
        name: "Fanfire",
        description: "Fans the hammer: every bullet left at once, {6°} apart ({9 m}), one hit a foe: {8 damage} and *Knockback*, {4.5 m} point-blank down to {1.5 m} at full reach. Empties the drum.",
        // A beat longer than a single shot: the whole drum is a blow worth seeing coming.
        castTime: 0.25,
        castMoveMultiplier: 0.5,
        // One blast, however many bullets of it touch a target: it is a shove, not six hits. The more rounds were
        // left, the wider it is.
        fan: { count: DRUM.rounds, spreadDeg: 6, onePerTarget: true },
        unload: true,
        // Hardest at the muzzle: point-blank it throws further than anything of hers, at the end of its reach it nudges.
        onHit: { damage: 8, knockback: { distance: 4.5, duration: 0.25, slamStun: 1, falloff: { from: 2, to: 9, min: 1.5 } } },
        sfx: { cast: "windup_fire", fire: "hook_throw", hit: "blade_hit" },
      },
    ),
    secondary: {
      kind: "projectile",
      id: "tally.longshot",
      name: "Longshot",
      description: "Shoulders the rifle for {0.8 s}, then one shot ({17 m}): {28 damage}. It goes through up to {2} foes, crates or wood barriers, {7 damage} weaker each time, and sets her *Ticker* off.",
      icon: "longshot",
      cooldown: 6,
      castTime: 0.8,
      castMoveMultiplier: 0.3,
      speed: 30,
      range: 17,
      radius: 0.25,
      onHit: { damage: 28 },
      // Through two things and into a third: 28, 21, 14.
      pierce: { count: 2, damageLoss: 7 },
      // Her own mine in its way goes off at once: the rifle's long wind-up is all the warning that needs.
      throughCompanion: { kind: "detonate" },
      visual: { core: POWDER, glow: PATINA, size: 0.07, heavy: true, shape: "bullet", length: 2.6 },
      cratePush: 6,
      color: PATINA,
      sfx: { cast: "hook_windup", fire: "hook_throw", hit: "heavy_hit" },
    },
    mobility: {
      kind: "recoil",
      id: "tally.kickback",
      name: "Kickback",
      description: "Both barrels point-blank ({3.5 m}): {8 damage} and *Knockback* {3 m}; *Wall slam*: [stun] for {1 s}. Throws her {5 m} back, fills the drum and kicks a *Ticker* in the blast on.",
      icon: "kickback",
      cooldown: 7,
      // A beat to read: the cone and her way back are drawn on the ground, and it can be interrupted.
      castTime: 0.2,
      castMoveMultiplier: 0.6,
      recovery: 0.1,
      distance: 5,
      duration: 0.25,
      cone: { range: 3.5, halfAngleDeg: 35, onHit: { damage: 8, knockback: { distance: 3, duration: 0.2, slamStun: 1 } } },
      cratePush: 8,
      reloads: true,
      kicksCompanion: true,
      color: BRASS,
      sfx: { cast: "windup_bash", fire: "shield_bash", hit: "heavy_hit" },
    },
    q: {
      kind: "projectile",
      id: "tally.wingShot",
      name: "Wing Shot",
      description: "A quick shot at the hands ({7 m}): {6 damage} and [disarm] for {1.5 s}: no basic attack, and a swing being wound up is lost. Abilities still work.",
      icon: "wingshot",
      cooldown: 9.5,
      castTime: 0.15,
      castMoveMultiplier: 0.7,
      speed: 30,
      range: 7,
      radius: 0.22,
      onHit: { damage: 6, status: [{ id: "disarm", duration: 1.5 }] },
      visual: { core: "#f2f6ff", glow: "#b9c8dc", size: 0.05, shape: "bullet", length: 1.3 },
      cratePush: 0.8,
      throughCompanion: NUDGE,
      color: "#b9c8dc",
      sfx: { cast: "windup_fire", fire: "wisp_shot", hit: "counter_trigger" },
    },
    companion: {
      kind: "companionCommand",
      id: "tally.ticker",
      name: "Ticker",
      description: "Companion. Thrown up to {9 m}, it lies {0.5 s}, then runs at a foe within {3 m} and blows up on touch or after {3 s}: {12 damage}, *Knockback* {3 m}. Her bullets knock it on.",
      icon: "ticker",
      cooldown: 6,
      energyCost: 25,
      color: BRASS,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "projectile",
      id: "tally.drumfire",
      name: "Drumfire",
      description: "Ultimate. {4} heavy slugs {0.35 s} apart, each aimed anew ({15 m}): {12 damage} and a fading [slow]. The last: {16 damage} and *Knockback* {4 m}; *Wall slam*: [stun] for {1 s}.",
      icon: "drumfire",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.4,
      castMoveMultiplier: 0.3,
      speed: 26,
      range: 15,
      radius: 0.3,
      // Three to pin, the fourth throws: one slam at the end, not four in a row against the same wall.
      burst: { count: 4, interval: 0.35, last: { damage: 16, knockback: { distance: 4, duration: 0.25, slamStun: 1 } } },
      onHit: { damage: 12, status: [{ id: "slow", amount: 0.4, duration: 1, fading: true }] },
      visual: { core: POWDER, glow: BRASS, size: 0.075, heavy: true, shape: "bullet", length: 1.8 },
      cratePush: 8,
      // A slug sends her mine further than a bullet does.
      throughCompanion: { kind: "nudge", distance: 2.5, speed: 16 },
      color: BRASS,
      sfx: { cast: "ult_cast", fire: "hook_throw", hit: "heavy_hit" },
    },
  },
};
