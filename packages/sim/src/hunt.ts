// Borza's two second presses and her pack: the whistle that sends her Hound on to a new point (the `pounce` command's
// `whistle`) and the turn of the hounds of her Pack still running (PackAbility.redirect), each a window her button
// again is read in (secondPress.ts), and the lines the pack comes in along.

import { getChampion, type AbilitySlot, type PackAbility } from "@smash/content";
import { commandCompanion } from "./companions.ts";
import type { Ctx } from "./context.ts";
import { arenaShape, wallFrom } from "./floor.ts";
import type { Vec2 } from "./math.ts";
import { companionOf, onField, type ChampionUnit, type MatchState } from "./state.ts";

const DEG = Math.PI / 180;

/** How far inside the wall a runner of the pack comes in (numerical: a projectile does not start inside the wall). */
const WALL_GAP = 0.3;

/** One runner's line: from the arena wall (`f`) to where the caster stands (`t`). */
export interface PackLine {
  fx: number;
  fz: number;
  tx: number;
  tz: number;
}

/**
 * The lines a pack comes in along (PackAbility): out of the caster, `spreadDeg` apart round the way to `aim`, each from
 * where it meets the arena wall back to the caster.
 */
export function packLines(state: MatchState, u: ChampionUnit, a: PackAbility, aim: Vec2): PackLine[] {
  const shape = arenaShape(state);
  const dx = aim.x - u.x;
  const dz = aim.z - u.z;
  const base = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dx, dz) : u.face;
  const first = -(a.count - 1) / 2;
  const lines: PackLine[] = [];
  for (let k = 0; k < a.count; k++) {
    const ang = base + (first + k) * a.spreadDeg * DEG;
    const nx = Math.sin(ang);
    const nz = Math.cos(ang);
    const out = Math.max(0, wallFrom(shape, u.x, u.z, nx, nz) - a.projectile.radius - WALL_GAP);
    lines.push({ fx: u.x + nx * out, fz: u.z + nz * out, tx: u.x, tz: u.z });
  }
  return lines;
}

/** Counts the champion's own windows down (a whistle, a pack's turn) and closes them when they are over. */
export function runHuntWindows(ctx: Ctx, u: ChampionUnit): void {
  if (u.whistle) {
    u.whistle.time -= ctx.dt;
    const pet = companionOf(ctx.state, u);
    // Gone from the field: nothing to whistle on.
    if (u.whistle.time <= 0 || !pet || !onField(pet)) u.whistle = null;
  }
  if (u.pack) {
    u.pack.time -= ctx.dt;
    const running = u.pack.runners.some((id) => ctx.state.projectiles.some((p) => p.id === id));
    if (u.pack.time <= 0 || !running) u.pack = null;
  }
}

/**
 * The champion's button again inside one of its windows: the whistle on its command key, a pack's turn on its pack's.
 * Returns whether the press was taken (true), or null when no window is open on that slot.
 */
export function huntPress(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): boolean | null {
  if (u.whistle && slot === "companion") {
    const pet = companionOf(ctx.state, u);
    u.whistle = null;
    if (!pet || !onField(pet) || ctx.state.phase !== "fight") return true;
    // Off at once to the new point, to pounce there as on a command (nothing paid, nothing waited for).
    commandCompanion(ctx, pet, u, u.aim);
    ctx.events.push({ t: "companionWhistle", unit: pet.id, x: u.aim.x, z: u.aim.z });
    return true;
  }
  if (u.pack && u.pack.slot === slot) {
    const { runners } = u.pack;
    u.pack = null;
    for (const p of ctx.state.projectiles) {
      if (!runners.includes(p.id)) continue;
      const dx = u.aim.x - p.x;
      const dz = u.aim.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) continue;
      p.vx = (dx / d) * p.speed;
      p.vz = (dz / d) * p.speed;
      // It runs as far as the cursor (and its own run-up still counts).
      p.range = p.dist + d;
    }
    ctx.events.push({ t: "packTurn", unit: u.id, x: u.aim.x, z: u.aim.z });
    return true;
  }
  return null;
}

/** The whistle a command opens, if its companion has one (the `pounce` command's `whistle`). */
export function openWhistle(u: ChampionUnit): void {
  const cmd = getChampion(u.champion).companion?.command;
  if (cmd?.kind === "pounce" && cmd.whistle) u.whistle = { time: cmd.whistle.window };
}
