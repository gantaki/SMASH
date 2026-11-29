// Projectiles, delayed ground effects and lingering hazard zones.

import { arena, rules, type CompanionInteraction, type FanSpec, type ProjectileSpec, type ZoneSpec } from "@smash/content";
import { applyOnHit, damageFloor, damageObstacle, damageRim, damageStructuresInArea, hittables, movable, pull, pushCrates, targetPos } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { rimPenetration, solidAt } from "./floor.ts";
import { obstaclePenetration } from "./geometry.ts";
import { portalProjectile, surfaceAt } from "./surfaces.ts";
import { champions, companionOf, creditOf, isAirborne, unitById, type ChampionUnit, type Projectile, type Unit } from "./state.ts";
import { hasStatus } from "./status.ts";
import type { ProjectileEndReason } from "./events.ts";

const DEG = Math.PI / 180;
/** Things dragged toward a point stop this close to it (numerical: they do not pile onto one spot). */
const DRAG_STOP = 0.3;

export interface ProjectileOptions {
  /** Distance from the shooter's centre at which the projectile appears. */
  offset: number;
  hook?: boolean;
  throughCompanion?: CompanionInteraction;
  abilityId?: string;
  /** Spawn point, if not the shooter's position. */
  from?: { x: number; z: number };
  /** The volley it shares its targets with (Projectile.volley). */
  volley?: number;
  /** The fan it was fired in (Projectile.salvo). */
  salvo?: number;
}

export function spawnProjectile(ctx: Ctx, owner: Unit, spec: ProjectileSpec, dirX: number, dirZ: number, opts: ProjectileOptions): Projectile {
  const { state } = ctx;
  let d = Math.hypot(dirX, dirZ);
  if (d < 0.01) {
    dirX = Math.sin(owner.face);
    dirZ = Math.cos(owner.face);
    d = 1;
  }
  dirX /= d;
  dirZ /= d;
  const from = opts.from ?? owner;
  const speed = spec.speed * state.tuning.projectileSpeed;
  const p: Projectile = {
    id: state.nextId++,
    owner: owner.id,
    credit: creditOf(state, owner)?.id ?? -1,
    team: owner.team,
    x: from.x + dirX * opts.offset,
    z: from.z + dirZ * opts.offset,
    vx: dirX * speed,
    vz: dirZ * speed,
    speed,
    range: spec.range,
    dist: 0,
    age: 0,
    radius: spec.radius,
    onHit: spec.onHit,
    visual: spec.visual,
    cratePush: spec.cratePush ?? 0,
    hook: !!opts.hook,
    throughCompanion: opts.throughCompanion ?? null,
    abilityId: opts.abilityId ?? null,
    bounces: spec.ricochet ?? 0,
    pierce: !!spec.pierce,
    hits: [],
    volley: opts.volley ?? -1,
    salvo: opts.salvo ?? -1,
    barbed: [],
    ox: from.x,
    oz: from.z,
    structureDamage: spec.structureDamage ?? spec.onHit.damage,
    inPortal: false,
  };
  state.projectiles.push(p);
  ctx.events.push({ t: "projectileSpawn", id: p.id, owner: owner.id, abilityId: p.abilityId, x: p.x, z: p.z });
  return p;
}

/**
 * A fan of projectiles around the direction (dirX, dirZ): FanSpec. One flies along it, the rest `spreadDeg` apart on
 * both sides. With `onePerTarget` they are one volley: a unit is hit by one of them at most.
 */
export function spawnFan(ctx: Ctx, owner: Unit, spec: ProjectileSpec, fan: FanSpec, dirX: number, dirZ: number, opts: ProjectileOptions): void {
  const base = Math.hypot(dirX, dirZ) < 0.01 ? owner.face : Math.atan2(dirX, dirZ);
  const volley = fan.onePerTarget ? ctx.state.nextId++ : -1;
  const salvo = ctx.state.nextId++;
  const first = -Math.floor(fan.count / 2);
  for (let k = 0; k < fan.count; k++) {
    const a = base + (first + k) * fan.spreadDeg * DEG;
    spawnProjectile(ctx, owner, spec, Math.sin(a), Math.cos(a), { ...opts, volley, salvo });
  }
}

function endProjectile(ctx: Ctx, index: number, reason: ProjectileEndReason): void {
  const p = ctx.state.projectiles[index]!;
  ctx.state.projectiles.splice(index, 1);
  ctx.events.push({ t: "projectileEnd", id: p.id, x: p.x, z: p.z, reason, heavy: !!p.visual.heavy, abilityId: p.abilityId, team: p.team });
}

export function updateProjectiles(ctx: Ctx): void {
  const { state, dt } = ctx;
  const cfg = rules.projectile;
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i]!;
    p.age += dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.dist += p.speed * dt;
    portalProjectile(ctx, p);
    if (p.dist > p.range) {
      endProjectile(ctx, i, "expired");
      continue;
    }
    // The arena wall stops it and takes the hit (a ricochet bounces off); through a gap it flies on over the abyss.
    const wall = rimPenetration(state, p.x, p.z, cfg.wallMargin);
    if (wall) {
      if (p.bounces > 0) bounce(ctx, p, wall.nx, wall.nz, wall.depth);
      else {
        damageRim(ctx, wall.segment, p.structureDamage, p.x, p.z);
        endProjectile(ctx, i, "blocked");
        continue;
      }
    }
    // A gravity well of the other team swallows it.
    if (state.wells.some((w) => w.team !== p.team && Math.hypot(p.x - w.x, p.z - w.z) < w.radius + p.radius)) {
      endProjectile(ctx, i, "swallowed");
      continue;
    }
    // A champion bristling with quills turns it back at whoever fired it.
    const mirror = reflector(ctx, p);
    if (mirror) {
      reflect(ctx, p, mirror);
      continue;
    }
    const owner = unitById(state, p.owner);
    const credit = unitById(state, p.credit);

    // The caster's own companion: split or hook-to-companion.
    if (p.throughCompanion && owner?.kind === "champion" && p.dist > cfg.companionArmDistance) {
      const pet = companionOf(state, owner);
      if (pet && !pet.dead && Math.hypot(p.x - pet.x, p.z - pet.z) < p.radius + pet.radius + cfg.companionTouchPad) {
        const inter = p.throughCompanion;
        ctx.events.push({ t: "companionInteract", kind: inter.kind, unit: pet.id, x: pet.x, z: pet.z });
        if (inter.kind === "split") {
          const base = Math.atan2(p.vx, p.vz);
          const abilityId = p.abilityId ?? undefined;
          endProjectile(ctx, i, "split");
          for (let k = 0; k < inter.count; k++) {
            const a = base + (k - (inter.count - 1) / 2) * inter.spreadDeg * DEG;
            spawnProjectile(ctx, owner, inter.projectile, Math.sin(a), Math.cos(a), { offset: cfg.companionMuzzleOffset, from: pet, abilityId });
          }
        } else {
          pull(ctx, owner, pet.x, pet.z, inter.stopDistance, cfg.pullCasterDuration);
          endProjectile(ctx, i, "hook");
        }
        continue;
      }
    }

    let blocked = false;
    for (const o of state.obstacles) {
      const pen = obstaclePenetration(o, p.x, p.z, p.radius);
      if (!pen) continue;
      if (p.bounces > 0 && o.kind !== "crate") {
        // Bounced: it still hits a unit it touches right there (one pressed against the wall).
        bounce(ctx, p, pen.nx, pen.nz, pen.depth);
        break;
      }
      damageObstacle(ctx, o, p.structureDamage);
      if (o.kind === "crate" && o.alive) {
        if (p.hook && owner) {
          // Yank the crate so that friction stops it just in front of the caster.
          const dx = owner.x - o.x;
          const dz = owner.z - o.z;
          const d = Math.hypot(dx, dz) || 1;
          // The friction it will slide on (ice, mud: mechanics lab) decides how hard to yank.
          const friction = rules.obstacles.crateFriction * surfaceAt(state, o.x, o.z).crateFriction;
          const v = Math.sqrt(2 * friction * Math.max(0, d - owner.radius - o.radius - cfg.hookCrateStop));
          o.vx = (dx / d) * v;
          o.vz = (dz / d) * v;
        } else {
          o.vx += (p.vx / p.speed) * p.cratePush;
          o.vz += (p.vz / p.speed) * p.cratePush;
        }
        o.pusher = p.credit;
        o.pusherTeam = p.team;
      }
      blocked = true;
      break;
    }
    if (blocked) {
      endProjectile(ctx, i, "blocked");
      continue;
    }

    let hit = false;
    for (const t of hittables(ctx, p.team)) {
      const key = t === "orb" ? -1 : t.id;
      // Already hit: by this shot (it pierces), or by another one of its volley.
      if ((p.pierce || p.volley >= 0) && p.hits.includes(key)) continue;
      const pos = targetPos(ctx, t);
      if (Math.hypot(p.x - pos.x, p.z - pos.z) >= p.radius + pos.radius) continue;
      // Pulls drag the target to the caster, knockbacks push along the flight direction. Whichever shot of a volley
      // that shares its targets gets there first, the target is thrown straight away from where the volley was fired.
      const origin = p.onHit.pull && owner ? owner : p.volley >= 0 ? { x: p.ox, z: p.oz } : { x: p.x - p.vx, z: p.z - p.vz };
      // One quill a target from a whole spray: the first shot of the fan to land leaves it, for all of them.
      const noBarbs = p.barbed.includes(key);
      if (applyOnHit(ctx, t, p.onHit, credit ?? owner ?? null, origin.x, origin.z, { noBarbs }) && p.onHit.barbs && p.salvo >= 0 && !noBarbs) {
        for (const q of state.projectiles) if (q.salvo === p.salvo) q.barbed.push(key);
      }
      // The rest of its volley flies through whoever this one hit.
      if (p.volley >= 0) for (const q of state.projectiles) if (q.volley === p.volley && q !== p) q.hits.push(key);
      // Through and on (the orb still stops it, as it stops every shot): the hit is shown, the shot keeps flying.
      if (p.pierce && t !== "orb") {
        p.hits.push(key);
        ctx.events.push({ t: "projectilePierce", id: p.id, x: p.x, z: p.z, abilityId: p.abilityId, team: p.team });
        continue;
      }
      hit = true;
      break;
    }
    if (hit) endProjectile(ctx, i, "hit");
  }
}

/** Bounces a projectile off a surface with push-out normal (nx, nz): mirrored about it and moved back out. */
function bounce(ctx: Ctx, p: Projectile, nx: number, nz: number, depth: number): void {
  const dot = p.vx * nx + p.vz * nz;
  // Only when it is going into the surface (it could still be inside after a bounce off a corner).
  if (dot < 0) {
    p.vx -= 2 * dot * nx;
    p.vz -= 2 * dot * nz;
  }
  p.x += nx * depth;
  p.z += nz * depth;
  p.bounces--;
  ctx.events.push({ t: "projectileBounce", id: p.id, x: p.x, z: p.z, abilityId: p.abilityId });
}

/** The enemy champion turning this projectile back right now, if it touches one. */
function reflector(ctx: Ctx, p: Projectile): ChampionUnit | null {
  for (const u of champions(ctx.state)) {
    if (u.team === p.team || u.dead || !hasStatus(u, "reflect")) continue;
    if (Math.hypot(p.x - u.x, p.z - u.z) < p.radius + u.radius) return u;
  }
  return null;
}

/**
 * Turns a projectile back at whoever fired it (straight back when they are gone) and makes it `by`'s: its team,
 * its credit, a fresh range. A reflected hook pulls toward `by`, a reflected split no longer splits.
 */
function reflect(ctx: Ctx, p: Projectile, by: ChampionUnit): void {
  const shooter = unitById(ctx.state, p.owner);
  let dx = shooter && !shooter.dead ? shooter.x - p.x : -p.vx;
  let dz = shooter && !shooter.dead ? shooter.z - p.z : -p.vz;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) {
    dx = -p.vx;
    dz = -p.vz;
  }
  const l = Math.hypot(dx, dz) || 1;
  p.vx = (dx / l) * p.speed;
  p.vz = (dz / l) * p.speed;
  p.owner = by.id;
  p.credit = by.id;
  p.team = by.team;
  p.dist = 0;
  p.hits = [];
  p.throughCompanion = null;
  // Out of the reflector's body, so it does not touch it again on the next tick.
  p.x = by.x + (p.vx / p.speed) * (by.radius + p.radius + REFLECT_GAP);
  p.z = by.z + (p.vz / p.speed) * (by.radius + p.radius + REFLECT_GAP);
  ctx.events.push({ t: "reflect", unit: by.id, projectile: p.id, x: p.x, z: p.z });
}

/** Room left between a reflector and the shot it turned back (numerical). */
const REFLECT_GAP = 0.05;

/** Traps age, arm, spring on the first enemy that walks onto them, and go with the floor under them. */
export function updateTraps(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.traps.length - 1; i >= 0; i--) {
    const t = state.traps[i]!;
    t.age += dt;
    // Gone with the floor under it, or worn out.
    if (!solidAt(state, t.x, t.z) || t.age > t.armTime + t.duration) {
      state.traps.splice(i, 1);
      ctx.events.push({ t: "trapEnd", id: t.id, x: t.x, z: t.z, sprung: false, abilityId: t.abilityId });
      continue;
    }
    if (t.age < t.armTime || state.phase !== "fight") continue;
    const victim = state.units.find(
      (u) => u.team !== t.team && !u.dead && !isAirborne(state, u) && Math.hypot(u.x - t.x, u.z - t.z) < t.radius + u.radius * rules.areaBodyFactor,
    );
    if (!victim) continue;
    state.traps.splice(i, 1);
    ctx.events.push({ t: "trapEnd", id: t.id, x: t.x, z: t.z, sprung: true, abilityId: t.abilityId });
    applyOnHit(ctx, victim, t.onHit, unitById(state, t.owner) ?? null, t.x, t.z, { ground: true });
  }
}

export function updateGrounds(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.grounds.length - 1; i >= 0; i--) {
    const g = state.grounds[i]!;
    g.t += dt;
    if (g.t < g.delay) {
      // A whirl: enemies inside are dragged toward the middle until it goes off.
      if (g.drag > 0) {
        for (const t of state.units) {
          if (t.team === g.team || t.dead || !movable(t) || isAirborne(state, t)) continue;
          const dx = g.x - t.x;
          const dz = g.z - t.z;
          const d = Math.hypot(dx, dz);
          if (d >= g.radius + t.radius * rules.areaBodyFactor || d < DRAG_STOP) continue;
          const move = Math.min(d - DRAG_STOP, g.drag * dt);
          t.x += (dx / d) * move;
          t.z += (dz / d) * move;
          t.draggedBy = g.owner;
        }
      }
      continue;
    }
    const owner = unitById(state, g.owner) ?? null;
    for (const t of hittables(ctx, g.team)) {
      const pos = targetPos(ctx, t);
      if (Math.hypot(pos.x - g.x, pos.z - g.z) < g.radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, g.onHit, owner, g.x, g.z, { ground: true });
    }
    damageStructuresInArea(ctx, g.x, g.z, g.radius, g.onHit.damage);
    damageFloor(ctx, g.x, g.z, g.floorRadius, g.floorDamage);
    if (g.cratePush && owner) pushCrates(ctx, g.x, g.z, g.radius, g.cratePush, owner);
    ctx.events.push({ t: "groundBurst", id: g.id, x: g.x, z: g.z, radius: g.radius, abilityId: g.abilityId, falling: g.falling });
    if (g.leaveZone && solidAt(state, g.x, g.z)) spawnZone(ctx, g.owner, g.team, g.x, g.z, g.leaveZone, g.abilityId);
    state.grounds.splice(i, 1);
  }
}

export function spawnZone(ctx: Ctx, ownerId: number, team: 0 | 1, x: number, z: number, spec: ZoneSpec, abilityId: string): void {
  const id = ctx.state.nextId++;
  ctx.state.zones.push({
    id,
    owner: ownerId,
    team,
    x,
    z,
    radius: spec.radius,
    time: spec.duration,
    duration: spec.duration,
    tickInterval: spec.tickInterval,
    onTick: spec.onTick,
    color: spec.color,
    abilityId,
  });
  ctx.events.push({ t: "zoneSpawn", id, x, z, radius: spec.radius, abilityId });
}

export function updateZones(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.zones.length - 1; i >= 0; i--) {
    const z = state.zones[i]!;
    z.time -= dt;
    if (z.time <= 0 || !solidAt(state, z.x, z.z)) state.zones.splice(i, 1);
  }
  for (const u of state.units) {
    if (u.dead || isAirborne(state, u)) continue;
    u.hazardTick = Math.max(0, u.hazardTick - dt);
    if (u.hazardTick > 0) continue;
    let best: (typeof state.zones)[number] | null = null;
    for (const z of state.zones) {
      if (z.team === u.team) continue;
      if (Math.hypot(u.x - z.x, u.z - z.z) >= z.radius + u.radius * rules.areaBodyFactor) continue;
      if (!best || z.onTick.damage > best.onTick.damage) best = z;
    }
    if (best) {
      applyOnHit(ctx, u, best.onTick, unitById(state, best.owner) ?? null, best.x, best.z, { dot: true });
      u.hazardTick = best.tickInterval;
    }
  }
}
