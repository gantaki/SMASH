import { ticker } from "../companions.ts";
import type { Champion, CompanionInteraction, MagazineSpec, ProjectileAbility, ProjectileSpec } from "../types.ts";
import { withEx } from "./ex.ts";

const PATINA = "#40d9a0";
const BRASS = "#d9b358";
const POWDER = "#fff3c4";

/**
 * The drum of her revolver: six rounds, 1.2 s to reload, topped up when she has not fired for as long (never sooner:
 * stopping one round short would beat emptying it).
 * It runs hotter as it empties: the first round out of a full drum is a tap, the last one is the shot to fear. 33 a
 * drum, a little less than six sixes; what changed is that every pip says something to both players. A fresh drum starts cold,
 * whatever filled it: the reload, a pause, or the Kickback.
 */
const DRUM: MagazineSpec = { rounds: 6, reload: 1.2, idle: 1.2, damage: [3, 4, 5, 6, 7, 8] };

/**
 * What her bullets do to her own Ticker: they knock it on along the shot, a meter and a half a bullet, without waking
 * it. A drum walks it nine meters: the mine goes where she shoots it.
 */
const NUDGE: CompanionInteraction = { kind: "nudge", distance: 1.5, speed: 14 };

/**
 * One revolver bullet: fast and narrow, and like every basic attack it does not slow. Her way of keeping a distance is
 * the Kickback.
 */
const BULLET: ProjectileSpec = {
  speed: 36,
  range: 9,
  // Ranged basic shots are 0.3–0.44 m: a playtest found thinner ones too hard to land.
  radius: 0.3,
  // The first round of the drum; the rest are in DRUM.damage.
  onHit: { damage: 3 },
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
  name: "Tala",
  role: "Clockwork sheriff · ranged",
  blurb: "Fires six shots before reloading. Blasts foes into walls and shoots her mine to move it.",
  playable: true,
  stats: { hp: 180, radius: 0.7 },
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
        description: "Each of {6} shots ({9 m}) hits harder, from {3 damage} to {8 damage}. Empty drum starts [reload] for {1.2 s}. A {1.2 s} pause also reloads and resets to {3 damage}.",
        details: [
          "Missed shots count too: the next one still hits harder.",
          "The pause goes on while she uses other abilities.",
          "[reload] shuts only this button. *Kickback* fills the drum at once, *Overwind* spends it.",
          "A bullet through her *Ticker* pushes it {1.5 m} without waking it and flies on.",
        ],
        icon: "bullet",
        // A shot every 0.14 s: the drum is out in under a second.
        cooldown: 0.1,
        castTime: 0.04,
        castMoveMultiplier: 0.2,
        ...BULLET,
        magazine: DRUM,
        throughCompanion: NUDGE,
        color: BRASS,
        sfx: { fire: "brass_1", hit: "brass_hit" },
        vfx: { fire: "tally_six_fire", hit: "tally_six_hit", code: "tally_six" },
      },
      {
        id: "tally.sixShooter.ex",
        name: "Fanfire",
        range: 8.5,
        description: "As *Six-Shooter*, but all bullets left fire at once, {6°} apart, each enemy hit once: {8 damage}, *Knockback* {4.5 m} point-blank, down to a {weak} {1.5 m} at {8.5 m}. Empties the drum.",
        details: [
          "The more rounds are left, the wider the fan. The damage does not grow with them.",
          "The full *Knockback* is within {2 m} of her.",
          "It does not start on an empty drum. The whole fan pushes the *Ticker* once, {1.5 m}.",
        ],
        // A beat longer than a single shot: the whole drum is a blow worth seeing coming.
        castTime: 0.25,
        castMoveMultiplier: 0,
        // The drum is full again 1.2 s later: without a timer of its own, every reload would be another blast.
        exCooldown: 6,
        // One blast, however many bullets of it touch a target: it is a shove, not six hits. The more rounds were
        // left, the wider it is.
        fan: { count: DRUM.rounds, spreadDeg: 6, onePerTarget: true },
        unload: true,
        // Hardest at the muzzle: point-blank it throws further than anything of hers, at the end of its reach it nudges.
        onHit: { damage: 8, knockback: { distance: 4.5, duration: 0.25, falloff: { from: 2, to: 8.5, min: 1.5 } } },
        sfx: { cast: "overwind", fire: "fan_report", hit: "brass_hit" },
        vfx: { fire: "tally_fanfire", hit: "tally_six_hit", code: "tally_six" },
      },
    ),
    secondary: {
      kind: "projectile",
      id: "tally.longshot",
      name: "Longshot",
      description: "A {0.9 s} wind-up, then a shot ({17 m}, {28 damage}). Pierces up to {2} enemies, crates or wood, losing {7 damage} per hit. Detonates her *Ticker*.",
      details: [
        "It still hits the third thing in its way, and stops there. Stone, concrete and walls raised by abilities stop it at once.",
        "The *Ticker* goes off even before it wakes, and the shot flies on with no loss.",
        "The orb and an enemy's R are pierced as enemies are.",
        "It does not push or slow.",
      ],
      icon: "longshot",
      // The heavy hit with nothing else on it (ADR 0062): 28 and a pierce on 6 s (was 7). Its 17 m is past the budget's
      // 12–14 on purpose: a rifle, paid for with the longest wind-up, standing still.
      cooldown: 6,
      castTime: 0.9,
      // She stands still to aim it.
      castMoveMultiplier: 0,
      speed: 48,
      range: 17,
      radius: 0.35,
      onHit: { damage: 28 },
      // Through two things and into a third: 28, 21, 14.
      pierce: { count: 2, damageLoss: 7 },
      // Her own mine in its way goes off at once: the rifle's long wind-up is all the warning that needs.
      throughCompanion: { kind: "detonate" },
      visual: { core: POWDER, glow: PATINA, size: 0.12, heavy: true, shape: "bullet", length: 3.6 },
      cratePush: 6,
      color: PATINA,
      sfx: { cast: "long_draw", fire: "long_report", hit: "heavy_hit" },
      vfx: { cast: "tally_rifle_aim", fire: "tally_longshot_fire", loop: "tally_longshot_loop", hit: "tally_longshot_hit", code: "tally_longshot" },
    },
    mobility: {
      kind: "recoil",
      id: "tally.kickback",
      // Immaterial frames (ADR 0047): thrown back out of reach in the middle of the jump (the blast ahead is before it).
      immaterial: { phase: "travel", skipStart: 0.05, skipEnd: 0.05 },
      name: "Kickback",
      description: "A {0.2 s} wind-up, then a blast ({3.5 m}, {8 damage}, *Knockback* {3 m}). Jumps {7 m} back over walls, *Immaterial* midway, and reloads. Pushes *Ticker* forward on hit.",
      details: [
        "She jumps straight away from the cursor, always the full {7 m} unless the arena ends sooner.",
        "The drum is full even in the middle of a [reload], and starts from {3 damage} again.",
        "The *Ticker* in the blast flies {6 m}, already awake, and goes off on the first enemy in its way.",
        "The jump can stretch the *Lasso* past {8 m}: the wire snaps and the enemy gets [root].",
      ],
      icon: "kickback",
      cooldown: 8,
      // A beat to read: the cone and her way back are drawn on the ground, and it can be interrupted.
      castTime: 0.2,
      castMoveMultiplier: 0.6,
      recovery: 0.1,
      // Back through the air in an arc, over anything behind her, a tall wall included.
      arc: true,
      distance: 7,
      duration: 0.4,
      cone: { range: 3.5, halfAngleDeg: 35, onHit: { damage: 8, knockback: { distance: 3, duration: 0.2 } } },
      cratePush: 8,
      reloads: true,
      kicksCompanion: true,
      color: BRASS,
      sfx: { cast: "windup_bash", fire: "kickback", hit: "heavy_hit" },
      vfx: { fire: "tally_kickback", code: "tally_kickback" },
    },
    q: {
      kind: "buff",
      id: "tally.overwind",
      sfx: { fire: "overwind" },
      name: "Overwind",
      description: "Removes control and debuffs from her, then spends the rounds left in the drum: [haste] {35%} for {0.4 s} per round ({2.4 s} on a full drum). The drum then reloads.",
      details: [
        "It takes off [slow], [root], [blind], [burn] and the like. Under a [stun], a [silence] or a [fear] it cannot be pressed.",
        "It needs at least one round in the drum.",
        "*Kickback* right after it fills the drum and ends the [reload], and the [haste] stays.",
      ],
      icon: "overwind",
      cooldown: 8.9,
      radius: 0,
      // Written for a full drum; what she gets is 0.4 s a round (spendsMagazine).
      status: [{ id: "haste", amount: 0.35, duration: 2.4 }],
      cleanse: true,
      spendsMagazine: { perRound: 0.4 },
      color: PATINA,
      vfx: { fire: "tally_overwind", code: "tally_overwind" },
    },
    e: {
      kind: "projectile",
      id: "tally.lasso",
      name: "Lasso",
      description: "A wire lasso ({9 m}). The first enemy it hits: {4 damage}, [tied] to her for {2 s} by {8 m} of wire. Further from her than that, the wire snaps: [root] for {0.75 s}.",
      details: [
        "The length is measured from her: her own *Kickback* or a shove on the enemy can snap the wire too.",
        "On the wire the enemy walks, attacks and casts freely. Walls do not cut it.",
        "The orb or an enemy's R in the way takes the damage and stops the lasso.",
        "If the time runs out or she dies, it ends with no [root].",
      ],
      icon: "net",
      cooldown: 9,
      castTime: 0.25,
      castMoveMultiplier: 0.1,
      // The sheriff ropes the runner: for two seconds the catch stays inside her revolver's 9 m, or is pulled up short
      // (a root earned by the enemy's own move, the control budget's rule 4). Her own Kickback away snaps it too: lasso,
      // then jump back, and the catch is held where it stood. It was a net, a plain 1 s root.
      speed: 34,
      range: 9,
      radius: 0.35,
      onHit: { damage: 4, status: [{ id: "tied", duration: 2, amount: 8, snap: { id: "root", duration: 0.75 } }] },
      visual: { core: "#e8e2c8", glow: BRASS, size: 0.3 },
      cratePush: 2,
      color: BRASS,
      sfx: { fire: "cable_throw", hit: "cable_catch" },
      // Drawn in code: the coiled loop in flight, the wire to her while it holds, and its snap.
      vfx: { code: "tally_lasso" },
    },
    companion: {
      kind: "companionCommand",
      id: "tally.ticker",
      name: "Ticker",
      description: "Thrown up to {9 m}, the *Ticker* waits {0.5 s}, then chases an enemy within {3 m}; blows up on touch or in {3 s}: {16 damage} within {2.2 m}, *Knockback* {3 m}. Bullets push it.",
      details: [
        "A bullet pushes it {1.5 m}, a *Drumfire* shot {2.5 m}. *Kickback* sends it {6 m}, awake. *Longshot* sets it off at once.",
        "It has {30 health}. Destroyed in time, it does not blow up.",
        "It chases only champions, but goes off on touching an enemy's R too.",
        "With nobody within {3 m} it waits, and blows up when its time is over.",
        "The blast does not hurt her or her allies. Crates and wooden walls take {40 damage}.",
      ],
      icon: "ticker",
      cooldown: 10,
      energyCost: 25,
      color: BRASS,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "projectile",
      id: "tally.drumfire",
      name: "Drumfire",
      description: "A {0.4 s} wind-up. Re-aim each of {4} shots ({14 m}, {0.35 s} apart) for {14 damage} and fading {50%} [slow]. Last shot: {20 damage} and *Knockback* {4 m}.",
      details: [
        "She stands still for the whole volley. A [stun], a [silence], a strong shove or C ends it early; the energy is not returned.",
        "Each of the first three shots starts the [slow] over, for {1 s}. The last one does not slow.",
        "Each shot pushes her *Ticker* {2.5 m} and flies on.",
        "The shots do not pierce: the first enemy or cover stops them.",
      ],
      icon: "drumfire",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.4,
      castMoveMultiplier: 0,
      speed: 34,
      range: 14,
      // Wide slugs: the owner's number.
      radius: 0.5,
      // Three to pin, the fourth throws: one slam at the end, not four in a row against the same wall.
      burst: { count: 4, interval: 0.35, last: { damage: 20, knockback: { distance: 4, duration: 0.25 } } },
      onHit: { damage: 14, status: [{ id: "slow", amount: 0.5, duration: 1, fading: true }] },
      visual: { core: POWDER, glow: BRASS, size: 0.075, heavy: true, shape: "bullet", length: 1.8 },
      cratePush: 8,
      // A slug sends her mine further than a bullet does.
      throughCompanion: { kind: "nudge", distance: 2.5, speed: 16 },
      color: BRASS,
      sfx: { cast: "ult_cast", fire: "drumfire", hit: "heavy_hit" },
      vfx: { cast: "tally_rifle_aim", fire: "tally_drumfire_fire", loop: "tally_drumfire_loop", hit: "tally_drumfire_hit", lastHit: "tally_drumfire_last_hit", code: "tally_drumfire" },
    },
  },
};
