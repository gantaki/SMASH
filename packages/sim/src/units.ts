// Per-tick champion update: timers, movement, casting, channelling, collisions.

import { ABILITY_SLOTS, arena, getChampion, rules } from "@smash/content";
import { abilityOf, fire, shoot } from "./abilities.ts";
import { applyOnHit, damageFloor, damageStructuresInArea, hittables, hurt, knock, moveForced, pushCrates, releaseHeld, slowFactor, targetPos } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { rimPenetration, solidAt } from "./floor.ts";
import { hitsSolid, obstaclePenetration, resolveSolid } from "./geometry.ts";
import { angleDiff } from "./math.ts";
import { spawnZone } from "./projectiles.ts";
import { enemiesOf, unitById, type ChampionUnit, type Unit } from "./state.ts";

/** Extra reach when a charge catches someone (numerical: bodies touch a little before their circles do at 20 m/s). */
const DASH_PAD = 0.2;

/** A volley shot is due when its timer is this close to zero (numerical: intervals are not whole numbers of ticks). */
const BURST_EPS = 1e-9;

const dec = (v: number, dt: number): number => (v > dt ? v - dt : 0);

function speedMultiplier(u: ChampionUnit): number {
  let m = 1;
  if (u.cast) m *= abilityOf(u, u.cast.slot)?.castMoveMultiplier ?? 1;
  else if (u.burst) m *= abilityOf(u, u.burst.slot)?.castMoveMultiplier ?? 1;
  m *= slowFactor(u);
  if (u.counter > 0 && u.counterSlot) {
    const a = abilityOf(u, u.counterSlot);
    if (a?.kind === "counter") m *= a.moveMultiplier;
  }
  if (u.channel) {
    const a = abilityOf(u, u.channel.slot);
    if (a?.kind === "channel") m *= a.moveMultiplier;
  }
  if (u.hover > 0 && u.hoverSlot) {
    const a = abilityOf(u, u.hoverSlot);
    if (a?.kind === "hover") m *= a.moveMultiplier;
  }
  if (u.veil > 0 && u.veilSlot) {
    const a = abilityOf(u, u.veilSlot);
    if (a?.kind === "veil") m *= a.moveMultiplier;
  }
  return m;
}

/** Moves the movement velocity toward the desired one. Near-instant by design: see rules.movement. */
function walk(ctx: Ctx, u: ChampionUnit): void {
  const { tuning } = ctx.state;
  const top = getChampion(u.champion).stats.moveSpeed * tuning.moveSpeed;
  const speed = top * speedMultiplier(u);
  const tx = u.move.x * speed;
  const tz = u.move.z * speed;
  const dx = tx - u.mvx;
  const dz = tz - u.mvz;
  const delta = Math.hypot(dx, dz);
  const stopping = tx === 0 && tz === 0;
  const time = stopping ? tuning.decelTime : tuning.accelTime;
  // A full reversal is twice the distance in velocity space but should not take twice as long.
  const reversing = tx * u.mvx + tz * u.mvz < 0;
  const maxDelta = time > 0 ? ((reversing ? 2 : 1) * top * ctx.dt) / time : Infinity;
  if (delta <= maxDelta) {
    u.mvx = tx;
    u.mvz = tz;
  } else {
    u.mvx += (dx / delta) * maxDelta;
    u.mvz += (dz / delta) * maxDelta;
  }
  u.x += u.mvx * ctx.dt;
  u.z += u.mvz * ctx.dt;
}

function land(ctx: Ctx, u: ChampionUnit, slot: NonNullable<ChampionUnit["leap"]>["slot"]): void {
  const a = abilityOf(u, slot);
  if (a?.kind !== "leap") return;
  // Coming down where the floor is gone: there is nothing to land on (terrain.ts takes it from here).
  if (!solidAt(ctx.state, u.x, u.z)) return;
  const { radius, onHit, floorDamage, cratePush } = a.landing;
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - u.x, pos.z - u.z) < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, onHit, u, u.x, u.z);
  }
  damageStructuresInArea(ctx, u.x, u.z, radius, onHit.damage);
  damageFloor(ctx, u.x, u.z, radius, floorDamage);
  if (cratePush) pushCrates(ctx, u.x, u.z, radius, cratePush, u);
  ctx.events.push({ t: "leapLand", unit: u.id, x: u.x, z: u.z, radius, abilityId: a.id });
}

/** One tick of a charge: move, catch the first enemy in the way and carry it along, stop at anything solid. */
function charge(ctx: Ctx, u: ChampionUnit): void {
  const D = u.dash!;
  const a = abilityOf(u, D.slot);
  if (a?.kind !== "dash") {
    u.dash = null;
    return;
  }
  const { state } = ctx;
  // The last step is cut to what is left, so the charge ends exactly where it was aimed.
  const dt = Math.min(ctx.dt, D.time);
  u.x += D.vx * dt;
  u.z += D.vz * dt;
  D.time -= ctx.dt;
  const speed = Math.hypot(D.vx, D.vz);
  const dx = D.vx / speed;
  const dz = D.vz / speed;
  if (!D.hit) {
    for (const t of enemiesOf(state, u.team)) {
      if ((t.kind === "champion" && t.leap) || Math.hypot(t.x - u.x, t.z - u.z) >= u.radius + t.radius + DASH_PAD) continue;
      D.hit = true;
      if (applyOnHit(ctx, t, a.onHit, u, u.x - dx, u.z - dz)) {
        // Carried at the charge's own speed to where it ends, and a little further.
        const left = Math.max(0, D.time);
        knock(ctx, t, dx, dz, speed * left + a.carry.beyond, left + a.carry.beyond / speed, u, a.carry.slamStun, a.carry.slamDamage, true);
        ctx.events.push({ t: "dashHit", unit: u.id, target: t.id, abilityId: a.id });
      }
      break;
    }
  }
  // A counter may have stunned the charger just now.
  if (!u.dash) return;
  let blocked = !!rimPenetration(state, u.x, u.z, arena.wallMargin);
  for (const o of state.obstacles) {
    if (!obstaclePenetration(o, u.x, u.z, u.radius)) continue;
    if (o.kind === "crate" && a.cratePush) {
      o.vx = dx * a.cratePush;
      o.vz = dz * a.cratePush;
      o.pusher = u.id;
      o.pusherTeam = u.team;
    } else blocked = true;
  }
  if (D.time <= 0 || blocked) u.dash = null;
}

/** One tick of an agile scurry: moves fast, slips past champions, leaves trail zones on solid ground, stops at solid hits. */
function scurry(ctx: Ctx, u: ChampionUnit): void {
  const S = u.scurry!;
  const a = abilityOf(u, S.slot);
  if (a?.kind !== "scurry") {
    u.scurry = null;
    return;
  }
  const { state } = ctx;
  const dt = Math.min(ctx.dt, S.time);
  u.x += S.vx * dt;
  u.z += S.vz * dt;
  S.time -= ctx.dt;
  if (hitsSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id })) {
    const resolved = resolveSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id });
    u.x = resolved.x;
    u.z = resolved.z;
    u.scurry = null;
    return;
  }
  if (a.trail && a.trail.count > 1 && S.total > 0) {
    const progress = (S.total - Math.max(0, S.time)) / S.total;
    const target = Math.min(a.trail.count, 1 + Math.floor(progress * (a.trail.count - 1) + 1e-6));
    while (S.dropped < target) {
      if (solidAt(state, u.x, u.z)) spawnZone(ctx, u.id, u.team, u.x, u.z, a.trail.zone, a.id);
      S.dropped++;
    }
  }
  if (S.time <= 0) u.scurry = null;
}

/** Braced: the time runs down, then everything around is thrown back. */
function brace(ctx: Ctx, u: ChampionUnit): void {
  const b = u.brace!;
  const a = abilityOf(u, b.slot);
  b.time -= ctx.dt;
  if (a?.kind !== "brace") u.brace = null;
  if (b.time > 0 || a?.kind !== "brace") return;
  u.brace = null;
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - u.x, pos.z - u.z) < a.radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, a.onHit, u, u.x, u.z);
  }
  damageStructuresInArea(ctx, u.x, u.z, a.radius, a.onHit.damage);
  if (a.cratePush) pushCrates(ctx, u.x, u.z, a.radius, a.cratePush, u);
  ctx.events.push({ t: "nova", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
}

/** The rest of a volley (ProjectileAbility.burst). A stun or forced movement cuts it short, as it cancels a wind-up. */
function volley(ctx: Ctx, u: ChampionUnit): void {
  const b = u.burst!;
  const a = abilityOf(u, b.slot);
  if (a?.kind !== "projectile" || !a.burst || u.stun > 0 || u.forced || ctx.state.phase !== "fight") {
    u.burst = null;
    return;
  }
  b.timer -= ctx.dt;
  while (b.left > 0 && b.timer <= BURST_EPS) {
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    if (Math.hypot(dx, dz) > 0.01) u.face = Math.atan2(dx, dz);
    shoot(ctx, u, a);
    ctx.events.push({ t: "burstShot", unit: u.id, slot: b.slot, abilityId: a.id, aimX: u.aim.x, aimZ: u.aim.z });
    b.left--;
    b.timer += a.burst.interval;
  }
  if (b.left <= 0) u.burst = null;
}

export function updateChampion(ctx: Ctx, u: ChampionUnit): void {
  const { state, dt } = ctx;
  for (const s of ABILITY_SLOTS) u.cooldowns[s] = dec(u.cooldowns[s], dt);
  u.stun = dec(u.stun, dt);
  u.slow = dec(u.slow, dt);
  u.root = dec(u.root, dt);
  u.empowered = dec(u.empowered, dt);
  u.recovery = dec(u.recovery, dt);
  u.cancelLock = dec(u.cancelLock, dt);
  u.counter = dec(u.counter, dt);
  if (u.counter <= 0) u.counterSlot = null;
  u.hover = dec(u.hover, dt);
  if (u.hover <= 0) u.hoverSlot = null;
  if (u.mark) {
    u.mark.time -= dt;
    if (u.mark.time <= 0) u.mark = null;
  }
  u.veil = dec(u.veil, dt);
  if (u.veil <= 0) u.veilSlot = null;
  if (u.shieldTime > 0) {
    u.shieldTime = dec(u.shieldTime, dt);
    if (u.shieldTime <= 0) u.shield = 0;
  }
  if (u.dead) {
    u.burst = null;
    u.mark = null;
    u.deadTime += dt;
    u.mvx = u.mvz = 0;
    return;
  }
  const fight = state.phase === "fight";
  if (fight) {
    u.energy = Math.min(rules.energy.max, u.energy + rules.energy.passivePerSecond * dt);
    if (u.burn > 0) {
      u.burn = dec(u.burn, dt);
      u.burnTick -= dt;
      if (u.burnTick <= 0) {
        u.burnTick += rules.burn.tickInterval;
        hurt(ctx, u, u.burnDps * rules.burn.tickInterval, unitById(state, u.burnSource) ?? null, { dot: true });
      }
    }
    if (u.dead) return;
  }

  if (u.forced) {
    u.mvx = u.mvz = 0;
    moveForced(ctx, u);
    if (u.dead) return;
  } else if (u.leap) {
    const L = u.leap;
    L.t += dt;
    const k = Math.min(1, L.t / L.duration);
    u.x = L.x0 + (L.x1 - L.x0) * k;
    u.z = L.z0 + (L.z1 - L.z0) * k;
    if (k >= 1) {
      u.leap = null;
      land(ctx, u, L.slot);
    }
  } else if (u.dash) {
    charge(ctx, u);
  } else if (u.scurry) {
    scurry(ctx, u);
  } else if (u.stun <= 0 && u.root <= 0 && fight && !u.brace) {
    walk(ctx, u);
  } else {
    u.mvx = u.mvz = 0;
  }
  if (u.dead) return;
  if (u.brace) brace(ctx, u);

  if (u.held) {
    // The crate overhead goes where its holder goes, and is put down when the time is up.
    u.held.time -= dt;
    const held = u.held;
    const o = state.obstacles.find((q) => q.id === held.id);
    if (o) {
      o.x = u.x;
      o.z = u.z;
    }
    if (!o || held.time <= 0) releaseHeld(ctx, u);
  }

  if (u.burst) volley(ctx, u);

  if (u.cast) {
    u.cast.time -= dt;
    if (u.cast.time <= 0) {
      const slot = u.cast.slot;
      u.cast = null;
      fire(ctx, u, slot);
    }
  }

  if (u.channel) {
    const c = u.channel;
    const a = abilityOf(u, c.slot);
    if (a?.kind !== "channel") u.channel = null;
    else {
      c.time -= dt;
      c.tick -= dt;
      if (c.tick <= 0) {
        c.tick += a.tickInterval;
        for (const t of hittables(ctx, u.team)) {
          const pos = targetPos(ctx, t);
          if (Math.hypot(pos.x - u.x, pos.z - u.z) < a.radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, a.onTick, u, u.x, u.z);
        }
        damageStructuresInArea(ctx, u.x, u.z, a.radius, a.onTick.damage);
        ctx.events.push({ t: "channelTick", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
      }
      if (c.time <= 0) {
        u.channel = null;
        ctx.events.push({ t: "channelEnd", unit: u.id });
      }
    }
  }

  if (u.stun <= 0) {
    const ax = u.aim.x - u.x;
    const az = u.aim.z - u.z;
    if (Math.hypot(ax, az) > 0.05) {
      const rate = u.cast ? rules.movement.castTurnRate : rules.movement.turnRate;
      u.face += angleDiff(Math.atan2(ax, az), u.face) * Math.min(1, dt * rate);
    }
  }
}

/** Pushes a unit out of obstacles, the orb, resting cover companions, and the arena wall (where the wall still stands). */
export function pushOut(ctx: Ctx, t: Unit): void {
  // A flying champion passes over crates and low barriers; what is tall enough to block sight still stops it.
  const skipLow = t.kind === "champion" && t.hover > 0;
  const p = resolveSolid(ctx.state, t.x, t.z, t.radius, { skipLow, skipUnitId: t.id });
  t.x = p.x;
  t.z = p.z;
}

/** Champions push each other apart and everybody is kept out of solid things. Airborne champions are skipped. */
export function collide(ctx: Ctx): void {
  const list = ctx.state.units.filter((u): u is ChampionUnit => u.kind === "champion" && !u.dead && !u.leap);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!;
      const b = list[j]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const m = a.radius + b.radius;
      if (!a.scurry && !b.scurry && d < m && d > 1e-4) {
        // Each gives way by half; a braced champion does not give way at all.
        const fixed = (a.brace ? 1 : 0) + (b.brace ? 1 : 0);
        const ka = a.brace ? 0 : fixed ? 1 : 0.5;
        const kb = b.brace ? 0 : fixed ? 1 : 0.5;
        a.x -= (dx / d) * (m - d) * ka;
        a.z -= (dz / d) * (m - d) * ka;
        b.x += (dx / d) * (m - d) * kb;
        b.z += (dz / d) * (m - d) * kb;
      }
    }
  }
  for (const u of list) pushOut(ctx, u);
}
