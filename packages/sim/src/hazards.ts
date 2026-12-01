// Arena events: the orb, sudden death (the shrinking zone), and a layout's rifts (cracks that erupt like geysers).

import { arena, rules } from "@smash/content";
import { hurt } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { arenaShape, caromOn, wallReach } from "./floor.ts";
import { polylineDistance } from "./geometry.ts";
import { isAirborne, resetOrbMotion, type MatchState, type Rift } from "./state.ts";
import { applyStatuses } from "./status.ts";

export function updateOrb(ctx: Ctx): void {
  const { state } = ctx;
  const orb = state.orb;
  // The Carom table has no orb: its balls are what is fought over.
  if (caromOn(state)) return;
  if (!orb.alive && state.roundTime >= orb.nextAt) {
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
  sd.zoneRadius = wallReach(arenaShape(ctx.state));
  ctx.events.push({ t: "suddenDeath" });
}

export function stopSuddenDeath(state: MatchState): void {
  state.suddenDeath = { active: false, startedAt: 0, zoneRadius: wallReach(arenaShape(state)) };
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
    // On the Carom table it comes sooner: it is when the pockets start to widen.
    const startAt = caromOn(state) ? rules.carom.pocketGrowth.startAt : cfg.startAt;
    if (state.config.mode === "training" || state.roundTime < startAt) return;
    startSuddenDeath(ctx);
  }
  // On the Carom table the pockets widen instead (carom.ts): there is no zone to stand outside.
  if (caromOn(state)) return;
  sd.zoneRadius = Math.max(cfg.zone.minRadius, wallReach(arenaShape(state)) - (state.roundTime - sd.startedAt) * cfg.zone.shrinkSpeed);
  for (const u of state.units) {
    if (u.kind !== "champion" || u.dead) continue;
    if (Math.hypot(u.x, u.z) <= sd.zoneRadius) {
      u.zoneTick = 0;
      continue;
    }
    u.zoneTick -= dt;
    if (u.zoneTick <= 0) {
      u.zoneTick = cfg.zone.tickInterval;
      hurt(ctx, u, cfg.zone.damage, null, { dot: true });
    }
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
