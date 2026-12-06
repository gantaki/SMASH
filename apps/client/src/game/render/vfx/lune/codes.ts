// Lune's code effect ids: what an ability (or the companion) names through `vfx.code`, the hooks, the module.

import type { CodeHook } from "../codeEffects.ts";

// The shots' heads are drawn by the module over the view's plain core (no `flight` hook, which would take the core away).

export const LUNE_CODES = {
  /** Three thin needles of light with a moon-white head, silver dust left hanging; a spark orbits the target for each stack of light (lune/Moonshard.ts). */
  lune_moonshard: { on: ["kit"], module: "lune/Moonshard.ts" },
  /** The crest of a moon wave over a tide strip; Undertow's tide runs back and a ribbon of current drags the target in (lune/Ebb.ts). */
  lune_ebb: { on: ["kit"], module: "lune/Ebb.ts" },
  /** A weightless glide: a faint tide flowing on the floor behind her, silver dust hanging, a thin bubble while she is unstoppable (lune/Drift.ts). */
  lune_drift: { on: ["kit"], module: "lune/Drift.ts" },
  /** A low smooth wall of tide rushing out, a dome of moonlight that turns shots away (lune/Repulse.ts). */
  lune_repulse: { on: ["kit"], module: "lune/Repulse.ts" },
  /** A small moon in her hand; a low wall of moonlight rises in a ring where the circle closed, round the enemies it holds (lune/Moonring.ts). */
  lune_moonring: { on: ["kit"], module: "lune/Moonring.ts" },
  /** A pale half-lit moon; its pull drawn on the floor as tide flowing inward, rings closing, dust and crates drawn in (lune/Moon.ts). */
  lune_moon: { on: ["kit"], module: "lune/Moon.ts" },
  /** A spiral of moonlight, a wall of tide closing in, a column rising; the collapse throws the wall out (lune/Collapse.ts). */
  lune_collapse: { on: ["kit"], module: "lune/Collapse.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type LuneCode = keyof typeof LUNE_CODES;
