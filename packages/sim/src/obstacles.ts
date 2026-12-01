// Raised walls and Colosseums running out of time, crates sliding around, and the balls of the Carom table rolling.

import { arena, getChampion, rules, type FeederDef, type OnHit, type PocketDef } from "@smash/content";
import { feedersOf, hitstop, pocketAt, ramHitstop } from "./carom.ts";
import { addEnergy, applyOnHit, explodeBarrel, removeObstacle } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { wallPenetration } from "./floor.ts";
import { obstaclePenetration, resolveSolid } from "./geometry.ts";
import { championById, companionOf, isAirborne, isFurrow, offGround, slides, unitById, type MatchState, type Obstacle } from "./state.ts";
import { firewallDistance } from "./projectiles.ts";
import { surfaceAt } from "./surfaces.ts";

/** Below this speed a crate is considered at rest (numerical cut-off). */
const CRATE_REST_SPEED = 0.05;
const DEG = Math.PI / 180;
/** A crate's mass, when a ball knocks into one (a ball's own is in rules.carom.balls). */
const CRATE_MASS = 1;
/** A potted ball whose spot is taken tries again this many seconds later. */
const BALL_RETRY = 0.25;

/** How hard the floor holds back what slides on it here, m/s²: a ball rolls, a crate drags. */
export function slideFriction(state: MatchState, o: Obstacle): number {
  const base = o.ball ? rules.carom.balls[o.ball].friction : rules.obstacles.crateFriction;
  return base * surfaceAt(state, o.x, o.z).crateFriction;
}

const massOf = (o: Obstacle): number => (o.ball ? rules.carom.balls[o.ball].mass : CRATE_MASS);

/**
 * Two things that slide knock into each other: they part along `n` (from `b` toward `a`), sharing the knock by their
 * masses, with `restitution` of the speed they closed at.
 */
function knockApart(a: Obstacle, b: Obstacle, nx: number, nz: number, restitution: number): void {
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (closing >= 0) return;
  const ma = massOf(a);
  const mb = massOf(b);
  const j = (-(1 + restitution) * closing) / (1 / ma + 1 / mb);
  a.vx += (j / ma) * nx;
  a.vz += (j / ma) * nz;
  b.vx -= (j / mb) * nx;
  b.vz -= (j / mb) * nz;
}

/** A ram scaled by how fast the ball goes: the spec's own at its reference speed, up to `maxScale` times that. */
function ramAt(spec: (typeof rules.carom.balls)[keyof typeof rules.carom.balls], speed: number): OnHit {
  const k = Math.min(spec.maxScale, speed / spec.refSpeed);
  const kb = spec.hit.knockback;
  return { ...spec.hit, damage: spec.hit.damage * k, ...(kb ? { knockback: { ...kb, distance: kb.distance * k } } : {}) };
}

/** A ball drops into a pocket: off the table until it comes back, and energy to whoever sent it there. */
function pot(ctx: Ctx, o: Obstacle, p: PocketDef): void {
  o.alive = false;
  o.vx = o.vz = 0;
  o.back = rules.carom.ballRespawn;
  const by = championById(ctx.state, o.pusher);
  if (by && !by.dead) {
    addEnergy(by, rules.carom.ballEnergy);
    ctx.events.push({ t: "energy", unit: by.id, amount: rules.carom.ballEnergy });
  }
  ctx.events.push({ t: "potted", id: o.id, by: by?.id ?? -1, x: p.x, z: p.z });
}

/** Seconds a feeder whose chute is blocked waits before it tries again; how far inside the cushion a fed ball starts. */
const FEED_RETRY = 0.25;
const FEED_INSET = 0.05;

/**
 * A potted ball comes back through a feeder (rules.carom.feed): one is picked and warns (its chute glows, the way it
 * shoots is drawn) for `warn` seconds, then shoots the ball in at `speed`. Nobody's ball: it rams whoever is in its way.
 */
function feed(ctx: Ctx, o: Obstacle, feeders: readonly FeederDef[]): void {
  const { state } = ctx;
  const cfg = rules.carom.feed;
  if (o.feeder < 0) {
    o.feeder = Math.min(feeders.length - 1, Math.floor(ctx.rng.next() * feeders.length));
    o.back = cfg.warn;
    const f = feeders[o.feeder]!;
    ctx.events.push({ t: "ballFeedWarn", id: o.id, x: f.x, z: f.z, dirX: Math.sin(f.dirDeg * DEG), dirZ: Math.cos(f.dirDeg * DEG) });
    return;
  }
  const f = feeders[o.feeder]!;
  const dx = Math.sin(f.dirDeg * DEG);
  const dz = Math.cos(f.dirDeg * DEG);
  const x = f.x + dx * (o.radius + FEED_INSET);
  const z = f.z + dz * (o.radius + FEED_INSET);
  // Another ball in the mouth of the chute: a moment later.
  if (state.obstacles.some((q) => q !== o && q.alive && obstaclePenetration(q, x, z, o.radius))) {
    o.back = FEED_RETRY;
    return;
  }
  o.feeder = -1;
  o.back = -1;
  o.alive = true;
  o.x = x;
  o.z = z;
  o.vx = dx * cfg.speed;
  o.vz = dz * cfg.speed;
  o.pusher = o.pusherTeam = -1;
  ctx.events.push({ t: "ballFeed", id: o.id, x, z, vx: o.vx, vz: o.vz });
}

/** One tick of a ball of the Carom table: back on its spot after a pot, or rolling, bouncing, knocking and ramming. */
function updateBall(ctx: Ctx, o: Obstacle): void {
  const { state, dt } = ctx;
  const cfg = rules.carom;
  const spec = cfg.balls[o.ball!];
  if (!o.alive) {
    if (o.back < 0) return;
    o.back -= dt;
    if (o.back > 0) return;
    // On a layout with feeders it comes back fast out of a chute in the cushion, after a warning.
    const feeders = feedersOf(state);
    if (feeders.length) return feed(ctx, o, feeders);
    const taken =
      state.obstacles.some((q) => q !== o && q.alive && obstaclePenetration(q, o.homeX, o.homeZ, o.radius)) ||
      state.units.some((u) => !u.dead && Math.hypot(u.x - o.homeX, u.z - o.homeZ) < u.radius + o.radius);
    if (taken) {
      o.back = BALL_RETRY;
      return;
    }
    o.back = -1;
    o.alive = true;
    o.x = o.homeX;
    o.z = o.homeZ;
    o.vx = o.vz = 0;
    o.pusher = o.pusherTeam = -1;
    ctx.events.push({ t: "ballBack", id: o.id, x: o.x, z: o.z });
    return;
  }
  let speed = Math.hypot(o.vx, o.vz);
  if (speed > cfg.maxSpeed) {
    o.vx *= cfg.maxSpeed / speed;
    o.vz *= cfg.maxSpeed / speed;
    speed = cfg.maxSpeed;
  }
  if (speed <= CRATE_REST_SPEED) {
    o.vx = o.vz = 0;
    return;
  }
  const next = Math.max(0, speed - slideFriction(state, o) * dt);
  o.vx *= next / speed;
  o.vz *= next / speed;
  o.x += o.vx * dt;
  o.z += o.vz * dt;
  // How far it has rolled, as an angle: the renderer turns the ball by it.
  o.spin += (next * dt) / o.radius;
  const pocket = pocketAt(state, o.x, o.z);
  if (pocket) return pot(ctx, o, pocket);
  for (const q of state.obstacles) {
    if (q === o) continue;
    const pen = obstaclePenetration(q, o.x, o.z, o.radius);
    if (!pen) continue;
    o.x += pen.nx * pen.depth;
    o.z += pen.nz * pen.depth;
    if (slides(q)) {
      const before = Math.hypot(o.vx, o.vz);
      knockApart(o, q, pen.nx, pen.nz, cfg.restitution);
      // A wild ball only ever gets faster: it gives the ball it knocks its share, and comes off it faster still, the way
      // the knock sent it, as off a cushion.
      if (spec.wild) {
        const after = Math.hypot(o.vx, o.vz);
        const want = Math.max(before, after) * spec.bounce;
        if (after > 1e-6) {
          o.vx *= want / after;
          o.vz *= want / after;
        } else {
          o.vx = pen.nx * want;
          o.vz = pen.nz * want;
        }
      }
      // The credit goes on down the line: a ball knocked on by a ball is still the shooter's.
      q.pusher = o.pusher;
      q.pusherTeam = o.pusherTeam;
    } else {
      const vn = o.vx * pen.nx + o.vz * pen.nz;
      if (vn < 0) {
        o.vx -= (1 + spec.bounce) * vn * pen.nx;
        o.vz -= (1 + spec.bounce) * vn * pen.nz;
      }
      // A bumper, or a springy wall, kicks it back out faster than it came.
      if (q.kind === "bumper" || q.springy) {
        o.vx += pen.nx * cfg.bumperBoost;
        o.vz += pen.nz * cfg.bumperBoost;
        ctx.events.push({ t: "bumper", id: q.id, unit: -1, x: o.x - pen.nx * o.radius, z: o.z - pen.nz * o.radius });
      }
    }
    ctx.events.push(slides(q) ? { t: "ballClack", x: o.x - pen.nx * o.radius, z: o.z - pen.nz * o.radius, speed: next } : { t: "ballCushion", x: o.x, z: o.z, speed: next });
  }
  const wall = wallPenetration(state, o.x, o.z, o.radius);
  if (wall) {
    o.x += wall.nx * wall.depth;
    o.z += wall.nz * wall.depth;
    const vn = o.vx * wall.nx + o.vz * wall.nz;
    if (vn < 0) {
      o.vx -= (1 + spec.bounce) * vn * wall.nx;
      o.vz -= (1 + spec.bounce) * vn * wall.nz;
      ctx.events.push({ t: "ballCushion", x: o.x - wall.nx * o.radius, z: o.z - wall.nz * o.radius, speed: -vn });
    }
  }
  if (next <= spec.hitSpeed || state.phase !== "fight") return;
  for (const t of state.units) {
    // A wild ball takes no side: it rams whoever is in its way, credited to whoever moved it last.
    if (t.dead || (!spec.wild && o.pusherTeam !== -1 && t.team === o.pusherTeam) || offGround(t)) continue;
    const d = Math.hypot(t.x - o.x, t.z - o.z);
    if (d >= o.radius + t.radius) continue;
    const pusher = o.pusher >= 0 ? (unitById(state, o.pusher) ?? null) : null;
    // Thrown along the ball's direction of travel, as hard as it was going.
    applyOnHit(ctx, t, ramAt(spec, next), pusher, t.x - o.vx / next, t.z - o.vz / next, { dot: true, blow: true });
    ctx.events.push({ t: "crateHit", id: o.id, target: t.id, x: t.x, z: t.z });
    if (t.kind === "champion") hitstop(ctx, ramHitstop(next));
    const nx = d > 1e-6 ? (o.x - t.x) / d : -o.vx / next;
    const nz = d > 1e-6 ? (o.z - t.z) / d : -o.vz / next;
    const vn = o.vx * nx + o.vz * nz;
    if (spec.wild && vn < 0) {
      // A wild ball comes off the body it rams, as off a cushion: faster.
      o.vx -= (1 + spec.bounce) * vn * nx;
      o.vz -= (1 + spec.bounce) * vn * nz;
    } else {
      o.vx *= spec.keepAfterHit;
      o.vz *= spec.keepAfterHit;
    }
    break;
  }
}

/** The orb sliding after a shove or a pull: it slows down, bounces off whatever stands, and rams the first enemy of whoever moved it. */
export function updateOrbMotion(ctx: Ctx): void {
  const { state, dt } = ctx;
  const orb = state.orb;
  if (!orb.alive) return;
  const cfg = rules.orbPush;
  const speed = Math.hypot(orb.vx, orb.vz);
  if (speed <= CRATE_REST_SPEED) {
    orb.vx = orb.vz = 0;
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
    if (t.dead || (orb.pusherTeam !== -1 && t.team === orb.pusherTeam) || offGround(t)) continue;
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
 * everything else solid too, not slammed; a crate, a ball or the orb lying in it is set beside it as well.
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
    if (q === o || !q.alive || !slides(q)) continue;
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
  updateOrbMotion(ctx);
  for (const a of state.arenas) a.time -= dt;
  state.arenas = state.arenas.filter((a) => a.time > 0);
  for (const w of state.wells) w.time -= dt;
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
    // What an ability put on the table (a raised wall) stands for its time, then goes.
    if (o.temp >= 0) {
      o.temp -= dt;
      if (o.temp <= 0) {
        ctx.events.push({ t: "wallExpire", id: o.id, x: o.x, z: o.z });
        removeObstacle(ctx, o);
        continue;
      }
      if (o.kind === "wall" || isFurrow(o)) continue;
    }
    if (o.kind === "ball") {
      updateBall(ctx, o);
      continue;
    }
    if (o.kind !== "crate") continue;
    // A lit barrel burns down and goes off.
    if (o.fuse >= 0 && o.alive) {
      o.fuse -= dt;
      if (o.fuse <= 0) {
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
    const next = Math.max(0, speed - slideFriction(state, o) * dt);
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
      if (slides(q)) {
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
