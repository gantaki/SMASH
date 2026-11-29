// Ability pipeline: tryCast → (wind-up) → fire → behaviour for the ability's kind.
// To add a mechanic: add a kind to packages/content/src/types.ts and one entry to `behaviors` below.

import {
  arena,
  botDifficulty,
  getChampion,
  rules,
  type Ability,
  type AbilityKind,
  type AbilitySlot,
  type ChargeShotAbility,
  type LiftAbility,
  type OnHit,
  type SwapAbility,
} from "@smash/content";
import {
  applyOnHit,
  breakVeil,
  cancelCast,
  damageFloor,
  damageFloorTiles,
  damageObstacle,
  damageRim,
  damageStructuresInArea,
  hittables,
  movable,
  pushCrates,
  releaseHeld,
  removeObstacle,
  targetPos,
} from "./combat.ts";
import { commandCompanion, pushCompanion } from "./companions.ts";
import type { Ctx } from "./context.ts";
import { rimPenetration, rimPoint, safeAt, solidAt, tileAt } from "./floor.ts";
import { blocker, obstacleDistance, reach, resolveSolid, segmentHitsObstacle } from "./geometry.ts";
import { TAU, angleDiff, segmentDistance } from "./math.ts";
import { spawnFan, spawnProjectile, spawnZone } from "./projectiles.ts";
import { companionOf, enemiesOf, type ChampionUnit, type CompanionUnit, type MatchState, type Obstacle, type Unit } from "./state.ts";
import { abilityBlocked, applyStatus, applyStatuses, blocked, cleanse, hasStatus, removeStatus } from "./status.ts";

const DEG = Math.PI / 180;
/** Extra angle when testing obstacles against a cone (they are tested by their centre). */
const CONE_OBSTACLE_SLACK = 0.4;
/** Extra reach when a charge's path is tested against the caster's resting companion (as DASH_PAD in units.ts). */
const PUSH_PAD = 0.2;

type AbilityOf<K extends AbilityKind> = Extract<Ability, { kind: K }>;
type Behavior<K extends AbilityKind> = (ctx: Ctx, u: ChampionUnit, a: AbilityOf<K>, slot: AbilitySlot) => void;

export const abilityOf = (u: ChampionUnit, slot: AbilitySlot): Ability | undefined => getChampion(u.champion).abilities[slot];

/**
 * Free to start a new ability (ignores cooldowns and costs): not busy with another action, not shoved, and no status
 * stops it from using abilities at all (a stun, floating). Which slot a status still allows is `abilityBlocked`.
 */
export function canAct(ctx: Ctx, u: ChampionUnit): boolean {
  if (u.dash || u.scurry || u.brace || u.roll) return false;
  if (blocked(u, "abilities") && blocked(u, "basic")) return false;
  return ctx.state.phase === "fight" && !u.dead && !u.forced && !u.leap && !u.cast && !u.channel && u.recovery <= 0;
}

/** The crate a lift would pick up: the one nearest the cursor, close enough to it and to the caster. */
export function liftTarget(state: MatchState, u: ChampionUnit, a: LiftAbility): Obstacle | null {
  let best: Obstacle | null = null;
  let bestD = a.pickRadius;
  for (const o of state.obstacles) {
    if (o.kind !== "crate" || !o.alive) continue;
    const d = Math.hypot(o.x - u.aim.x, o.z - u.aim.z) - o.radius;
    if (d >= bestD || Math.hypot(o.x - u.x, o.z - u.z) > a.range) continue;
    bestD = d;
    best = o;
  }
  return best;
}

/**
 * What a swap would trade places with: the unit or crate nearest the cursor, within range and in plain sight.
 * Not a unit in the air, and not an enemy that cannot be moved (unstoppable, braced, floating). Nothing at all
 * while the caster's own tile is crumbling.
 */
export function swapTarget(state: MatchState, u: ChampionUnit, a: SwapAbility): { unit: Unit | null; obstacle: Obstacle | null } | null {
  // Not from a tile that is crumbling (or from no floor at all): the one swapped in would have no time to leave it.
  if (!safeAt(state, u.x, u.z)) return null;
  let unit: Unit | null = null;
  let obstacle: Obstacle | null = null;
  let bestD = a.pickRadius;
  const inReach = (t: { x: number; z: number }) => Math.hypot(t.x - u.x, t.z - u.z) <= a.maxRange;
  for (const t of state.units) {
    if (t === u || t.dead || (t.kind === "champion" && t.leap) || (t.team !== u.team && !movable(t))) continue;
    const d = Math.hypot(t.x - u.aim.x, t.z - u.aim.z) - t.radius;
    if (d >= bestD || !inReach(t) || blocker(state, u, t)) continue;
    bestD = d;
    unit = t;
  }
  for (const o of state.obstacles) {
    if (o.kind !== "crate" || !o.alive) continue;
    const d = Math.hypot(o.x - u.aim.x, o.z - u.aim.z) - o.radius;
    if (d >= bestD || !inReach(o)) continue;
    const between = blocker(state, u, o);
    if (between && between !== o) continue;
    bestD = d;
    unit = null;
    obstacle = o;
  }
  return unit || obstacle ? { unit, obstacle } : null;
}

/** Unit vector from the caster toward its aim point (its facing when the cursor is on top of it). */
function aimDir(u: ChampionUnit): { x: number; z: number } {
  const dx = u.aim.x - u.x;
  const dz = u.aim.z - u.z;
  const d = Math.hypot(dx, dz);
  return d > 0.05 ? { x: dx / d, z: dz / d } : { x: Math.sin(u.face), z: Math.cos(u.face) };
}

/**
 * Where an ability with `companionPush` would send the caster's companion as things stand: a smash knocks it away
 * from the caster when it lies inside the circle, a charge sends it along its path when that path runs into it.
 * Null when it would not go (not lying as cover, out of reach, an ability without the push). The smash goes by this
 * when it lands; the client draws the companion's path from it while the ability winds up.
 */
export function companionPushOf(state: MatchState, u: ChampionUnit, a: Ability): { unit: CompanionUnit; nx: number; nz: number; distance: number } | null {
  if ((a.kind !== "smash" && a.kind !== "dash") || !a.companionPush) return null;
  const c = companionOf(state, u);
  if (!c || c.dead || c.mode !== "cover" || getChampion(u.champion).companion?.command.kind !== "roll") return null;
  const aim = aimDir(u);
  if (a.kind === "smash") {
    if (Math.hypot(c.x - (u.x + aim.x * a.distance), c.z - (u.z + aim.z * a.distance)) >= a.radius + c.radius * rules.areaBodyFactor) return null;
    const dx = c.x - u.x;
    const dz = c.z - u.z;
    const d = Math.hypot(dx, dz);
    return { unit: c, nx: d > 0.05 ? dx / d : aim.x, nz: d > 0.05 ? dz / d : aim.z, distance: a.companionPush };
  }
  const { vx, vz, total } = dashVector(u, a.minRange, a.maxRange, a.duration);
  const to = { x: u.x + vx * total, z: u.z + vz * total };
  if (segmentDistance(c, u, to) >= u.radius + c.radius + PUSH_PAD) return null;
  return { unit: c, nx: aim.x, nz: aim.z, distance: a.companionPush };
}

/** Abilities that need something under the cursor do not start (and cost nothing) without it. */
function hasTarget(ctx: Ctx, u: ChampionUnit, a: Ability): boolean {
  if (a.kind === "lift") return !!liftTarget(ctx.state, u, a);
  if (a.kind === "swap") return !!swapTarget(ctx.state, u, a);
  if (a.kind === "trap") {
    // A trap needs floor to lie on.
    const p = reach(u, u.aim, a.maxRange);
    return solidAt(ctx.state, p.x, p.z);
  }
  return true;
}

/** Seconds of the wind-up a charged shot must be held before it can be let go, with the wind-up's tuning applied. */
const minChargeTime = (a: ChargeShotAbility, total: number): number => Math.min(total, a.minCharge * (total / (a.castTime || total)));

/**
 * How far along a charged shot is: 0 at the shortest charge (range.min, damage.min), 1 at the full one.
 * `held` and `total` are the seconds held and the whole wind-up, as in CastState.
 */
export function chargeLevel(a: ChargeShotAbility, held: number, total: number): number {
  const min = minChargeTime(a, total);
  return total - min > 1e-9 ? Math.min(1, Math.max(0, (held - min) / (total - min))) : 1;
}

/** Lets a charged shot in its wind-up go now, if the shortest charge is reached. Returns whether it fired. */
export function releaseCharge(ctx: Ctx, u: ChampionUnit, a: ChargeShotAbility): boolean {
  const cast = u.cast;
  if (!cast) return false;
  const held = cast.total - cast.time;
  if (held < minChargeTime(a, cast.total) - 1e-9) return false;
  u.charge = chargeLevel(a, held, cast.total);
  u.chargeRelease = false;
  const slot = cast.slot;
  u.cast = null;
  fire(ctx, u, slot);
  return true;
}

/** Cooldown over and enough energy. */
export function isReady(u: ChampionUnit, slot: AbilitySlot): boolean {
  const a = abilityOf(u, slot);
  if (!a) return false;
  return u.cooldowns[slot] <= 0 && (!a.energyCost || u.energy >= a.energyCost);
}

/**
 * Starting anything but the veil itself gives a veiled champion away (a wind-up shows a telegraph). The ambush the
 * veil was saving is spent on the empowered strike only: anything else throws it away.
 */
function unveil(ctx: Ctx, u: ChampionUnit, a: Ability): void {
  if (a.kind === "veil") return;
  breakVeil(ctx, u, !(a.kind === "cone" && a.empoweredOnHit));
}

/** Starts an ability if possible. Returns true if it started (or fired, for instant abilities). */
export function tryCast(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): boolean {
  const a = abilityOf(u, slot);
  if (!a) return false;
  if (a.kind === "chargeShot" && u.cast?.slot === slot) {
    // Second press (the button let go): fire with the charge so far. Before the shortest charge it is kept on the
    // champion and fires the moment the shortest charge is reached (units.ts), however long that is.
    if (!releaseCharge(ctx, u, a)) u.chargeRelease = true;
    return true;
  }
  if (a.kind === "lift" && u.held) {
    // Second press: throw what is held. The cooldown has been running since the pick-up.
    if (!canAct(ctx, u) || abilityBlocked(u, slot, a)) return false;
    unveil(ctx, u, a);
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.01) u.face = Math.atan2(dx, dz);
    releaseHeld(ctx, u, d > 0.01 ? dx / d : Math.sin(u.face), d > 0.01 ? dz / d : Math.cos(u.face), a.throwSpeed);
    return true;
  }
  if (!isReady(u, slot)) return false;
  if (abilityBlocked(u, slot, a)) return false;
  if (a.kind === "companionCommand") {
    // Commands do not interrupt the champion: usable while casting or channelling.
    if (ctx.state.phase !== "fight" || u.dead || u.forced || u.brace) return false;
    // A companion that was killed cannot be summoned until it has recovered.
    const pet = companionOf(ctx.state, u);
    if (!pet || pet.respawn > 0) return false;
    fire(ctx, u, slot);
    return true;
  }
  if (!canAct(ctx, u)) return false;
  if (!hasTarget(ctx, u, a)) return false;
  const castTime = (a.castTime ?? 0) * ctx.state.tuning.castTime;
  unveil(ctx, u, a);
  if (castTime > 0) {
    u.cast = { slot, time: castTime, total: castTime };
    u.chargeRelease = false;
    ctx.events.push({ t: "castStart", unit: u.id, slot, abilityId: a.id });
  } else {
    fire(ctx, u, slot);
  }
  return true;
}

/**
 * The player aborts their own wind-up, channel or bristle stance. Nothing was paid for a wind-up (costs are paid on fire), so the
 * only price is the time spent and the cancel's own cooldown. A cancelled channel keeps what it already cost.
 */
export function cancelAction(ctx: Ctx, u: ChampionUnit): boolean {
  const bristling = hasStatus(u, "bristle");
  if (u.dead || u.cancelLock > 0 || (!u.cast && !u.channel && !u.burst && !bristling)) return false;
  if (bristling && !u.cast) {
    // The quills come down early: the stance is given up (its cooldown is not).
    removeStatus(ctx, u, "bristle", "broken");
  } else if (u.burst) {
    // The rest of a volley is dropped; what has been fired stays fired.
    u.burst = null;
    u.recovery = 0;
  } else if (u.cast) cancelCast(ctx, u, "cancelled");
  else {
    u.channel = null;
    ctx.events.push({ t: "channelEnd", unit: u.id });
  }
  u.cancelLock = rules.cancelCast.cooldown;
  u.buffer = [];
  return true;
}

/** The wind-up is over (or there was none): pay the cost and run the behaviour. */
export function fire(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): void {
  const a = abilityOf(u, slot);
  if (!a) return;
  if (!hasTarget(ctx, u, a)) {
    // What it was aimed at is gone: nothing happens and nothing is paid.
    ctx.events.push({ t: "castCancel", unit: u.id, slot, abilityId: a.id, reason: "interrupted" });
    return;
  }
  unveil(ctx, u, a);
  if (a.energyCost) u.energy = Math.max(0, u.energy - a.energyCost);
  if (a.cooldown > 0) {
    const setup = ctx.state.config.players[u.slot]!;
    const botDelay = u.controller === "bot" && slot === "primary" ? botDifficulty[setup.difficulty ?? "normal"].primaryDelay : 0;
    u.cooldowns[slot] = a.cooldown * ctx.state.tuning.cooldown + botDelay;
  }
  if (a.kind !== "companionCommand") {
    u.recovery = a.recovery ?? 0;
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    if (Math.hypot(dx, dz) > 0.01) u.face = Math.atan2(dx, dz);
  }
  const empowered = a.kind === "cone" && !!a.empoweredOnHit && hasStatus(u, "empowered");
  ctx.events.push({ t: "abilityFire", unit: u.id, slot, abilityId: a.id, x: u.x, z: u.z, aimX: u.aim.x, aimZ: u.aim.z, empowered });
  // Before the behaviour: a shield that comes with a nova is already up if the nova runs into a counter.
  applyStatuses(ctx, u, a.self, { source: u, slot });
  (behaviors[a.kind] as Behavior<AbilityKind>)(ctx, u, a, slot);
}

/** One projectile of a projectile ability, at the cursor as it is now. */
export function shoot(ctx: Ctx, u: ChampionUnit, a: AbilityOf<"projectile">): void {
  const opts = { offset: rules.projectile.muzzleOffset, hook: a.hook, throughCompanion: a.throughCompanion, abilityId: a.id };
  if (a.fan) spawnFan(ctx, u, a, a.fan, u.aim.x - u.x, u.aim.z - u.z, opts);
  else spawnProjectile(ctx, u, a, u.aim.x - u.x, u.aim.z - u.z, opts);
  // His companion curled up somewhere answers with a volley of its own, from where it lies.
  const pet = a.companionEcho ? companionOf(ctx.state, u) : undefined;
  if (a.companionEcho && pet && !pet.dead && pet.mode === "cover") {
    const echo = a.companionEcho;
    spawnFan(ctx, pet, echo.projectile, echo.fan, u.aim.x - u.x, u.aim.z - u.z, { offset: rules.projectile.companionMuzzleOffset, abilityId: a.id });
    ctx.events.push({ t: "companionAttack", unit: pet.id, target: -1, heavy: true, x: pet.x, z: pet.z });
  }
}

const behaviors: { [K in AbilityKind]: Behavior<K> } = {
  projectile(ctx, u, a, slot) {
    shoot(ctx, u, a);
    if (a.burst && a.burst.count > 1) {
      // The rest of the volley follows on its own clock (units.ts `volley`); nothing else starts until it is out.
      u.burst = { slot, left: a.burst.count - 1, timer: a.burst.interval };
      u.recovery = Math.max(u.recovery, (a.burst.count - 1) * a.burst.interval);
    }
  },

  groundAoe(ctx, u, a) {
    const p = reach(u, u.aim, a.maxRange);
    const id = ctx.state.nextId++;
    ctx.state.grounds.push({
      id,
      owner: u.id,
      team: u.team,
      x: p.x,
      z: p.z,
      radius: a.radius,
      delay: a.delay,
      t: 0,
      onHit: a.onHit,
      floorDamage: a.floorDamage,
      floorRadius: a.floorRadius ?? a.radius,
      drag: a.drag ?? 0,
      cratePush: a.cratePush ?? 0,
      falling: !!a.falling,
      leaveZone: a.leaveZone ?? null,
      abilityId: a.id,
    });
    ctx.events.push({ t: "groundSpawn", id, x: p.x, z: p.z, radius: a.radius, abilityId: a.id });
  },

  cone(ctx, u, a) {
    const empowered = !!a.empoweredOnHit && hasStatus(u, "empowered");
    if (a.empoweredOnHit) removeStatus(ctx, u, "empowered", "consumed");
    const onHit = empowered && a.empoweredOnHit ? a.empoweredOnHit : a.onHit;
    const half = a.halfAngleDeg * DEG;
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      const dx = pos.x - u.x;
      const dz = pos.z - u.z;
      const d = Math.hypot(dx, dz);
      if (d > a.range + pos.radius) continue;
      if (d > 0.3 && Math.abs(angleDiff(Math.atan2(dx, dz), u.face)) > half + Math.atan2(pos.radius, d)) continue;
      if (applyOnHit(ctx, t, onHit, u, u.x, u.z) && t !== "orb") {
        ctx.events.push({ t: "meleeHit", source: u.id, target: t.id, abilityId: a.id, empowered });
      }
    }
    for (const o of ctx.state.obstacles) {
      if (!o.alive || obstacleDistance(o, u.x, u.z) > a.range) continue;
      const ox = o.x - u.x;
      const oz = o.z - u.z;
      if (Math.abs(angleDiff(Math.atan2(ox, oz), u.face)) > half + CONE_OBSTACLE_SLACK) continue;
      damageObstacle(ctx, o, onHit.damage);
      if (o.kind === "crate" && o.alive && a.cratePush) {
        const d = Math.hypot(ox, oz) || 1;
        o.vx = (ox / d) * a.cratePush;
        o.vz = (oz / d) * a.cratePush;
        o.pusher = u.id;
        o.pusherTeam = u.team;
      }
    }
    // The arena wall, section by section: the swing reaches the nearest point of a section.
    if (Math.hypot(u.x, u.z) + a.range > arena.radius) {
      for (let segment = 0; segment < ctx.state.rim.length; segment++) {
        if (ctx.state.rim[segment]! <= 0) continue;
        const p = rimPoint(segment, u.x, u.z);
        if (Math.hypot(p.x - u.x, p.z - u.z) > a.range) continue;
        if (Math.abs(angleDiff(Math.atan2(p.x - u.x, p.z - u.z), u.face)) > half) continue;
        damageRim(ctx, segment, onHit.damage, p.x, p.z);
      }
    }
  },

  smash(ctx, u, a) {
    const aim = aimDir(u);
    const cx = u.x + aim.x * a.distance;
    const cz = u.z + aim.z * a.distance;
    // Read before anything moves: the companion is knocked on from where it lay.
    const push = companionPushOf(ctx.state, u, a);
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      if (Math.hypot(pos.x - cx, pos.z - cz) >= a.radius + pos.radius * rules.areaBodyFactor) continue;
      if (applyOnHit(ctx, t, a.onHit, u, u.x, u.z) && t !== "orb") ctx.events.push({ t: "meleeHit", source: u.id, target: t.id, abilityId: a.id, empowered: false });
    }
    damageStructuresInArea(ctx, cx, cz, a.radius, a.onHit.damage);
    if (a.cratePush) {
      // Batted away from the caster, not from the middle of the blow.
      for (const o of ctx.state.obstacles) {
        if (o.kind !== "crate" || !o.alive || obstacleDistance(o, cx, cz) >= a.radius) continue;
        const d = Math.hypot(o.x - u.x, o.z - u.z) || 1;
        o.vx = ((o.x - u.x) / d) * a.cratePush;
        o.vz = ((o.z - u.z) / d) * a.cratePush;
        o.pusher = u.id;
        o.pusherTeam = u.team;
      }
    }
    // It strikes the ground, in front of him: the tile he stands on is left alone.
    damageFloor(ctx, cx, cz, a.radius, a.floorDamage, tileAt(u.x, u.z));
    if (push) pushCompanion(ctx, u, push.nx, push.nz, push.distance);
    ctx.events.push({ t: "smash", unit: u.id, x: cx, z: cz, radius: a.radius, abilityId: a.id });
  },

  blink(ctx, u, a) {
    const reached = reach(u, u.aim, a.maxRange);
    const p = resolveSolid(ctx.state, reached.x, reached.z, u.radius);
    ctx.events.push({ t: "blink", unit: u.id, fromX: u.x, fromZ: u.z, toX: p.x, toZ: p.z });
    u.x = p.x;
    u.z = p.z;
    u.mvx = u.mvz = 0;
  },

  leap(_ctx, u, a, slot) {
    const p = reach(u, u.aim, a.maxRange);
    u.leap = { slot, x0: u.x, z0: u.z, x1: p.x, z1: p.z, t: 0, duration: a.duration };
    u.mvx = u.mvz = 0;
  },

  nova(ctx, u, a) {
    for (const t of enemiesOf(ctx.state, u.team)) {
      if (Math.hypot(t.x - u.x, t.z - u.z) < a.radius + t.radius * rules.areaBodyFactor) applyOnHit(ctx, t, a.onHit, u, u.x, u.z);
    }
    damageStructuresInArea(ctx, u.x, u.z, a.radius, a.onHit.damage);
    if (a.cratePush) pushCrates(ctx, u.x, u.z, a.radius, a.cratePush, u);
    ctx.events.push({ t: "nova", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
  },

  counter(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "counter", duration: a.duration }, { slot });
  },

  channel(_ctx, u, a, slot) {
    u.channel = { slot, time: a.duration, tick: 0 };
  },

  wall(ctx, u, a) {
    const p = reach(u, u.aim, a.maxRange);
    const dx = p.x - u.x;
    const dz = p.z - u.z;
    const facing = Math.hypot(dx, dz) > 0.2 ? Math.atan2(dx, dz) : u.face;
    raiseWall(ctx, u, a.id, p.x, p.z, facing, a.halfWidth, a.halfDepth, a.hp, a.duration);
    // The oldest one crumbles when there are too many.
    const mine = ctx.state.obstacles.filter((o) => o.kind === "wall" && o.owner === u.id && o.source === a.id);
    for (const old of mine.slice(0, Math.max(0, mine.length - a.maxActive))) {
      ctx.events.push({ t: "wallExpire", id: old.id, x: old.x, z: old.z });
      removeObstacle(ctx, old);
    }
  },

  dash(_ctx, u, a, slot) {
    const { vx, vz, total } = dashVector(u, a.minRange, a.maxRange, a.duration);
    u.dash = { slot, vx, vz, time: total, hit: false };
    u.mvx = u.mvz = 0;
  },

  brace(ctx, u, a, slot) {
    u.brace = { slot, time: a.duration };
    u.mvx = u.mvz = 0;
    ctx.events.push({ t: "status", unit: u.id, status: "brace", duration: a.duration });
  },

  line(ctx, u, a) {
    let dx = u.aim.x - u.x;
    let dz = u.aim.z - u.z;
    const d = Math.hypot(dx, dz);
    dx = d > 0.01 ? dx / d : Math.sin(u.face);
    dz = d > 0.01 ? dz / d : Math.cos(u.face);
    const from = { x: u.x, z: u.z };
    const to = { x: u.x + dx * a.range, z: u.z + dz * a.range };
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      if (segmentDistance(pos, from, to) < a.halfWidth + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, a.onHit, u, u.x, u.z, { ground: true });
    }
    for (const o of ctx.state.obstacles) {
      if (!o.alive || !segmentHitsObstacle(o, from, to, a.halfWidth)) continue;
      if (o.kind === "wall" && o.owner === u.id && a.shatter) {
        // The caster's own wall bursts: shards fly from it in every direction.
        const { radius, onHit } = a.shatter;
        ctx.events.push({ t: "wallShatter", id: o.id, x: o.x, z: o.z, radius, abilityId: a.id });
        removeObstacle(ctx, o);
        for (const t of hittables(ctx, u.team)) {
          const pos = targetPos(ctx, t);
          if (Math.hypot(pos.x - o.x, pos.z - o.z) < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, onHit, u, o.x, o.z);
        }
        if (a.cratePush) pushCrates(ctx, o.x, o.z, radius, a.cratePush, u);
        continue;
      }
      damageObstacle(ctx, o, a.onHit.damage);
      if (o.kind === "crate" && o.alive && a.cratePush) {
        o.vx = dx * a.cratePush;
        o.vz = dz * a.cratePush;
        o.pusher = u.id;
        o.pusherTeam = u.team;
      }
    }
    // Where the line runs into the arena wall, that section takes the hit.
    const tiles = new Set<number>();
    for (let s = 0; s <= a.range; s += LINE_STEP) {
      const x = u.x + dx * s;
      const z = u.z + dz * s;
      const wall = rimPenetration(ctx.state, x, z, 0);
      if (wall) {
        damageRim(ctx, wall.segment, a.onHit.damage, x, z);
        break;
      }
      // It strikes the ground: every tile under the line.
      for (const side of [-1, 0, 1]) {
        const tile = tileAt(x - dz * side * a.halfWidth * LINE_SPREAD, z + dx * side * a.halfWidth * LINE_SPREAD);
        if (tile >= 0) tiles.add(tile);
      }
    }
    // Not the tile the caster stands on: the shock starts in front of him.
    tiles.delete(tileAt(u.x, u.z));
    damageFloorTiles(ctx, [...tiles], a.floorDamage);
    ctx.events.push({ t: "line", unit: u.id, x0: from.x, z0: from.z, x1: to.x, z1: to.z, halfWidth: a.halfWidth, abilityId: a.id });
  },

  ring(ctx, u, a) {
    const p = reach(u, u.aim, a.maxRange);
    // Wide enough for neighbouring pieces to meet.
    const halfWidth = a.radius * Math.tan(Math.PI / a.segments) + a.halfDepth;
    for (let k = 0; k < a.segments; k++) {
      const angle = (k * TAU) / a.segments;
      const x = p.x + Math.sin(angle) * a.radius;
      const z = p.z + Math.cos(angle) * a.radius;
      // Only where there is floor to stand on: near the edge the arena wall closes the ring, a hole leaves a gap.
      if (solidAt(ctx.state, x, z)) raiseWall(ctx, u, a.id, x, z, angle, halfWidth, a.halfDepth, a.hp, a.duration);
    }
    const id = ctx.state.nextId++;
    ctx.state.arenas.push({ id, owner: u.id, x: p.x, z: p.z, radius: a.radius, time: a.duration, slamMultiplier: a.slamMultiplier });
    ctx.events.push({ t: "ringRaise", id, x: p.x, z: p.z, radius: a.radius, duration: a.duration, abilityId: a.id });
  },

  lift(ctx, u, a) {
    const o = liftTarget(ctx.state, u, a);
    if (!o) return;
    o.heldBy = u.id;
    o.alive = false;
    o.vx = o.vz = 0;
    u.held = { id: o.id, time: a.holdTime };
    ctx.events.push({ t: "lift", unit: u.id, obstacle: o.id, x: o.x, z: o.z });
  },

  swap(ctx, u, a) {
    const target = swapTarget(ctx.state, u, a);
    if (!target) return;
    const t = target.unit ?? target.obstacle;
    if (!t) return;
    const ax = u.x;
    const az = u.z;
    u.x = t.x;
    u.z = t.z;
    t.x = ax;
    t.z = az;
    u.mvx = u.mvz = 0;
    if (target.unit) {
      if (target.unit.kind === "champion") target.unit.mvx = target.unit.mvz = 0;
      // Being moved interrupts an enemy, like any forced movement.
      if (target.unit.team !== u.team) cancelCast(ctx, target.unit);
    } else if (target.obstacle) {
      target.obstacle.vx = target.obstacle.vz = 0;
    }
    ctx.events.push({ t: "swap", unit: u.id, target: target.unit?.id ?? -1, obstacle: target.obstacle?.id ?? -1, ax, az, bx: u.x, bz: u.z });
  },

  veil(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "veil", duration: a.duration }, { slot });
    applyStatus(ctx, u, { id: "empowered", duration: a.empowerDuration });
  },

  hover(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "hover", duration: a.duration }, { slot });
  },

  buff(ctx, u, a) {
    const team = ctx.state.units.filter((t) => t.team === u.team && !t.dead && (t === u || Math.hypot(t.x - u.x, t.z - u.z) < a.radius + t.radius * rules.areaBodyFactor));
    for (const t of a.radius > 0 ? team : [u]) {
      if (a.cleanse) cleanse(ctx, t);
      applyStatuses(ctx, t, a.status, { source: u });
    }
    ctx.events.push({ t: "buff", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
  },

  gravityWell(ctx, u, a) {
    // Always `distance` away, in the direction of the aim (her facing when the cursor is on her).
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    const d = Math.hypot(dx, dz);
    const nx = d > 0.05 ? dx / d : Math.sin(u.face);
    const nz = d > 0.05 ? dz / d : Math.cos(u.face);
    const p = reach(u, { x: u.x + nx * a.distance, z: u.z + nz * a.distance }, a.distance);
    const id = ctx.state.nextId++;
    ctx.state.wells.push({
      id,
      owner: u.id,
      team: u.team,
      x: p.x,
      z: p.z,
      radius: a.radius,
      time: a.duration,
      floorRadius: a.floorRadius,
      floorDamage: a.floorDamage,
      floorTick: a.floorTick,
      nextPull: a.floorTick,
      abilityId: a.id,
    });
    ctx.events.push({ t: "wellOpen", id, unit: u.id, x: p.x, z: p.z, radius: a.radius, duration: a.duration, abilityId: a.id });
  },

  scurry(ctx, u, a, slot) {
    const { vx, vz, total } = dashVector(u, a.minRange, a.maxRange, a.duration);
    let dropped = 0;
    if (a.trail && a.trail.count > 0) {
      if (solidAt(ctx.state, u.x, u.z)) spawnZone(ctx, u.id, u.team, u.x, u.z, a.trail.zone, a.id);
      dropped = 1;
    }
    u.scurry = { slot, vx, vz, time: total, total, dropped };
    u.mvx = u.mvz = 0;
  },

  chargeShot(ctx, u, a) {
    const k = Math.min(1, Math.max(0, u.charge));
    u.charge = 1;
    const full = k >= 1 - 1e-9;
    const lerp = (lo: number, hi: number) => lo + (hi - lo) * k;
    const onHit: OnHit = full ? a.fullOnHit : { ...a.onHit, damage: Math.round(lerp(a.damage.min, a.damage.max)) };
    const spec = {
      speed: a.speed,
      range: lerp(a.range.min, a.range.max),
      radius: a.radius,
      onHit,
      visual: a.visual,
      cratePush: a.cratePush ?? 0,
      pierce: full,
    };
    spawnProjectile(ctx, u, spec, u.aim.x - u.x, u.aim.z - u.z, { offset: rules.projectile.muzzleOffset, abilityId: a.id });
  },

  recoil(ctx, u, a, slot) {
    // The spray in front, a cone like any melee arc (above the ground: it hurts walls, not the floor).
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    const d = Math.hypot(dx, dz);
    const nx = d > 0.05 ? dx / d : Math.sin(u.face);
    const nz = d > 0.05 ? dz / d : Math.cos(u.face);
    const half = a.cone.halfAngleDeg * DEG;
    const face = Math.atan2(nx, nz);
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      const tx = pos.x - u.x;
      const tz = pos.z - u.z;
      const td = Math.hypot(tx, tz);
      if (td > a.cone.range + pos.radius) continue;
      if (td > 0.3 && Math.abs(angleDiff(Math.atan2(tx, tz), face)) > half + Math.atan2(pos.radius, td)) continue;
      applyOnHit(ctx, t, a.cone.onHit, u, u.x, u.z);
    }
    for (const o of ctx.state.obstacles) {
      if (!o.alive || obstacleDistance(o, u.x, u.z) > a.cone.range) continue;
      if (Math.abs(angleDiff(Math.atan2(o.x - u.x, o.z - u.z), face)) > half + CONE_OBSTACLE_SLACK) continue;
      damageObstacle(ctx, o, a.cone.onHit.damage);
    }
    // Then thrown back along the ground, the way a scurry runs (it shares its motion and its stop at solid things).
    const speed = a.distance / a.duration;
    u.scurry = { slot, vx: -nx * speed, vz: -nz * speed, time: a.duration, total: a.duration, dropped: 0 };
    u.mvx = u.mvz = 0;
  },

  reflect(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "reflect", duration: a.duration }, { slot });
  },

  roll(ctx, u, a, slot) {
    // The spin on the spot comes first; where the roll goes is read from the aim when it ends (units.ts).
    const windup = a.windup * ctx.state.tuning.castTime;
    u.roll = { slot, phase: "spin", time: windup, vx: 0, vz: 0 };
    u.mvx = u.mvz = 0;
    applyStatus(ctx, u, { id: "guard", duration: windup + a.duration, amount: a.guard }, { source: u, slot });
  },

  bristle(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "bristle", duration: a.duration }, { slot });
    u.retaliate = { pending: false, timer: 0 };
  },

  trap(ctx, u, a) {
    const p = reach(u, u.aim, a.maxRange);
    const id = ctx.state.nextId++;
    ctx.state.traps.push({
      id,
      owner: u.id,
      team: u.team,
      x: p.x,
      z: p.z,
      radius: a.radius,
      age: 0,
      armTime: a.armTime,
      duration: a.duration,
      revealRange: a.revealRange,
      onHit: a.onHit,
      abilityId: a.id,
    });
    ctx.events.push({ t: "trapSet", id, owner: u.id, x: p.x, z: p.z, radius: a.radius, abilityId: a.id });
    // The oldest goes when there are too many.
    const mine = ctx.state.traps.filter((t) => t.owner === u.id && t.abilityId === a.id);
    for (const old of mine.slice(0, Math.max(0, mine.length - a.maxActive))) {
      ctx.state.traps = ctx.state.traps.filter((t) => t !== old);
      ctx.events.push({ t: "trapEnd", id: old.id, x: old.x, z: old.z, sprung: false, abilityId: old.abilityId });
    }
  },

  companionCommand(ctx, u) {
    const pet = companionOf(ctx.state, u);
    if (pet && pet.respawn <= 0) commandCompanion(ctx, pet, u, u.aim);
  },
};

/** Velocity and duration for ground dashes (`dash`, `scurry` and `roll`) aimed at `u.aim` within `[minRange, maxRange]`. */
export function dashVector(u: ChampionUnit, minRange: number, maxRange: number, duration: number): { vx: number; vz: number; total: number } {
  const p = reach(u, u.aim, maxRange);
  let dx = p.x - u.x;
  let dz = p.z - u.z;
  let d = Math.hypot(dx, dz);
  if (d < 0.2) {
    dx = Math.sin(u.face);
    dz = Math.cos(u.face);
    d = 1;
  }
  const dist = Math.max(minRange, Math.min(maxRange, d));
  const speed = maxRange / duration;
  return { vx: (dx / d) * speed, vz: (dz / d) * speed, total: dist / speed };
}

/** A line ability's footprint on the floor: sampled every LINE_STEP meters, across LINE_SPREAD of its half-width. */
const LINE_STEP = 0.4;
const LINE_SPREAD = 0.7;

/** Stands a wall up at (x, z), its long side across the direction `facing` (radians). */
function raiseWall(ctx: Ctx, u: ChampionUnit, source: string, x: number, z: number, facing: number, halfWidth: number, halfDepth: number, hp: number, duration: number): Obstacle {
  const o: Obstacle = {
    id: ctx.state.nextId++,
    kind: "wall",
    shape: "box",
    x,
    z,
    radius: Math.hypot(halfWidth, halfDepth),
    halfWidth,
    halfDepth,
    // The box's long axis is (cos rot, sin rot); across the facing direction (sin f, cos f) that is rot = -f.
    rot: -facing,
    alive: true,
    fallen: false,
    hp,
    maxHp: hp,
    homeX: x,
    homeZ: z,
    vx: 0,
    vz: 0,
    pusher: -1,
    pusherTeam: -1,
    spin: 0,
    temp: duration,
    owner: u.id,
    source,
    heldBy: -1,
    explosive: false,
    resonator: false,
    glass: false,
    fuse: -1,
    inPortal: false,
  };
  ctx.state.obstacles.push(o);
  ctx.events.push({ t: "wallRaise", id: o.id, x, z });
  return o;
}
