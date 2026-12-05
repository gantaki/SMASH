// A button that can be pressed a second time for a while after the first press: a leap's second leap
// (LeapAbility.recast), a smoke cut short (MeltAbility.recastAfter). Every such window is read here in one shape, so
// presentation draws all of them alike (the marker over the champion's head, the ring on its button) without knowing
// the kind behind it. A new kind with a second press adds one reading to `secondPressOf` and nothing else
// (GAME_DESIGN §3 "Adding content").

import type { AbilitySlot } from "@smash/content";
import { abilityOf, type ChampionUnit } from "./state.ts";

/** A second press of `slot` that is, or is about to be, open. */
export interface SecondPress {
  slot: AbilitySlot;
  /** Seconds left before the window closes. */
  left: number;
  /** The whole window, in seconds: `left / window` is the share still to run. */
  window: number;
  /** A press now is taken. False while the window has not opened yet (a smoke in its first moment). */
  open: boolean;
}

/** The second press the champion has now, or null. Read-only: what presentation and bots may ask. */
export function secondPressOf(u: ChampionUnit): SecondPress | null {
  if (u.dead) return null;
  // A leap's second leap: from the first leap's start until its window runs out (a press in the air is kept).
  if (u.recast) {
    const a = abilityOf(u, u.recast.slot);
    if (a?.kind === "leap" && a.recast) return { slot: u.recast.slot, left: u.recast.time, window: a.recast.window, open: true };
  }
  // A smoke that may be cut short: its button again rises at once, once `recastAfter` has passed.
  if (u.melt) {
    const a = abilityOf(u, u.melt.slot);
    if (a?.kind === "melt" && a.recastAfter !== undefined) {
      return { slot: u.melt.slot, left: Math.max(0, u.melt.time), window: a.duration, open: a.duration - u.melt.time >= a.recastAfter };
    }
  }
  return null;
}
