// The Carom table's rules (ArenaLayout.ruleset "carom", ADR 0019): its pockets, and how far a shove carries a
// champion who has lost health. The rest of the ruleset sits where the rule it changes is: only impacts hurt and
// nobody dies of damage (hurt() in combat.ts), the balls roll (obstacles.ts), no orb, and the pockets widen in place of
// the shrinking zone (hazards.ts).

import { rules, type FeederDef, type PocketDef } from "@smash/content";
import { abilityOf } from "./abilities.ts";
import { fallIntoPocket } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { arenaOf, caromOn, wallPenetration } from "./floor.ts";
import type { Vec2 } from "./math.ts";
import { isAirborne, slides, type ChampionUnit, type MatchState, type Obstacle, type Unit } from "./state.ts";
import { blocked } from "./status.ts";

const NONE: readonly PocketDef[] = [];
const NO_FEEDERS: readonly FeederDef[] = [];

/** The feeders of the layout that is on (rules.carom.feed): none on the lab. */
export const feedersOf = (state: MatchState): readonly FeederDef[] => (state.training.lab ? NO_FEEDERS : (arenaOf(state).feeders ?? NO_FEEDERS));

/** Freezes the table for `seconds` on a big impact (rules.carom.hitstop): only on the Carom table. */
export function hitstop(ctx: Ctx, seconds: number): void {
  if (caromOn(ctx.state) && seconds > 0) ctx.state.hitstop = Math.max(ctx.state.hitstop, seconds);
}

/** The hitstop of a ball ramming a champion at `speed` m/s (rules.carom.hitstop.ram): none below `from`. */
export function ramHitstop(speed: number): number {
  const r = rules.carom.hitstop.ram;
  if (speed < r.from) return 0;
  return r.min + (r.max - r.min) * Math.min(1, (speed - r.from) / (r.to - r.from));
}

/** How many times as far a bumper kicks or bounces a body here: further on the Carom table (rules.carom.bumperScale). */
export const bumperScale = (state: MatchState): number => (caromOn(state) ? rules.carom.bumperScale : 1);

/** The pockets of the layout that is on (none on the training range's lab, which is not the table). */
export const pocketsOf = (state: MatchState): readonly PocketDef[] => (state.training.lab ? NONE : (arenaOf(state).pockets ?? NONE));

/** How wide a pocket is now: its own radius, widening once sudden death has started (rules.carom.pocketGrowth). */
export function pocketRadius(state: MatchState, p: PocketDef): number {
  const sd = state.suddenDeath;
  if (!sd.active) return p.radius;
  const g = rules.carom.pocketGrowth;
  return p.radius + Math.min(g.max, Math.max(0, state.roundTime - sd.startedAt) * g.rate);
}

/** The pocket a point is over (inside its mouth), or null. A body or a ball whose centre is there falls in. */
export function pocketAt(state: MatchState, x: number, z: number): PocketDef | null {
  for (const p of pocketsOf(state)) if (Math.hypot(x - p.x, z - p.z) < pocketRadius(state, p)) return p;
  return null;
}

/**
 * Passing over a hole rather than standing on it (the fall rule of ADR 0004, brought back for pockets): pulled, or on a
 * charge, a scurry or a roll. Only where the move ends counts.
 */
export const skimming = (u: Unit): boolean => u.forced?.kind === "pull" || (u.kind === "champion" && (!!u.dash || !!u.scurry || u.roll?.phase === "go"));

/**
 * A pocket is a hole down to the abyss: whoever has their centre over one at the end of a tick, on the ground and not
 * passing over it, falls in. A shove drops a body the moment it crosses a mouth (combat.ts moveForced); this catches
 * the rest: a champion who walks in, a pull or a charge that ends over one, a leap that lands in one. Credit goes to
 * whoever is moving the body, if anyone. A companion on its own legs keeps to the lip (`keepOutOfPockets`).
 */
export function updatePockets(ctx: Ctx): void {
  const { state } = ctx;
  if (state.phase !== "fight" || pocketsOf(state).length === 0) {
    for (const u of state.units) u.movedBy = -1;
    return;
  }
  for (const u of state.units) {
    const by = u.forced ? u.forced.source : u.movedBy;
    u.movedBy = -1;
    if (u.dead || isAirborne(state, u) || skimming(u)) continue;
    const p = pocketAt(state, u.x, u.z);
    if (p) fallIntoPocket(ctx, u, p, by);
  }
}

/** A point moved out to the lip of any pocket it is over: where a companion on its own legs stops. */
export function keepOutOfPockets(state: MatchState, x: number, z: number): Vec2 {
  for (const p of pocketsOf(state)) {
    const dx = x - p.x;
    const dz = z - p.z;
    const d = Math.hypot(dx, dz);
    const r = pocketRadius(state, p);
    if (d >= r) continue;
    // Straight out from the pocket's centre (toward the middle of the table, from the very centre).
    const nx = d > 1e-6 ? dx / d : -Math.sign(p.x) || 0;
    const nz = d > 1e-6 ? dz / d : nx === 0 ? -Math.sign(p.z) || 1 : 0;
    x = p.x + nx * r;
    z = p.z + nz * r;
  }
  return { x, z };
}

/**
 * How fast a blow sends something that slides (`cratePush`: the ability's own push, m/s). A ball of the Carom table
 * is a cue's target: any blow that reaches it sends it at least rules.carom.cueSpeed, so every ability is a cue, a
 * basic attack that pushes no crate included.
 */
export const cueSpeed = (o: Obstacle, cratePush: number): number => (o.ball ? Math.max(cratePush, rules.carom.cueSpeed) : cratePush);

/**
 * How much further than usual a shove carries `t`: on the Carom table, a champion is shoved further the less health
 * it has left (rules.carom.knockbackGrowth), so damage is what sets up the pocket. 1 everywhere else.
 */
export function shoveGrowth(state: MatchState, t: Unit): number {
  if (t.kind !== "champion" || !caromOn(state) || t.maxHp <= 0) return 1;
  // On the spot in the middle (the layout's dais) a champion has footing: shoved less far.
  const spot = arenaOf(state).orbDais ?? 0;
  const anchor = Math.hypot(t.x, t.z) < spot ? rules.carom.anchor : 1;
  return (1 + rules.carom.knockbackGrowth * (1 - Math.max(0, t.hp) / t.maxHp)) * anchor;
}

/** Stand-still threshold for a carried ball (numerical: closer than this to the cursor it stays put). */
const CARRY_EPS = 0.05;

/**
 * Telekinesis (GripAbility) in progress: the held ball floats toward the holder's aim, and is thrown there when the
 * time is up. A stun, a shove, a fall or death drops it where it is.
 */
export function updateGrip(ctx: Ctx, u: ChampionUnit): void {
  const g = u.grip;
  if (!g) return;
  const { state, dt } = ctx;
  const ball = state.obstacles.find((o) => o.id === g.ball);
  const a = abilityOf(u, g.slot);
  if (!ball || !ball.alive || ball.heldBy !== u.id || a?.kind !== "grip") {
    if (ball && ball.heldBy === u.id) ball.heldBy = -1;
    u.grip = null;
    return;
  }
  if (u.dead || u.forced || blocked(u, "abilities")) {
    ball.heldBy = -1;
    u.grip = null;
    ctx.events.push({ t: "gripDrop", unit: u.id, ball: ball.id });
    return;
  }
  const dx = u.aim.x - ball.x;
  const dz = u.aim.z - ball.z;
  const d = Math.hypot(dx, dz);
  if (d > CARRY_EPS) {
    const step = Math.min(d, a.carrySpeed * dt);
    ball.x += (dx / d) * step;
    ball.z += (dz / d) * step;
    const wall = wallPenetration(state, ball.x, ball.z, ball.radius);
    if (wall) {
      ball.x += wall.nx * wall.depth;
      ball.z += wall.nz * wall.depth;
    }
  }
  g.time -= dt;
  if (g.time > 0) return;
  // Thrown toward the cursor; with the cursor on the ball, straight away from the thrower.
  let nx = dx;
  let nz = dz;
  if (d < CARRY_EPS * 10) {
    nx = ball.x - u.x;
    nz = ball.z - u.z;
  }
  const l = Math.hypot(nx, nz) || 1;
  ball.vx = (nx / l) * a.throwSpeed;
  ball.vz = (nz / l) * a.throwSpeed;
  ball.heldBy = -1;
  ball.pusher = u.id;
  ball.pusherTeam = u.team;
  u.grip = null;
  ctx.events.push({ t: "gripThrow", unit: u.id, ball: ball.id, x: ball.x, z: ball.z, vx: ball.vx, vz: ball.vz });
}

/**
 * The table tilted (TiltAbility): everything on the ground drifts downhill. Bodies of both teams are carried along at
 * the tilt's speed (not one being shoved, not one in the air); a ball rolls downhill at that speed at least.
 */
export function updateTilt(ctx: Ctx): void {
  const { state, dt } = ctx;
  const t = state.tilt;
  if (!t) return;
  t.time -= dt;
  if (t.time <= 0 || state.phase !== "fight") {
    state.tilt = null;
    ctx.events.push({ t: "tiltEnd" });
    return;
  }
  for (const u of state.units) {
    if (u.dead || u.forced || isAirborne(state, u)) continue;
    u.x += t.x * t.speed * dt;
    u.z += t.z * t.speed * dt;
  }
  for (const o of state.obstacles) {
    if (!slides(o) || !o.alive || o.heldBy >= 0) continue;
    const along = o.vx * t.x + o.vz * t.z;
    if (along >= t.speed) continue;
    o.vx += t.x * (t.speed - along);
    o.vz += t.z * (t.speed - along);
  }
}
