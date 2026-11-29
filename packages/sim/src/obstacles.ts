// Raised walls and Colosseums running out of time, and crates sliding around.

import { rules } from "@smash/content";
import { applyOnHit, damageFloor, damageObstacle, explodeBarrel, removeObstacle } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { rimPenetration, solidAt } from "./floor.ts";
import { obstaclePenetration } from "./geometry.ts";
import { offGround, unitById } from "./state.ts";
import { surfaceAt } from "./surfaces.ts";

/** Below this speed a crate is considered at rest (numerical cut-off). */
const CRATE_REST_SPEED = 0.05;

export function updateObstacles(ctx: Ctx): void {
  const { state, dt } = ctx;
  const fight = state.phase === "fight";
  const cfg = rules.obstacles;
  for (const a of state.arenas) a.time -= dt;
  state.arenas = state.arenas.filter((a) => a.time > 0);
  for (const w of state.wells) {
    w.time -= dt;
    w.nextPull -= dt;
    // The last pull lands as the well closes (numerical slack for the tick it ends on).
    if (w.nextPull <= 1e-9 && w.time > -dt) {
      w.nextPull += w.floorTick;
      damageFloor(ctx, w.x, w.z, w.floorRadius, w.floorDamage);
    }
  }
  state.wells = state.wells.filter((w) => w.time > 0);
  for (const o of [...state.obstacles]) {
    if (o.kind === "wall") {
      o.temp -= dt;
      if (o.temp <= 0) {
        ctx.events.push({ t: "wallExpire", id: o.id, x: o.x, z: o.z });
        removeObstacle(ctx, o);
      }
      continue;
    }
    if (o.kind !== "crate") continue;
    // A lit barrel keeps burning overhead too (lifted crates are off the field), and goes off in the holder's hands.
    if (o.fuse >= 0 && (o.alive || o.heldBy >= 0)) {
      o.fuse -= dt;
      if (o.fuse <= 0) {
        const holder = o.heldBy >= 0 ? unitById(state, o.heldBy) : undefined;
        if (holder?.kind === "champion") holder.held = null;
        o.heldBy = -1;
        explodeBarrel(ctx, o);
        continue;
      }
    }
    if (!o.alive) continue;
    const speed = Math.hypot(o.vx, o.vz);
    if (speed <= CRATE_REST_SPEED) {
      o.vx = o.vz = 0;
      continue;
    }
    const next = Math.max(0, speed - cfg.crateFriction * surfaceAt(state, o.x, o.z).crateFriction * dt);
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
      if (q.kind === "crate") {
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
        if (q.kind === "wood" || q.kind === "spikes") damageObstacle(ctx, q, speed * cfg.crateRamDamagePerSpeed);
      }
      ctx.events.push({ t: "crateBump", id: o.id, x: o.x, z: o.z });
    }
    // Bounces off the arena wall; through a gap it slides out and drops (terrain.ts).
    const wall = rimPenetration(state, o.x, o.z, cfg.crateWallMargin);
    if (wall) {
      o.x += wall.nx * wall.depth;
      o.z += wall.nz * wall.depth;
      o.vx *= -cfg.crateWallBounce;
      o.vz *= -cfg.crateWallBounce;
    }
    if (speed > cfg.crateHitSpeed && fight) {
      for (const t of state.units) {
        if (t.dead || (o.pusherTeam !== -1 && t.team === o.pusherTeam)) continue;
        if (offGround(t)) continue;
        if (Math.hypot(t.x - o.x, t.z - o.z) >= o.radius + t.radius) continue;
        const pusher = o.pusher >= 0 ? (unitById(state, o.pusher) ?? null) : null;
        // Knock the target along the crate's direction of travel.
        applyOnHit(ctx, t, cfg.crateHit, pusher, t.x - o.vx / speed, t.z - o.vz / speed, { dot: true, blow: true });
        ctx.events.push({ t: "crateHit", id: o.id, target: t.id, x: t.x, z: t.z });
        o.vx *= cfg.crateKeepAfterHit;
        o.vz *= cfg.crateKeepAfterHit;
        break;
      }
    }
  }
}
