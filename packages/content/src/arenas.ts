// The arenas a match can be played on (GAME_DESIGN §2.7). Every arena shares the grid of floor tiles, the orb and
// sudden death (`arena`); a layout says what the floor is made of, what stands on it and where its rifts run, and may
// give the wall its own shape and the teams their own spawns (ADR 0018).
// Layouts are point-symmetric about the centre, so neither team is favoured (content.test.ts checks it).

import { arena, rules } from "./arena.ts";
import type { ArenaLayout, ObstacleDef, Vec2Data } from "./types.ts";

/** The original arena: sandstone, six concrete walls with fog of war behind them, the orb in the open middle. */
const classic: ArenaLayout = {
  name: "Stone Arena",
  description: "Sandstone and concrete walls with the fog of war behind them. The orb appears in the open middle.",
  orbDais: 5.6,
  surfaces: [],
  obstacles: arena.obstacles,
  portals: [],
  pads: [],
  rifts: [],
  // One against the back of each diagonal wall (a step from its outer face), where the middle neither sees nor
  // reaches it without going round the wall: health on one diagonal, energy on the other.
  shards: [
    { kind: "health", x: 10.5, z: 10.5 },
    { kind: "health", x: -10.5, z: -10.5 },
    { kind: "energy", x: -10.5, z: 10.5 },
    { kind: "energy", x: 10.5, z: -10.5 },
  ],
};

const DEG = Math.PI / 180;

/** The Forge: a regular hexagon, this far from the centre to each side (flat sides north and south, corners east and west). */
const FORGE_APOTHEM = 18;
/** Its four troughs run out from the dais like spokes, this many degrees either side of the east-west axis. */
const FORGE_SPOKE = 30;
/** A trough begins a step outside the dais and ends short of the furnace pillar that closes it. */
const FORGE_TROUGH = [5.2, 11.6] as const;
/** The pillar at the end of each trough, and the shard behind it. */
const FORGE_PILLAR = 13.4;
const FORGE_SHARD = 15.2;
/**
 * An anvil wall runs along each trough, this far to one side of it (the same side all round, a pinwheel) and centred
 * this far out: a body shoved across the trough into it is stunned with its feet on the trough's edge.
 */
const FORGE_ANVIL = { offset: 1.6, out: 8.6, halfWidth: 2.2 } as const;
/** The two pairs of troughs erupt in turn: half the cycle apart. */
const FORGE_FIRST = 2;
const FORGE_TURN = (rules.rifts.cycle.dormant + rules.rifts.cycle.warn + rules.rifts.cycle.erupt) / 2;

const round3 = (v: number): number => Math.round(v * 1000) / 1000;
/** A point `out` meters from the centre at `deg` (0 = +z, 90 = +x), `side` meters to the clockwise side of that line. */
const polar = (deg: number, out: number, side = 0): Vec2Data => {
  const a = deg * DEG;
  return { x: round3(Math.sin(a) * out + Math.cos(a) * side), z: round3(Math.cos(a) * out - Math.sin(a) * side) };
};
/** The same place seen from the other team's side: every structure of a layout has one. */
const across = (p: Vec2Data): Vec2Data => ({ x: -p.x, z: -p.z });

/** A trough along the spoke at `deg`: a crack that wanders a little off the straight line, as cast iron does. */
const trough = (deg: number): Vec2Data[] => {
  const [from, to] = FORGE_TROUGH;
  return [0, 0.12, -0.1, 0.12, -0.08, 0].map((side, i, all) => polar(deg, from + ((to - from) * i) / (all.length - 1), side));
};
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
 *   - Hexagon, 18 m to each side (ADR 0018), flat sides behind the spawns, a corner on each flank.
 *   - Troughs: 30° either side of the east-west axis, from 5.2 m to 11.6 m out. Opposite ones erupt together, the
 *     two pairs in turn. The ways to the orb straight from a spawn and straight from a flank are clear.
 *   - Four anvil walls (concrete: cover and the fog of war), one along each trough, a pinwheel.
 *   - A furnace pillar closes each trough's outer end; a shard lies behind it, against the wall.
 *   - A spiked wall deep in each flank pocket; a chevron of two low wood barriers before each spawn; four crates.
 */
const forge: ArenaLayout = {
  name: "The Forge",
  description: "A six-sided foundry. Troughs of fire run out from the orb like spokes and erupt in turn; an anvil wall stands along each one, spikes wait in the pockets on the flanks.",
  shape: { kind: "polygon", sides: 6, apothem: FORGE_APOTHEM },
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
    { kind: "spikes", x: 15, z: 0, halfWidth: 1.8, halfDepth: 0.4, rotDeg: 90 },
    { kind: "spikes", x: -15, z: 0, halfWidth: 1.8, halfDepth: 0.4, rotDeg: 90 },
    // A chevron before each spawn, open in the middle: the straight way to the orb is not walled off.
    { kind: "wood", x: 2.7, z: 8.4, halfWidth: 1.5, halfDepth: 0.35, rotDeg: -20, hp: 60 },
    { kind: "wood", x: -2.7, z: -8.4, halfWidth: 1.5, halfDepth: 0.35, rotDeg: -20, hp: 60 },
    { kind: "wood", x: -2.7, z: 8.4, halfWidth: 1.5, halfDepth: 0.35, rotDeg: 20, hp: 60 },
    { kind: "wood", x: 2.7, z: -8.4, halfWidth: 1.5, halfDepth: 0.35, rotDeg: 20, hp: 60 },
    { kind: "crate", x: 12, z: 2.6, radius: 0.75, hp: 40 },
    { kind: "crate", x: -12, z: -2.6, radius: 0.75, hp: 40 },
    { kind: "crate", x: 5.5, z: 13.8, radius: 0.75, hp: 40 },
    { kind: "crate", x: -5.5, z: -13.8, radius: 0.75, hp: 40 },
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

/** The Frost Gates: a regular octagon, this far from the centre to each side (38 m across: 18% more floor than the stone arena). */
const FROST_APOTHEM = 19;
/** The spawns stand further out than on the round arenas: the octagon is wider. */
const FROST_SPAWN = 13;
/**
 * A gate's centre lies this far out on each diagonal (16.4 m from the centre, the side is 19 m out): its ring ends
 * short of where a body's centre stops against the wall, so a body thrown into the corner goes through the gate
 * before it can reach the wall.
 */
const FROST_GATE = 11.6;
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
 *   - Octagon, 19 m to each side (ADR 0018); ice everywhere but the dais (4.5 m) and the two spawn pads.
 *   - Two portal pairs: NE ↔ SW and NW ↔ SE, 1.5 m rings in the corners.
 *   - The whole outer wall is spiked (rules.spikes.slamDamage on a slam into it).
 *   - Two ice walls (concrete) beside the middle cut sight between the flanks; low wood barriers before the spawns;
 *     four crates that slide far on the ice.
 */
const frost: ArenaLayout = {
  name: "Frost Gates",
  description: "Ice underfoot, a spiked wall all round, and a gate in each corner: what goes into one comes out of the opposite one, still sliding.",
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
    { kind: "crate", x: -4.5, z: 5, radius: 0.75, hp: 40 },
    { kind: "crate", x: 4.5, z: -5, radius: 0.75, hp: 40 },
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

/** Register a new arena here; the menu, the sim and the renderer pick it up from this map. */
export const arenas = { classic, forge, frost } satisfies Record<string, ArenaLayout>;

export type ArenaId = keyof typeof arenas;

export const ARENA_IDS = Object.keys(arenas) as ArenaId[];

export const isArenaId = (id: string): id is ArenaId => Object.hasOwn(arenas, id);
