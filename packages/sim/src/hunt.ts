// Borza's second press: the whistle that sends her Hound on to a new point (the `pounce` command's `whistle`), a window
// her command key again is read in (secondPress.ts).

import { getChampion, type AbilitySlot } from "@smash/content";
import { commandCompanion, returnCore } from "./companions.ts";
import type { Ctx } from "./context.ts";
import { spiritEnemyHost, yankSpirit } from "./spirit.ts";
import { companionOf, onField, type ChampionUnit } from "./state.ts";

/** Counts the champion's own windows down (a whistle) and closes them when they are over. */
export function runHuntWindows(ctx: Ctx, u: ChampionUnit): void {
  if (u.whistle) {
    u.whistle.time -= ctx.dt;
    const pet = companionOf(ctx.state, u);
    if (getChampion(u.champion).companion?.command.kind === "spirit") {
      const host = spiritEnemyHost(ctx.state, u);
      if (!host || !pet) u.whistle = null;
      else u.whistle.time = pet.modeTime;
      return;
    }
    // Gone from the field: nothing to whistle on.
    if (u.whistle.time <= 0 || !pet || !onField(pet)) u.whistle = null;
  }
}

/**
 * The champion's button again inside one of its windows: the whistle on its command key.
 * Returns whether the press was taken (true), or null when no window is open on that slot.
 */
export function huntPress(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): boolean | null {
  if (u.whistle && slot === "companion") {
    const pet = companionOf(ctx.state, u);
    u.whistle = null;
    if (!pet || !onField(pet) || ctx.state.phase !== "fight") return true;
    const kind = getChampion(u.champion).companion?.command.kind;
    if (kind === "magnet") {
      returnCore(ctx, pet, u);
      return true;
    }
    if (kind === "spirit") {
      yankSpirit(ctx, u);
      return true;
    }
    // Off at once to the new point, to pounce there as on a command (nothing paid, nothing waited for).
    commandCompanion(ctx, pet, u, u.aim);
    ctx.events.push({ t: "companionWhistle", unit: pet.id, x: u.aim.x, z: u.aim.z });
    return true;
  }
  return null;
}

/** The whistle a command opens, if its companion has one (the `pounce` command's `whistle`). */
export function openWhistle(u: ChampionUnit): void {
  const cmd = getChampion(u.champion).companion?.command;
  if (cmd?.kind === "magnet") u.whistle = { time: cmd.duration };
  if (cmd?.kind === "pounce" && cmd.whistle) u.whistle = { time: cmd.whistle.window };
}
