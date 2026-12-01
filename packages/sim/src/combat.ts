// Damage, status effects, forced movement and slams. Every hit in the game goes through hurt().

import { arena, getChampion, rules, type OnHit, type PocketDef } from "@smash/content";
import { bumperScale, cueSpeed, hitstop, pocketAt, shoveGrowth } from "./carom.ts";
import type { Ctx } from "./context.ts";
import { caromOn, spikedWall, wallPenetration } from "./floor.ts";
import { obstacleDistance, obstaclePenetration } from "./geometry.ts";
import { surfaceAt } from "./surfaces.ts";
import { abilityOf, championById, creditOf, isAirborne, slides, unitById, type ChampionUnit, type CompanionUnit, type Forced, type Obstacle, type Unit } from "./state.ts";
import {
  addBarbs,
  addMark,
  applyStatus,
  barbStacks,
  applyStatuses,
  breakOnDamage,
  clearStatuses,
  damageDealt,
  damageTaken,
  endRoll,
  hasStatus,
  inBristleArc,
  isInvulnerable,
  isUnstoppable,
  markStacks,
  removeStatus,
  stanceAbility,
  statusOf,
} from "./status.ts";

export type Target = Unit | "orb";

const DEG = Math.PI / 180;
/** Directional influence: a hold shorter than this, or this little across the flight (sine), does not bend it. */
const DI_DEADZONE = 0.2;
/** A forced movement with less than this left is over (numerical: 0.2 s is not a whole number of ticks in floating point). */
const FORCED_EPS = 1e-9;
const clearGroundDash = (ctx: Ctx, t: Unit): void => {
  if (t.kind === "champion") {
    t.dash = null;
    t.scurry = null;
    endRoll(ctx, t);
  }
};

export interface HurtOptions {
  /** Damage over time, zone, slams, counter punish: cannot be countered and does not shake the screen. */
  dot?: boolean;
  /** A blow, though `dot` (a slam, a flying crate, a counter punish): it still ends a veil, as a direct hit does. */
  blow?: boolean;
  /**
   * Where the hit physically comes from, if it has a direction. Reported in the damage event for presentation, and
   * it decides which side of a bristling champion the hit lands on.
   */
  from?: { x: number; z: number };
  /** A ground strike (a blast, a leap landing): it comes from below, so no stance turns it. */
  ground?: boolean;
  /** Leaves no quills (OnHit.barbs): another shot of the same spray already left its one in this target. */
  noBarbs?: boolean;
  /** The amount is final: no weakening of the source, no range multiplier (the training range's own blows). */
  exact?: boolean;
}

const fighting = (ctx: Ctx): boolean => ctx.state.phase === "fight";

/** Units that crowd control can affect right now. */
export const controllable = (u: Unit): boolean => !u.dead && !isUnstoppable(u);

/** Units that can be shoved, dragged or carried right now: controllable, and not floating. */
export const movable = (u: Unit): boolean => controllable(u) && !hasStatus(u, "hover");

export function cancelCast(ctx: Ctx, u: Unit, reason: "cancelled" | "interrupted" = "interrupted"): void {
  if (u.kind !== "champion" || !u.cast) return;
  const a = abilityOf(u, u.cast.slot);
  ctx.events.push({ t: "castCancel", unit: u.id, slot: u.cast.slot, abilityId: a?.id ?? "", reason });
  u.cast = null;
}

export function addEnergy(u: ChampionUnit, amount: number): void {
  u.energy = Math.min(rules.energy.max, u.energy + amount);
}

/**
 * Restores health, up to the champion's heal cap (rules.healCap): damage takes the cap down with it, so a heal gives
 * back only part of what was lost. Returns how much was actually healed.
 */
export function heal(ctx: Ctx, u: Unit, amount: number, source: Unit | null): number {
  if (u.dead || amount <= 0 || !fighting(ctx)) return 0;
  const healed = Math.min(amount, (u.kind === "champion" ? u.healCap : u.maxHp) - u.hp);
  if (healed <= 0) return 0;
  u.hp += healed;
  ctx.events.push({ t: "heal", unit: u.id, source: creditOf(ctx.state, source ?? undefined)?.id ?? -1, amount: healed, x: u.x, z: u.z });
  return healed;
}

/**
 * Health from the arena itself (the orb, a health shard): the heal cap does not hold it back, and rises by as much.
 * Returns how much health it gave. The caller reports it (its own event).
 */
export function restore(u: ChampionUnit, amount: number): number {
  if (u.dead || amount <= 0) return 0;
  u.healCap = Math.min(u.maxHp, u.healCap + amount);
  const restored = Math.min(amount, u.maxHp - u.hp);
  u.hp += restored;
  return restored;
}

/**
 * Deals damage. Returns false if nothing happened (dead target, round not running, or the hit was countered),
 * in which case on-hit effects must not be applied.
 */
export function hurt(ctx: Ctx, target: Target, damage: number, source: Unit | null, opts: HurtOptions = {}): boolean {
  const { state, events } = ctx;
  if (!fighting(ctx)) return false;
  const credit = creditOf(state, source ?? undefined);
  const creditId = credit?.id ?? -1;
  const dot = !!opts.dot;
  const origin = opts.from ? { fromX: opts.from.x, fromZ: opts.from.z } : {};
  // A weakened unit's own blows land lighter, on whatever they land. What it has already set going (a burn, a zone,
  // a slam) is not a blow of its own any more.
  if (source && !dot && !opts.exact) damage *= damageDealt(source);
  // On the Carom table only impacts hurt (a slam, a ram, a blast): a direct hit still lands and carries what it
  // carries (a shove, a status), with only this share of its damage.
  if (target !== "orb" && caromOn(state) && !(dot && opts.blow)) damage *= rules.carom.directDamage;

  // A touch that deals nothing (a lullaby's circle, a vigil's slowing tick) is not a blow: it wakes nobody, breaks no
  // veil, is not turned by a parry and gives nobody away. What it carries (its statuses) still lands, unless the
  // target takes nothing at all.
  if (damage <= 0) {
    if (target === "orb") return state.orb.alive;
    return !target.dead && !isInvulnerable(target);
  }
  // The training range's damage multiplier, after that test: at 0% a blow is still a blow (it breaks a veil, wakes a
  // sleeper, can be parried), it only takes no health.
  if (!opts.exact) damage *= state.tuning.damage;

  if (target === "orb") {
    const orb = state.orb;
    if (!orb.alive) return false;
    orb.hp -= damage;
    orb.lastHitter = creditId;
    events.push({ t: "damage", target: -1, targetKind: "orb", source: creditId, amount: damage, absorbed: 0, reduced: 0, x: orb.x, z: orb.z, dot, ...origin });
    if (orb.hp <= 0) breakOrb(ctx);
    return true;
  }

  if (target.dead) return false;

  // Fog of war: a hit gives away both ends of it for a moment. A countered or braced hit still shows the attacker.
  const until = state.roundTime + rules.vision.revealTime;
  if (!dot) for (const who of [source, credit]) if (who) who.revealUntil = until;

  // Invulnerable (or braced): nothing gets through.
  if (target.kind === "companion" && isInvulnerable(target)) return false;

  // Damage reduction (a guard, a bristling back): what is left of the hit is what everything below works with.
  const full = damage;
  damage *= damageTaken(target, opts);
  const reduced = full - damage;

  if (target.kind === "companion") {
    target.revealUntil = until;
    target.hp -= damage;
    breakOnDamage(ctx, target);
    events.push({ t: "damage", target: target.id, targetKind: "companion", source: creditId, amount: damage, absorbed: 0, reduced, x: target.x, z: target.z, dot, ...origin });
    if (credit && credit.team !== target.team) addEnergy(credit, damage * rules.energy.perCompanionDamage);
    if (target.hp <= 0) companionDie(ctx, target, credit);
    return true;
  }

  // Invulnerable (or braced): nothing gets through.
  if (isInvulnerable(target)) return false;

  // A ground strike comes from below: no stance turns it, a parry included.
  if (hasStatus(target, "counter") && !dot && !opts.ground && source && source !== target) {
    counterHit(ctx, target, source);
    return false;
  }

  // A hit in a bristling back is answered with a volley (units.ts fires it, on the stance's own clock).
  if (source && source.team !== target.team && inBristleArc(target, opts)) target.retaliate.pending = true;

  let absorbed = 0;
  const shield = statusOf(target, "shield");
  if (shield && shield.amount > 0) {
    absorbed = Math.min(shield.amount, damage);
    shield.amount -= absorbed;
    damage -= absorbed;
    if (shield.amount <= 0) removeStatus(ctx, target, "shield", "broken");
  }
  // A direct hit or a blow shows where a veiled champion is; burns and zones do not. The ambush it was saving goes with it.
  if ((!dot || opts.blow) && hasStatus(target, "veil")) breakVeil(ctx, target, true);
  target.hp -= damage;
  // The heal cap follows the health down: what is lost beyond the margin is lost for the round.
  target.healCap = Math.min(target.healCap, Math.max(0, target.hp) + rules.healCap.margin);
  breakOnDamage(ctx, target);
  target.revealUntil = until;
  target.lastHurtAt = state.roundTime;
  events.push({ t: "damage", target: target.id, targetKind: "champion", source: creditId, amount: damage, absorbed, reduced, x: target.x, z: target.z, dot, ...origin });
  if (credit && credit !== target) addEnergy(credit, damage * rules.energy.perDamage);
  if (target.hp <= 0) {
    target.hp = 0;
    // On the Carom table damage does not kill: it only makes the next shove carry further (carom.ts). A pocket does.
    if (!caromOn(state)) die(ctx, target);
  }
  return true;
}

/**
 * A veiled champion is seen again (VeilAbility). `loseAmbush`: the empowered strike the veil was saving goes too
 * (it is kept only when the champion opens with that very strike).
 */
export function breakVeil(ctx: Ctx, u: ChampionUnit, loseAmbush: boolean): void {
  if (!hasStatus(u, "veil")) return;
  removeStatus(ctx, u, "veil", "broken");
  if (loseAmbush) removeStatus(ctx, u, "empowered", "broken");
  ctx.events.push({ t: "unveil", unit: u.id });
}

function counterHit(ctx: Ctx, t: ChampionUnit, source: Unit): void {
  const a = stanceAbility(t, "counter");
  removeStatus(ctx, t, "counter", "consumed");
  ctx.events.push({ t: "counter", unit: t.id, attacker: source.id });
  if (!a) return;
  applyStatus(ctx, t, { id: "empowered", duration: a.empowerDuration });
  if (!source.dead && Math.hypot(source.x - t.x, source.z - t.z) < a.punishRange) {
    applyOnHit(ctx, source, a.punish, t, t.x, t.z, { dot: true, blow: true });
  }
}

function companionDie(ctx: Ctx, c: CompanionUnit, credit: ChampionUnit | undefined): void {
  c.hp = 0;
  c.dead = true;
  clearStatuses(c);
  c.respawn = rules.companion.respawn;
  c.forced = null;
  c.target = -1;
  ctx.events.push({ t: "companionDeath", unit: c.id, killer: credit?.id ?? -1 });
  if (credit && credit.team !== c.team) {
    addEnergy(credit, rules.companion.killEnergy);
    ctx.events.push({ t: "energy", unit: credit.id, amount: rules.companion.killEnergy });
  }
}

function die(ctx: Ctx, u: ChampionUnit): void {
  u.dead = true;
  u.deadTime = 0;
  cancelCast(ctx, u);
  u.channel = null;
  u.forced = null;
  u.leap = null;
  u.dash = null;
  u.scurry = null;
  u.roll = null;
  u.retaliate = { pending: false, timer: 0 };
  u.brace = null;
  clearStatuses(u);
  u.buffer = [];
  ctx.events.push({ t: "death", unit: u.id });
}

/** Starting speed that slides the orb `distance` before its friction stops it. */
const orbLaunchSpeed = (distance: number): number => Math.sqrt(2 * rules.orbPush.friction * Math.max(0, distance));

function creditOrb(ctx: Ctx, source: Unit | null): void {
  const orb = ctx.state.orb;
  const credit = creditOf(ctx.state, source ?? undefined);
  orb.pusher = credit?.id ?? -1;
  orb.pusherTeam = source ? source.team : -1;
}

/** Sends the orb sliding along (nx, nz) for about `distance` (it bounces off whatever is in the way). */
export function shoveOrb(ctx: Ctx, nx: number, nz: number, distance: number, source: Unit | null): void {
  const orb = ctx.state.orb;
  if (!orb.alive) return;
  // Like a body, the orb goes further on ice (the floor where the shove starts).
  const v = orbLaunchSpeed(distance * surfaceAt(ctx.state, orb.x, orb.z).knockback);
  orb.vx = nx * v;
  orb.vz = nz * v;
  creditOrb(ctx, source);
  ctx.events.push({ t: "orbShove", x: orb.x, z: orb.z, vx: orb.vx, vz: orb.vz });
}

/** Drags the orb toward (x, z), to stop `stopDistance` short of it. */
export function pullOrb(ctx: Ctx, x: number, z: number, stopDistance: number, source: Unit | null): void {
  const orb = ctx.state.orb;
  if (!orb.alive) return;
  const dx = x - orb.x;
  const dz = z - orb.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return;
  // Stops with its edge `stopDistance` from the puller's centre, as a pulled champion does with its own.
  const v = orbLaunchSpeed(d - stopDistance - orb.radius);
  orb.vx = (dx / d) * v;
  orb.vz = (dz / d) * v;
  creditOrb(ctx, source);
  ctx.events.push({ t: "orbShove", x: orb.x, z: orb.z, vx: orb.vx, vz: orb.vz });
}

function breakOrb(ctx: Ctx): void {
  const { state, events } = ctx;
  const orb = state.orb;
  orb.alive = false;
  orb.vx = orb.vz = 0;
  orb.nextAt = state.roundTime + arena.orb.respawnDelay;
  const winner = championById(state, orb.lastHitter);
  if (winner && !winner.dead) {
    restore(winner, arena.orb.reward.heal);
    addEnergy(winner, arena.orb.reward.energy);
  }
  events.push({ t: "orbBreak", by: winner && !winner.dead ? winner.id : -1, heal: arena.orb.reward.heal, energy: arena.orb.reward.energy, x: orb.x, z: orb.z });
}

// ---------- status effects (status.ts) ----------

/** A stun: the one status the sim puts on by itself (a slam). */
export function stun(ctx: Ctx, t: Unit, duration: number, source: Unit | null = null): void {
  applyStatus(ctx, t, { id: "stun", duration }, { source });
}

/** Knockback along (nx, nz). Hitting an obstacle, a companion lying as cover or the arena wall on the way is a slam. */
export function knock(
  ctx: Ctx,
  t: Unit,
  nx: number,
  nz: number,
  distance: number,
  duration: number,
  source: Unit | null,
  slamStun = 0,
  slamDamage = 0,
  /** Carried rather than shoved (a charge): the distance is not divided by the target's weight. */
  carried = false,
  /** The body travels no further than this, whatever its weight and the floor make of the distance (a tug that ends against its source). */
  limit = Infinity,
): void {
  if (!movable(t)) return;
  const weight = t.kind === "champion" && !carried ? getChampion(t.champion).stats.weight : 1;
  // Ice carries a shove further, mud cuts it short (the surface where the shove starts). A carry keeps pace with
  // the charge that carries it, so neither weight nor the floor changes it.
  // On the Carom table a champion who has lost health is shoved further.
  const d = Math.min(carried ? distance : ((distance * ctx.state.tuning.knockback) / weight) * surfaceAt(ctx.state, t.x, t.z).knockback * shoveGrowth(ctx.state, t), limit);
  // On the Carom table a body on its way (a roll, a charge, a scurry) has momentum: a shove bends its way, it does not
  // stop it. One still spinning up is thrown, and spins on where it lands.
  if (caromOn(ctx.state) && t.kind === "champion") {
    const moving = t.roll?.phase === "go" ? t.roll : (t.dash ?? t.scurry);
    if (moving) return bend(moving, (nx * d) / duration, (nz * d) / duration);
  }
  if (!(caromOn(ctx.state) && t.kind === "champion" && t.roll?.phase === "spin")) clearGroundDash(ctx, t);
  t.forced = {
    vx: (nx * d) / duration,
    vz: (nz * d) / duration,
    time: duration,
    kind: "knock",
    source: creditOf(ctx.state, source ?? undefined)?.id ?? -1,
    slamStun: slamStun || rules.slam.stun,
    slamDamage,
  };
  // On the Carom table a shove does not break a wind-up: the blow goes off from wherever it carries the caster.
  if (!caromOn(ctx.state)) cancelCast(ctx, t);
}

/** A shove on a body on its way (Carom table momentum): added to its velocity, then back to the speed it had. */
function bend(m: { vx: number; vz: number }, px: number, pz: number): void {
  const speed = Math.hypot(m.vx, m.vz);
  const vx = m.vx + px;
  const vz = m.vz + pz;
  const l = Math.hypot(vx, vz);
  if (l < 1e-6 || speed < 1e-6) return;
  m.vx = (vx / l) * speed;
  m.vz = (vz / l) * speed;
}

/**
 * Directional influence (rules.carom.di): a champion in flight bends it toward the way its player holds, a little a
 * tick, never more than `maxDeg` off the line it was thrown along. Holding along the line (or straight back) does not bend it.
 */
function steer(ctx: Ctx, t: ChampionUnit, f: Forced): void {
  const mx = t.move.x;
  const mz = t.move.z;
  const speed = Math.hypot(f.vx, f.vz);
  if (Math.hypot(mx, mz) < DI_DEADZONE || speed < 1e-6) return;
  const a = Math.atan2(f.vx, f.vz);
  let diff = Math.atan2(mx, mz) - a;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  // Only what the hold has across the flight bends it.
  if (Math.abs(Math.sin(diff)) < DI_DEADZONE) return;
  const cfg = rules.carom.di;
  const max = cfg.maxDeg * DEG;
  const bent = f.bent ?? 0;
  const want = Math.max(-max, Math.min(max, bent + Math.sign(Math.sin(diff)) * cfg.rateDeg * DEG * ctx.dt));
  const turn = want - bent;
  if (turn === 0) return;
  f.bent = want;
  const b = a + turn;
  f.vx = Math.sin(b) * speed;
  f.vz = Math.cos(b) * speed;
}

/**
 * Yanks `t` toward the point, stopping `stopDistance` short of it. Pulls do not slam.
 * `source`: the champion who pulls (-1 when a champion pulls itself).
 */
export function pull(ctx: Ctx, t: Unit, toX: number, toZ: number, stopDistance: number, duration: number, source = -1): void {
  if (!movable(t)) return;
  clearGroundDash(ctx, t);
  const dx = toX - t.x;
  const dz = toZ - t.z;
  const d = Math.hypot(dx, dz) || 1;
  const go = Math.max(0, d - stopDistance);
  t.forced = { vx: ((dx / d) * go) / duration, vz: ((dz / d) * go) / duration, time: duration, kind: "pull", source, slamStun: 0, slamDamage: 0 };
  if (!caromOn(ctx.state)) cancelCast(ctx, t);
}

/** Advances a knockback/pull by one tick. */
export function moveForced(ctx: Ctx, t: Unit): void {
  const f = t.forced;
  if (!f) return;
  // The Carom table: a champion in flight steers it a little (directional influence).
  if (f.kind === "knock" && t.kind === "champion" && caromOn(ctx.state)) steer(ctx, t, f);
  // The last step is cut to what is left, so a shove covers exactly the distance it was given.
  const dt = Math.min(ctx.dt, Math.max(0, f.time));
  t.x += f.vx * dt;
  t.z += f.vz * dt;
  f.time -= ctx.dt;
  // Shoved over a pocket of the Carom table: in it goes. A pull passes over (carom.ts updatePockets: where it ends counts).
  const pocket = f.kind === "knock" && fighting(ctx) && !isAirborne(ctx.state, t) ? pocketAt(ctx.state, t.x, t.z) : null;
  if (pocket) return fallIntoPocket(ctx, t, pocket, f.source);
  if (f.kind === "knock") {
    for (const o of ctx.state.obstacles) {
      const pen = obstaclePenetration(o, t.x, t.z, t.radius);
      if (!pen) continue;
      t.x += pen.nx * pen.depth;
      t.z += pen.nz * pen.depth;
      // A ball is no wall: the body knocks it on, passes its speed to it, and flies on, unstunned (a bowling ball).
      if (o.ball) {
        knockBall(ctx, o, f, pen.nx, pen.nz);
        continue;
      }
      // A bumper, or a springy wall, throws the body back out instead.
      if (o.kind === "bumper" || o.springy) bounceOffBumper(ctx, t, pen.nx, pen.nz, o);
      else slam(ctx, t, pen.nx, pen.nz, o);
      return;
    }
    for (const u of ctx.state.units) {
      if (u.kind !== "companion" || u.dead || u.mode !== "cover" || u === t) continue;
      const dx = t.x - u.x;
      const dz = t.z - u.z;
      const d = Math.hypot(dx, dz);
      const min = t.radius + u.radius;
      if (d >= min) continue;
      const nx = d > 1e-4 ? dx / d : 1;
      const nz = d > 1e-4 ? dz / d : 0;
      t.x = u.x + nx * min;
      t.z = u.z + nz * min;
      const source = f.source >= 0 ? (unitById(ctx.state, f.source) ?? null) : null;
      hurt(ctx, u, rules.slam.structureDamage, source, { dot: true, blow: true });
      // A curled-up hoglet is a spiked wall.
      slam(ctx, t, nx, nz, null, companionDefOf(ctx, u)?.spiked ? rules.spikes.slamDamage : 0);
      return;
    }
    const wall = wallPenetration(ctx.state, t.x, t.z, arena.wallMargin);
    if (wall) {
      t.x += wall.nx * wall.depth;
      t.z += wall.nz * wall.depth;
      // On an arena with a spiked wall, every stretch of it is a spiked wall.
      slam(ctx, t, wall.nx, wall.nz, null, spikedWall(ctx.state) ? rules.spikes.slamDamage : 0);
      return;
    }
  }
  if (f.time <= FORCED_EPS) {
    t.forced = null;
    t.movedBy = f.source;
    if (f.kind === "knock") glide(ctx, t, f.vx, f.vz);
  }
}

/**
 * A champion whose shove ends on a gliding floor (ice) slides on along it at the floor's glide speed; its walk then
 * stops it as slowly as the floor lets it (units.ts), and its player can steer against it as against a run.
 */
function glide(ctx: Ctx, t: Unit, vx: number, vz: number): void {
  if (t.kind !== "champion") return;
  const speed = surfaceAt(ctx.state, t.x, t.z).glide;
  const v = Math.hypot(vx, vz);
  if (!speed || v < 1e-6) return;
  t.mvx = (vx / v) * speed;
  t.mvz = (vz / v) * speed;
}

/**
 * A body falls into a pocket (rules.carom): out of the round, credited to `by` (the champion whose shove or pull put it
 * there, -1 for nobody). A companion is killed, as if by that champion.
 */
export function fallIntoPocket(ctx: Ctx, t: Unit, p: PocketDef, by: number): void {
  t.forced = null;
  ctx.events.push({ t: "pocket", unit: t.id, by, x: t.x, z: t.z });
  // Down the middle of the hole: the body is drawn falling from there.
  t.x = p.x;
  t.z = p.z;
  if (t.kind === "champion") {
    t.hp = 0;
    die(ctx, t);
    hitstop(ctx, rules.carom.hitstop.pocket);
  } else companionDie(ctx, t, championById(ctx.state, by));
}

/** Thrown into a bumper: no slam, it sends the body back out further, still credited to whoever threw it. */
function bounceOffBumper(ctx: Ctx, t: Unit, nx: number, nz: number, o: Obstacle): void {
  const source = t.forced && t.forced.source >= 0 ? (unitById(ctx.state, t.forced.source) ?? null) : null;
  t.forced = null;
  knock(ctx, t, nx, nz, rules.bumper.bounce * bumperScale(ctx.state), rules.bumper.duration, source);
  ctx.events.push({ t: "bumper", id: o.id, unit: t.id, x: t.x - nx * t.radius, z: t.z - nz * t.radius });
}

const companionDefOf = (ctx: Ctx, c: CompanionUnit) => {
  const owner = championById(ctx.state, c.owner);
  return owner ? getChampion(owner.champion).companion : undefined;
};

/**
 * A body thrown into a ball (the Carom table): the ball takes the body's speed on, the more the lighter it is (a body is
 * a cue too), along the line between them, credited to whoever threw the body. Not a slam: no stun, no damage.
 */
function knockBall(ctx: Ctx, o: Obstacle, f: Forced, nx: number, nz: number): void {
  const v = Math.min(rules.carom.maxSpeed, (Math.hypot(f.vx, f.vz) * rules.carom.bodyTransfer) / rules.carom.balls[o.ball!].mass);
  // Already rolling away faster than that: nothing more to give it.
  if (-(o.vx * nx + o.vz * nz) >= v) return;
  o.vx = -nx * v;
  o.vz = -nz * v;
  const source = f.source >= 0 ? (unitById(ctx.state, f.source) ?? null) : null;
  o.pusher = f.source;
  o.pusherTeam = source ? source.team : -1;
  ctx.events.push({ t: "ballClack", x: o.x + nx * o.radius, z: o.z + nz * o.radius, speed: v });
}

/** `obstacle`: what the body was thrown into, or null for the arena wall or a companion. `spiked`: extra damage of what it hit. */
function slam(ctx: Ctx, t: Unit, nx: number, nz: number, obstacle: Obstacle | null, spiked = 0): void {
  const f = t.forced!;
  t.forced = null;
  const source = f.source >= 0 ? (unitById(ctx.state, f.source) ?? null) : null;
  // The thrower's quills stuck in the body are driven in: a harder slam, a longer stun.
  const barbs = barbsDriven(ctx, t, f.source);
  // The body hurts what it is thrown into, if that can break (a crate, a raised wall).
  if (obstacle) damageObstacle(ctx, obstacle, rules.slam.structureDamage);
  if (obstacle?.kind === "crate") {
    obstacle.vx -= nx * rules.slam.crateImpulse;
    obstacle.vz -= nz * rules.slam.crateImpulse;
    obstacle.pusher = f.source;
    obstacle.pusherTeam = source ? source.team : -1;
  }
  ctx.events.push({ t: "slam", unit: t.id, x: t.x - nx * t.radius, z: t.z - nz * t.radius, stacks: barbs.stacks });
  if (t.kind === "champion") hitstop(ctx, rules.carom.hitstop.slam);
  stun(ctx, t, (f.slamStun + barbs.stun) * ctx.state.tuning.slamStun, source);
  // Inside a Colosseum the wall hits back harder.
  let factor = 1;
  for (const a of ctx.state.arenas) if (Math.hypot(t.x - a.x, t.z - a.z) < a.radius) factor = Math.max(factor, a.slamMultiplier);
  const spikes = obstacle?.kind === "spikes" ? rules.spikes.slamDamage : spiked;
  hurt(ctx, t, (rules.slam.damage + f.slamDamage + spikes + barbs.damage) * factor, source, { dot: true, blow: true });
}

/** What the quills `thrower` left in `t` add to a slam (Champion.barbs), spending them; nothing when there are none. */
function barbsDriven(ctx: Ctx, t: Unit, thrower: number): { stacks: number; damage: number; stun: number } {
  const owner = thrower >= 0 ? championById(ctx.state, thrower) : undefined;
  const spec = owner ? getChampion(owner.champion).barbs : undefined;
  const stacks = owner ? barbStacks(t, owner.id) : 0;
  if (!spec || stacks <= 0) return { stacks: 0, damage: 0, stun: 0 };
  removeStatus(ctx, t, "quills", "consumed");
  return { stacks, damage: stacks * spec.slamDamage, stun: stacks * spec.slamStun };
}

/**
 * How far a shove throws a target `far` meters from where the blow came from: the knockback's own distance, or, with
 * a `falloff`, less of it the further away the target is.
 */
export function shoveDistance(k: NonNullable<OnHit["knockback"]>, far: number): number {
  const f = k.falloff;
  if (!f) return k.distance;
  const t = Math.max(0, Math.min(1, (far - f.from) / (f.to - f.from)));
  return k.distance + (f.min - k.distance) * t;
}

/**
 * Applies an ability's on-hit data to a target. (ox, oz) is where the hit comes from: knockback pushes away from it,
 * pull drags toward it. Returns false if the hit did not land (see hurt()).
 */
export function applyOnHit(ctx: Ctx, target: Target, onHit: OnHit, source: Unit | null, ox: number, oz: number, opts: HurtOptions = {}): boolean {
  const bonus = markBonus(ctx, target, onHit, source, opts);
  // Read before the hit: a blow that kills clears the target's statuses.
  const owner = creditOf(ctx.state, source ?? undefined)?.id ?? -1;
  const stacks = bonus > 0 && target !== "orb" ? markStacks(target, owner) : 0;
  if (!hurt(ctx, target, onHit.damage + bonus, source, { ...opts, from: opts.from ?? { x: ox, z: oz } })) return false;
  if (target === "orb") {
    // What shoves a champion shoves the orb (a tug tugs it); a hook drags it in.
    const orb = ctx.state.orb;
    if (onHit.pull) pullOrb(ctx, ox, oz, onHit.pull.stopDistance, source);
    else if (onHit.knockback) {
      const dx = orb.x - ox;
      const dz = orb.z - oz;
      const d = Math.hypot(dx, dz);
      const way = onHit.knockback.toward ? -1 : 1;
      if (d > 1e-6) shoveOrb(ctx, (way * dx) / d, (way * dz) / d, shoveDistance(onHit.knockback, d) * rules.orbPush.distanceFactor, source);
    }
    return true;
  }
  if (bonus > 0) {
    ctx.events.push({ t: "markBurst", unit: target.id, source: owner, stacks, amount: bonus, x: target.x, z: target.z });
    removeStatus(ctx, target, "mark", "consumed");
  }
  if (onHit.mark) addMark(ctx, target, onHit.mark, source);
  applyStatuses(ctx, target, onHit.status, { source });
  // Before the shove: a slam it ends in drives in the quill this hit just left, too.
  if (onHit.barbs && !opts.noBarbs) addBarbs(ctx, target, onHit.barbs, source);
  if (onHit.pull) pull(ctx, target, ox, oz, onHit.pull.stopDistance, onHit.pull.duration, creditOf(ctx.state, source ?? undefined)?.id ?? -1);
  if (onHit.knockback) {
    const dx = target.x - ox;
    const dz = target.z - oz;
    const d = Math.hypot(dx, dz) || 1;
    const k = onHit.knockback;
    const far = shoveDistance(k, d);
    if (k.toward) {
      // A tug: back the way the blow came, and no further than up against whoever dealt it.
      const gap = source ? Math.max(0, Math.hypot(target.x - source.x, target.z - source.z) - target.radius - source.radius) : Infinity;
      knock(ctx, target, -dx / d, -dz / d, far, k.duration, source, k.slamStun, k.slamDamage, false, gap);
    } else knock(ctx, target, dx / d, dz / d, far, k.duration, source, k.slamStun, k.slamDamage);
  }
  return true;
}

/**
 * Extra damage a blow deals by spending the marks its champion left on the target (OnHit.mark): only an on-hit blow
 * that carries no mark of its own (an ability, a crate, a punish), not a burn or a zone tick. A slam is not an on-hit:
 * the shove that caused it has already spent the marks.
 */
function markBonus(ctx: Ctx, target: Target, onHit: OnHit, source: Unit | null, opts: HurtOptions): number {
  if (target === "orb" || onHit.mark || (opts.dot && !opts.blow)) return 0;
  const credit = creditOf(ctx.state, source ?? undefined);
  const stacks = credit ? markStacks(target, credit.id) : 0;
  if (!credit || stacks <= 0) return 0;
  return stacks * (markSpecOf(credit)?.burstDamage ?? 0);
}

/** The mark a champion's kit puts on (OnHit.mark), if any: its numbers say what a stack is worth. */
function markSpecOf(u: ChampionUnit): OnHit["mark"] {
  for (const a of Object.values(getChampion(u.champion).abilities)) {
    const onHit = a && "onHit" in a ? (a.onHit as OnHit) : undefined;
    if (onHit?.mark) return onHit.mark;
  }
  return undefined;
}

// ---------- obstacles taking damage ----------

/**
 * What can be broken: everything wooden (crates, barrels and wooden barriers, gone for the round) and walls raised by
 * an ability. Stone, concrete and spiked walls stand (ADR 0016).
 */
export const breakable = (o: Obstacle): boolean => o.kind === "crate" || o.kind === "wood" || o.kind === "wall";

/** What can be broken loses health and breaks; stone and concrete take nothing. A raised wall is taken off the field. */
export function damageObstacle(ctx: Ctx, o: Obstacle, damage: number): void {
  if (!o.alive || !fighting(ctx) || !breakable(o)) return;
  // A lit barrel is past caring: it is about to go.
  if (o.explosive && o.fuse >= 0) return;
  o.hp -= damage;
  if (o.hp <= 0 && o.explosive) {
    o.hp = 0;
    o.fuse = rules.barrel.fuse;
    ctx.events.push({ t: "barrelLit", id: o.id, x: o.x, z: o.z });
    return;
  }
  if (o.hp <= 0) {
    o.alive = false;
    o.hp = 0;
    o.vx = o.vz = 0;
    ctx.events.push({ t: "obstacleBreak", id: o.id, kind: o.kind, x: o.x, z: o.z });
    if (o.kind === "wall") removeObstacle(ctx, o);
  } else {
    ctx.events.push({ t: "obstacleHit", id: o.id, kind: o.kind, x: o.x, z: o.z });
  }
}

/** Takes a raised wall off the field for good. */
export function removeObstacle(ctx: Ctx, o: Obstacle): void {
  o.alive = false;
  ctx.state.obstacles = ctx.state.obstacles.filter((q) => q !== o);
}

// ---------- area helpers ----------

/** Everything `team` can damage: living enemy champions and companions, plus the orb. */
export function hittables(ctx: Ctx, team: 0 | 1): Target[] {
  const list: Target[] = ctx.state.units.filter((u) => u.team !== team && !u.dead);
  if (ctx.state.orb.alive) list.push("orb");
  return list;
}

export const targetPos = (ctx: Ctx, t: Target): { x: number; z: number; radius: number } => (t === "orb" ? ctx.state.orb : t);

/** Damages what can be broken within `radius` of a point: crates, barrels, wooden barriers and raised walls. */
export function damageStructuresInArea(ctx: Ctx, x: number, z: number, radius: number, damage: number): void {
  for (const o of ctx.state.obstacles) {
    if (o.alive && obstacleDistance(o, x, z) < radius) damageObstacle(ctx, o, damage);
  }
}

/** Sends crates (and balls, carom.ts cueSpeed) within `radius` flying away from a point at `speed`. */
export function pushCrates(ctx: Ctx, x: number, z: number, radius: number, speed: number, pusher: Unit): void {
  const credit = creditOf(ctx.state, pusher);
  for (const c of ctx.state.obstacles) {
    const v = cueSpeed(c, speed);
    if (!slides(c) || !c.alive || v <= 0) continue;
    const dx = c.x - x;
    const dz = c.z - z;
    const d = Math.hypot(dx, dz) || 1;
    if (d >= radius + c.radius) continue;
    c.vx = (dx / d) * v;
    c.vz = (dz / d) * v;
    c.pusher = credit?.id ?? -1;
    c.pusherTeam = pusher.team;
  }
}

/**
 * A powder barrel blows up: everyone around (both teams: the barrel takes no side) is hurt and thrown away from it,
 * and crates, raised walls and other barrels take damage. Credited to whoever last moved it.
 */
export function explodeBarrel(ctx: Ctx, o: Obstacle): void {
  const cfg = rules.barrel;
  o.alive = false;
  o.fuse = -1;
  o.vx = o.vz = 0;
  const pusher = o.pusher >= 0 ? (unitById(ctx.state, o.pusher) ?? null) : null;
  ctx.events.push({ t: "explosion", id: o.id, x: o.x, z: o.z, radius: cfg.radius });
  for (const u of ctx.state.units) {
    if (u.dead || Math.hypot(u.x - o.x, u.z - o.z) >= cfg.radius + u.radius * rules.areaBodyFactor) continue;
    // The pusher gets credit (energy, a kill) only for the other team; nobody gains from blowing up their own side.
    // A blast is a blow but not an attack: a counter does not catch it, a veil ends.
    const source = pusher && pusher.team !== u.team ? pusher : null;
    applyOnHit(ctx, u, cfg.onHit, source, o.x, o.z, { dot: true, blow: true, from: { x: o.x, z: o.z } });
  }
  damageStructuresInArea(ctx, o.x, o.z, cfg.radius, cfg.structureDamage);
}
