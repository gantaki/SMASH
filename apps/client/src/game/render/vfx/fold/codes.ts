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
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type FoldCode = keyof typeof FOLD_CODES;

export const isFoldCode = (code: string | undefined): code is FoldCode => !!code && Object.hasOwn(FOLD_CODES, code);

/** The code effect of ability `id` when it is one of Senba's, else undefined. */
export function foldCode(id: string | null | undefined): FoldCode | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return isFoldCode(code) ? code : undefined;
}
