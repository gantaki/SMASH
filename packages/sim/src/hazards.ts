// Arena events: the orb, sudden death (the shrinking zone, and the Press's walls: press.ts), and a layout's rifts (cracks that erupt like geysers).

import { arena, rules } from "@smash/content";
import { hurt, removeObstacle } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { arenaOf, arenaOutline, restingPress, wallReach } from "./floor.ts";
import { obstacleDistance, polylineDistance } from "./geometry.ts";
import { isAirborne, orbHeld, raised, resetOrbMotion, type MatchState, type Rift } from "./state.ts";
import { applyStatuses } from "./status.ts";
import { updatePress } from "./press.ts";

export function updateOrb(ctx: Ctx): void {
  const { state } = ctx;
  const orb = state.orb;
  // (In a mouth it is not dead: it comes out as it went in, not new at the centre.)
  if (!orb.alive && state.roundTime >= orb.nextAt && !orbHeld(state)) {
    orb.alive = true;
    orb.hp = orb.maxHp;
    orb.lastHitter = -1;
    resetOrbMotion(orb);
    ctx.events.push({ t: "orbSpawn" });
  }
}

export function startSuddenDeath(ctx: Ctx): void {
  const sd = ctx.state.suddenDeath;
  if (sd.active) return;
  sd.active = true;
  sd.startedAt = ctx.state.roundTime;
  sd.zoneRadius = wallReach(arenaOutline(ctx.state));
  sd.voidRadius = sd.zoneRadius + arena.suddenDeath.void.gap;
  ctx.events.push({ t: "suddenDeath" });
}

export function stopSuddenDeath(state: MatchState): void {
  const reach = wallReach(arenaOutline(state));
  state.suddenDeath = { active: false, startedAt: 0, zoneRadius: reach, voidRadius: reach };
  // The Press's walls go back where they stood.
  state.press = restingPress(arenaOf(state));
  // What the void took comes back (the training range's switch; a new round resets the obstacles anyway).
  for (const o of state.obstacles) {
    if (!o.voided) continue;
    o.alive = true;
    o.voided = false;
  }
}

/**
 * The layout's rifts, each on its own clock: dormant → warn (the telegraph: the crack brightens) → erupt → dormant.
 * While one erupts, whoever stands over it takes damage on a tick; leaping, floating and flying units pass over.
 * Rifts hit both teams and companions, and nobody is credited.
 */
export function updateRifts(ctx: Ctx): void {
  const { state, dt } = ctx;
  if (state.rifts.length === 0) return;
  const cfg = rules.rifts;
  for (const r of state.rifts) {
    r.time -= dt;
    if (r.time > 0) continue;
    if (r.phase === "dormant") {
      r.phase = "warn";
      r.time = r.total = cfg.cycle.warn;
      ctx.events.push({ t: "riftWarn", id: r.id });
    } else if (r.phase === "warn") {
      r.phase = "erupt";
      r.time = r.total = cfg.cycle.erupt;
      ctx.events.push({ t: "riftErupt", id: r.id });
    } else {
      r.phase = "dormant";
      r.time = r.total = cfg.cycle.dormant;
    }
  }
  const erupting = state.rifts.filter((r) => r.phase === "erupt");
  for (const u of state.units) {
    if (u.dead) continue;
    const over = !isAirborne(state, u) && erupting.some((r) => polylineDistance(r.points, u.x, u.z) < cfg.halfWidth + u.radius * rules.areaBodyFactor);
    if (!over) {
      // Reset, so stepping onto an erupting rift hurts immediately.
      u.riftTick = 0;
      continue;
    }
    u.riftTick -= dt;
    if (u.riftTick > 0) continue;
    u.riftTick = cfg.tickInterval;
    if (hurt(ctx, u, cfg.damage, null, { dot: true })) applyStatuses(ctx, u, cfg.status);
  }
}

export function updateSuddenDeath(ctx: Ctx): void {
  const { state, dt } = ctx;
  const cfg = arena.suddenDeath;
  const sd = state.suddenDeath;
  if (!sd.active) {
    if (state.config.mode === "training" || state.roundTime < cfg.startAt) return;
    startSuddenDeath(ctx);
  }
  const reach = wallReach(arenaOutline(state));
  sd.zoneRadius = Math.max(cfg.zone.minRadius, reach - (state.roundTime - sd.startedAt) * cfg.zone.shrinkSpeed);
  // On the Press its walls close in instead (press.ts): no void follows the zone, it stays past the wall.
  sd.voidRadius = arenaOf(state).press ? reach + cfg.void.gap : sd.zoneRadius + cfg.void.gap;
  for (const u of state.units) {
    // (Not one inside another unit: it is off the field.)
    if (u.kind !== "champion" || u.dead || u.inside >= 0) continue;
    const r = Math.hypot(u.x, u.z);
    if (!outsideZone(state, u.x, u.z)) {
      u.zoneTick = 0;
      continue;
    }
    // One clock for the ring and the void: the tick that comes deals what the place it finds the champion in deals.
    u.zoneTick -= dt;
    if (u.zoneTick <= 0) {
      u.zoneTick = cfg.zone.tickInterval;
      hurt(ctx, u, r > sd.voidRadius ? cfg.void.damage : cfg.zone.damage, null, { dot: true });
    }
  }
  swallowObstacles(ctx, sd.voidRadius);
  updatePress(ctx);
}

/**
 * Whether a point is outside sudden death's safe zone (while it is on). A zone closed to nothing is no zone: its very
 * centre is outside too, so nowhere is safe.
 */
export function outsideZone(state: MatchState, x: number, z: number): boolean {
  const sd = state.suddenDeath;
  return sd.active && (sd.zoneRadius <= 0 || Math.hypot(x, z) > sd.zoneRadius);
}

/**
 * What the void has passed all of is gone from the fight: it no longer blocks, is hit or is pushed. The arena's own
 * obstacles are only put out (`alive` false, without breaking: no debris, no fuse), so the next round has them back;
 * what an ability raised is taken off for good. The arena's wall stays: it is the edge of the map, and nobody lives
 * long enough beyond the void to reach it.
 */
function swallowObstacles(ctx: Ctx, voidRadius: number): void {
  for (const o of [...ctx.state.obstacles]) {
    if (!o.alive && o.opens === undefined) continue;
    if (obstacleDistance(o, 0, 0) <= voidRadius) continue;
    if (raised(o)) {
      removeObstacle(ctx, o);
    } else {
      o.alive = false;
      o.voided = true;
      o.lit = false;
      o.vx = o.vz = 0;
    }
    ctx.events.push({ t: "obstacleVoid", id: o.id, kind: o.kind, x: o.x, z: o.z });
  }
}

/** Is the point over a rift that is erupting or about to (within `lookahead` seconds)? */
export function riftDanger(state: MatchState, x: number, z: number, pad: number, lookahead: number): Rift | null {
  for (const r of state.rifts) {
    const hot = r.phase === "erupt" || (r.phase === "warn" && r.time < lookahead);
    if (hot && polylineDistance(r.points, x, z) < rules.rifts.halfWidth + pad) return r;
  }
  return null;
}
