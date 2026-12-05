// Rosmar's code effect ids: what an ability names through `vfx.code`, the hooks, the module. Drawn by his module
// (index.ts), seawater thrown as the drops of water.ts, and the chain on his harpoon.

import type { CodeHook } from "../codeEffects.ts";

export const HAUL_CODES = {
  /** A chain of links from his fist to the harpoon in flight, to the body it drags or throws, to his Anchor held and swung; reeled in after (HarpoonChain.ts). */
  haul_harpoon: { on: ["kit", "chain"], module: "haul/HarpoonChain.ts" },
  /** A faint wet streak left on the floor by his belly, drying into puddles; a splash where he flops down and a bow spray off his sides (BellySlide.ts). */
  haul_belly_slide: { on: ["kit"], module: "haul/BellySlide.ts" },
  /** He shakes the water off himself as he swells, over a wet patch; drips run off him while the guard holds, in place of the bubble (Blubber.ts). */
  haul_blubber: { on: ["kit", "guard"], module: "haul/Blubber.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type HaulCode = keyof typeof HAUL_CODES;
