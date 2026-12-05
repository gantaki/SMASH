// A champion that plays on walls: the line that reels its caster in (ProjectileAbility.tether), the perch it ends on
// (status `perch`), what counts as a wall to leap off (LeapAbility.offWall), a leap's second press (LeapAbility.recast),
// the vault out of a struck counter (CounterAbility.vault), and the landing all of them end in.

import { ABILITY_SLOTS, arena, getChampion, rules, type Ability, type AbilitySlot, type StatusSpec, type TetherSpec } from "@smash/content";
import { cancelCast, movable, pull, type Target } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { wallDistance, arenaShape } from "./floor.ts";
import { obstacleDistance, reach, resolveSolid, tall } from "./geometry.ts";
import { abilityOf, companionOf, unitById, type ChampionUnit, type CompanionUnit, type MatchState, type Obstacle, type PerchOn, type Projectile, type Unit } from "./state.ts";
import { applyStatus, applyStatuses, blocked, hasStatus, removeStatus } from "./status.ts";

type LeapAbility = Extract<Ability, { kind: "leap" }>;
type CounterAbility = Extract<Ability, { kind: "counter" }>;

/** The caster's own companion while it hangs as a wall for it (the `hang` command), or undefined. */
export function anchorOf(state: MatchState, u: ChampionUnit): CompanionUnit | undefined {
  const pet = companionOf(state, u);
  return pet && !pet.dead && pet.mode === "sentry" && getChampion(u.champion).companion?.command.kind === "hang" ? pet : undefined;
}

/**
 * What he can perch on and leap off (December 2026): only what stands taller than he does (OBSTACLES `tall`: stone,
 * concrete, a raised wall, a hedge), the arena wall, and his own hanging companion. A crate, a wood barrier, a bumper,
 * a spiked wall and a companion lying as cover are low: the line does not take hold on them, and a leap beside them is
 * a plain leap.
 */
export const perchable = (o: Obstacle): boolean => o.alive && tall(o);

/** The line of the ability in `slot`, as it is in play (the tether of a projectile ability). */
function tetherOf(u: ChampionUnit, slot: AbilitySlot): TetherSpec | undefined {
  const a = abilityOf(u, slot);
  return a?.kind === "projectile" ? a.tether : undefined;
}

/** What the champion perches on is still there to perch on. */
function stands(state: MatchState, on: PerchOn): boolean {
  if (on.kind === "wall") return true;
  if (on.kind === "obstacle") return state.obstacles.some((o) => o.id === on.id && o.alive);
  const c = unitById(state, on.id);
  // His own companion is a perch while it hangs.
  return !!c && c.kind === "companion" && !c.dead && c.mode === "sentry";
}

/**
 * The champion comes down: the statuses its landing gives it (`landed` on a leap, a line, a ricochet; the strike a
 * vault empowers), and the event presentation draws a landing from.
 */
export function touchDown(ctx: Ctx, u: ChampionUnit, statuses: readonly StatusSpec[] | undefined, abilityId: string): void {
  applyStatuses(ctx, u, statuses, { source: u });
  ctx.events.push({ t: "touchDown", unit: u.id, x: u.x, z: u.z, abilityId });
}

/** Lets go of the perch without landing (a leap from it, a flight, being reeled on): the stance ends, nothing else. */
export function leavePerch(ctx: Ctx, u: ChampionUnit): void {
  if (!u.perch) return;
  u.perch = null;
  removeStatus(ctx, u, "perch", "consumed");
}

/** Knocked off the perch (held by hard control): down beside it, and no landing to arm anything. */
function fallFromPerch(ctx: Ctx, u: ChampionUnit): void {
  if (!u.perch) return;
  const a = abilityOf(u, u.perch.slot);
  u.perch = null;
  removeStatus(ctx, u, "perch", "broken");
  const p = resolveSolid(ctx.state, u.x, u.z, u.radius, { skipUnitId: u.id });
  u.x = p.x;
  u.z = p.z;
  touchDown(ctx, u, undefined, a?.id ?? "");
}

/** Drops from the perch to the floor beside it: a landing. */
export function dropFromPerch(ctx: Ctx, u: ChampionUnit): void {
  if (!u.perch) return;
  const spec = tetherOf(u, u.perch.slot);
  const a = abilityOf(u, u.perch.slot);
  u.perch = null;
  removeStatus(ctx, u, "perch", "broken");
  const p = resolveSolid(ctx.state, u.x, u.z, u.radius, { skipUnitId: u.id });
  u.x = p.x;
  u.z = p.z;
  touchDown(ctx, u, spec?.landed, a?.id ?? "");
}

/**
 * The line met something solid at the shot's position: its caster is reeled in to the nearest spot beside it and will
 * perch there. Nothing happens to a caster that cannot be moved right now (unstoppable, or dead).
 */
export function stickLine(ctx: Ctx, p: Projectile, on: PerchOn): void {
  const { state } = ctx;
  const u = unitById(state, p.owner);
  if (!p.tether || u?.kind !== "champion" || u.dead || !stands(state, on)) return;
  // Only something tall takes the line (`perchable`), and of the units only his own hanging companion.
  if (on.kind === "obstacle" && !state.obstacles.some((o) => o.id === on.id && perchable(o))) return;
  if (on.kind === "unit" && on.id !== anchorOf(state, u)?.id) return;
  const slot = ABILITY_SLOTS.find((s) => abilityOf(u, s)?.id === p.abilityId);
  if (!slot) return;
  // A companion that hangs blocks no body: he hangs on it, where it is. Anything else: the free spot beside it.
  const hung = on.kind === "unit" ? unitById(state, on.id) : undefined;
  const at = hung && hung.kind === "companion" && hung.mode === "sentry" ? { x: hung.x, z: hung.z } : resolveSolid(state, p.x, p.z, u.radius, { skipUnitId: u.id });
  if (reel(ctx, u, slot, at.x, at.z, 0, on)) ctx.events.push({ t: "tether", unit: u.id, x: p.x, z: p.z, perch: true, abilityId: p.abilityId ?? "" });
}

/**
 * The line hit an enemy (its onHit has landed): the caster is reeled in to it, stopping short. A companion lying as
 * cover is low, no wall to perch on: he is reeled to it as to any enemy.
 */
export function reelToTarget(ctx: Ctx, p: Projectile, t: Target): void {
  const { state } = ctx;
  const u = unitById(state, p.owner);
  if (!p.tether || u?.kind !== "champion" || u.dead) return;
  const slot = ABILITY_SLOTS.find((s) => abilityOf(u, s)?.id === p.abilityId);
  if (!slot) return;
  const pos = t === "orb" ? state.orb : t;
  if (reel(ctx, u, slot, pos.x, pos.z, p.tether.stopDistance, null)) ctx.events.push({ t: "tether", unit: u.id, x: pos.x, z: pos.z, perch: false, abilityId: p.abilityId ?? "" });
}

/** Starts the pull of the line toward (x, z); returns whether it took hold. */
function reel(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot, x: number, z: number, stopDistance: number, on: PerchOn | null): boolean {
  // Reeled on from a perch: the old one is let go.
  leavePerch(ctx, u);
  if (!movable(u)) return false;
  // The line takes him out of a leap he has started meanwhile: where it pulls him is where he comes down.
  u.leap = null;
  pull(ctx, u, x, z, stopDistance, rules.projectile.pullCasterDuration);
  u.reel = { slot, on, x, z };
  return true;
}

/** The pull of its line is over: the champion perches on what the line stuck to, or lands beside what it hit. */
function arrive(ctx: Ctx, u: ChampionUnit): void {
  const r = u.reel!;
  // Still on its own line (the reel's pull has no source). Another pull (an enemy's hook) took him off it: below.
  if (u.forced?.kind === "pull" && u.forced.source < 0) return;
  u.reel = null;
  // A shove took it off its line on the way.
  if (u.forced || u.dead) return;
  const spec = tetherOf(u, r.slot);
  if (!spec) return;
  if (r.on && stands(ctx.state, r.on) && applyStatus(ctx, u, { id: "perch", duration: spec.perch }, { slot: r.slot })) {
    u.perch = { ...r.on, slot: r.slot };
    // Up on the spot the line stuck beside, whatever he brushed against on the way (a crate beside his path).
    u.x = r.x;
    u.z = r.z;
    u.mvx = u.mvz = 0;
    ctx.events.push({ t: "perch", unit: u.id, x: u.x, z: u.z });
    return;
  }
  touchDown(ctx, u, spec.landed, abilityOf(u, r.slot)?.id ?? "");
}

/**
 * One tick of what this file keeps on a champion: a reel that has arrived, a perch whose time is up or whose wall is
 * gone (both a landing), a recast window running out. Called once a tick, after the champion has moved.
 */
export function updatePerch(ctx: Ctx, u: ChampionUnit): void {
  if (u.reel) arrive(ctx, u);
  if (u.recast) {
    u.recast.time -= ctx.dt;
    if (u.recast.time <= 0) u.recast = null;
  }
  if (!u.perch) return;
  // Held by hard control, which takes away his buttons and his strike alike (a stun, a sleep, a fear, a frog): knocked
  // off at once, and no landing. A root or a ground holds him where he is; a silence or a disarm alone leaves him one way down.
  if (blocked(u, "abilities") && blocked(u, "basic")) return fallFromPerch(ctx, u);
  // Its time ran out (the status is off), or what it sat on broke, crumbled or left.
  if (!hasStatus(u, "perch") || !stands(ctx.state, u.perch)) dropFromPerch(ctx, u);
}

// ---------- leaps off a wall ----------

/** Room between a body at (x, z) and the nearest thing to leap off, and the way from that thing to the body. */
function nearestWall(state: MatchState, u: ChampionUnit): { gap: number; nx: number; nz: number } {
  const wall = wallDistance(arenaShape(state), u.x, u.z);
  // The arena keeps a body's centre `wallMargin` from its wall: that is touching it.
  let best = { gap: wall.distance - arena.wallMargin, nx: wall.nx, nz: wall.nz };
  const consider = (gap: number, cx: number, cz: number) => {
    if (gap >= best.gap) return;
    const dx = u.x - cx;
    const dz = u.z - cz;
    const d = Math.hypot(dx, dz);
    best = { gap, nx: d > 1e-6 ? dx / d : Math.sin(u.face), nz: d > 1e-6 ? dz / d : Math.cos(u.face) };
  };
  for (const o of state.obstacles) {
    // Only what is tall is a wall to push off from (`perchable`): not a crate, a barrier or a furrow in the floor.
    if (!perchable(o)) continue;
    const gap = obstacleDistance(o, u.x, u.z) - u.radius;
    if (gap >= best.gap) continue;
    if (o.shape === "circle") consider(gap, o.x, o.z);
    else {
      // The nearest point of the box, in its own frame: the way out from it is the wall's normal there.
      const co = Math.cos(o.rot);
      const si = Math.sin(o.rot);
      const lx = Math.max(-o.halfWidth, Math.min(o.halfWidth, (u.x - o.x) * co + (u.z - o.z) * si));
      const lz = Math.max(-o.halfDepth, Math.min(o.halfDepth, -(u.x - o.x) * si + (u.z - o.z) * co));
      consider(gap, o.x + lx * co - lz * si, o.z + lx * si + lz * co);
    }
  }
  // Its own hanging companion is a wall to its owner alone. A companion lying as cover is low: no wall to him.
  const anchor = anchorOf(state, u);
  if (anchor) consider(Math.hypot(u.x - anchor.x, u.z - anchor.z) - anchor.radius - u.radius, anchor.x, anchor.z);
  return best;
}

/**
 * Whether a leap started now, toward the aim, is off a wall (LeapAbility.offWall): from a perch, or from within its
 * `within` of something tall (`perchable`, the arena wall, its own hanging companion) and aimed away from it (anywhere at all, for one that `always` is). `second`: the second
 * leap of a recast, which is off a wall only when the leap always is.
 */
export function leapsOffWall(state: MatchState, u: ChampionUnit, a: LeapAbility, second = false): boolean {
  const spec = a.offWall;
  if (!spec) return false;
  if (spec.always) return true;
  if (second) return false;
  if (u.perch) return true;
  const wall = nearestWall(state, u);
  if (wall.gap > spec.within) return false;
  const dx = u.aim.x - u.x;
  const dz = u.aim.z - u.z;
  return dx * wall.nx + dz * wall.nz > 0;
}

/** How far a leap started now reaches: its range, further off a wall; the second leap of a recast has its own. */
export const leapReach = (a: LeapAbility, offWall: boolean, second = false): number =>
  (second && a.recast ? a.recast.maxRange : a.maxRange) + (offWall && a.offWall ? a.offWall.reach : 0);

/** The second press of a leap with a recast is open on this slot right now. */
export function recastOpen(u: ChampionUnit, slot: AbilitySlot): LeapAbility | null {
  if (u.recast?.slot !== slot) return null;
  const a = abilityOf(u, slot);
  return a?.kind === "leap" && a.recast ? a : null;
}

/** The second leap (LeapAbility.recast): toward the aim, on the cooldown the first one started. */
export function leapAgain(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot, a: LeapAbility): void {
  u.recast = null;
  // From the perch (the line thrown between the two presses), as the first leap does: it reaches further, then it is let go.
  const off = leapsOffWall(ctx.state, u, a, true);
  leavePerch(ctx, u);
  const p = reach(ctx.state, u, u.aim, leapReach(a, off, true));
  if (Math.hypot(p.x - u.x, p.z - u.z) > 0.01) u.face = Math.atan2(p.x - u.x, p.z - u.z);
  u.leap = { slot, x0: u.x, z0: u.z, x1: p.x, z1: p.z, t: 0, duration: a.duration, second: true, ...(off ? { offWall: true } : {}) };
  u.mvx = u.mvz = 0;
  ctx.events.push({ t: "abilityFire", unit: u.id, slot, abilityId: a.id, x: u.x, z: u.z, aimX: u.aim.x, aimZ: u.aim.z, empowered: false });
}

/**
 * A struck counter that vaults (CounterAbility.vault): over the attacker to land behind it, or, the attacker being out
 * of the vault's reach, toward the aim. It comes down like any leap (units.ts), without a blow.
 */
export function vault(ctx: Ctx, u: ChampionUnit, attacker: Unit, a: CounterAbility, slot: AbilitySlot): void {
  const spec = a.vault!;
  const dx = attacker.x - u.x;
  const dz = attacker.z - u.z;
  const d = Math.hypot(dx, dz);
  let to: { x: number; z: number };
  if (!attacker.dead && d < spec.reach) {
    const nx = d > 1e-6 ? dx / d : Math.sin(u.face);
    const nz = d > 1e-6 ? dz / d : Math.cos(u.face);
    to = { x: attacker.x + nx * spec.behind, z: attacker.z + nz * spec.behind };
  } else {
    const ax = u.aim.x - u.x;
    const az = u.aim.z - u.z;
    const al = Math.hypot(ax, az);
    const nx = al > 0.05 ? ax / al : Math.sin(u.face);
    const nz = al > 0.05 ? az / al : Math.cos(u.face);
    to = { x: u.x + nx * spec.fallback, z: u.z + nz * spec.fallback };
  }
  const p = reach(ctx.state, u, to, Infinity);
  leavePerch(ctx, u);
  cancelCast(ctx, u);
  u.leap = { slot, x0: u.x, z0: u.z, x1: p.x, z1: p.z, t: 0, duration: spec.duration };
  u.mvx = u.mvz = 0;
  ctx.events.push({ t: "vault", unit: u.id, x: u.x, z: u.z, toX: p.x, toZ: p.z, abilityId: a.id });
}
