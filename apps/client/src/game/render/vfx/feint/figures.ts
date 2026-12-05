// Who plays a move of hers, as the view draws their clips (GameView, abilityFire): she does, and so do her doubles,
// for the other team every one of them whatever she does, for her own team the ones that repeat the move (a shot of
// a button the Double repeats). An effect drawn on a figure is drawn on exactly these, so it never tells the real one.

import { getChampion, type Ability, type AbilitySlot } from "@smash/content";
import { isDouble, type ChampionUnit } from "@smash/sim";
import type { FxCtx } from "../kits.ts";

/** A figure playing the move: where it is drawn and the way it faces (toward her aim). */
export type Figure = (x: number, z: number, dx: number, dz: number, id: number) => void;

export function championUnit(c: FxCtx, id: number): ChampionUnit | undefined {
  return c.state.units.find((v): v is ChampionUnit => v.kind === "champion" && v.id === id);
}

/** Calls `draw` for every double of champion `u` that plays her move on `slot` with her. */
export function doublesPlaying(c: FxCtx, u: ChampionUnit, slot: AbilitySlot, a: Ability, draw: Figure): void {
  const cmd = getChampion(u.champion).companion?.command;
  if (cmd?.kind !== "double") return;
  for (const d of c.state.units) {
    if (d.kind !== "companion" || d.owner !== u.id || d.dead || !isDouble(c.state, d) || c.hidden.has(d.id)) continue;
    const repeats = d.echo > 0 && cmd.repeats.includes(slot) && a.kind === "projectile";
    if (!repeats && d.team === c.viewerTeam) continue;
    const p = c.pos(d);
    const ax = u.aim.x - p.x;
    const az = u.aim.z - p.z;
    const l = Math.hypot(ax, az);
    if (l > 1e-3) draw(p.x, p.z, ax / l, az / l, d.id);
    else draw(p.x, p.z, Math.sin(d.face), Math.cos(d.face), d.id);
  }
}

/** Her wind-up (drawn at x, z aiming dx, dz) and that of every double winding up with her. */
export function windUps(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, a: Ability, draw: Figure): void {
  if (!c.hidden.has(unit)) draw(x, z, dx, dz, unit);
  const u = championUnit(c, unit);
  if (u?.cast) doublesPlaying(c, u, u.cast.slot, a, draw);
}
