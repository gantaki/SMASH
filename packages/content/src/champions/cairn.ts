import { boulder } from "../companions.ts";
import type { Champion, DashAbility } from "../types.ts";
import { withEx } from "./ex.ts";

/** How long a charged Maul waits to be used before the charge is lost (and starts again). */
const CHARGE_HOLD = 30;

const MOSS = "#8fc46b";

/** Mason, melee. Rebuilds the arena to suit him (walls, a ring of walls, a rolling boulder) and drives the enemy into it. */
export const cairn: Champion = {
  id: "cairn",
  name: "Cairn",
  role: "Mason · melee",
  blurb: "Rebuilds the arena to suit himself: raises walls, opens furrows and rolls a boulder, then rams his foe into the stone he set. The toughest.",
  playable: true,
  stats: { hp: 240, radius: 0.7 },
  color: MOSS,
  particles: ["#cfe8a8", "#4f6b3a"],
  companion: boulder,
  bot: { style: "melee", keepRange: { min: 0, max: 2.3 } },
  abilities: {
    primary: {
      kind: "smash",
      id: "cairn.maul",
      name: "Maul",
      description: "Slams the ground ahead after a {0.4 s} wind-up: {16 damage}. Charged every {7 s} and by *Stoneskin*: a {0.55 s} swing, {20 damage}, [root] {0.6 s}, a wider circle. Bats a *Boulder* on.",
      icon: "maul",
      cooldown: 0.45,
      castTime: 0.4,
      castMoveMultiplier: 0.75,
      // The circle starts under his feet and reaches 3.8 m.
      distance: 2,
      radius: 1.8,
      onHit: { damage: 16 },
      // A charged blow (Battlerite's Ulric): a root that holds a foe where Ram or the Boulder can find it. With no slow
      // on a basic attack, it is also what keeps a foe in his reach, every few seconds and not every swing.
      empoweredOnHit: { damage: 20, status: [{ id: "root", duration: 0.6 }] },
      empoweredRadius: 2.2,
      // The charged blow is swung from further back (both hands, the maul behind his shoulders): a longer wind-up that
      // shows it coming, as a heavy blow should.
      empoweredCastTime: 0.55,
      charges: { every: 7, hold: CHARGE_HOLD },
      // A crate under the blow is batted away: enough to hurt whoever it reaches.
      cratePush: 10,
      // The Boulder lying there is knocked on, like a ball off a cue.
      companionPush: 6,
      color: MOSS,
      // In code (vfx/Maul.ts): the ground splits in cracks of his light, shards heave up round the edge.
      vfx: { code: "cairn_maul" },
      sfx: { cast: "windup_swing", fire: "cleave", hit: "heavy_hit" },
    },
    secondary: {
      kind: "wall",
      id: "cairn.raiseWall",
      name: "Raise Wall",
      description: "Raises a wall across the aim, {a short way} off, for {4 s} ({40} health). It blocks projectiles and can be slammed into. Up to {2} at a time.",
      icon: "wall",
      cooldown: 7.5,
      castTime: 0.35,
      castMoveMultiplier: 0.7,
      maxRange: 6,
      halfWidth: 1.5,
      halfDepth: 0.4,
      hp: 40,
      duration: 4,
      maxActive: 2,
      color: MOSS,
      // In code (vfx/RaiseWall.ts): a seam of light, the foot's cracks, dust; the wall is his stone texture (World.ts).
      vfx: { code: "cairn_wall" },
      sfx: { cast: "windup_bash", fire: "ground_slam" },
    },
    mobility: withEx<DashAbility>(
      {
        kind: "dash",
        id: "cairn.ram",
        name: "Ram",
        description: "Hold to charge: a lunge on a tap, {a short way} held for {0.9 s}, after a {0.5 s} wind-up. Carries the first enemy hit ({12 damage}) into whatever stands behind it.",
        icon: "ram",
        cooldown: 8,
        // A charge carries whoever it catches into a wall: it is announced like any other dangerous attack.
        castTime: 0.5,
        castMoveMultiplier: 0.6,
        minRange: 2,
        maxRange: 7,
        // Space held for 0.9 s from the press: the full 7 m (Landslide's 11). A tap goes 2 m once the wind-up is over.
        charge: { time: 0.9 },
        duration: 0.4,
        onHit: { damage: 12 },
        carry: { beyond: 1.5 },
        cratePush: 10,
        // A charge hits harder than the maul: the Boulder goes further.
        companionPush: 8,
        color: MOSS,
        // In code (vfx/Ram.ts): a bow wave of light, a scrape and dust; Landslide's ram of slabs.
        vfx: { code: "cairn_ram" },
        sfx: { cast: "windup_bash", fire: "leap", hit: "shield_bash" },
      },
      {
        id: "cairn.ram.ex",
        name: "Landslide",
        description: "The same held charge, up to {long range}, and no control stops him from the wind-up to the end. Carries the first enemy hit ({12 damage}) into whatever stands behind it.",
        // His way to a ranged champion: half as far again at the same speed, and a slow or a shove does not end it.
        maxRange: 11,
        duration: 0.5,
        unstoppable: true,
      },
    ),
    q: {
      kind: "brace",
      id: "cairn.stoneskin",
      name: "Stoneskin",
      description: "Stands still for {1.2 s}, taking no damage or control, then knocks everyone {around} him back for {6 damage}. The stone stays on him: a [shield] of {25} for {3.5 s}; *Maul* is charged.",
      icon: "stoneskin",
      cooldown: 10,
      duration: 1.2,
      radius: 3,
      // The stone stays on him after the stance: a shield for the second after it (December 2026); and the Maul is charged.
      self: [{ id: "shield", duration: 3.5, amount: 25 }, { id: "empowered", duration: CHARGE_HOLD }],
      onHit: { damage: 6, knockback: { distance: 3, duration: 0.18 } },
      cratePush: 8,
      color: MOSS,
      // In code (vfx/Stoneskin.ts): slabs stand round him, runes count the second, the burst throws them.
      vfx: { code: "cairn_stoneskin" },
      sfx: { fire: "counter_stance", hit: "nova" },
    },
    e: {
      kind: "faultLine",
      id: "cairn.faultLine",
      name: "Fault Line",
      description: "A shock along the ground ({long range}): {14 damage}, and enemies are thrown out to its sides. A furrow opens on the line for {3 s}: no one walks across it, shots fly over.",
      icon: "shatter",
      cooldown: 9,
      castTime: 0.45,
      castMoveMultiplier: 0.2,
      range: 10,
      hitHalfWidth: 1.2,
      onHit: { damage: 14, knockback: { distance: 2.5, duration: 0.2 } },
      // It opens once the shove (0.2 s) has carried them out of its line: nobody stands inside a furrow.
      furrow: { halfWidth: 0.4, duration: 3, opensAfter: 0.25 },
      cratePush: 6,
      color: MOSS,
      // In code (vfx/FaultLine.ts): a crack of light, slabs heaving; the furrow drawn as a trench with light on its floor.
      vfx: { code: "cairn_fault" },
      sfx: { cast: "windup_bash", fire: "ground_slam", hit: "stone_break" },
    },
    companion: {
      kind: "companionCommand",
      id: "cairn.boulder",
      name: "Boulder",
      description: "Companion. Hold R: rolls at the cursor, {a short way} on a tap, {long range} held {0.8 s}, bouncing {2} times: {14 damage}, *Knockback*. Lies as cover {5 s}; *Maul* and *Ram* knock it on.",
      icon: "boulder",
      cooldown: 12,
      energyCost: 25,
      color: MOSS,
      sfx: { fire: "companion_command" },
    },
    ultimate: {
      kind: "ring",
      id: "cairn.colosseum",
      name: "Colosseum",
      description: "Ultimate. A ring of walls around a point {a short way} off for {4.5 s}: a closed arena of stone to slam each other into, Cairn included.",
      icon: "colosseum",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.4,
      castMoveMultiplier: 0,
      maxRange: 6,
      radius: 4.5,
      segments: 10,
      halfDepth: 0.4,
      hp: 40,
      duration: 4.5,
      // 1: the ring's own slams are a wall's, no harder (was 2).
      slamMultiplier: 1,
      color: "#b6e07f",
      // In code (vfx/Colosseum.ts): rings and dust as the walls rise, runes inside; the walls are his stone texture.
      vfx: { code: "cairn_colosseum" },
      sfx: { cast: "ult_cast", fire: "ground_slam" },
    },
  },
};
