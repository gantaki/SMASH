import { boulder } from "../companions.ts";
import type { Champion, DashAbility } from "../types.ts";
import { withEx } from "./ex.ts";

/** How long a charged Maul waits to be used before the charge is lost (and starts again). */
const CHARGE_HOLD = 30;

const MOSS = "#8fc46b";

/** Mason, melee. Rebuilds the arena to suit him (walls, a ring of walls, a rolling boulder) and drives the enemy into it. */
export const cairn: Champion = {
  id: "cairn",
  name: "Krom",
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
      description: "Wind-up {0.6 s}, {16 damage} within {1.8 m}. Every {5 s}, [empowered] winds up for {1.1 s}: {24 damage} at centre down to {12} at {2.8 m}, [root] for {0.6 s}. Bats the *Boulder*.",
      icon: "maul",
      cooldown: 0.5,
      castTime: 0.6,
      castMoveMultiplier: 0.6,
      // The circle starts under his feet and reaches 3.8 m.
      distance: 2,
      radius: 1.8,
      onHit: { damage: 16 },
      // A charged blow (Battlerite's Ulric): a root that holds a foe where Ram or the Boulder can find it. With no slow
      // on a basic attack, it is also what keeps a foe in his reach, every few seconds and not every swing.
      empoweredOnHit: { damage: 24, status: [{ id: "root", duration: 0.6 }] },
      empoweredRadius: 2.8,
      empoweredEdgeDamage: 12,
      empoweredMoveMultiplier: 0.2,
      // The charged blow is swung from further back (both hands, the maul behind his shoulders): a longer wind-up that
      // shows it coming, as a heavy blow should.
      empoweredCastTime: 1.1,
      charges: { every: 5, hold: CHARGE_HOLD },
      // A crate under the blow is batted away: enough to hurt whoever it reaches.
      cratePush: 10,
      // The Boulder lying there is knocked on, like a ball off a cue.
      companionPush: 6,
      color: MOSS,
      // In code (vfx/Maul.ts): the ground splits in cracks of his light, shards heave up round the edge.
      vfx: { code: "cairn_maul" },
      sfx: { cast: "maul_lift", ground: "maul", chargedGround: "maul_charged" },
    },
    secondary: {
      kind: "faultLine",
      id: "cairn.faultLine",
      name: "Fault Line",
      description: "Stand still for {1 s}. Split the ground for {11 m}, deal {16 damage}, [stun] for {0.6 s} and push sideways ({weak} *Knockback* {2 m}). Blocks movement for {3 s}.",
      icon: "shatter",
      cooldown: 9,
      castTime: 1,
      castMoveMultiplier: 0,
      range: 11,
      hitHalfWidth: 1.2,
      onHit: { damage: 16, status: [{ id: "stun", duration: 0.6 }], knockback: { distance: 2, duration: 0.2 } },
      // It opens once the shove (0.2 s) has carried them out of its line: nobody stands inside a furrow.
      furrow: { halfWidth: 0.4, duration: 3, opensAfter: 0.25 },
      cratePush: 6,
      color: MOSS,
      // In code (vfx/FaultLine.ts): a crack of light, slabs heaving; the furrow drawn as a trench with light on its floor.
      vfx: { code: "cairn_fault" },
      sfx: { cast: "windup_bash", fire: "fault", hit: "stone_break" },
    },
    mobility: withEx<DashAbility>(
      {
        kind: "dash",
        id: "cairn.ram",
        name: "Ram",
        description: "Wind up for {0.3 s}. Dash {2 m} on a tap or up to {8 m} after holding for {0.4 s}. Carry the first enemy hit ({12 damage}) into whatever stands behind it.",
        icon: "ram",
        cooldown: 8,
        // A charge carries whoever it catches into a wall: it is announced like any other dangerous attack.
        castTime: 0.3,
        castMoveMultiplier: 0.2,
        minRange: 2,
        maxRange: 8,
        // Space held for 0.4 s from the press: the full 8 m (Landslide's 11). A tap goes 2 m once the wind-up is over.
        charge: { time: 0.4 },
        duration: 0.4,
        onHit: { damage: 12 },
        carry: { beyond: 1.5 },
        cratePush: 10,
        // A charge hits harder than the maul: the Boulder goes further.
        companionPush: 8,
        color: MOSS,
        // In code (vfx/Ram.ts): a bow wave of light, a scrape and dust; Landslide's ram of slabs.
        vfx: { code: "cairn_ram" },
        sfx: { cast: "windup_bash", hit: "shield_bash" },
      },
      {
        id: "cairn.ram.ex",
        name: "Landslide",
        description: "As *Ram*, but up to {11 m}, and *Unstoppable* from the wind-up to the end.",
        // His way to a ranged champion: further at the same speed, and a slow or a shove does not end it.
        maxRange: 11,
        duration: 0.5,
        unstoppable: true,
      },
    ),
    q: {
      kind: "brace",
      id: "cairn.stoneskin",
      name: "Stoneskin",
      description: "Stand still for {1 s} with [unstoppable] and a [shield] of {30}. If damage breaks it, charge *Maul*.",
      icon: "stoneskin",
      cooldown: 10,
      duration: 1,
      radius: 0,
      self: [{ id: "shield", duration: 1, amount: 30 }, { id: "unstoppable", duration: 1 }],
      empowerOnBreak: CHARGE_HOLD,
      onHit: { damage: 0 },
      color: MOSS,
      vfx: { code: "cairn_stoneskin" },
      sfx: { fire: "stone_guard" },
    },
    e: {
      kind: "wall",
      id: "cairn.raiseWall",
      name: "Raise Wall",
      description: "After {0.35 s}, raise a wall up to {7 m} away for {3 s} ({40} health). Blocks shots and takes slams. Holds {2} charges, restores one every {9 s}.",
      icon: "wall",
      cooldown: 9,
      uses: 2,
      castTime: 0.35,
      castMoveMultiplier: 0.7,
      maxRange: 7,
      halfWidth: 2,
      halfDepth: 0.4,
      hp: 40,
      duration: 3,
      maxActive: 2,
      color: MOSS,
      // In code (vfx/RaiseWall.ts): a seam of light, the foot's cracks, dust; the wall is his stone texture (World.ts).
      vfx: { code: "cairn_wall" },
      sfx: { cast: "windup_bash", fire: "rock_wall" },
    },
    companion: {
      kind: "companionCommand",
      id: "cairn.boulder",
      name: "Boulder",
      description: "Hold R to roll {4 m} on tap or {11 m} after {0.8 s}. Bounces {2} times. Deals {12 damage}, *Knockback* {4 m}. Lies as cover for {5 s}. *Maul* and *Ram* knock it on.",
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
      description: "Raise a ring of spiked walls ({4.5 m} radius) up to {3 m} away for {4.5 s}. Anyone slammed into the spikes takes extra damage, including Krom.",
      icon: "colosseum",
      cooldown: 0,
      energyCost: 100,
      castTime: 0.4,
      castMoveMultiplier: 0,
      maxRange: 3,
      radius: 4.5,
      segments: 10,
      halfDepth: 0.4,
      hp: 40,
      duration: 4.5,
      spiked: true,
      slamMultiplier: 1,
      color: "#b6e07f",
      // In code (vfx/Colosseum.ts): rings and dust as the walls rise, runes inside; the walls are his stone texture.
      vfx: { code: "cairn_colosseum" },
      sfx: { cast: "ult_cast", fire: "colosseum" },
    },
  },
};
