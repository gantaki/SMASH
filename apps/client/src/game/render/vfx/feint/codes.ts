// Feint's code effect ids: what an ability names through `vfx.code`, the hooks, the module.
// All are drawn by her module (index.ts, the `kit` hook).

import { abilityById } from "@smash/content";
import type { CodeHook } from "../codeEffects.ts";

export const FEINT_CODES = {
  /** A feather turning in the hand; the feather in flight leading a white-hot streak in a violet ribbon; a star glint, diamond sparks and feathers fluttering down where it lands, a ring for the slow (QuickFeather.ts). */
  feint_quick_feather: { on: ["kit", "flight"], module: "feint/QuickFeather.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type FeintCode = keyof typeof FEINT_CODES;

export const isFeintCode = (code: string | undefined): code is FeintCode => !!code && Object.hasOwn(FEINT_CODES, code);

/** The code effect of ability `id` when it is one of Feint's, else undefined. */
export function feintCode(id: string | null | undefined): FeintCode | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return isFeintCode(code) ? code : undefined;
}
