// The arenas a match can be played on (GAME_DESIGN §2.7). Every arena shares the grid of floor tiles, the orb and
// sudden death (`arena`); a layout says what the floor is made of, what stands on it and where its rifts run, and may
// give the wall its own shape and the teams their own spawns (ADR 0018).
// Layouts are point-symmetric about the centre, so neither team is favoured (content.test.ts checks it).

import { arena, rules } from "./arena.ts";
import type { ArenaLayout, Vec2Data } from "./types.ts";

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

/** A crack along an arc of `radius` around the centre, `halfSpanDeg` either side of `centerDeg` (0 = +z, 90 = +x). */
const arc = (centerDeg: number, halfSpanDeg: number, radius: number): Vec2Data[] =>
  [-1, -0.6, -0.2, 0.2, 0.6, 1].map((k) => {
    const a = (centerDeg + k * halfSpanDeg) * DEG;
    // Rounded, so that a rift and its mirror image are the same numbers with the signs turned.
    return { x: Math.round(Math.sin(a) * radius * 1000) / 1000, z: Math.round(Math.cos(a) * radius * 1000) / 1000 };
  });

/** Where the Forge's fire runs: a broken ring round the orb, open toward both spawns and both flanks. */
const FORGE_RING = 6.6;
const FORGE_ARC = 24;
/** The pillar behind each rift stands this far out: a body slammed into it from the middle lies on the rift's edge. */
const FORGE_PILLAR = 6.3;
/** A shard lies this far out on each diagonal: a step behind its pillar. */
const FORGE_SHARD = 7.7;
/** The two pairs of rifts erupt in turn: half the cycle apart. */
const FORGE_FIRST = 2;
const FORGE_TURN = (rules.rifts.cycle.dormant + rules.rifts.cycle.warn + rules.rifts.cycle.erupt) / 2;

/**
 * The Forge. One signature mechanic: **fire in the floor.** Four rifts ring the orb, one on each diagonal; they glow,
 * then erupt, in turn, for the whole match. The ways to the orb straight from a spawn and from a flank are clear; a
 * fight over the orb has fire on every diagonal, and a stone pillar right behind each rift: a body slammed into the
 * pillar is stunned on the rift's edge. Spiked walls on the flanks make a slam there hurt more.
 *
 *   - Rifts: arcs at 6.6 m on the diagonals, 48° each. Opposite ones erupt together, the two pairs in turn.
 *   - Four stone pillars just outside the rifts: the only sight cover, and the anvil for a shove across the fire.
 *   - Spiked walls on both flanks (x = ±13); low wood barriers in front of the spawns; four crates near the spikes.
 */
const forge: ArenaLayout = {
  name: "The Forge",
  description: "Fire rifts ring the orb and erupt in turn: they glow first, then burn whoever stands on them. A pillar stands behind each one, spiked walls on the flanks.",
  orbDais: 4.2,
  surfaces: [],
  obstacles: [
    { kind: "stone", x: FORGE_PILLAR, z: FORGE_PILLAR, radius: 0.9 },
    { kind: "stone", x: -FORGE_PILLAR, z: -FORGE_PILLAR, radius: 0.9 },
    { kind: "stone", x: -FORGE_PILLAR, z: FORGE_PILLAR, radius: 0.9 },
    { kind: "stone", x: FORGE_PILLAR, z: -FORGE_PILLAR, radius: 0.9 },
    { kind: "spikes", x: 13, z: 0, halfWidth: 2.2, halfDepth: 0.4, rotDeg: 90 },
    { kind: "spikes", x: -13, z: 0, halfWidth: 2.2, halfDepth: 0.4, rotDeg: 90 },
    { kind: "wood", x: 0, z: 8.6, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "wood", x: 0, z: -8.6, halfWidth: 2, halfDepth: 0.35, rotDeg: 0, hp: 60 },
    { kind: "crate", x: 10.5, z: 4.5, radius: 0.75, hp: 40 },
    { kind: "crate", x: -10.5, z: -4.5, radius: 0.75, hp: 40 },
    { kind: "crate", x: 10.5, z: -4.5, radius: 0.75, hp: 40 },
    { kind: "crate", x: -10.5, z: 4.5, radius: 0.75, hp: 40 },
  ],
  portals: [],
  pads: [],
  // One against the back of each pillar: from the middle, across the rift and round the stone.
  shards: [
    { kind: "health", x: FORGE_SHARD, z: FORGE_SHARD },
    { kind: "health", x: -FORGE_SHARD, z: -FORGE_SHARD },
    { kind: "energy", x: -FORGE_SHARD, z: FORGE_SHARD },
    { kind: "energy", x: FORGE_SHARD, z: -FORGE_SHARD },
  ],
  rifts: [
    { points: arc(45, FORGE_ARC, FORGE_RING), delay: FORGE_FIRST },
    { points: arc(225, FORGE_ARC, FORGE_RING), delay: FORGE_FIRST },
    { points: arc(135, FORGE_ARC, FORGE_RING), delay: FORGE_FIRST + FORGE_TURN },
    { points: arc(315, FORGE_ARC, FORGE_RING), delay: FORGE_FIRST + FORGE_TURN },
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
