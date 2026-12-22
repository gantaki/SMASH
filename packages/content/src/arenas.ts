// The arenas a match can be played on (docs/ARENAS.md "Arenas"). Every arena shares the grid of floor tiles, the orb and
// sudden death (`arena`); a layout says what the floor is made of, what stands on it and where its rifts run, and may
// give the wall its own shape and the teams their own spawns (ADR 0018).
// Layouts are point-symmetric about the centre, so neither team is favoured (content.test.ts checks it).

import { rules } from "./arena.ts";
import type { ArenaLayout, JumpPadDef, ObstacleDef, Vec2Data } from "./types.ts";

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

/**
 * The Stone Arena's wall: a circle this far from the centre (22 m). Everything on it stands a metre further out than
 * when it was 21 m: the room is made between the structures and the middle, not behind them.
 */
const CLASSIC_RADIUS = 22;
/** Where the teams start: six and a half metres in from the wall. */
const CLASSIC_SPAWN = 15.5;
/** The diagonal walls are centred this far along each axis (16.8 m out); the shard behind each lies this far. */
const CLASSIC_DIAGONAL = 11.88;
const CLASSIC_SHARD = 13.3;
/** The breached walls: two pieces this long, their middles this far either side of the wall's middle (a 2 m gap). */
const CLASSIC_BREACH = { halfWidth: 1.25, offset: 2.25 } as const;
/** The hedges: 3 m long and a metre thick. */
const CLASSIC_HEDGE = { halfWidth: 1.5, halfDepth: 0.5 } as const;
/**
 * A line across each flank, this far out: a column on the axis with a hedge against it on either side (their ends
 * tucked `tuck` m into its round), so the line is whole: no gap to slip through, but shots go through its hedges.
 */
const CLASSIC_FLANK = { x: 11, column: 1.2, tuck: 0.1 } as const;
/**
 * A jump pad on each flank, this far out and this far along it: near the wall, well past the line, beside the hedge
 * on its team's side. It throws whoever steps on it over that hedge onto the dais, to `land`: beside where the orb
 * stands, so its landing's blow reaches the orb (rules.jumpPad).
 */
const CLASSIC_PAD = { x: 18.5, z: 3.5, radius: 1.55, land: { x: 1.8, z: 0.5 }, airTime: 0.85 } as const;

/**
 * A pair of powder barrels (an explosive crate: hurt to half, it burns, then it blows up, rules.barrel), one at (x, z)
 * and its mirror image across the centre. Each arena has two pairs, where a blast throws a body into something: a
 * wall, the fire, a gate, the water, the spikes. Never by a spawn or on the dais: the fight opens and the orb is fought
 * over without them.
 */
const barrels = (x: number, z: number): ObstacleDef[] => [
  { kind: "crate", x, z, radius: 0.75, hp: rules.barrel.hp, explosive: true },
  { kind: "crate", x: -x, z: -z, radius: 0.75, hp: rules.barrel.hp, explosive: true },
];

const SQRT1_2 = Math.SQRT1_2;
const D = CLASSIC_DIAGONAL;
/** A piece of the breached wall on the diagonal through (sx·D, sz·D), `along` meters along it from its middle. */
const breach = (sx: number, sz: number, along: number): ObstacleDef => ({
  kind: "concrete",
  x: round3(sx * D + along * SQRT1_2),
  z: round3(sz * D + along * SQRT1_2),
  halfWidth: CLASSIC_BREACH.halfWidth,
  halfDepth: 0.35,
  rotDeg: 45,
});
/** A hedge of a flank's line, on the (sx) flank, on the (sz) side of the column, running along the line against it. */
const flankHedge = (sx: number, sz: number): ObstacleDef => ({
  kind: "hedge",
  x: sx * CLASSIC_FLANK.x,
  z: sz * (CLASSIC_FLANK.column + CLASSIC_HEDGE.halfWidth - CLASSIC_FLANK.tuck),
  halfWidth: CLASSIC_HEDGE.halfWidth,
  halfDepth: CLASSIC_HEDGE.halfDepth,
  rotDeg: 90,
});
/** The jump pad on the (s) flank, and where it lands: the one on the other flank is its image across the centre. */
const classicPad = (s: number): JumpPadDef => ({
  x: s * CLASSIC_PAD.x,
  z: s * CLASSIC_PAD.z,
  radius: CLASSIC_PAD.radius,
  to: { x: s * CLASSIC_PAD.land.x, z: s * CLASSIC_PAD.land.z },
  airTime: CLASSIC_PAD.airTime,
});

/**
 * The Stone Arena: the plain one, with no mechanic of its own. Sandstone in a garden gone wild, walls that cut sight
 * (the fog of war), the orb in the open middle. Every kind of cover is somewhere, each doing one thing, so this is the
 * arena where what a wall, a column, a hedge, a barrier and a crate are is learnt.
 *
 *   - A circle of 22 m; the teams start 15.5 m out.
 *   - The middle is open: the dais (5.6 m) and nothing on it or near it.
 *   - A line across each flank, 11 m out: a stone column with a hedge against it on either side. The hedges are
 *     hard (a stone planter: a slam) and hide what is behind them, but shots go through their leaves.
 *   - A jump pad on each flank near the wall, beside the hedge on its team's side: over the hedge onto the dais,
 *     beside the orb; where it comes down it strikes and shoves everyone round it away, the orb too.
 *   - A wall across each diagonal, a shard behind it: on the health diagonal a whole wall, 7 m; on the energy one a
 *     breached wall, two pieces with a 2 m gap, so the shard behind it is seen and contested.
 *   - A low wooden barrier before each spawn; four crates on the flanks and against the wall.
 *   - Four powder barrels: by the inner face of each breached wall, and beside each flank's column.
 */
const classic: ArenaLayout = {
  name: "Stone Arena",
  description: "Hedges hide fighters but let shots through. Jump pads clear the hedges. The orb spawns in the open centre.",
  shape: { kind: "circle", radius: CLASSIC_RADIUS },
  spawns: [
    { x: 0, z: CLASSIC_SPAWN },
    { x: 0, z: -CLASSIC_SPAWN },
  ],
  orbDais: 5.6,
  surfaces: [],
  obstacles: [
    // The health diagonal: whole walls.
    { kind: "concrete", x: D, z: D, halfWidth: 3.5, halfDepth: 0.35, rotDeg: -45 },
    { kind: "concrete", x: -D, z: -D, halfWidth: 3.5, halfDepth: 0.35, rotDeg: -45 },
    // The energy diagonal: breached walls.
    breach(-1, 1, -CLASSIC_BREACH.offset),
    breach(-1, 1, CLASSIC_BREACH.offset),
    breach(1, -1, -CLASSIC_BREACH.offset),
    breach(1, -1, CLASSIC_BREACH.offset),
    // The flanks: a column with a hedge against it either side, a line across each.
    { kind: "stone", x: CLASSIC_FLANK.x, z: 0, radius: CLASSIC_FLANK.column },
    { kind: "stone", x: -CLASSIC_FLANK.x, z: 0, radius: CLASSIC_FLANK.column },
    flankHedge(1, 1),
    flankHedge(-1, -1),
    flankHedge(1, -1),
    flankHedge(-1, 1),
    { kind: "wood", x: 0, z: 9, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "wood", x: 0, z: -9, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    // One beside each spawn; one on each flank against the wall.
    { kind: "crate", x: 6.5, z: 11.4, radius: 0.75, hp: 40 },
    { kind: "crate", x: -6.5, z: -11.4, radius: 0.75, hp: 40 },
    { kind: "crate", x: -15.5, z: 4.8, radius: 0.75, hp: 40 },
    { kind: "crate", x: 15.5, z: -4.8, radius: 0.75, hp: 40 },
    // Powder barrels: one by the inner face of each breached wall, on its flank end (whoever goes through the gap
    // passes it); one beside each flank's column on its wall side, so a blast there throws a body into the column.
    // (Behind the whole walls one would close the way round them to the health shards.)
    ...barrels(round3(-D - 0.26), round3(D - 3.42)),
    ...barrels(14.4, 0),
  ],
  portals: [],
  pads: [classicPad(1), classicPad(-1)],
  rifts: [],
  // One behind each diagonal wall, a step from its outer face: health behind the whole walls, energy behind the
  // breached ones.
  shards: [
    { kind: "health", x: CLASSIC_SHARD, z: CLASSIC_SHARD },
    { kind: "health", x: -CLASSIC_SHARD, z: -CLASSIC_SHARD },
    { kind: "energy", x: -CLASSIC_SHARD, z: CLASSIC_SHARD },
    { kind: "energy", x: CLASSIC_SHARD, z: -CLASSIC_SHARD },
  ],
};

const DEG = Math.PI / 180;

/**
 * The Forge: a regular hexagon, this far from the centre to each side (flat sides north and south, corners east and
 * west): the floor of the Stone Arena, a third more than the 18 m it had. The middle is where it was; the room was
 * made by running the troughs further out, so the fire grew with the floor.
 */
const FORGE_APOTHEM = 21;
/** Where the teams start: six and a half metres in from the wall, as on the Stone Arena. */
const FORGE_SPAWN = 14.5;
/** Its four troughs run out from the dais like spokes, this many degrees either side of the east-west axis. */
const FORGE_SPOKE = 30;
/** A trough begins two metres outside the dais (there is room to walk between them) and runs 7 m out. */
const FORGE_TROUGH = [6.3, 13.3] as const;
/** The pillar at the end of each trough, and the shard behind it. */
const FORGE_PILLAR = 15;
const FORGE_SHARD = 17.4;
/**
 * An anvil wall runs along each trough, this far to one side of it (the same side all round, a pinwheel) and centred
 * this far out: a body shoved across the trough into it is stunned with its feet on the trough's edge.
 */
const FORGE_ANVIL = { offset: 1.4, out: 9.8, halfWidth: 2.8 } as const;
/** A spiked wall deep in each flank pocket, this far out toward its corner. */
const FORGE_SPIKES = { x: 18, halfWidth: 1.8, halfDepth: 0.4 } as const;
/** One spiked barrier before each spawn, across the straight way to the orb: low (shots pass over), and a slam. */
const FORGE_BARRIER = { z: 9.6, halfWidth: 2, halfDepth: 0.4 } as const;
/** The two pairs of troughs erupt in turn: half the cycle apart. */
const FORGE_FIRST = 2;
const FORGE_TURN = (rules.rifts.cycle.dormant + rules.rifts.cycle.warn + rules.rifts.cycle.erupt) / 2;

/** A point `out` meters from the centre at `deg` (0 = +z, 90 = +x), `side` meters to the clockwise side of that line. */
const polar = (deg: number, out: number, side = 0): Vec2Data => {
  const a = deg * DEG;
  return { x: round3(Math.sin(a) * out + Math.cos(a) * side), z: round3(Math.cos(a) * out - Math.sin(a) * side) };
};
/** The same place seen from the other team's side: every structure of a layout has one. */
const across = (p: Vec2Data): Vec2Data => ({ x: -p.x, z: -p.z });

/** A trough along the spoke at `deg`: straight, as a channel cut for iron to run in is. */
const trough = (deg: number): Vec2Data[] => FORGE_TROUGH.map((out) => polar(deg, out));
const NE = 90 - FORGE_SPOKE;
const SE = 90 + FORGE_SPOKE;
/** The anvil walls stand along the spokes: a wall's long side lies `rotDeg` from the x axis. */
const anvil = (deg: number, rotDeg: number, flip: boolean): ObstacleDef => {
  const at = polar(deg, FORGE_ANVIL.out, FORGE_ANVIL.offset);
  return { kind: "concrete", ...(flip ? across(at) : at), halfWidth: FORGE_ANVIL.halfWidth, halfDepth: 0.35, rotDeg };
};
const pillar = (deg: number, flip: boolean): ObstacleDef => {
  const at = polar(deg, FORGE_PILLAR);
  return { kind: "stone", ...(flip ? across(at) : at), radius: 0.9 };
};

/**
 * The Forge. One signature mechanic: **fire in the floor.** A hexagonal foundry: four troughs of molten iron run out
 * from the dais like the spokes of a wheel and cut the floor into four parts, a wide one before each spawn and a
 * narrow pocket on each flank. They glow, then erupt, in turn, for the whole match. Along each trough, on the same
 * side all the way round, stands an anvil wall: a body shoved across the fire into it is stunned on the trough's
 * edge. Nothing here is where the Stone Arena has it: no ring, no wall across a diagonal, no round rim.
 *
 *   - Hexagon, 21 m to each side (ADR 0018), flat sides behind the spawns, a corner on each flank; the teams start
 *     14.5 m out.
 *   - Troughs: 30° either side of the east-west axis, from 6.3 m to 13.3 m out, straight, a metre of fire wide. Opposite ones erupt together, the
 *     two pairs in turn. The ways to the orb straight from a spawn and straight from a flank are clear of fire.
 *   - Four anvil walls (concrete: cover and the fog of war), one along each trough, a pinwheel.
 *   - A furnace pillar closes each trough's outer end; a shard lies behind it, against the wall.
 *   - A spiked wall deep in each flank pocket, and one before each spawn, across the straight way to the orb; two
 *     crates.
 *   - Four powder barrels: one in each flank pocket, one by the outer end of a trough on each wide side.
 */
const forge: ArenaLayout = {
  name: "The Forge",
  description: "Fire erupts along each channel in turn. Watch for spikes on the flanks and near both spawns.",
  shape: { kind: "polygon", sides: 6, apothem: FORGE_APOTHEM },
  spawns: [
    { x: 0, z: FORGE_SPAWN },
    { x: 0, z: -FORGE_SPAWN },
  ],
  orbDais: 4.2,
  surfaces: [],
  obstacles: [
    anvil(NE, 30, false),
    anvil(NE, 30, true),
    anvil(SE, -30, false),
    anvil(SE, -30, true),
    pillar(NE, false),
    pillar(NE, true),
    pillar(SE, false),
    pillar(SE, true),
    { kind: "spikes", x: FORGE_SPIKES.x, z: 0, halfWidth: FORGE_SPIKES.halfWidth, halfDepth: FORGE_SPIKES.halfDepth, rotDeg: 90 },
    { kind: "spikes", x: -FORGE_SPIKES.x, z: 0, halfWidth: FORGE_SPIKES.halfWidth, halfDepth: FORGE_SPIKES.halfDepth, rotDeg: 90 },
    // One before each spawn: it does not break, a shove into it is a slam on spikes, and the way to the orb is round it.
    { kind: "spikes", x: 0, z: FORGE_BARRIER.z, halfWidth: FORGE_BARRIER.halfWidth, halfDepth: FORGE_BARRIER.halfDepth, rotDeg: 0 },
    { kind: "spikes", x: 0, z: -FORGE_BARRIER.z, halfWidth: FORGE_BARRIER.halfWidth, halfDepth: FORGE_BARRIER.halfDepth, rotDeg: 0 },
    { kind: "crate", x: 13.5, z: 2.8, radius: 0.75, hp: 40 },
    { kind: "crate", x: -13.5, z: -2.8, radius: 0.75, hp: 40 },
    // Powder barrels: one in each flank pocket, across the way to the spikes from its crate; one by the outer end of
    // each trough on the wide side, a blast away from the fire.
    ...barrels(13.5, -2.8),
    ...barrels(-11, 10.6),
  ],
  portals: [],
  pads: [],
  // One behind each furnace pillar, against the wall: the way to it from the middle is along a trough.
  shards: [
    { kind: "health", ...polar(NE, FORGE_SHARD) },
    { kind: "health", ...across(polar(NE, FORGE_SHARD)) },
    { kind: "energy", ...polar(SE, FORGE_SHARD) },
    { kind: "energy", ...across(polar(SE, FORGE_SHARD)) },
  ],
  rifts: [
    { points: trough(NE), delay: FORGE_FIRST },
    { points: trough(NE).map(across), delay: FORGE_FIRST },
    { points: trough(SE), delay: FORGE_FIRST + FORGE_TURN },
    { points: trough(SE).map(across), delay: FORGE_FIRST + FORGE_TURN },
  ],
};

/** The Frost Gates: a regular octagon, this far from the centre to each side (34 m across). */
const FROST_APOTHEM = 17;
/** The spawns stand further out than on the round arenas: the octagon is wider. */
const FROST_SPAWN = 13;
/**
 * A gate's centre lies this far out on each diagonal (14.4 m from the centre, the side is 17 m out): its ring ends
 * short of where a body's centre stops against the wall, so a body thrown into the corner goes through the gate
 * before it can reach the wall.
 */
const FROST_GATE = 10.2;
const FROST_GATE_RADIUS = 1.5;
/** Shards lie on the diagonals in front of the gates: a step from a throw across the arena. */
const FROST_SHARD = 8.5;

/**
 * The Frost Gates. One signature mechanic: **the corners go through.** The floor is ice wherever it is not snow-packed
 * stone (the dais, the spawns); in each of the four diagonal sides stands a gate, and opposite gates are a portal pair:
 * whatever goes into the north-east gate comes out of the south-west one, still moving the same way, which is back
 * across the ice toward the middle. The ice is where a shove carries furthest and ends in a slide, so a fight drifts
 * into the corners, and the gates send it back. The rest of the wall is spiked: a slam anywhere on it hurts more.
 *
 *   - Octagon, 17 m to each side (ADR 0018); ice everywhere but the dais (4.5 m) and the two spawn pads.
 *   - Two portal pairs: NE ↔ SW and NW ↔ SE, 1.5 m rings in the corners.
 *   - The whole outer wall is spiked (rules.spikes.slamDamage on a slam into it).
 *   - Two ice walls (concrete) beside the middle cut sight between the flanks; low wood barriers before the spawns;
 *     two crates that slide far on the ice.
 *   - Four powder barrels, which slide too: one behind each ice wall, one inside each energy shard.
 */
const frost: ArenaLayout = {
  name: "Frost Gates",
  description: "Slide on ice between spiked walls. Each corner gate sends you to the opposite corner at speed.",
  shape: { kind: "polygon", sides: 8, apothem: FROST_APOTHEM },
  spikedWall: true,
  spawns: [
    { x: 0, z: FROST_SPAWN },
    { x: 0, z: -FROST_SPAWN },
  ],
  orbDais: 4.5,
  floor: "ice",
  surfaces: [
    { surface: "stone", shape: "circle", x: 0, z: 0, radius: 4.5 },
    { surface: "stone", shape: "rect", x: 0, z: FROST_SPAWN, halfWidth: 4.6, halfDepth: 2.2, rotDeg: 0 },
    { surface: "stone", shape: "rect", x: 0, z: -FROST_SPAWN, halfWidth: 4.6, halfDepth: 2.2, rotDeg: 0 },
  ],
  obstacles: [
    { kind: "concrete", x: 8.5, z: 0, halfWidth: 2.8, halfDepth: 0.35, rotDeg: 90 },
    { kind: "concrete", x: -8.5, z: 0, halfWidth: 2.8, halfDepth: 0.35, rotDeg: 90 },
    { kind: "wood", x: 0, z: 8.8, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "wood", x: 0, z: -8.8, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "crate", x: 4.5, z: 5, radius: 0.75, hp: 40 },
    { kind: "crate", x: -4.5, z: -5, radius: 0.75, hp: 40 },
    // Powder barrels: one behind each ice wall, toward the spiked side; one on each energy diagonal, inside its shard,
    // so a blast there sends whoever takes it sliding into the gate behind.
    ...barrels(12.5, 2.5),
    ...barrels(-7.1, 7.1),
  ],
  portals: [
    { a: { x: FROST_GATE, z: FROST_GATE }, b: { x: -FROST_GATE, z: -FROST_GATE }, radius: FROST_GATE_RADIUS },
    { a: { x: -FROST_GATE, z: FROST_GATE }, b: { x: FROST_GATE, z: -FROST_GATE }, radius: FROST_GATE_RADIUS },
  ],
  pads: [],
  rifts: [],
  shards: [
    { kind: "health", x: FROST_SHARD, z: FROST_SHARD },
    { kind: "health", x: -FROST_SHARD, z: -FROST_SHARD },
    { kind: "energy", x: -FROST_SHARD, z: FROST_SHARD },
    { kind: "energy", x: FROST_SHARD, z: -FROST_SHARD },
  ],
};

/**
 * The Mill Quay: half its length (east to west, the courts at its two ends included) and half its width from the far
 * houses to the near wall. Under 18 m: the mechanics lab stands only on an arena that wide to its nearest wall.
 */
const QUAY_HALF = { length: 30, width: 17.5 } as const;
/** The quay itself is this far across, half of it either side of the middle (17 m); a canal runs along each side of it. */
const QUAY_STREET = 8.5;
/** A canal is this wide; past it, against the houses on one side and the low wall on the other, lies a bank 3 m wide. */
const QUAY_CANAL = 6;
/** Where a far bank's shards and its jump pad lie: a step from the water's edge, clear of the wall behind. */
const QUAY_BANK = QUAY_STREET + QUAY_CANAL + 1.2;
/** The round mill yard in the middle bulges into both canals and leaves three and a half meters of water past it. */
const QUAY_YARD = 11;
/**
 * Two guardians: statues on the street's line at the yard's edge, one between each court and the dais (stone: solid,
 * and they cut sight), a hedge against each on either side (3 m, its end tucked `tuck` m into the statue's round):
 * a whole line across the middle of the street that cuts sight and the walk, never the fire.
 */
const QUAY_GUARDIAN = { x: 10, radius: 1.5, hedge: { halfWidth: 1.5, halfDepth: 0.5 }, tuck: 0.1 } as const;
/**
 * A wall across half the street on each side of the yard, from the bank to a metre short of the middle: the far half
 * on the west side, the near half on the east.
 */
const QUAY_WALL = { x: 15.5, halfLength: 3.75, halfThickness: 0.45 } as const;
/**
 * Two market stalls along the banks, a walk's width in from the water (`z`), `x` m out: one in each of the two
 * quarters of the street that no wall stands in. Point-symmetric (neither team is favoured), not a mirror image.
 */
const QUAY_STALL = { x: 16.5, z: 6.3, halfWidth: 2 } as const;
/**
 * The canals and the far banks end this far from the middle, at the buildings; the street runs on between them, as
 * wide as it was, into a dead-end court where a team starts. Nothing stands across it: no gate, no narrowing.
 */
const QUAY_COURT = 21.5;
const QUAY_SPAWN = 26.5;
/** On each far bank: a health shard `health` m toward one end, an energy shard `energy` m toward the other. */
const QUAY_SHARD = { health: 16, energy: 12 } as const;
/**
 * A jump pad on each far bank, `x` m along it on the side of its health shard: it throws whoever steps on it over
 * the canal onto the dais, to `land`, beside where the orb stands, so its landing's blow reaches the orb.
 */
const QUAY_PAD = { x: 7, radius: 1.45, land: { x: 0.5, z: 1.8 }, airTime: 0.8 } as const;

const canal = (z: number, flowDeg: number): ArenaLayout["surfaces"][number] => {
  const halfDepth = QUAY_CANAL / 2;
  // From court to court: the courts are dry.
  return { surface: "canal", shape: "rect", x: 0, z: z * (QUAY_STREET + halfDepth), halfWidth: QUAY_COURT, halfDepth, rotDeg: 0, flowDeg };
};
/** The buildings that close a court in at its sides, and the canals and far banks at their ends: everything past the street's end that is not street. */
const courtBlock = (sx: number, sz: number): ObstacleDef => {
  const halfWidth = (QUAY_HALF.length - QUAY_COURT) / 2;
  const halfDepth = (QUAY_HALF.width - QUAY_STREET) / 2;
  return { kind: "concrete", x: sx * (QUAY_COURT + halfWidth), z: sz * (QUAY_STREET + halfDepth), halfWidth, halfDepth, rotDeg: 0 };
};
/** Where a street wall's middle lies across the street: it runs from the bank inward. */
const QUAY_WALL_Z = QUAY_STREET - QUAY_WALL.halfLength;
/** The wall on the west side (`sx` -1) stands on the far half of the street, the one on the east on the near half. */
const streetWall = (sx: number): ObstacleDef => ({ kind: "concrete", x: sx * QUAY_WALL.x, z: sx * QUAY_WALL_Z, halfWidth: QUAY_WALL.halfLength, halfDepth: QUAY_WALL.halfThickness, rotDeg: 90 });
/** A hedge of a guardian's line: beside the (sx) guardian, on its (sz) side, running across the street against it. */
const guardianHedge = (sx: number, sz: number): ObstacleDef => ({
  kind: "hedge",
  x: sx * QUAY_GUARDIAN.x,
  z: sz * (QUAY_GUARDIAN.radius + QUAY_GUARDIAN.hedge.halfWidth - QUAY_GUARDIAN.tuck),
  halfWidth: QUAY_GUARDIAN.hedge.halfWidth,
  halfDepth: QUAY_GUARDIAN.hedge.halfDepth,
  rotDeg: 90,
});
/** A market stall along the bank at (x, z) and its image across the centre: its counter runs with the current. */
const stalls = (x: number, z: number, halfWidth: number): ObstacleDef[] => [
  { kind: "wood", x, z, halfWidth, halfDepth: 0.35, rotDeg: 0, hp: 60 },
  { kind: "wood", x: -x, z: -z, halfWidth, halfDepth: 0.35, rotDeg: 0, hp: 60 },
];
/** The jump pad on the far (`s` -1) or the near (`s` 1) bank, and where it lands: each is the other's image across the centre. */
const quayPad = (s: number): JumpPadDef => ({
  x: s * QUAY_PAD.x,
  z: s * (QUAY_STREET + QUAY_CANAL + QUAY_HALF.width) / 2,
  radius: QUAY_PAD.radius,
  to: { x: s * QUAY_PAD.land.x, z: s * QUAY_PAD.land.z },
  airTime: QUAY_PAD.airTime,
});
const corners = <T>(make: (sx: number, sz: number) => T): T[] => [make(1, 1), make(-1, -1), make(1, -1), make(-1, 1)];
const crates = (x: number, z: number): ObstacleDef[] => [
  { kind: "crate", x, z, radius: 0.75, hp: 40 },
  { kind: "crate", x: -x, z: -z, radius: 0.75, hp: 40 },
];

/**
 * The Mill Quay. One signature mechanic: **the canals carry.** A street in the old quarter of a town: a stone quay
 * between two canals that run opposite ways. The water is knee-deep: whoever is shoved or walks into a canal is
 * carried along the quay, toward the enemy's end in one canal and toward their own in the other. Past each canal
 * lies a narrow bank: the shards are there, and a jump pad that throws back over the water onto the orb. The teams
 * start in dead-end courts at the two ends of the street, which runs into them as wide as it is.
 *
 *   - A rectangle, 60 m long and 35 m across (ADR 0025). The quay is the middle 17 m, a canal 6 m wide each side of
 *     it and a bank 3 m wide past each canal, from court to court (43 m).
 *   - The far canal runs east, the near one west, 2.5 m/s: each team has a canal that takes it to the middle and on
 *     to the enemy, and one that brings the enemy to it. Water also slows by 15%, shortens a shove and puts fire out.
 *   - A round mill yard in the middle (11 m) with the dais (4 m): the current washes up against it, and squeezes past
 *     it through three and a half meters of water.
 *   - Two guardians stand on the street's line at the yard's edge (statues: stone), a hedge against each on either
 *     side (a line 8.8 m long: it hides and slams, shots go through its hedges), and a wall crosses half the street
 *     15.5 m out on each side, the far half on the west and the near half on the east: no straight shot runs from
 *     court to court.
 *   - Two market stalls stand along the banks, their counters running with the current, one in each quarter of the
 *     street that no wall stands in.
 *   - On each far bank: a health shard toward one end, an energy shard toward the other, and a jump pad that throws
 *     over the canal onto the dais, beside the orb.
 *   - A court at each end, 8.5 m deep and as wide as the street, closed in by buildings: the spawn, and a dead end.
 *     No gate stands before it and nothing juts into the way out of it.
 *   - Six crates on the street; the canals carry the ones that end up in them.
 *   - Four powder barrels: one behind each street wall, on its court side; one on the yard's rim over each canal.
 */
const quay: ArenaLayout = {
  name: "Mill Quay",
  description: "The canals flow in opposite directions. Collect shards on the banks and jump to the orb from a pad.",
  shape: { kind: "rect", halfWidth: QUAY_HALF.length, halfDepth: QUAY_HALF.width },
  spawns: [
    { x: -QUAY_SPAWN, z: 0 },
    { x: QUAY_SPAWN, z: 0 },
  ],
  orbDais: 4,
  exactSurfaces: true,
  surfaces: [
    // The far canal (the top of the screen) runs east, the near one west.
    canal(-1, 90),
    canal(1, 270),
    { surface: "stone", shape: "circle", x: 0, z: 0, radius: QUAY_YARD },
  ],
  obstacles: [
    ...corners(courtBlock),
    { kind: "stone", x: -QUAY_GUARDIAN.x, z: 0, radius: QUAY_GUARDIAN.radius },
    { kind: "stone", x: QUAY_GUARDIAN.x, z: 0, radius: QUAY_GUARDIAN.radius },
    ...corners(guardianHedge),
    streetWall(-1),
    streetWall(1),
    // The far-west and near-east quarters have a wall; a stall stands in each of the other two.
    ...stalls(QUAY_STALL.x, -QUAY_STALL.z, QUAY_STALL.halfWidth),
    // Two on the yard each side of the dais, one beside each stall.
    ...crates(-5.4, -8.6),
    ...crates(-12.6, 6.6),
    ...crates(-6.6, 5.6),
    // Powder barrels: one behind each street wall, on its court side, its blast throws whoever stands there into the
    // wall; one on the yard's rim over each canal, the water past it.
    ...barrels(-18.6, -5.6),
    ...barrels(-3.6, 9.6),
  ],
  portals: [],
  pads: [quayPad(-1), quayPad(1)],
  rifts: [],
  // On the far banks: on the far one health toward the west end and energy toward the east, on the near one the
  // other way round, so each team has one of each on its own half, across a canal.
  shards: [
    { kind: "health", x: -QUAY_SHARD.health, z: -QUAY_BANK },
    { kind: "health", x: QUAY_SHARD.health, z: QUAY_BANK },
    { kind: "energy", x: QUAY_SHARD.energy, z: -QUAY_BANK },
    { kind: "energy", x: -QUAY_SHARD.energy, z: QUAY_BANK },
  ],
};

/** The Press's hall: 28 m across (x) and 36 m long (z), the teams at its two ends. */
const PRESS_HALF = { width: 14, depth: 18 } as const;
const PRESS_SPAWN = 13;
/** The pillars stand this far out on each flank, either side of the middle. */
const PRESS_PILLAR = { x: 6.5, z: 4, radius: 0.7 } as const;
/** The shards, one behind each pillar on the side away from the middle. */
const PRESS_SHARD = { x: 8.4, z: 5.3 } as const;

/**
 * The Press. One signature mechanic: **the walls close in.** A long hall, its two side walls spiked plates on
 * rails. Until sudden death it is a hall with spikes on its flanks; then, instead of a void, the side walls close in,
 * a step every ten seconds: the floor before each wall lights up where it will pass, and a moment later it moves, slower
 * than a run. Whoever stays in its way (stunned, rooted, caught in a wind-up) is struck by it, a slam into spikes;
 * whatever stands there is crushed and gone. The fight is squeezed into a corridor where every shove sideways ends on
 * the spikes, while the zone, with no void behind it, eats the corridor from its two ends.
 *
 *   - Rectangle, 14 m to each side wall, 18 m to each end (ADR 0018); spawns 13 m out toward the ends.
 *   - The whole wall is spiked. The side walls step in to 11.5, 9, 7, 5 and 3.5 m (a corridor 7 m wide).
 *   - Two concrete walls on the flanks cut sight between them (crushed by the second step); four stone pillars
 *     beside the middle (by the third); two crates by the side walls (by the second); a low wood barrier before
 *     each spawn, and the shards, inside what the press leaves.
 *   - Four powder barrels in the flank lanes, by the spiked side walls, past the ends of the concrete walls (by the
 *     first step).
 */
const press: ArenaLayout = {
  name: "The Press",
  description: "In sudden death, spiked walls close in from both sides and crush fighters in their path.",
  shape: { kind: "rect", halfWidth: PRESS_HALF.width, halfDepth: PRESS_HALF.depth },
  spikedWall: true,
  spawns: [
    { x: 0, z: PRESS_SPAWN },
    { x: 0, z: -PRESS_SPAWN },
  ],
  press: {
    axis: "x",
    steps: [
      { after: 0, half: 11.5 },
      { after: 10, half: 9 },
      { after: 20, half: 7 },
      { after: 30, half: 5 },
      { after: 40, half: 3.5 },
    ],
  },
  orbDais: 3.5,
  surfaces: [],
  obstacles: [
    { kind: "concrete", x: 9.5, z: 0, halfWidth: 2.6, halfDepth: 0.35, rotDeg: 90 },
    { kind: "concrete", x: -9.5, z: 0, halfWidth: 2.6, halfDepth: 0.35, rotDeg: 90 },
    { kind: "stone", x: PRESS_PILLAR.x, z: PRESS_PILLAR.z, radius: PRESS_PILLAR.radius },
    { kind: "stone", x: -PRESS_PILLAR.x, z: -PRESS_PILLAR.z, radius: PRESS_PILLAR.radius },
    { kind: "stone", x: -PRESS_PILLAR.x, z: PRESS_PILLAR.z, radius: PRESS_PILLAR.radius },
    { kind: "stone", x: PRESS_PILLAR.x, z: -PRESS_PILLAR.z, radius: PRESS_PILLAR.radius },
    { kind: "wood", x: 0, z: 9.5, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "wood", x: 0, z: -9.5, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "crate", x: -10.5, z: 9, radius: 0.75, hp: 40 },
    { kind: "crate", x: 10.5, z: -9, radius: 0.75, hp: 40 },
    // Powder barrels: in the flank lanes by the spiked side walls, one past each end of a concrete wall (crushed by the
    // first step).
    ...barrels(11.8, 5.5),
    ...barrels(-11.8, 5.5),
  ],
  portals: [],
  pads: [],
  rifts: [],
  // A step behind each pillar, toward the spiked wall: out of the middle's sight and half as far from one team as from
  // the other. (They lay before each team's own barrier, 9 m from its spawn and 24 from the enemy's: a present, not a
  // reason to give the middle up.) The second step of the press passes over them.
  shards: [
    { kind: "health", x: PRESS_SHARD.x, z: PRESS_SHARD.z },
    { kind: "health", x: -PRESS_SHARD.x, z: -PRESS_SHARD.z },
    { kind: "energy", x: -PRESS_SHARD.x, z: PRESS_SHARD.z },
    { kind: "energy", x: PRESS_SHARD.x, z: -PRESS_SHARD.z },
  ],
};

// Thunder Court. The four short screens break sight from the spawns to the drums.
// The long way round either drum stays open, even when its wave crosses the middle.
const DRUM = { x: 10, radius: 1.35 };
const thunder: ArenaLayout = {
  name: "Thunder Court",
  description: "Hit a drum to send a wave from the other drum across the orb. Dodge sideways or ride it for a bounce.",
  shape: { kind: "polygon", sides: 8, apothem: 18.5 },
  spawns: [{ x: 0, z: 12.5 }, { x: 0, z: -12.5 }],
  orbDais: 5.6,
  echo: { reach: DRUM.x - DRUM.radius },
  obstacles: [
    ...[-1, 1].map((s): ObstacleDef => ({ kind: "bumper", x: s * DRUM.x, z: 0, radius: DRUM.radius })),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z): ObstacleDef => ({
      kind: "concrete", x: x * 5.25, z: z * 6.7, halfWidth: 2.6, halfDepth: 0.35, rotDeg: -38 * x * z,
    }))),
    ...barrels(13.5, 8.7),
    ...barrels(13.5, -8.7),
    // Something loose to send down the open flanks: a crate beside each spawn, and one between each drum and the wall.
    ...crates(6.8, 12.6),
    ...crates(15.4, -3.4),
  ],
  shards: [
    { kind: "health", x: 9.5, z: 8.8 },
    { kind: "health", x: -9.5, z: -8.8 },
    { kind: "energy", x: -9.5, z: 8.8 },
    { kind: "energy", x: 9.5, z: -8.8 },
  ],
  surfaces: [],
  portals: [],
  pads: [],
  rifts: [],
};

/** Register a new arena here; the menu, the sim and the renderer pick it up from this map. */
export const arenas = { classic, forge, frost, quay, press, thunder } satisfies Record<string, ArenaLayout>;

export type ArenaId = keyof typeof arenas;

export const ARENA_IDS = Object.keys(arenas) as ArenaId[];

export const isArenaId = (id: string): id is ArenaId => Object.hasOwn(arenas, id);
