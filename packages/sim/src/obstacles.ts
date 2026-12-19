// Raised walls and Colosseums running out of time, and crates sliding around.

import { arena, getChampion, rules } from "@smash/content";
import { applyOnHit, explodeBarrel, removeObstacle, tickOrbBurn } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { wallPenetration } from "./floor.ts";
import { obstaclePenetration, resolveSolid } from "./geometry.ts";
import { isImmaterial } from "./immaterial.ts";
import { championById, companionOf, isAirborne, raised, offGround, unitById, type Obstacle } from "./state.ts";
import { firewallDistance, returnShots } from "./projectiles.ts";
import { crateFriction } from "./surfaces.ts";

/** Below this speed a crate is considered at rest (numerical cut-off). */
const CRATE_REST_SPEED = 0.05;
/** A burning barrel is burnt down at this much health (numerical cut-off: the sum of the ticks' burns is not exact). */
const BURNT = 1e-6;

/** The orb sliding after a shove or a pull: it slows down, bounces off whatever stands, and rams the first enemy of whoever moved it. */
export function updateOrbMotion(ctx: Ctx): void {
  const { state, dt } = ctx;
  const orb = state.orb;
  if (!orb.alive || orb.padFlight) return;
  const cfg = rules.orbPush;
  const speed = Math.hypot(orb.vx, orb.vz);
  if (speed <= CRATE_REST_SPEED) {
    orb.vx = orb.vz = 0;
    orb.through = -1;
    return;
  }
  const next = Math.max(0, speed - cfg.friction * dt);
  orb.vx *= next / speed;
  orb.vz *= next / speed;
  orb.x += orb.vx * dt;
  orb.z += orb.vz * dt;
  const bounce = (nx: number, nz: number) => {
    const vn = orb.vx * nx + orb.vz * nz;
    if (vn < 0) {
      orb.vx -= (1 + cfg.bounce) * vn * nx;
      orb.vz -= (1 + cfg.bounce) * vn * nz;
    }
  };
  for (const o of state.obstacles) {
    const pen = obstaclePenetration(o, orb.x, orb.z, orb.radius);
    if (!pen) continue;
    orb.x += pen.nx * pen.depth;
    orb.z += pen.nz * pen.depth;
    bounce(pen.nx, pen.nz);
    ctx.events.push({ t: "crateBump", id: -1, x: orb.x, z: orb.z });
  }
  const wall = wallPenetration(state, orb.x, orb.z, arena.wallMargin + orb.radius);
  if (wall) {
    orb.x += wall.nx * wall.depth;
    orb.z += wall.nz * wall.depth;
    bounce(wall.nx, wall.nz);
  }
  if (next <= cfg.hitSpeed || state.phase !== "fight") return;
  for (const t of state.units) {
    // (One in its immaterial frames is not there to run over, ADR 0047: the orb rolls on through it.)
    if (t.dead || (orb.pusherTeam !== -1 && t.team === orb.pusherTeam) || offGround(t) || isImmaterial(t)) continue;
    if (Math.hypot(t.x - orb.x, t.z - orb.z) >= orb.radius + t.radius) continue;
    const pusher = orb.pusher >= 0 ? (unitById(state, orb.pusher) ?? null) : null;
    // Thrown along the orb's direction of travel.
    applyOnHit(ctx, t, cfg.hit, pusher, t.x - orb.vx / next, t.z - orb.vz / next, { dot: true, blow: true });
    ctx.events.push({ t: "orbHit", target: t.id, x: t.x, z: t.z });
    orb.vx *= cfg.keepAfterHit;
    orb.vz *= cfg.keepAfterHit;
    break;
  }
}

/**
 * A furrow opens: whatever still stands in its line (nothing shoves an unstoppable body) is set beside it, clear of
 * everything else solid too, not slammed; a crate or the orb lying in it is set beside it as well.
 */
function openFurrow(ctx: Ctx, o: Obstacle): void {
  const { state } = ctx;
  o.opens = 0;
  o.alive = true;
  for (const u of state.units) {
    if (u.dead || isAirborne(state, u) || !obstaclePenetration(o, u.x, u.z, u.radius)) continue;
    const p = resolveSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id });
    u.x = p.x;
    u.z = p.z;
  }
  for (const q of state.obstacles) {
    if (q === o || !q.alive || q.kind !== "crate") continue;
    const pen = obstaclePenetration(o, q.x, q.z, q.radius);
    if (!pen) continue;
    q.x += pen.nx * pen.depth;
    q.z += pen.nz * pen.depth;
  }
  const orb = state.orb;
  const pen = orb.alive ? obstaclePenetration(o, orb.x, orb.z, orb.radius) : null;
  if (pen) {
    orb.x += pen.nx * pen.depth;
    orb.z += pen.nz * pen.depth;
  }
  ctx.events.push({ t: "furrowOpen", id: o.id, x: o.x, z: o.z });
}

/** Firewalls burn down; the owner's companion that touches one is charged (CompanionDef.charged). */
function updateFirewalls(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (const w of state.firewalls) {
    w.time -= dt;
    const owner = championById(state, w.owner);
    const pet = owner ? companionOf(state, owner) : undefined;
    const def = owner ? getChampion(owner.champion).companion : undefined;
    if (!pet || pet.dead || pet.charged || !def?.charged) continue;
    if (firewallDistance(w, pet.x, pet.z) >= w.halfWidth + pet.radius) continue;
    pet.charged = true;
    ctx.events.push({ t: "companionCharged", unit: pet.id, x: pet.x, z: pet.z });
  }
  state.firewalls = state.firewalls.filter((w) => w.time > 0);
}

export function updateObstacles(ctx: Ctx): void {
  const { state, dt } = ctx;
  const fight = state.phase === "fight";
  const cfg = rules.obstacles;
  tickOrbBurn(ctx);
  updateOrbMotion(ctx);
  for (const a of state.arenas) a.time -= dt;
  state.arenas = state.arenas.filter((a) => a.time > 0);
  for (const w of state.wells) {
    w.time -= dt;
    // One that gives back what it swallowed does so as it closes.
    if (w.time <= 0 && w.returns) returnShots(ctx, w);
  }
  state.wells = state.wells.filter((w) => w.time > 0);
  updateFirewalls(ctx);
  for (const d of state.deflectors) d.time -= dt;
  state.deflectors = state.deflectors.filter((d) => d.time > 0);
  for (const o of [...state.obstacles]) {
    // A furrow waits for its shock's shove to carry the bodies out, then opens; its time runs from then.
    if (o.opens !== undefined && o.opens > 0) {
      o.opens -= dt;
      if (o.opens <= 0) openFurrow(ctx, o);
      continue;
    }
    // What an ability put on the table (a raised wall, a furrow, a stake) stands for its time, then goes.
    if (raised(o)) {
      o.temp -= dt;
      if (o.temp <= 0) {
        ctx.events.push({ t: "wallExpire", id: o.id, kind: o.kind, x: o.x, z: o.z });
        removeObstacle(ctx, o);
      }
      continue;
    }
    if (o.kind !== "crate") continue;
    // A lit barrel burns down and goes off (rules.barrel).
    if (o.lit && o.alive) {
      o.hp -= rules.barrel.burnRate * dt;
      if (o.hp <= BURNT) {
        explodeBarrel(ctx, o);
        continue;
      }
    }
    if (!o.alive || o.padFlight) continue;
    const speed = Math.hypot(o.vx, o.vz);
    if (speed <= CRATE_REST_SPEED) {
      o.vx = o.vz = 0;
      o.hookFold = undefined;
      continue;
    }
    const next = Math.max(0, speed - crateFriction(state, o) * dt);
    o.vx *= next / speed;
    o.vz *= next / speed;
    o.x += o.vx * dt;
    o.z += o.vz * dt;
    o.spin += next * dt * 0.5;
    for (const q of state.obstacles) {
      if (q === o) continue;
      const pen = obstaclePenetration(q, o.x, o.z, o.radius);
      if (!pen) continue;
      o.x += pen.nx * pen.depth;
      o.z += pen.nz * pen.depth;
      o.hookFold = undefined;
      if (q.kind === "crate") {
        q.hookFold = undefined;
        q.vx += o.vx * cfg.crateTransfer;
        q.vz += o.vz * cfg.crateTransfer;
        q.pusher = o.pusher;
        q.pusherTeam = o.pusherTeam;
        o.vx *= cfg.crateKeepAfterCrate;
        o.vz *= cfg.crateKeepAfterCrate;
      } else {
        const vn = o.vx * pen.nx + o.vz * pen.nz;
        if (vn < 0) {
          o.vx -= cfg.crateBounce * vn * pen.nx;
          o.vz -= cfg.crateBounce * vn * pen.nz;
        }
        o.vx *= cfg.crateKeepAfterBounce;
        o.vz *= cfg.crateKeepAfterBounce;
      }
      ctx.events.push({ t: "crateBump", id: o.id, x: o.x, z: o.z });
    }
    // Bounces off the arena wall.
    const wall = wallPenetration(state, o.x, o.z, cfg.crateWallMargin);
    if (wall) {
      o.x += wall.nx * wall.depth;
      o.z += wall.nz * wall.depth;
      o.hookFold = undefined;
      o.vx *= -cfg.crateWallBounce;
      o.vz *= -cfg.crateWallBounce;
    }
    if (speed > cfg.crateHitSpeed && fight) {
      const pusher = o.pusher >= 0 ? (unitById(state, o.pusher) ?? null) : null;
      // It bumps (rules.bump): what it hits is not thrown clear, so it rolls on under the speed that hits, and hits once.
      const keep = Math.min(cfg.crateKeepAfterHit, cfg.crateHitSpeed / speed);
      // The orb, everyone's enemy, is struck as a body is.
      const orb = state.orb;
      if (orb.alive && !orb.padFlight && Math.hypot(orb.x - o.x, orb.z - o.z) < o.radius + orb.radius) {
        applyOnHit(ctx, "orb", cfg.crateHit, pusher, orb.x - o.vx / speed, orb.z - o.vz / speed, { dot: true, blow: true });
        ctx.events.push({ t: "crateHit", id: o.id, target: -1, x: orb.x, z: orb.z });
        o.vx *= keep;
        o.vz *= keep;
        continue;
      }
      for (const t of state.units) {
        if (t.dead || (o.pusherTeam !== -1 && t.team === o.pusherTeam)) continue;
        if (offGround(t) || isImmaterial(t)) continue;
        if (Math.hypot(t.x - o.x, t.z - o.z) >= o.radius + t.radius) continue;
        applyOnHit(ctx, t, cfg.crateHit, pusher, t.x - o.vx / speed, t.z - o.vz / speed, { dot: true, blow: true });
        ctx.events.push({ t: "crateHit", id: o.id, target: t.id, x: t.x, z: t.z });
        o.vx *= keep;
        o.vz *= keep;
        break;
      }
    }
  }
}
