// Quill's code effect ids: what an ability (or the companion) names through `vfx.code`, the hooks, the module.

import type { CodeHook } from "../codeEffects.ts";

export const QUILL_CODES = {} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;
