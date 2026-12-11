// Tala's code effect ids: what an ability (or the companion) names through `vfx.code`, the hooks, the module.

import type { CodeHook } from "../codeEffects.ts";

export const TALLY_CODES = {
  /** Halos along the bullets' real paths, hotter round by round; barrel heat, powder smoke; the drum and casings of a reload; Fanfire's gathered powder (SixShooter.ts). */
  tally_six: { on: ["kit"], module: "tally/SixShooter.ts" },
  /** The rifle's heavy halo, a cooling line from the muzzle and a band of smoke along the whole path, thinner each pierce (Longshot.ts). */
  tally_longshot: { on: ["kit"], module: "tally/Longshot.ts" },
  /** Smoke hanging in the cone, sparks, dust where she leaves the floor and where she lands, a short skid there, the drum full where she lands (Kickback.ts). */
  tally_kickback: { on: ["kit"], module: "tally/Kickback.ts" },
  /** A spring of brass light round her, a turn a round fed, letting a turn go with a click every round of haste (Overwind.ts). */
  tally_overwind: { on: ["kit"], module: "tally/Overwind.ts" },
  /** The coiled loop in flight (its head: no core), the wire to the catch while it is tied, its snap, and the wire coiled round the legs for the root (Lasso.ts). */
  tally_lasso: { on: ["kit", "flight"], module: "tally/Lasso.ts" },
  /** Throw sparks, a fuse ring burning down a dash a tick, key sparks; the blast's cogs, smoke ring and stain (Ticker.ts). */
  tally_ticker: { on: ["kit"], module: "tally/Ticker.ts" },
  /** A drum of four brass chambers at her feet counting the slugs, brass halos along their paths, casings, smoke (Drumfire.ts). */
  tally_drumfire: { on: ["kit"], module: "tally/Drumfire.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;
