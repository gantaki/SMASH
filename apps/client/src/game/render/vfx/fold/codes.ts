// Senba's code effect ids: what an ability names through `vfx.code`, the hooks, the module. All are drawn by her
// module (index.ts, the `kit` hook), from the parts in parts.ts.

import { abilityById } from "@smash/content";
import type { CodeHook } from "../codeEffects.ts";

export const FOLD_CODES = {
  /**
   * A sheet folding into a paper dart in her hand; the dart in flight, two-sided paper rolling from wing to wing, its
   * shadow on the floor and a crease of light behind it; through a gate it folds shut, the air opens along a seam at
   * both rings and it opens out again; where it ends a flash, a paper cut and scraps of paper on a body, stuck and
   * dropped on a wall, gliding down out of range (Dart.ts).
   */
  fold_dart: { on: ["kit", "flight"], module: "fold/Dart.ts" },
  /**
   * A sheet of paper opening between her palms; in flight it stands across the flight folded into a shallow V, its
   * crease lit, the floor creased behind it; through a gate it folds shut and opens out of the other ring; on a body it
   * wraps round it and is torn off, a slam that follows lights a crease on the wall; out of range it falls flat (Crease.ts).
   */
  fold_crease: { on: ["kit", "flight"], module: "fold/Crease.ts" },
  /**
   * A pleated paper fan over the fold, tipped toward the enemy, its ribs lit; a shot folded in runs down its pleat in
   * light; it shuts after 2 s. Return to Sender: brighter ribs, a snap shut, and what it swallowed flies back as her
   * darts (Pleat.ts; the darts Dart.ts).
   */
  fold_pleat: { on: ["kit"], module: "fold/Pleat.ts" },
  /**
   * Through the wind-up she comes apart from the head down into a flock of small paper cranes swirling round her; at the
   * blink they stream to the spot in two curving arms, circle it and fold back into her from the feet up (Slip.ts; her
   * body is hidden through the module's `presence`).
   */
  fold_slip: { on: ["kit"], module: "fold/Slip.ts" },
  /**
   * A paper frog folded in her hand hops to the circle, sits in its middle as it glows green and leaps when it closes;
   * an enemy it turns is drawn as a large green paper frog hopping where he goes, unfolding when he is himself again
   * (Frog.ts; his body is hidden through the module's `presence`).
   */
  fold_frog: { on: ["kit"], module: "fold/Frog.ts" },
  /**
   * The ultimate, lit: a column of light and circling darts on her through the wind-up, the crease drawn out with a dart
   * riding each end; a pleated page over the far side, its ridges and rim lit, sparks off the crease; it turns over with
   * a blade of light on its edge, carrying whoever it takes out of sight; the landing a big flash, a wave of light over
   * the near side, a burst of darts and a storm of scraps (FoldOver.ts; the view's telegraph stays under it).
   */
  fold_over: { on: ["kit"], module: "fold/FoldOver.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type FoldCode = keyof typeof FOLD_CODES;

export const isFoldCode = (code: string | undefined): code is FoldCode => !!code && Object.hasOwn(FOLD_CODES, code);

/** The code effect of ability `id` when it is one of Senba's, else undefined. */
export function foldCode(id: string | null | undefined): FoldCode | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return isFoldCode(code) ? code : undefined;
}
