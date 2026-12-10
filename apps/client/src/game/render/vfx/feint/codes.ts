// Jana's code effect ids: what an ability names through `vfx.code`, the hooks, the module.
// All are drawn by her module (index.ts, the `kit` hook), from the parts in engine.ts and parts.ts.

import { abilityById, getChampion, type AbilitySlot, type AbilityVfx } from "@smash/content";
import type { Unit } from "@smash/sim";
import type { CodeHook } from "../codeEffects.ts";
import type { FxCtx } from "../kits.ts";

export const FEINT_CODES = {
  /** A feather turning in the hand; the feather in flight leading a white-hot streak in a violet ribbon; a star glint, diamond sparks and feathers fluttering down where it lands (Feathers.ts). */
  feint_quick_feather: { on: ["kit", "flight"], module: "feint/Feathers.ts" },
  /** The same feather, heavier, small feathers whirling in to the hand in a vortex as it winds up: a wider streak, more feathers peeling off; where it lands a shock ring, and on the first shove a skid of light along it (Feathers.ts). */
  feint_pincer: { on: ["kit", "flight"], module: "feint/Feathers.ts" },
  /** Pink hearts and motes drawn in to the hand as it winds up; the feather in the lure's magenta, twinkling on its way; hearts burst out of the hit, circle the head and float up while the lure lasts, a glint leads the enemy on (Feathers.ts, Lure.ts). */
  feint_lure: { on: ["kit", "flight"], module: "feint/Lure.ts" },
  /** Panes of mirror light at both ends and a streak between them, for her own team (Tricks.ts). */
  feint_switch: { on: ["kit"], module: "feint/Tricks.ts" },
  /** Shards circling the chest through the stance; struck, the shared pop; with no double, a short streak away; Double Bluff's cloud of feathers (Tricks.ts). */
  feint_fake_out: { on: ["kit"], module: "feint/Tricks.ts" },
  /** A pane where the Double steps out; the shared pop (a mirror shattering) for every double, image and copy of hers that pops or goes (Tricks.ts, engine.ts). */
  feint_double: { on: ["kit"], module: "feint/Tricks.ts" },
  /** The circle drawn through the wind-up; a star, a wave, the circle, pentagon and diamonds on the floor, streaks to every place, a pane at each; faint panes behind the places while it stands (Hall.ts). */
  feint_hall: { on: ["kit"], module: "feint/Hall.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type FeintCode = keyof typeof FEINT_CODES;

export const isFeintCode = (code: string | undefined): code is FeintCode => !!code && Object.hasOwn(FEINT_CODES, code);

/** The champion whose moves a unit's are: its own, or its owner's for a double (a status's source may be either). */
export function championOf(c: FxCtx, id: number): Unit | undefined {
  const u = c.state.units.find((x) => x.id === id);
  if (u?.kind === "companion") return c.state.units.find((x) => x.id === u.owner);
  return u;
}

/**
 * The Spine effect a hook of slot `slot` names (its ability's `vfx`), for the champion whose moves unit `id`'s are:
 * what the module lays over its own code effect for an event the view plays no Spine effect for (FxCtx.spine).
 */
export function slotVfx(c: FxCtx, id: number, slot: AbilitySlot, hook: Exclude<keyof AbilityVfx, "code">): string | undefined {
  const src = championOf(c, id);
  return src?.kind === "champion" ? getChampion(src.champion).abilities[slot]?.vfx?.[hook] : undefined;
}

/** The code effect of ability `id` when it is one of Jana's, else undefined. */
export function feintCode(id: string | null | undefined): FeintCode | undefined {
  const code = id ? abilityById(id)?.vfx?.code : undefined;
  return isFeintCode(code) ? code : undefined;
}
