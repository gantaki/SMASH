// Trill's code effect ids: what an ability names through `vfx.code`, the hooks, the module. All are drawn by his
// module (index.ts, the `kit` hook), from the parts in engine.ts and parts.ts.

import { abilityById } from "@smash/content";
import type { CodeHook } from "../codeEffects.ts";

export const TRILL_CODES = {
  /**
   * An eighth note forming in his hand; the note in flight, bobbing, the stave opening behind it in a violet halo, notes
   * let go along the way; where it strikes a flash of rosin and a burst of magic, and round an enemy (lento) or a friend
   * (tempo) a ring, notes and a band of the stave in the status's colour; on a wall a ring and the stave printed (Note.ts).
   */
  trill_note: { on: ["kit", "flight"], module: "trill/Note.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type TrillCode = keyof typeof TRILL_CODES;

export const isTrillCode = (code: string | undefined): code is TrillCode => !!code && Object.hasOwn(TRILL_CODES, code);

/** The code effect of ability `id` when it is one of Trill's, else undefined. */
export function trillCode(id: string | null | undefined): TrillCode | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return isTrillCode(code) ? code : undefined;
}
