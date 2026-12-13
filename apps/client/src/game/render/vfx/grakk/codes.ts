// Grakk's code effect ids: what an ability (or the companion) names through `vfx.code`, the hooks, the module.
// All drawn by his module (index.ts), beside his approved Spine effects; the view keeps drawing his axe in flight.

import type { CodeHook } from "../codeEffects.ts";

export const GRAKK_CODES = {
  /** A crescent of gold on the floor along each chop (Cleave.ts). */
  grakk_cleave: { on: ["kit"], module: "grakk/Cleave.ts" },
  /** A streak of gold air behind the spinning axe, sparks off its edge; Hooked Axe's chain of gold hauled taut (AxeThrow.ts). */
  grakk_axe: { on: ["kit"], module: "grakk/AxeThrow.ts" },
  /** A faint flow of air along the arc, motes closing on the landing circle; cracks, dust and navy smoke where he lands (Leap.ts). */
  grakk_leap: { on: ["kit"], module: "grakk/Leap.ts" },
  /** A ward of gold plates for the stance; it bursts when it catches a hit and a gold cut flies to the attacker (Counter.ts). */
  grakk_counter: { on: ["kit"], module: "grakk/Counter.ts" },
  /** The shield hand filling with light; a wall of air shoved over the cone; cracks on the wall a slam meets (ShieldBash.ts). */
  grakk_bash: { on: ["kit"], module: "grakk/ShieldBash.ts" },
  /** A faint flow of air behind the Hound's run; a collar on the floor for the root, a column of light for the scent (Hound.ts). */
  grakk_hound: { on: ["kit"], module: "grakk/Hound.ts" },
  grakk_standard: { on: ["kit"], module: "grakk/Standard.ts" },
  /** A low smooth wall of gold wind at the edge of the spin, a ring on each tick; it opens and dies at the end (Whirlwind.ts). */
  grakk_whirl: { on: ["kit"], module: "grakk/Whirlwind.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;
