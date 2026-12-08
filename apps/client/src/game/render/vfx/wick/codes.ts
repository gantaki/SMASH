// Tenebra's code effect ids: what an ability names through `vfx.code`, the hooks, the module. All are drawn by her
// module (index.ts, the `kit` hook), from the parts in engine.ts and parts.ts.

import { abilityById } from "@smash/content";
import type { CodeHook } from "../codeEffects.ts";

export const WICK_CODES = {
  /**
   * A drop of hot wax swelling in her hand; in flight a glossy ivory drop with an amber edge, a thread of tallow heat
   * behind it, dripping as it flies (the drops set as spots on the floor); where it strikes a splash of wax setting
   * round the feet, or, on a burning candle, its wax thrown up into the candle (Shots.ts, Doom.ts).
   */
  wick_drip: { on: ["kit", "flight"], module: "wick/Shots.ts" },
  /**
   * A big molten drop with a wick burning on it; the splash where it strikes, and the doom's candle: wax flying up off
   * the body into it, drips down it as it burns, its flame jumping at a feed; the burst melts it down (a flare, wax
   * running down the body into a pool) and its wax flies back to her in arcs, more for every feed (Shots.ts, Doom.ts).
   */
  wick_hex: { on: ["kit", "flight"], module: "wick/Doom.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type WickCode = keyof typeof WICK_CODES;

export const isWickCode = (code: string | undefined): code is WickCode => !!code && Object.hasOwn(WICK_CODES, code);

/** The code effect of ability `id` when it is one of Tenebra's, else undefined. */
export function wickCode(id: string | null | undefined): WickCode | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return isWickCode(code) ? code : undefined;
}
