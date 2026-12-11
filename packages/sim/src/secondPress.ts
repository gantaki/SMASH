// A button that can be pressed a second time for a while after the first press: a leap's second leap
// (LeapAbility.recast), a smoke cut short (MeltAbility.recastAfter), the way out of a jar (the `jar` command's `hide`). Every such window is read here in one shape, so
// presentation draws all of them alike (the marker over the champion's head, the ring on its button) without knowing
// the kind behind it. A new kind with a second press adds one reading to `secondPressOf` and nothing else
// (docs/ADDING_CONTENT.md).

import { getChampion, type AbilitySlot } from "@smash/content";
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
  // Hidden in its own jar (ADR 0059): the key that let it in lets it out, once its shortest stay is over; the window is
  // the jar's time.
  if (u.hide) {
    const cmd = getChampion(u.champion).companion?.command;
    if (cmd?.kind === "jar") return { slot: u.hide.slot, left: u.hide.left, window: u.hide.total, open: u.hide.time >= cmd.hide.minTime - 1e-9 };
  }
  // Her whistle (the `pounce` command's `whistle`): the command key sends the Hound on to a new point.
  if (u.whistle) {
    const cmd = getChampion(u.champion).companion?.command;
    if (cmd?.kind === "pounce" && cmd.whistle) return { slot: "companion", left: u.whistle.time, window: cmd.whistle.window, open: true };
  }
  // A pack still running can be turned (PackAbility.redirect).
  if (u.pack) {
    const a = abilityOf(u, u.pack.slot);
    if (a?.kind === "pack" && a.redirect) return { slot: u.pack.slot, left: u.pack.time, window: a.redirect.window, open: true };
  }
  return null;
}
