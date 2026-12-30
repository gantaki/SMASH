// A champion that plays on walls: the line that reels its caster in (ProjectileAbility.tether), the perch it ends on
// (status `perch`), what counts as a wall to leap off (LeapAbility.offWall), a leap's second press (LeapAbility.recast),
// the vault out of a struck counter (CounterAbility.vault), and the landing all of them end in.

import { ABILITY_SLOTS, OBSTACLES, arena, getChampion, rules, type Ability, type AbilitySlot, type TetherSpec } from "@smash/content";
import { cancelCast, movableOffPerch, pull, type Target } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { wallDistance, arenaShape } from "./floor.ts";
import { hitsSolid, obstacleDistance, reach, resolveSolid, tall } from "./geometry.ts";
import { abilityOf, champions, companionOf, onField, unitById, type ChampionUnit, type CompanionUnit, type MatchState, type Obstacle, type PerchOn, type Projectile, type Unit } from "./state.ts";
import { applyStatus, blocked, hasStatus, removeStatus } from "./status.ts";

type LeapAbility = Extract<Ability, { kind: "leap" }>;
type CounterAbility = Extract<Ability, { kind: "counter" }>;

/**
 * What he can perch on and leap off: only what stands taller than he does (OBSTACLES `tall`: stone,
 * concrete, a raised wall, a hedge, a stake) and the arena wall. A crate, a wood barrier, a bumper, a spiked wall and a
 * companion lying as cover are low: the line does not take hold on them, and a leap beside them is a plain leap.
 */
export const perchable = (o: Obstacle): boolean => o.alive && tall(o);

/**
 * How far from the spot his line stuck beside a reeled champion may end and still go up on the perch (a tolerance,
 * not balance): something brushed on the way may have set him a little aside, but a pull that a closing gate pair
 * cut short leaves him metres away, and there he lands instead.
 */
const PERCH_REACH = 1.5;

/** The line of the ability in `slot`, as it is in play (the tether of a projectile ability). */
function tetherOf(u: ChampionUnit, slot: AbilitySlot): TetherSpec | undefined {
  const a = abilityOf(u, slot);
  return a?.kind === "projectile" ? a.tether : undefined;
}

/**
 * Where up on what it perches on a champion sits, coming up from (x, z) on the floor beside it: on an obstacle, on its
 * top (a post's middle; a wall's ridge, kept its own radius in from the ends, nearest to where it came up; on a block
 * wider than that, its own radius in from the edge); on the arena wall, on the spot beside it, as there is no top.
 */
function topOf(state: MatchState, on: PerchOn, x: number, z: number, radius: number): { x: number; z: number } {
  const o = on.kind === "obstacle" ? state.obstacles.find((q) => q.id === on.id) : undefined;
  if (!o) return { x, z };
  if (o.shape === "circle") return { x: o.x, z: o.z };
  const co = Math.cos(o.rot);
  const si = Math.sin(o.rot);
  const hw = Math.max(0, o.halfWidth - radius);
  const hd = Math.max(0, o.halfDepth - radius);
  const lx = Math.max(-hw, Math.min(hw, (x - o.x) * co + (z - o.z) * si));
  const lz = Math.max(-hd, Math.min(hd, -(x - o.x) * si + (z - o.z) * co));
  return { x: o.x + lx * co - lz * si, z: o.z + lx * si + lz * co };
}

/** Puts the champion up on what it perches on, from where it stands beside it. */
function climb(ctx: Ctx, u: ChampionUnit, on: PerchOn, slot: AbilitySlot): void {
  const top = topOf(ctx.state, on, u.x, u.z, u.radius);
  u.perch = { ...on, slot, x: u.x, z: u.z };
  u.x = top.x;
  u.z = top.z;
  u.mvx = u.mvz = 0;
}

/** Down from the perch: to the spot beside it it came up from, if what it sat on still stands; else straight down. */
function climbDown(ctx: Ctx, u: ChampionUnit, perch: NonNullable<ChampionUnit["perch"]>): void {
  const at = stands(ctx.state, perch) ? perch : u;
  const p = resolveSolid(ctx.state, at.x, at.z, u.radius, { skipUnitId: u.id });
  u.x = p.x;
  u.z = p.z;
}

/** What the champion perches on is still there to perch on. */
function stands(state: MatchState, on: PerchOn): boolean {
  if (on.kind === "wall") return true;
  return state.obstacles.some((o) => o.id === on.id && o.alive);
}

/**
 * The champion comes down: the charge its landing gives it (`landed` on a leap, a line; the strike a
 * vault empowers), and the event presentation draws a landing from.
 */
export function touchDown(ctx: Ctx, u: ChampionUnit, arm: boolean | undefined, abilityId: string): void {
  if (arm) u.weapon.power = "primary";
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
  const perch = u.perch;
  if (!perch) return;
  const a = abilityOf(u, perch.slot);
  u.perch = null;
  removeStatus(ctx, u, "perch", "broken");
  climbDown(ctx, u, perch);
  touchDown(ctx, u, undefined, a?.id ?? "");
}

/** Drops from the perch to the floor beside it: a landing (the line's `landed`, or the leap's that put him up there). */
export function dropFromPerch(ctx: Ctx, u: ChampionUnit): void {
  const perch = u.perch;
  if (!perch) return;
  const a = abilityOf(u, perch.slot);
  const spec = tetherOf(u, perch.slot) ?? (a?.kind === "leap" ? a : undefined);
  u.perch = null;
  removeStatus(ctx, u, "perch", "broken");
  climbDown(ctx, u, perch);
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
  // Only something tall takes the line (`perchable`).
  if (on.kind === "obstacle" && !state.obstacles.some((o) => o.id === on.id && perchable(o))) return;
  const slot = ABILITY_SLOTS.find((s) => abilityOf(u, s)?.id === p.abilityId);
  if (!slot) return;
  // The free spot beside what it stuck to.
  const at = resolveSolid(state, p.x, p.z, u.radius, { skipUnitId: u.id });
  if (reel(ctx, u, slot, at.x, at.z, 0, on, p)) ctx.events.push({ t: "tether", unit: u.id, x: p.x, z: p.z, perch: true, abilityId: p.abilityId ?? "" });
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
  if (reel(ctx, u, slot, pos.x, pos.z, p.tether.stopDistance, null, p)) ctx.events.push({ t: "tether", unit: u.id, x: pos.x, z: pos.z, perch: false, abilityId: p.abilityId ?? "" });
}

/**
 * Starts the pull of the line `p` toward (x, z); returns whether it took hold. A line that went through a gate pair
 * (Projectile.gate) pulls him the way it went: into the ring it went into, out on (x, z)'s side.
 */
function reel(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot, x: number, z: number, stopDistance: number, on: PerchOn | null, p: Projectile): boolean {
  // A champion its line cannot move stays where it is, up on a perch too (asked without the perch it is about to let go of).
  if (!movableOffPerch(u)) return false;
  // Reeled on from a perch: the old one is let go.
  leavePerch(ctx, u);
  // The line takes him out of a leap he has started meanwhile: where it pulls him is where he comes down.
  u.leap = null;
  pull(ctx, u, x, z, stopDistance, rules.projectile.pullCasterDuration, -1, -1, p.gate ? { enter: p.gate.in, exit: p.gate.out } : undefined);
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
  // Up only if the pull took him there: one that went through a gate pair that closed on the way ends at the ring.
  const there = Math.hypot(u.x - r.x, u.z - r.z) <= u.radius + PERCH_REACH;
  if (r.on && there && stands(ctx.state, r.on) && applyStatus(ctx, u, { id: "perch", duration: spec.perch }, { slot: r.slot })) {
    // From the spot the line stuck beside, whatever he brushed against on the way (a crate beside his path), up on top.
    u.x = r.x;
    u.z = r.z;
    climb(ctx, u, r.on, r.slot);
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
  // (A companion lying as cover is low: no wall to him.)
  return best;
}

/**
 * Whether a leap started now, toward the aim, is off a wall (LeapAbility.offWall): from a perch, or from within its
 * `within` of something tall (`perchable`, the arena wall) and aimed away from it (anywhere at all, for one that `always` is). `second`: the second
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

/**
 * Where a leap aimed at `p` comes down when it is to land on a top (LeapAbility.ontoTop): the nearest thing with a top
 * (OBSTACLES `top`, a stake) whose edge is within `snap` of `p`. The leap ends beside it, on the side he leapt from
 * (the spot he comes down to later), and he climbs onto its top when he comes down (`landOnTop`; the client draws the
 * arc ending there).
 */
export function topLanding(state: MatchState, u: ChampionUnit, a: LeapAbility, p: { x: number; z: number }): { x: number; z: number; id: number } | null {
  const spec = a.ontoTop;
  if (!spec) return null;
  let best: Obstacle | null = null;
  let bestGap = spec.snap;
  for (const o of state.obstacles) {
    if (!perchable(o) || !OBSTACLES[o.kind].top || o.id === (u.perch?.kind === "obstacle" ? u.perch.id : -1)) continue;
    const gap = obstacleDistance(o, p.x, p.z);
    if (gap <= bestGap) {
      best = o;
      bestGap = gap;
    }
  }
  if (!best) return null;
  const dx = u.x - best.x;
  const dz = u.z - best.z;
  const d = Math.hypot(dx, dz);
  const nx = d > 1e-6 ? dx / d : -Math.sin(u.face);
  const nz = d > 1e-6 ? dz / d : -Math.cos(u.face);
  const out = best.radius + u.radius + 0.05;
  const at = resolveSolid(state, best.x + nx * out, best.z + nz * out, u.radius, { skipUnitId: u.id });
  return { x: at.x, z: at.z, id: best.id };
}

/**
 * Where a leap aimed at `p` comes down when it goes back to its caster's own companion (LeapAbility.toCompanion): the
 * companion out on the field, if its middle is within the spec's `snap` of `p` and its `reach` of the caster. The leap
 * ends beside it, on the side the caster leapt from (as `topLanding` does).
 */
export function companionLanding(state: MatchState, u: ChampionUnit, a: LeapAbility, p: { x: number; z: number }): { x: number; z: number } | null {
  const spec = a.toCompanion;
  const best = companionOf(state, u);
  if (!spec || !best || !onField(best)) return null;
  if (Math.hypot(best.x - u.x, best.z - u.z) > spec.reach || Math.hypot(best.x - p.x, best.z - p.z) > spec.snap) return null;
  const dx = u.x - best.x;
  const dz = u.z - best.z;
  const d = Math.hypot(dx, dz);
  const nx = d > 1e-6 ? dx / d : -Math.sin(u.face);
  const nz = d > 1e-6 ? dz / d : -Math.cos(u.face);
  const out = best.radius + u.radius + 0.05;
  return resolveSolid(state, best.x + nx * out, best.z + nz * out, u.radius, { skipUnitId: u.id });
}

/**
 * Whom a leap to an ally (LeapAbility.toAlly) goes to, aimed at `aim`: the ally nearest the cursor, however far off; null
 * for the caster alone (the cursor on it, with no ally nearer the cursor, or no ally on the field).
 */
export function leapAlly(state: MatchState, u: ChampionUnit, a: LeapAbility, aim: { x: number; z: number }): ChampionUnit | null {
  if (!a.toAlly) return null;
  const to = (t: ChampionUnit): number => Math.hypot(t.x - aim.x, t.z - aim.z);
  let best: ChampionUnit | null = null;
  for (const t of champions(state)) if (t !== u && t.team === u.team && onField(t) && (!best || to(t) < to(best))) best = t;
  return best && to(u) <= a.toAlly.self && to(u) <= to(best) ? null : best;
}

/** Places round an ally a flight to them tries, one after another out from the caster's side (LeapAbility.toAlly). */
const BESIDE_TRIES = [0, 1, -1, 2, -2, 3, -3, 4];

/**
 * Where a leap to an ally comes down as things stand: beside them, on the side the caster comes from, or the nearest
 * side that is clear (an ally with their back to a wall is not left alone behind it); or where the caster is.
 */
export function allyLanding(state: MatchState, u: ChampionUnit, a: LeapAbility, aim: { x: number; z: number }): { x: number; z: number } | null {
  if (!a.toAlly) return null;
  const t = leapAlly(state, u, a, aim);
  if (!t) return { x: u.x, z: u.z };
  const from = Math.atan2(u.x - t.x, u.z - t.z);
  const out = t.radius + u.radius + 0.05;
  const beside = (k: number) => ({ x: t.x + Math.sin(from + (k * Math.PI) / 4) * out, z: t.z + Math.cos(from + (k * Math.PI) / 4) * out });
  const clear = BESIDE_TRIES.map(beside).find((p) => !hitsSolid(state, p.x, p.z, u.radius, { skipUnitId: u.id }));
  const p = clear ?? beside(0);
  return clear ?? resolveSolid(state, p.x, p.z, u.radius, { skipUnitId: u.id });
}

/**
 * A leap that was to come down on a top (`topLanding`), now down: he perches on it, no blow. False (a plain landing)
 * when what it was to come down on is gone meanwhile, or the perch cannot take hold.
 */
export function landOnTop(ctx: Ctx, u: ChampionUnit, leap: NonNullable<ChampionUnit["leap"]>, a: LeapAbility): boolean {
  const id = leap.onto;
  if (id === undefined || !a.ontoTop) return false;
  const on: PerchOn = { kind: "obstacle", id };
  if (!stands(ctx.state, on) || !applyStatus(ctx, u, { id: "perch", duration: a.ontoTop.perch }, { slot: leap.slot })) return false;
  climb(ctx, u, on, leap.slot);
  ctx.events.push({ t: "perch", unit: u.id, x: u.x, z: u.z });
  return true;
}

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
  const aimed = reach(ctx.state, u, u.aim, leapReach(a, off, true));
  const top = topLanding(ctx.state, u, a, aimed);
  const p = top ?? aimed;
  if (Math.hypot(p.x - u.x, p.z - u.z) > 0.01) u.face = Math.atan2(p.x - u.x, p.z - u.z);
  leavePerch(ctx, u);
  u.leap = { slot, x0: u.x, z0: u.z, x1: p.x, z1: p.z, t: 0, duration: a.duration, second: true, ...(off ? { offWall: true } : {}), ...(top ? { onto: top.id } : {}) };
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
