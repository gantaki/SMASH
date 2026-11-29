// The arenas a match can be played on (GAME_DESIGN §2.7). Every arena shares the floor's shape, the wall, the spawns,
// the orb and sudden death (`arena`); a layout says what the floor is made of and what stands on it.
// Layouts are point-symmetric about the centre, so neither team is favoured (content.test.ts checks it).

import { arena } from "./arena.ts";
import type { ArenaLayout } from "./types.ts";

/**
 * The original arena: sandstone, six concrete walls with fog of war behind them. The orb stands on a dais of solid
 * stone that never breaks (the slab and the first three rings, out to 5.6 m): the fight over the orb always has
 * ground under it, and the floor comes apart around it. The orb's clock is drawn on the dais's edge.
 */
const classic: ArenaLayout = {
  name: "Stone Arena",
  description: "Sandstone and concrete walls with the fog of war behind them. The orb's dais in the middle never breaks.",
  // Takes every tile whose centre is inside: rings 0–3 (centres up to 4.9 m), not ring 4 (6.3 m).
  surfaces: [{ surface: "dais", shape: "circle", x: 0, z: 0, radius: 5.6 }],
  obstacles: arena.obstacles,
  portals: [],
  pads: [],
};

/**
 * The glass hall. The floor is tempered glass over the abyss: it cracks under every blast and slowly under feet, and
 * a shove slides further on it. A ring of stone girders (a diamond through both spawns and both resonators) is the
 * safe way round; the orb's stone island in the middle is reached across a glass moat, straight from the spawn (short,
 * fragile) or over a grate bridge from a flank (long, safe, past a resonator).
 *
 *   - Spawns (0, ±12): grate platforms, never break.
 *   - Resonators (±12, 0): crystal pillars on the flanks; breaking one shatters the glass around it (rules.resonator).
 *   - Four stone pillars in the moat: the only sight cover, so crossing the glass is not a free shot.
 *   - Low glass panes in front of the spawns; a powder barrel and a crate in the outer glass of each half.
 */
const glass: ArenaLayout = {
  name: "Glass Hall",
  description: "A glass floor over the abyss: it cracks under blows and underfoot. The stone ring is the safe way round; the orb is in the middle, resonators on the flanks.",
  surfaces: [
    { surface: "tempered", shape: "circle", x: 0, z: 0, radius: arena.radius + 1 },
    // The girders: a diamond through the spawns and the resonators.
    { surface: "stone", shape: "rect", x: 6, z: 6, halfWidth: 8.6, halfDepth: 1.25, rotDeg: -45 },
    { surface: "stone", shape: "rect", x: -6, z: -6, halfWidth: 8.6, halfDepth: 1.25, rotDeg: -45 },
    { surface: "stone", shape: "rect", x: -6, z: 6, halfWidth: 8.6, halfDepth: 1.25, rotDeg: 45 },
    { surface: "stone", shape: "rect", x: 6, z: -6, halfWidth: 8.6, halfDepth: 1.25, rotDeg: 45 },
    // The orb's island, and the resonators' pads at the flank corners of the diamond.
    { surface: "stone", shape: "circle", x: 0, z: 0, radius: 4 },
    { surface: "stone", shape: "circle", x: 12, z: 0, radius: 2.2 },
    { surface: "stone", shape: "circle", x: -12, z: 0, radius: 2.2 },
    // Grate bridges from the flanks to the island, and the spawn platforms.
    { surface: "grate", shape: "rect", x: 7, z: 0, halfWidth: 3.2, halfDepth: 1.1, rotDeg: 0 },
    { surface: "grate", shape: "rect", x: -7, z: 0, halfWidth: 3.2, halfDepth: 1.1, rotDeg: 0 },
    { surface: "grate", shape: "rect", x: 0, z: 12.4, halfWidth: 3.6, halfDepth: 1.5, rotDeg: 0 },
    { surface: "grate", shape: "rect", x: 0, z: -12.4, halfWidth: 3.6, halfDepth: 1.5, rotDeg: 0 },
  ],
  obstacles: [
    { kind: "stone", x: 12, z: 0, radius: 0.85, hp: 60, resonator: true },
    { kind: "stone", x: -12, z: 0, radius: 0.85, hp: 60, resonator: true },
    { kind: "stone", x: 4, z: 4.8, radius: 0.8, hp: 150 },
    { kind: "stone", x: -4, z: -4.8, radius: 0.8, hp: 150 },
    { kind: "stone", x: -4, z: 4.8, radius: 0.8, hp: 150 },
    { kind: "stone", x: 4, z: -4.8, radius: 0.8, hp: 150 },
    { kind: "wood", x: 0, z: 8, halfWidth: 1.8, halfDepth: 0.3, rotDeg: 0, hp: 50, glass: true },
    { kind: "wood", x: 0, z: -8, halfWidth: 1.8, halfDepth: 0.3, rotDeg: 0, hp: 50, glass: true },
    { kind: "crate", x: 10, z: 10, radius: 0.75, hp: 20, explosive: true },
    { kind: "crate", x: -10, z: -10, radius: 0.75, hp: 20, explosive: true },
    { kind: "crate", x: -10, z: 10, radius: 0.75, hp: 40 },
    { kind: "crate", x: 10, z: -10, radius: 0.75, hp: 40 },
  ],
  portals: [],
  pads: [],
};

/** Register a new arena here; the menu, the sim and the renderer pick it up from this map. */
export const arenas = { classic, glass } satisfies Record<string, ArenaLayout>;

export type ArenaId = keyof typeof arenas;

export const ARENA_IDS = Object.keys(arenas) as ArenaId[];

export const isArenaId = (id: string): id is ArenaId => Object.hasOwn(arenas, id);
