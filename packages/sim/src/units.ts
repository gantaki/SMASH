// Per-tick champion update: timers, movement, casting, channelling, collisions.

import { ABILITY_SLOTS, arena, getChampion, rules } from "@smash/content";
import { abilityOf, dashVector, fire, shoot } from "./abilities.ts";
import { applyOnHit, damageStructuresInArea, hittables, knock, moveForced, pushCrates, targetPos } from "./combat.ts";
import { feedCompanion, launchCompanion, pushCompanion } from "./companions.ts";
import { cueSpeed } from "./carom.ts";
import type { Ctx } from "./context.ts";
import { wallPenetration } from "./floor.ts";
import { hitsSolid, obstaclePenetration, resolveSolid } from "./geometry.ts";
import { angleDiff } from "./math.ts";
import { spawnFan, spawnProjectile, spawnZone } from "./projectiles.ts";
import { surfaceAt } from "./surfaces.ts";
import { companionOf, enemiesOf, magazineOf, slides, type ChampionUnit, type Unit } from "./state.ts";
import { abilityBlocked, applyStatuses, blocked, drivenWalk, endRoll, hasStatus, runDownStatuses, stanceAbility, statusSpeedFactor, tickPeriodicStatuses } from "./status.ts";

const DEG = Math.PI / 180;

/** Extra reach when a charge catches someone (numerical: bodies touch a little before their circles do at 20 m/s). */
const DASH_PAD = 0.2;

/** A volley shot is due when its timer is this close to zero (numerical: intervals are not whole numbers of ticks). */
const BURST_EPS = 1e-9;

const dec = (v: number, dt: number): number => (v > dt ? v - dt : 0);

/** Everything that changes how fast a champion walks: its wind-up, slow and haste, its stance, its channel. */
function speedMultiplier(u: ChampionUnit): number {
  let m = 1;
  if (u.cast) m *= abilityOf(u, u.cast.slot)?.castMoveMultiplier ?? 1;
  else if (u.burst) m *= abilityOf(u, u.burst.slot)?.castMoveMultiplier ?? 1;
  else if (u.charge) {
    const a = abilityOf(u, u.charge.slot);
    if (a?.kind === "cueStrike") m *= a.chargeMoveMultiplier;
  }
  m *= statusSpeedFactor(u);
  m *= stanceAbility(u, "counter")?.moveMultiplier ?? 1;
  if (u.channel) {
    const a = abilityOf(u, u.channel.slot);
    if (a?.kind === "channel") m *= a.moveMultiplier;
  }
  m *= stanceAbility(u, "hover")?.moveMultiplier ?? 1;
  m *= stanceAbility(u, "veil")?.moveMultiplier ?? 1;
  m *= stanceAbility(u, "bristle")?.moveMultiplier ?? 1;
  return m;
}

/** Moves the movement velocity toward the desired one. Near-instant by design: see rules.movement. */
function walk(ctx: Ctx, u: ChampionUnit): void {
  const { tuning } = ctx.state;
  const surface = surfaceAt(ctx.state, u.x, u.z);
  const top = getChampion(u.champion).stats.moveSpeed * tuning.moveSpeed * surface.speed;
  const speed = top * speedMultiplier(u);
  // A status can walk the champion for its player (a fear: away from whoever caused it).
  const move = drivenWalk(ctx.state, u) ?? u.move;
  const tx = move.x * speed;
  const tz = move.z * speed;
  const dx = tx - u.mvx;
  const dz = tz - u.mvz;
  const delta = Math.hypot(dx, dz);
  const stopping = tx === 0 && tz === 0;
  // Ice: slow to get going and slow to stop.
  const time = (stopping ? tuning.decelTime : tuning.accelTime) * surface.traction;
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

function land(ctx: Ctx, u: ChampionUnit, leap: NonNullable<ChampionUnit["leap"]>): void {
  // A jump pad sets one down without a blow.
  if (leap.pad) return;
  const a = abilityOf(u, leap.slot);
  if (a?.kind !== "leap") return;
  const { radius, onHit, cratePush } = a.landing;
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - u.x, pos.z - u.z) < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, onHit, u, u.x, u.z, { ground: true });
  }
  damageStructuresInArea(ctx, u.x, u.z, radius, onHit.damage);
  pushCrates(ctx, u.x, u.z, radius, cratePush ?? 0, u);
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
  // Into his own companion lying as cover: it is sent rolling along the charge, and the charge ends there, like a
  // cue ball that has passed everything on.
  const pet = a.companionPush ? companionOf(state, u) : undefined;
  if (pet && !pet.dead && pet.mode === "cover" && (pet.x - u.x) * dx + (pet.z - u.z) * dz > 0 && Math.hypot(pet.x - u.x, pet.z - u.z) < u.radius + pet.radius + DASH_PAD) {
    if (pushCompanion(ctx, u, dx, dz, a.companionPush!)) {
      u.dash = null;
      return;
    }
  }
  let blocked = !!wallPenetration(ctx.state, u.x, u.z, arena.wallMargin);
  for (const o of state.obstacles) {
    if (!obstaclePenetration(o, u.x, u.z, u.radius)) continue;
    const push = cueSpeed(o, a.cratePush ?? 0);
    if (slides(o) && push) {
      o.vx = dx * push;
      o.vz = dz * push;
      o.pusher = u.id;
      o.pusherTeam = u.team;
    } else blocked = true;
  }
  if (D.time <= 0 || blocked) u.dash = null;
}

/**
 * One tick of an agile scurry: moves fast, slips past champions, leaves trail zones, stops at solid hits. The slide
 * back of a recoil (RecoilAbility) is the same motion without a trail.
 */
function scurry(ctx: Ctx, u: ChampionUnit): void {
  const S = u.scurry!;
  const a = abilityOf(u, S.slot);
  if (a?.kind !== "scurry" && a?.kind !== "recoil") {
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
  if (a.kind === "scurry" && a.trail && a.trail.count > 1 && S.total > 0) {
    const progress = (S.total - Math.max(0, S.time)) / S.total;
    const target = Math.min(a.trail.count, 1 + Math.floor(progress * (a.trail.count - 1) + 1e-6));
    while (S.dropped < target) {
      spawnZone(ctx, u.id, u.team, u.x, u.z, a.trail.zone, a.id);
      S.dropped++;
    }
  }
  // Through its own companion's well, carried on further, once.
  if (a.kind === "scurry" && a.companionCarry && !S.carried) {
    const pet = companionOf(state, u);
    const cmd = pet && !pet.dead && pet.mode === "well" ? getChampion(u.champion).companion?.command : undefined;
    if (pet && cmd?.kind === "well" && Math.hypot(u.x - pet.x, u.z - pet.z) < cmd.radius) {
      S.carried = true;
      const speed = Math.hypot(S.vx, S.vz);
      if (speed > 1e-6) S.time = Math.max(0, S.time) + a.companionCarry / speed;
      ctx.events.push({ t: "companionCarry", unit: u.id, x: u.x, z: u.z });
    }
  }
  if (S.time <= 0) u.scurry = null;
}

/**
 * One tick of a roll (RollAbility): the spin on the spot, then the run. The first enemy in the way is thrown on and
 * the roll ends there; so it does at anything solid (a crate is sent off), and where its distance is covered.
 */
function roll(ctx: Ctx, u: ChampionUnit): void {
  const R = u.roll!;
  const a = abilityOf(u, R.slot);
  if (a?.kind !== "roll") return endRoll(ctx, u);
  const { state } = ctx;
  if (R.phase === "spin") {
    R.time -= ctx.dt;
    if (R.time > 0) return;
    // Pinned while it spun up: it spins out where it is.
    if (blocked(u, "move")) return endRoll(ctx, u);
    // A roll that bounces goes its whole way toward the cursor, walls or not: it comes off them (dashVector stops at them).
    const { vx, vz, total } = a.bounces !== undefined ? bounceRollVector(u, a.minRange, a.maxRange, a.duration) : dashVector(ctx.state, u, a.minRange, a.maxRange, a.duration);
    // The same roll going on (presentation follows it as one action), now on its way.
    R.phase = "go";
    R.time = total;
    R.vx = vx;
    R.vz = vz;
    u.face = Math.atan2(vx, vz);
    ctx.events.push({ t: "rollGo", unit: u.id, x: u.x, z: u.z, toX: u.x + vx * total, toZ: u.z + vz * total, abilityId: a.id });
    return;
  }
  // The last step is cut to what is left, so the roll ends exactly where it was aimed.
  const dt = Math.min(ctx.dt, R.time);
  u.x += R.vx * dt;
  u.z += R.vz * dt;
  R.time -= ctx.dt;
  const speed = Math.hypot(R.vx, R.vz);
  const dx = R.vx / speed;
  const dz = R.vz / speed;
  for (const t of enemiesOf(state, u.team)) {
    if ((t.kind === "champion" && t.leap) || Math.hypot(t.x - u.x, t.z - u.z) >= u.radius + t.radius + DASH_PAD) continue;
    // Thrown the way the ball rolls.
    if (applyOnHit(ctx, t, a.onHit, u, t.x - dx, t.z - dz)) ctx.events.push({ t: "rollHit", unit: u.id, target: t.id, abilityId: a.id });
    return endRoll(ctx, u);
  }
  // Into his own companion lying as cover: it goes off ahead of the roll, and the roll carries on behind it.
  const pet = a.launchCompanion ? companionOf(state, u) : undefined;
  if (pet && !pet.dead && pet.mode === "cover" && (pet.x - u.x) * dx + (pet.z - u.z) * dz > 0 && Math.hypot(pet.x - u.x, pet.z - u.z) < u.radius + pet.radius + DASH_PAD) {
    launchCompanion(ctx, u, dx, dz);
  }
  // A roll that bounces (RollAbility.bounces) goes through what slides, sending it on, and comes off what is solid.
  if (a.bounces !== undefined) {
    // What slides is sent on; one that cannot get out of the way (pinned against something) is as good as solid.
    let pinned: { nx: number; nz: number; depth: number } | null = null;
    for (const o of state.obstacles) {
      const push = cueSpeed(o, a.cratePush ?? 0);
      if (!slides(o) || !o.alive || !push || !obstaclePenetration(o, u.x, u.z, u.radius + DASH_PAD)) continue;
      const pen = obstaclePenetration(o, u.x, u.z, u.radius);
      if (pen && pen.depth > ROLL_PINNED) pinned = pen;
      o.vx = dx * push;
      o.vz = dz * push;
      o.pusher = u.id;
      o.pusherTeam = u.team;
    }
    if (pinned || hitsSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id, skipSliding: true })) {
      const resolved = pinned ? { x: u.x + pinned.nx * pinned.depth, z: u.z + pinned.nz * pinned.depth } : resolveSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id, skipSliding: true });
      const nx = resolved.x - u.x;
      const nz = resolved.z - u.z;
      const nl = Math.hypot(nx, nz);
      u.x = resolved.x;
      u.z = resolved.z;
      if (R.bounces <= 0 || nl < 1e-6) return endRoll(ctx, u);
      R.bounces--;
      const vn = (R.vx * nx + R.vz * nz) / nl;
      if (vn < 0) {
        R.vx -= (2 * vn * nx) / nl;
        R.vz -= (2 * vn * nz) / nl;
      }
      u.face = Math.atan2(R.vx, R.vz);
      ctx.events.push({ t: "rollBounce", unit: u.id, x: u.x, z: u.z });
    }
    if (R.time <= 0) endRoll(ctx, u);
    return;
  }
  if (hitsSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id })) {
    for (const o of state.obstacles) {
      const push = cueSpeed(o, a.cratePush ?? 0);
      if (!slides(o) || !o.alive || !push || !obstaclePenetration(o, u.x, u.z, u.radius)) continue;
      o.vx = dx * push;
      o.vz = dz * push;
      o.pusher = u.id;
      o.pusherTeam = u.team;
    }
    const resolved = resolveSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id });
    u.x = resolved.x;
    u.z = resolved.z;
    return endRoll(ctx, u);
  }
  if (R.time <= 0) endRoll(ctx, u);
}

/** A bouncing roll this deep into something that slides has pinned it: a free one was sent off ahead of it a tick before contact (numerical). */
const ROLL_PINNED = 0.05;

/** Velocity and duration of a roll that bounces: toward the cursor, as far as it is (within its range), through walls. */
function bounceRollVector(u: ChampionUnit, minRange: number, maxRange: number, duration: number): { vx: number; vz: number; total: number } {
  let dx = u.aim.x - u.x;
  let dz = u.aim.z - u.z;
  let d = Math.hypot(dx, dz);
  if (d < 0.2) {
    dx = Math.sin(u.face);
    dz = Math.cos(u.face);
    d = 1;
  }
  const dist = Math.max(minRange, Math.min(maxRange, Math.hypot(u.aim.x - u.x, u.aim.z - u.z)));
  const speed = maxRange / duration;
  return { vx: (dx / d) * speed, vz: (dz / d) * speed, total: dist / speed };
}

/** A bristling champion answers a hit in its guarded arc (combat.ts sets `pending`) with a volley along its facing. */
function retaliate(ctx: Ctx, u: ChampionUnit): void {
  const a = stanceAbility(u, "bristle");
  if (!a) {
    u.retaliate.pending = false;
    u.retaliate.timer = 0;
    return;
  }
  u.retaliate.timer = dec(u.retaliate.timer, ctx.dt);
  if (!u.retaliate.pending || u.retaliate.timer > 0 || ctx.state.phase !== "fight") return;
  u.retaliate.pending = false;
  u.retaliate.timer = a.retaliate.interval;
  const dx = Math.sin(u.face);
  const dz = Math.cos(u.face);
  const opts = { offset: rules.projectile.muzzleOffset, abilityId: a.id };
  if (a.retaliate.fan) spawnFan(ctx, u, a.retaliate.projectile, a.retaliate.fan, dx, dz, opts);
  else spawnProjectile(ctx, u, a.retaliate.projectile, dx, dz, opts);
  ctx.events.push({ t: "retaliate", unit: u.id, x: u.x, z: u.z, aimX: u.x + dx, aimZ: u.z + dz, abilityId: a.id });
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
  pushCrates(ctx, u.x, u.z, a.radius, a.cratePush ?? 0, u);
  ctx.events.push({ t: "nova", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
}

/** The rest of a volley (ProjectileAbility.burst). A stun or forced movement cuts it short, as it cancels a wind-up. */
function volley(ctx: Ctx, u: ChampionUnit): void {
  const b = u.burst!;
  const a = abilityOf(u, b.slot);
  if (a?.kind !== "projectile" || !a.burst || abilityBlocked(u, b.slot, a) || u.forced || ctx.state.phase !== "fight") {
    u.burst = null;
    return;
  }
  b.timer -= ctx.dt;
  while (b.left > 0 && b.timer <= BURST_EPS) {
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    if (Math.hypot(dx, dz) > 0.01) u.face = Math.atan2(dx, dz);
    // The last one out may land a blow of its own (three to pin, the fourth throws).
    shoot(ctx, u, a, b.left === 1 ? a.burst.last : undefined);
    ctx.events.push({ t: "burstShot", unit: u.id, slot: b.slot, abilityId: a.id, aimX: u.aim.x, aimZ: u.aim.z });
    b.left--;
    b.timer += a.burst.interval;
  }
  if (b.left <= 0) u.burst = null;
}

/**
 * The drum of the basic attack (ProjectileAbility.magazine): full again when its reload is over, and topped up when
 * it has been left alone for a while with rounds missing.
 */
function magazine(ctx: Ctx, u: ChampionUnit): void {
  const mag = magazineOf(u.champion);
  if (!mag || u.ammo >= mag.rounds) return;
  if (u.ammo <= 0) {
    if (!hasStatus(u, "reload")) u.ammo = mag.rounds;
    return;
  }
  // A wind-up of the basic attack is a shot on its way, not a pause.
  if (u.cast?.slot === "primary") return;
  u.ammoIdle += ctx.dt;
  if (u.ammoIdle >= mag.idle) u.ammo = mag.rounds;
}

export function updateChampion(ctx: Ctx, u: ChampionUnit): void {
  const { state, dt } = ctx;
  for (const s of ABILITY_SLOTS) u.cooldowns[s] = dec(u.cooldowns[s], dt);
  u.recovery = dec(u.recovery, dt);
  u.cancelLock = dec(u.cancelLock, dt);
  runDownStatuses(ctx, u);
  if (!u.dead && state.phase === "fight") magazine(ctx, u);
  if (u.dead) {
    u.burst = null;
    u.deadTime += dt;
    u.mvx = u.mvz = 0;
    return;
  }
  const fight = state.phase === "fight";
  if (fight) {
    tickPeriodicStatuses(ctx, u);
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
      land(ctx, u, L);
    }
  } else if (u.dash) {
    charge(ctx, u);
  } else if (u.scurry) {
    scurry(ctx, u);
  } else if (u.roll) {
    u.mvx = u.mvz = 0;
    roll(ctx, u);
  } else if (!blocked(u, "move") && fight && !u.brace) {
    walk(ctx, u);
  } else {
    u.mvx = u.mvz = 0;
  }
  if (u.dead) return;
  if (u.brace) brace(ctx, u);
  retaliate(ctx, u);

  if (u.burst) volley(ctx, u);

  // Charging the cue: a stun (anything that forbids abilities) drops it.
  if (u.charge) {
    if (blocked(u, "abilities")) {
      u.charge = null;
      ctx.events.push({ t: "chargeCancel", unit: u.id });
    } else u.charge.time += dt;
  }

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
        // Its own side inside the circle, the caster included: what each tick leaves on allies.
        if (a.allyTick) {
          for (const t of state.units) {
            if (t.kind !== "champion" || t.team !== u.team || t.dead) continue;
            if (Math.hypot(t.x - u.x, t.z - u.z) < a.radius + t.radius * rules.areaBodyFactor) applyStatuses(ctx, t, a.allyTick, { source: u });
          }
        }
        // Its lantern inside the circle is fed by every tick.
        if (a.feedsCompanion) {
          const pet = companionOf(state, u);
          if (pet && !pet.dead && Math.hypot(pet.x - u.x, pet.z - u.z) < a.radius + pet.radius) feedCompanion(ctx, u);
        }
        ctx.events.push({ t: "channelTick", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
      }
      if (c.time <= 0) {
        u.channel = null;
        ctx.events.push({ t: "channelEnd", unit: u.id });
      }
    }
  }

  const driven = u.forced || u.dead ? null : drivenWalk(state, u);
  if (driven && (driven.x !== 0 || driven.z !== 0)) {
    // Walked by a status, it looks where it is going, not where its player aims.
    u.face += angleDiff(Math.atan2(driven.x, driven.z), u.face) * Math.min(1, dt * rules.movement.turnRate);
  } else if (!blocked(u, "turn")) {
    const ax = u.aim.x - u.x;
    const az = u.aim.z - u.z;
    if (Math.hypot(ax, az) > 0.05) {
      const want = angleDiff(Math.atan2(ax, az), u.face);
      const stance = stanceAbility(u, "bristle");
      if (stance) {
        // Bristling, it turns at a steady, slow rate: the guarded side can be walked round.
        const max = stance.turnRateDeg * DEG * dt;
        u.face += Math.max(-max, Math.min(max, want));
      } else {
        const rate = u.cast ? rules.movement.castTurnRate : rules.movement.turnRate;
        u.face += want * Math.min(1, dt * rate);
      }
    }
  }
}

/** Pushes a unit out of obstacles, the orb, resting cover companions, and the arena wall. */
export function pushOut(ctx: Ctx, t: Unit): void {
  // A flying champion passes over crates and low barriers; what is tall enough to block sight still stops it.
  const skipLow = hasStatus(t, "hover");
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
      // A body thrown over another passes it.
      const over = a.forced?.through === b.id || b.forced?.through === a.id;
      if (!a.scurry && !b.scurry && !over && d < m && d > 1e-4) {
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
