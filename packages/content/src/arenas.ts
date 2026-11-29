// The arenas a match can be played on (GAME_DESIGN §2.7). Every arena shares the floor's shape, the wall, the spawns,
// the orb and sudden death (`arena`); a layout says what the floor is made of and what stands on it.
// Layouts are point-symmetric about the centre, so neither team is favoured (content.test.ts checks it).

import { arena } from "./arena.ts";
import type { ArenaLayout } from "./types.ts";

/** The original arena: sandstone, six concrete walls with fog of war behind them, the orb in the open middle. */
const classic: ArenaLayout = {
  name: "Stone Arena",
  description: "Sandstone and concrete walls with the fog of war behind them. The orb appears in the open middle.",
  orbDais: 5.6,
  surfaces: [],
  obstacles: arena.obstacles,
  portals: [],
  pads: [],
};

/** Register a new arena here; the menu, the sim and the renderer pick it up from this map. */
export const arenas = { classic } satisfies Record<string, ArenaLayout>;

export type ArenaId = keyof typeof arenas;

export const ARENA_IDS = Object.keys(arenas) as ArenaId[];

export const isArenaId = (id: string): id is ArenaId => Object.hasOwn(arenas, id);
