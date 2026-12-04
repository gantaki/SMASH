// The ricochet (RicochetAbility): a champion that flies in a straight line, through units, and bounces off whatever is
// solid. One step of the flight is the same function for the champion and for the forecast of its path (the wind-up's
// telegraph, a bot counting how often the path crosses its enemy).

import { arena, type Ability, type AbilitySlot } from "@smash/content";
import { applyOnHit, hittables, targetPos } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { wallPenetration } from "./floor.ts";
import { obstaclePenetration, resolveSolid } from "./geometry.ts";
import type { Vec2 } from "./math.ts";
import { leavePerch, touchDown } from "./perch.ts";
import { abilityOf, groundOnly, type ChampionUnit, type MatchState } from "./state.ts";

type RicochetAbility = Extract<Ability, { kind: "ricochet" }>;

const DEG = Math.PI / 180;
/** The forecast walks the path in steps this long (numerical: about what the flight covers in a tick). */
const PATH_STEP = 0.3;
/** A bounce leaves the wall at least this steeply, however it is steered (cosine to the wall's normal; numerical: it must not fly back into it). */
const MIN_LEAVE = 0.15;

interface Flight {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/**
 * Moves the flight `step` meters on and, where that runs into something solid, sets it back beside it and mirrors its
 * direction. Solid to a ricochet: obstacles (not a crate, which is thrown aside, nor a furrow, which is flown over),
 * a companion lying as cover and the arena wall. Returns the wall's normal where it bounced, or null.
 */
function advance(state: MatchState, f: Flight, radius: number, step: number): Vec2 | null {
  f.x += f.dx * step;
  f.z += f.dz * step;
  let nx = 0;
  let nz = 0;
  for (const o of state.obstacles) {
    if (o.kind === "crate" || groundOnly(o)) continue;
    const pen = obstaclePenetration(o, f.x, f.z, radius);
    if (!pen) continue;
    f.x += pen.nx * pen.depth;
    f.z += pen.nz * pen.depth;
    nx += pen.nx;
    nz += pen.nz;
  }
  for (const c of state.units) {
    if (c.kind !== "companion" || c.dead || c.mode !== "cover") continue;
    const dx = f.x - c.x;
    const dz = f.z - c.z;
    const d = Math.hypot(dx, dz);
    const m = c.radius + radius;
    if (d >= m || d < 1e-6) continue;
    f.x = c.x + (dx / d) * m;
    f.z = c.z + (dz / d) * m;
    nx += dx / d;
    nz += dz / d;
  }
  const wall = wallPenetration(state, f.x, f.z, arena.wallMargin);
  if (wall) {
    f.x += wall.nx * wall.depth;
    f.z += wall.nz * wall.depth;
    nx += wall.nx;
    nz += wall.nz;
  }
  const nl = Math.hypot(nx, nz);
  if (nl < 1e-6) return null;
  const ux = nx / nl;
  const uz = nz / nl;
  const into = f.dx * ux + f.dz * uz;
  // Sliding along it, or already leaving: no bounce.
  if (into >= 0) return null;
  f.dx -= 2 * into * ux;
  f.dz -= 2 * into * uz;
  return { x: ux, z: uz };
}

/** Turns a bounce's mirror direction toward `aim` by up to `steerDeg`, never back into the wall it left (normal n). */
function steer(f: Flight, n: Vec2, aim: Vec2, steerDeg: number): void {
  const ax = aim.x - f.x;
  const az = aim.z - f.z;
  if (Math.hypot(ax, az) < 0.05) return;
  const heading = Math.atan2(f.dx, f.dz);
  let turn = Math.atan2(ax, az) - heading;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  const max = steerDeg * DEG;
  const h = heading + Math.max(-max, Math.min(max, turn));
  const dx = Math.sin(h);
  const dz = Math.cos(h);
  if (dx * n.x + dz * n.z < MIN_LEAVE) return;
  f.dx = dx;
  f.dz = dz;
}

/** The flight starts along (dx, dz) (a unit vector): from a perch, it lets go of it. */
export function startRicochet(ctx: Ctx, u: ChampionUnit, a: RicochetAbility, slot: AbilitySlot, dx: number, dz: number): void {
  leavePerch(ctx, u);
  u.ricochet = { slot, dx, dz, left: a.distance, bounces: 0, passed: [], inside: [] };
  u.mvx = u.mvz = 0;
}

/** One tick of a ricochet: on along its line, off what is solid, through whoever is in the way. */
export function flyRicochet(ctx: Ctx, u: ChampionUnit): void {
  const R = u.ricochet!;
  const a = abilityOf(u, R.slot);
  if (a?.kind !== "ricochet") {
    u.ricochet = null;
    return;
  }
  const { state } = ctx;
  const step = Math.min(R.left, a.speed * ctx.dt);
  const f: Flight = { x: u.x, z: u.z, dx: R.dx, dz: R.dz };
  const n = advance(state, f, u.radius, step);
  R.left -= step;
  let over = R.left <= 1e-9;
  if (n) {
    // One more wall than it may bounce off: the flight ends there.
    if (R.bounces >= a.bounces) {
      over = true;
      f.dx = R.dx;
      f.dz = R.dz;
    } else {
      steer(f, n, u.aim, a.steerDeg);
      R.bounces++;
      ctx.events.push({ t: "ricochetBounce", unit: u.id, x: f.x, z: f.z, dx: f.dx, dz: f.dz, bounces: R.bounces });
    }
  }
  u.x = f.x;
  u.z = f.z;
  R.dx = f.dx;
  R.dz = f.dz;
  u.face = Math.atan2(R.dx, R.dz);
  if (state.phase === "fight") {
    // Whoever it passes through is hit once a pass: again only after it has come out the other side.
    for (const t of hittables(ctx, u.team)) {
      const key = t === "orb" ? -1 : t.id;
      const pos = targetPos(ctx, t);
      const touching = Math.hypot(pos.x - u.x, pos.z - u.z) < u.radius + pos.radius;
      const inside = R.inside.includes(key);
      if (!touching) {
        if (inside) R.inside = R.inside.filter((k) => k !== key);
        continue;
      }
      if (inside) continue;
      R.inside.push(key);
      const before = R.passed.filter((k) => k === key).length;
      R.passed.push(key);
      const onHit = { ...a.onHit, damage: Math.max(0, a.onHit.damage - before * a.passLoss) };
      applyOnHit(ctx, t, onHit, u, u.x - R.dx, u.z - R.dz);
      ctx.events.push({ t: "ricochetPass", unit: u.id, target: key, pass: before + 1, x: pos.x, z: pos.z, abilityId: a.id });
    }
    if (a.cratePush) {
      // A crate in the way is thrown aside: across the flight, to the side it lies on.
      for (const o of state.obstacles) {
        if (o.kind !== "crate" || !o.alive || !obstaclePenetration(o, u.x, u.z, u.radius)) continue;
        const side = (o.x - u.x) * R.dz - (o.z - u.z) * R.dx >= 0 ? 1 : -1;
        o.vx = R.dz * side * a.cratePush;
        o.vz = -R.dx * side * a.cratePush;
        o.pusher = u.id;
        o.pusherTeam = u.team;
      }
    }
  }
  // The counter of someone it passed may have killed it.
  if (u.dead || !over) return;
  u.ricochet = null;
  const p = resolveSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id });
  u.x = p.x;
  u.z = p.z;
  touchDown(ctx, u, a.landed, a.id);
}

/**
 * The path a ricochet started now would fly, as things stand and with no steering: where it starts, every bounce up
 * to `bounces` of them, and where it ends (out of distance, at the wall after its last bounce, or, with `tail`, that
 * many meters after the last bounce asked for). Read-only: the wind-up's telegraph and bots.
 */
export function ricochetPath(state: MatchState, u: ChampionUnit, a: RicochetAbility, bounces = a.bounces, tail = Infinity): Vec2[] {
  const ax = u.aim.x - u.x;
  const az = u.aim.z - u.z;
  const al = Math.hypot(ax, az);
  const f: Flight = { x: u.x, z: u.z, dx: al > 0.05 ? ax / al : Math.sin(u.face), dz: al > 0.05 ? az / al : Math.cos(u.face) };
  const points: Vec2[] = [{ x: f.x, z: f.z }];
  let left = a.distance;
  let made = 0;
  while (left > 1e-9) {
    const step = Math.min(PATH_STEP, left);
    left -= step;
    if (!advance(state, f, u.radius, step)) continue;
    if (made >= Math.min(bounces, a.bounces)) break;
    made++;
    points.push({ x: f.x, z: f.z });
    if (made >= bounces) left = Math.min(left, tail);
  }
  points.push({ x: f.x, z: f.z });
  return points;
}
