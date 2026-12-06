// Atrax's code effect ids: what an ability names through `vfx.code`, the hooks, the module. All drawn by his module
// (index.ts), in his palette: pale silk, sand gold, bark brown, the dark ochre under it (docs/ART_STYLE.md §3).

import type { CodeHook } from "../codeEffects.ts";

export const LATCH_CODES = {
  /** A thin crescent of silk swept the way the hook goes, one hand then the other; the heavy strike two halves torn apart, a flash (Fang.ts). */
  latch_fang: { on: ["kit"], module: "latch/Fang.ts" },
  /** A thread of silk from his wrist to the line in flight and to where it stuck while he is reeled in; a web where it sticks (Silk.ts). */
  latch_dragline: { on: ["kit", "chain"], module: "latch/Silk.ts" },
  /** A strand of silk along the arc; a web spun over the landing circle, wider off a wall; a small web on any landing that arms him (Silk.ts). */
  latch_pounce: { on: ["kit"], module: "latch/Silk.ts" },
  /** A web at his feet while the stance holds; struck, it tears toward the attacker and a strand follows the vault (Silk.ts). */
  latch_backflip: { on: ["kit"], module: "latch/Silk.ts" },
  /** Threads gathered at his hands; a gust of silk thrown flat over the cone, strands carried with it (Spray.ts). */
  latch_silkspray: { on: ["kit"], module: "latch/Spray.ts" },
  /** A ring of gold torn out from him on the floor, dust, silk shaken off (Spray.ts). */
  latch_frenzy: { on: ["kit"], module: "latch/Spray.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type LatchCode = keyof typeof LATCH_CODES;
