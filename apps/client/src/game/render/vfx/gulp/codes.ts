// Chanchu's code effect ids: what an ability names through `vfx.code`, the hooks, the module. All are drawn by his
// module (index.ts, the `kit` hook), from the parts in engine.ts and parts.ts.

import { abilityById } from "@smash/content";
import type { CodeHook } from "../codeEffects.ts";

export const GULP_CODES = {
  /**
   * A glob of his spit swelling at his lips, let go on a string that snaps; in flight a glob of cobalt jelly stretched
   * along its way, two drops after it, drops falling off; where it strikes it flattens on the body and slides down for
   * its slow, flecks flying off as blots that dry (Spit.ts).
   */
  gulp_spit: { on: ["kit", "flight"], module: "gulp/Spit.ts" },
  /**
   * His tongue, pink and wet, from his mouth to its tip (no core, no chain); on an enemy it sticks, strings of spit hang
   * from it as it pulls, then it snaps back; on an ally it carries them into his mouth in a glob of jelly (Spit.ts,
   * Mouth.ts).
   */
  gulp_tongue: { on: ["kit", "flight", "chain"], module: "gulp/Spit.ts" },
  /** Spit off his feet and belly as he leaps; the landing throws up a crown of jelly out to its radius (Mouth.ts). */
  gulp_flop: { on: ["kit"], module: "gulp/Mouth.ts" },
  /** Air and spit drawn into the open mouth from its arc, strings across his lips; what it swallows goes in as a glob (Mouth.ts). */
  gulp_maw: { on: ["kit"], module: "gulp/Mouth.ts" },
  /** A glob lobbed high that spreads into the bog: mud under his jelly, bubbles; a foe in it stuck, strings to the floor (Bog.ts). */
  gulp_bog: { on: ["kit"], module: "gulp/Bog.ts" },
  /** A glob swelling at his lips; what he holds goes out in it: a friend lands from a glob in a small crown (Mouth.ts). */
  gulp_spitout: { on: ["kit"], module: "gulp/Mouth.ts" },
  /**
   * A huge tongue lashing out writhing, a coil round everyone in the cone, reeled in with them; swollen, a thick shell of
   * jelly round him while he holds them; a spray as they come out. `shell`: every shield he gives, on whoever holds it,
   * a round shell of his jelly, marbled, dented where a hit lands, melting at its end (Gulp.ts, Shells.ts).
   */
  gulp_gulp: { on: ["kit", "shell"], module: "gulp/Gulp.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type GulpCode = keyof typeof GULP_CODES;

export const isGulpCode = (code: string | undefined): code is GulpCode => !!code && Object.hasOwn(GULP_CODES, code);

/** The code effect of ability `id` when it is one of Chanchu's, else undefined. */
export function gulpCode(id: string | null | undefined): GulpCode | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return isGulpCode(code) ? code : undefined;
}
