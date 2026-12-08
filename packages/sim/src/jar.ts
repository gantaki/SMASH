// A jar (the `jar` command, ADR 0059: Gochu's Kimchi Jar). Its owner hides in it (in by a scurry that runs into it,
// out by the same key again or when its time runs out, into the ability its `hide` names), and everything about being
// in it is here: what going in ends, the heal inside, the way out, and what breaking the jar does to whoever is in it.
// The jar's own moves (its throw, its toss over its owner) are companions.ts.

import { getChampion, type AbilitySlot, type CompanionCommand } from "@smash/content";
import { playFree } from "./abilities.ts";
import { cancelCast, endMovement, heal } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { resolveSolid } from "./geometry.ts";
import { spawnZone } from "./projectiles.ts";
import { championById, companionOf, liesAsCover, unitById, type ChampionUnit, type CompanionUnit, type MatchState, type Unit } from "./state.ts";
import { applyStatus } from "./status.ts";

export type JarCommand = Extract<CompanionCommand, { kind: "jar" }>;

/** Room a scurry has to come within its jar to go in (numerical: the jar is solid, so the slide stops at its skin). */
const INTO_PAD = 0.15;

/** The champion's jar command, if its companion is a jar. */
export function jarCommand(u: ChampionUnit): JarCommand | undefined {
  const cmd = getChampion(u.champion).companion?.command;
  return cmd?.kind === "jar" ? cmd : undefined;
}

/** The champion hidden in this jar, if one is. */
export function inJar(state: MatchState, jar: CompanionUnit): ChampionUnit | undefined {
  const owner = championById(state, jar.owner);
  return owner && owner.hide && owner.inside === jar.id ? owner : undefined;
}

/**
 * A scurry that may end inside its caster's jar (ScurryAbility.hidesInCompanion) has come to it: in it goes. Asked every
 * tick of the slide, before what is solid stops it. Returns whether it went in.
 */
export function scurryIntoJar(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): boolean {
  const cmd = jarCommand(u);
  const jar = companionOf(ctx.state, u);
  if (!cmd || !jar || !liesAsCover(jar) || ctx.state.phase !== "fight") return false;
  if (Math.hypot(u.x - jar.x, u.z - jar.z) >= u.radius + jar.radius + INTO_PAD) return false;
  // Only a slide toward it: one that sets off from beside it, away from it, goes where it was sent.
  const S = u.scurry;
  if (S && (jar.x - u.x) * S.vx + (jar.z - u.z) * S.vz <= 0) return false;
  // What it was doing is over: the slide that brought it, a line, a perch.
  endMovement(ctx, u);
  cancelCast(ctx, u);
  u.buffer = [];
  u.inside = jar.id;
  u.x = jar.x;
  u.z = jar.z;
  u.hide = { slot, time: 0, tick: cmd.hide.interval, left: Math.max(0, jar.modeTime), total: cmd.coverTime };
  ctx.events.push({ t: "jarIn", unit: u.id, jar: jar.id, x: jar.x, z: jar.z });
  return true;
}

/** Out of the jar at its spot (or the nearest free one): on the field again, the hide over. */
function setOut(ctx: Ctx, u: ChampionUnit, x: number, z: number): void {
  u.inside = -1;
  u.hide = null;
  const p = resolveSolid(ctx.state, x, z, u.radius, { skipUnitId: u.id });
  u.x = p.x;
  u.z = p.z;
  u.mvx = u.mvz = 0;
}

/** The jar is gone from the field, unbroken: nothing spills, nothing is paid for it. */
function vanish(ctx: Ctx, jar: CompanionUnit): void {
  jar.dead = true;
  jar.inside = -1;
  jar.forced = null;
  jar.target = -1;
  jar.vx = jar.vz = 0;
  ctx.events.push({ t: "companionLeave", unit: jar.id, x: jar.x, z: jar.z });
}

/**
 * Its owner climbs out (`out`: its key again; `time`: the jar's time ran out): the jar is gone, the owner stands where
 * it stood, and the ability in the hide's `outSlot` starts at once, its cooldown or not (ADR 0059).
 */
export function climbOut(ctx: Ctx, u: ChampionUnit, jar: CompanionUnit, how: "out" | "time"): void {
  const cmd = jarCommand(u);
  const at = { x: jar.x, z: jar.z };
  vanish(ctx, jar);
  setOut(ctx, u, at.x, at.z);
  ctx.events.push({ t: "jarOut", unit: u.id, jar: jar.id, how, x: u.x, z: u.z });
  if (cmd) playFree(ctx, u, cmd.hide.outSlot);
}

/**
 * A press while hidden in its jar (tryCast asks it first): the hide's key, once `minTime` has passed, lets it out;
 * anything else does nothing. Null when the champion is not in a jar.
 */
export function jarPress(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): boolean | null {
  if (!u.hide) return null;
  const cmd = jarCommand(u);
  const jar = unitById(ctx.state, u.inside);
  if (!cmd || jar?.kind !== "companion" || slot !== u.hide.slot || ctx.state.phase !== "fight") return false;
  if (u.hide.time < cmd.hide.minTime - 1e-9) return false;
  climbOut(ctx, u, jar, "out");
  return true;
}

/** One tick of a champion hidden in its jar (units.ts): it is where the jar is, and heals on the hide's clock. */
export function hidden(ctx: Ctx, u: ChampionUnit): void {
  const cmd = jarCommand(u);
  const jar = unitById(ctx.state, u.inside);
  const H = u.hide;
  // Whatever took the jar away without letting it out lets it out where it is (a round's end resets it anyway).
  if (!cmd || !H || jar?.kind !== "companion" || jar.dead) {
    setOut(ctx, u, u.x, u.z);
    return;
  }
  u.x = jar.x;
  u.z = jar.z;
  u.mvx = u.mvz = 0;
  H.time += ctx.dt;
  H.left = Math.max(0, jar.modeTime);
  if (ctx.state.phase !== "fight") return;
  H.tick -= ctx.dt;
  while (H.tick <= 1e-9) {
    H.tick += cmd.hide.interval;
    heal(ctx, u, cmd.hide.heal, u);
  }
}

/**
 * The jar breaks (enemy damage killed it, `byOwnSide` false; its owner's side broke it: a shot through it, a body
 * thrown into it, its toss ending on something): its brine spills where it stood, credited to its owner, and whoever
 * was hidden in it is out, stunned when it was the enemy's doing. The caller takes the jar off the field.
 */
export function breakJar(ctx: Ctx, jar: CompanionUnit, byOwnSide: boolean, by?: Unit): void {
  const owner = championById(ctx.state, jar.owner);
  const cmd = owner ? jarCommand(owner) : undefined;
  if (!owner || !cmd) return;
  const command = getChampion(owner.champion).abilities.companion;
  spawnZone(ctx, owner.id, owner.team, jar.x, jar.z, cmd.spill, command?.id ?? jar.def);
  ctx.events.push({ t: "companionSpill", unit: jar.id, x: jar.x, z: jar.z });
  const hid = inJar(ctx.state, jar);
  if (!hid) return;
  setOut(ctx, hid, jar.x, jar.z);
  ctx.events.push({ t: "jarOut", unit: hid.id, jar: jar.id, how: byOwnSide ? "spilled" : "broken", x: hid.x, z: hid.z });
  if (!byOwnSide) applyStatus(ctx, hid, { id: "stun", duration: cmd.hide.brokenStun }, { source: by ?? hid });
}
