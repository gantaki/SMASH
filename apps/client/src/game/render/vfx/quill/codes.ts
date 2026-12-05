// Hystrix's code effect ids: what an ability (or the companion) names through `vfx.code`, the hooks, the module.
// All are drawn by his module (index.ts, the `kit` hook); the quills in flight stay the view's own (Fx.makeProjectile),
// his module only lights their tracers, so none lists `flight`.

import { abilityById } from "@smash/content";
import type { CodeHook } from "../codeEffects.ts";

export const QUILL_CODES = {
  /** A glint and venom drips in the paw; a fan of streaks on the floor; a venom tracer behind each quill, a glint where it strikes (Spray.ts, Flight.ts). */
  quill_spray: { on: ["kit"], module: "quill/Spray.ts" },
  /** The long quill held back, its tip lighting; a heavy tracer; nailed into a wall: venom veins in the stone, the quill through the target (LongQuill.ts). */
  quill_long: { on: ["kit"], module: "quill/LongQuill.ts" },
  /** A venom whirl under the spin, a pale shell of guard, sparks off the quills; a ring as it goes, a glint on the hit (Tumble.ts). */
  quill_tumble: { on: ["kit"], module: "quill/Tumble.ts" },
  /** The guarded arc in quill-strokes, closing as the stance runs out; a glint where his back is struck, the answer's flare (Bristle.ts). */
  quill_bristle: { on: ["kit"], module: "quill/Bristle.ts" },
  /** A sheaf of quills up from his back; a warning that builds on the circle; quills raining down, a volley that sticks in the floor, a cage round the rooted (QuillRain.ts). */
  quill_rain: { on: ["kit"], module: "quill/QuillRain.ts" },
  /** Dust from its paws; curled up, a flare and a ring of quill-strokes for as long as it lies; its echo's streaks (Hoglet.ts). */
  quill_hoglet: { on: ["kit"], module: "quill/Hoglet.ts" },
  /** A venom whirl and rings closing in through the spin, motes drawn in; the volley's flash and sixteen streaks on the floor (Quillburst.ts). */
  quill_burst: { on: ["kit"], module: "quill/Quillburst.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type QuillCode = keyof typeof QUILL_CODES;

export const isQuillCode = (code: string | undefined): code is QuillCode => !!code && Object.hasOwn(QUILL_CODES, code);

/** The code effect of ability `id` when it is one of Hystrix's, else undefined. */
export function quillCode(id: string | null | undefined): QuillCode | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return isQuillCode(code) ? code : undefined;
}
