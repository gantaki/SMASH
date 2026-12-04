// Haul's code effect ids: what an ability names through `vfx.code`, the hooks, the module. Drawn by his module
// (index.ts) on the `kit` hook.

import type { CodeHook } from "../codeEffects.ts";

export const HAUL_CODES = {
  /** A soft dark wet streak left on the floor by his belly, drying away; dust where he flops down and off his sides (BellySlide.ts). */
  haul_belly_slide: { on: ["kit"], module: "haul/BellySlide.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type HaulCode = keyof typeof HAUL_CODES;
