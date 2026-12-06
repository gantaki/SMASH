// Atrax's code effect ids: what an ability names through `vfx.code`, the hooks, the module. All drawn by his module
// (index.ts), in his palette: pale silk, sand gold, bark brown, the dark ochre under it (docs/ART_STYLE.md §3).

import type { CodeHook } from "../codeEffects.ts";

export const LATCH_CODES = {
  /** Two thin arcs of silk in the air the way the hook goes, one hand then the other; armed, red on the hooks; the heavy strike a red X in the air and on the floor (Fang.ts). */
  latch_fang: { on: ["kit"], module: "latch/Fang.ts" },
  /** A thread of silk from his wrist to the line in flight and to where it stuck while he is reeled in; a burst of silk where it sticks (Silk.ts). */
  latch_dragline: { on: ["kit", "chain"], module: "latch/Silk.ts" },
  /** A strand of silk along the arc; a ring over the landing circle, wider off a wall; dust on any landing that arms him (Silk.ts). */
  latch_pounce: { on: ["kit"], module: "latch/Silk.ts" },
  /** Struck, silk torn off him toward the attacker, and a strand follows the vault (Silk.ts). */
  latch_backflip: { on: ["kit"], module: "latch/Silk.ts" },
  /** Threads gathered at his hands; a gust of silk thrown flat over the cone, strands carried with it (Spray.ts). */
  latch_silkspray: { on: ["kit"], module: "latch/Spray.ts" },
  /** A ring of gold torn out from him on the floor, dust, silk shaken off (Spray.ts). */
  latch_frenzy: { on: ["kit"], module: "latch/Spray.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type LatchCode = keyof typeof LATCH_CODES;
