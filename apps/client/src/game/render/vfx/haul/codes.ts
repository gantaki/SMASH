// Rosmar's code effect ids: what an ability names through `vfx.code`, the hooks, the module. Drawn by his module
// (index.ts), seawater thrown as the drops of water.ts, the chain on his harpoon, and his iron on the floor (marks.ts).

import type { CodeHook } from "../codeEffects.ts";

export const HAUL_CODES = {
  /** A chain of links from his fist to the harpoon in flight, to the body it drags or throws, to his Anchor held and swung; reeled in after (HarpoonChain.ts). */
  haul_harpoon: { on: ["kit", "chain"], module: "haul/HarpoonChain.ts" },
  /** A faint wet streak left on the floor by his belly, drying into puddles; a splash where he flops down and a bow spray off his sides (BellySlide.ts). */
  haul_belly_slide: { on: ["kit"], module: "haul/BellySlide.ts" },
  /** He shakes the water off himself as he swells, over a wet patch; drips run off him while the guard holds, in place of the bubble (Blubber.ts). */
  haul_blubber: { on: ["kit", "guard"], module: "haul/Blubber.ts" },
  /** A soft straight smear along every thrust, no cone; the 4th, the hook, adds a jet of water, a bright hit and a wet drag (Gaff.ts). */
  haul_gaff: { on: ["kit"], module: "haul/Gaff.ts" },
  /** A bola: two iron weights whirling on a hemp line; on the body, coils round its legs and the weights down beside it while it is grounded (Bola.ts). */
  haul_tangle: { on: ["kit", "flight"], module: "haul/Bola.ts" },
  /** On the companion: whirled on his chain, then a groove scored behind it with sparks, a clang on whom it strikes, a dent where it lies (AnchorThrow.ts). */
  haul_anchor: { on: ["kit"], module: "haul/AnchorThrow.ts" },
  /** A whirlpool opening under him while he spins the catch, spray off it, a ring of foam when he throws, a burst of water where it slams (Whirlpool.ts). */
  haul_heave: { on: ["kit"], module: "haul/Whirlpool.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type HaulCode = keyof typeof HAUL_CODES;
