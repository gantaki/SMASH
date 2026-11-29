// Damage, status effects, forced movement and slams. Every hit in the game goes through hurt().

import { arena, getChampion, rules, type OnHit } from "@smash/content";
import type { Ctx } from "./context.ts";
import { floorTiles, rimPenetration, rimPoint, solidAt, tileAt } from "./floor.ts";
import { obstacleDistance, obstaclePenetration } from "./geometry.ts";
import { surfaceAt, tileIndestructible } from "./surfaces.ts";
import { championById, creditOf, unitById, type ChampionUnit, type CompanionUnit, type Obstacle, type Unit } from "./state.ts";
import {
  addBarbs,
  addMark,
  applyStatus,
  barbStacks,
  applyStatuses,
  clearStatuses,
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

/** A forced movement with less than this left is over (numerical: 0.2 s is not a whole number of ticks in floating point). */
const FORCED_EPS = 1e-9;
/** Gap left between a champion and the crate it puts down or throws (numerical, so they do not start overlapped). */
const HELD_GAP = 0.15;
/** Where a released crate goes when the spot in front is taken: angles from the facing, tried in this order. */
const RELEASE_TURNS = [0, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4];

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
  /** A ground strike (a blast, a line along the floor, a leap landing, a trap): it comes from below, so no stance turns it. */
  ground?: boolean;
  /** Leaves no quills (OnHit.barbs): another shot of the same spray already left its one in this target. */
  noBarbs?: boolean;
}

const fighting = (ctx: Ctx): boolean => ctx.state.phase === "fight";

/** Units that crowd control can affect right now. */
export const controllable = (u: Unit): boolean => !u.dead && !isUnstoppable(u);

/** Units that can be shoved, dragged or carried right now: controllable, and not floating. */
export const movable = (u: Unit): boolean => controllable(u) && !hasStatus(u, "hover");

export function cancelCast(ctx: Ctx, u: Unit, reason: "cancelled" | "interrupted" = "interrupted"): void {
  if (u.kind !== "champion" || !u.cast) return;
  const a = getChampion(u.champion).abilities[u.cast.slot];
  ctx.events.push({ t: "castCancel", unit: u.id, slot: u.cast.slot, abilityId: a?.id ?? "", reason });
  u.cast = null;
}

function addEnergy(u: ChampionUnit, amount: number): void {
  u.energy = Math.min(rules.energy.max, u.energy + amount);
}

/** Restores health, up to the maximum. Returns how much was actually healed. */
export function heal(ctx: Ctx, u: Unit, amount: number, source: Unit | null): number {
  if (u.dead || amount <= 0 || !fighting(ctx)) return 0;
  const healed = Math.min(amount, u.maxHp - u.hp);
  if (healed <= 0) return 0;
  u.hp += healed;
  ctx.events.push({ t: "heal", unit: u.id, source: creditOf(ctx.state, source ?? undefined)?.id ?? -1, amount: healed, x: u.x, z: u.z });
  return healed;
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
    events.push({ t: "damage", target: target.id, targetKind: "companion", source: creditId, amount: damage, absorbed: 0, reduced, x: target.x, z: target.z, dot, ...origin });
    if (credit && credit.team !== target.team) addEnergy(credit, damage * rules.energy.perCompanionDamage);
    if (target.hp <= 0) companionDie(ctx, target, credit);
    return true;
  }

  // Invulnerable (or braced): nothing gets through.
  if (isInvulnerable(target)) return false;

  if (hasStatus(target, "counter") && !dot && source && source !== target) {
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
  target.revealUntil = until;
  target.lastHurtAt = state.roundTime;
  events.push({ t: "damage", target: target.id, targetKind: "champion", source: creditId, amount: damage, absorbed, reduced, x: target.x, z: target.z, dot, ...origin });
  if (credit && credit !== target) addEnergy(credit, damage * rules.energy.perDamage);
  if (target.hp <= 0) {
    target.hp = 0;
    die(ctx, target);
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

/** Kills a unit outright (a fall into the abyss): no shield, counter or health pool stands in the way. */
export function kill(ctx: Ctx, u: Unit, creditId: number): void {
  if (u.dead) return;
  u.hp = 0;
  if (u.kind === "companion") companionDie(ctx, u, championById(ctx.state, creditId));
  else die(ctx, u);
}

/** Puts the crate a champion holds back on the field in front of it; `speed` > 0 throws it along (dx, dz). */
export function releaseHeld(ctx: Ctx, u: ChampionUnit, dx = Math.sin(u.face), dz = Math.cos(u.face), speed = 0): void {
  const held = u.held;
  u.held = null;
  const o = held ? ctx.state.obstacles.find((q) => q.id === held.id) : undefined;
  if (!o || o.heldBy !== u.id) return;
  o.heldBy = -1;
  o.alive = true;
  const reach = u.radius + o.radius + HELD_GAP;
  // In front of the holder, unless that spot is beyond the arena wall, inside an obstacle or over the edge: then
  // the nearest free spot around the holder, so a crate is never passed through a wall.
  const free = (x: number, z: number): boolean =>
    solidAt(ctx.state, x, z) &&
    !rimPenetration(ctx.state, x, z, rules.obstacles.crateWallMargin) &&
    !ctx.state.obstacles.some((q) => q !== o && obstaclePenetration(q, x, z, o.radius));
  const facing = Math.atan2(dx, dz);
  const turn = RELEASE_TURNS.find((t) => free(u.x + Math.sin(facing + t) * reach, u.z + Math.cos(facing + t) * reach)) ?? 0;
  o.x = u.x + Math.sin(facing + turn) * reach;
  o.z = u.z + Math.cos(facing + turn) * reach;
  o.vx = dx * speed;
  o.vz = dz * speed;
  o.pusher = speed > 0 ? u.id : -1;
  o.pusherTeam = speed > 0 ? u.team : -1;
  ctx.events.push({ t: "release", unit: u.id, obstacle: o.id, x: o.x, z: o.z, thrown: speed > 0 });
}

function die(ctx: Ctx, u: ChampionUnit): void {
  u.dead = true;
  u.deadTime = 0;
  cancelCast(ctx, u);
  releaseHeld(ctx, u);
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
  const v = orbLaunchSpeed(distance);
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
    winner.hp = Math.min(winner.maxHp, winner.hp + arena.orb.reward.heal);
    addEnergy(winner, arena.orb.reward.energy);
  }
  events.push({ t: "orbBreak", by: winner && !winner.dead ? winner.id : -1, heal: arena.orb.reward.heal, energy: arena.orb.reward.energy, x: orb.x, z: orb.z });
}

// ---------- status effects (status.ts) ----------

/** A stun: the one status the sim puts on by itself (a slam). `source` is credited if it stops a dash over a hole. */
export function stun(ctx: Ctx, t: Unit, duration: number, source: Unit | null = null): void {
  applyStatus(ctx, t, { id: "stun", duration }, { source });
}

/**
 * Knockback along (nx, nz). Hitting an obstacle or the arena wall on the way is a slam; where the wall is gone,
 * or over a hole in the floor, the target goes into the abyss instead (terrain.ts).
 */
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
): void {
  if (!movable(t)) return;
  clearGroundDash(ctx, t);
  const weight = t.kind === "champion" && !carried ? getChampion(t.champion).stats.weight : 1;
  // Ice carries a shove further, mud cuts it short (the surface where the shove starts). A carry keeps pace with
  // the charge that carries it, so neither weight nor the floor changes it.
  const d = carried ? distance : (distance / weight) * surfaceAt(ctx.state, t.x, t.z).knockback;
  t.forced = {
    vx: (nx * d) / duration,
    vz: (nz * d) / duration,
    time: duration,
    kind: "knock",
    source: creditOf(ctx.state, source ?? undefined)?.id ?? -1,
    slamStun: slamStun || rules.slam.stun,
    slamDamage,
    skim: carried,
  };
  cancelCast(ctx, t);
}

/**
 * Yanks `t` toward the point, stopping `stopDistance` short of it. Pulls do not slam, and fly over holes: only the
 * spot where the pull ends has to be floor.
 * `source`: champion credited if it is (-1 when a champion pulls itself).
 */
export function pull(ctx: Ctx, t: Unit, toX: number, toZ: number, stopDistance: number, duration: number, source = -1): void {
  if (!movable(t)) return;
  clearGroundDash(ctx, t);
  const dx = toX - t.x;
  const dz = toZ - t.z;
  const d = Math.hypot(dx, dz) || 1;
  const go = Math.max(0, d - stopDistance);
  t.forced = { vx: ((dx / d) * go) / duration, vz: ((dz / d) * go) / duration, time: duration, kind: "pull", source, slamStun: 0, slamDamage: 0, skim: true };
  cancelCast(ctx, t);
}

/** Advances a knockback/pull by one tick. */
export function moveForced(ctx: Ctx, t: Unit): void {
  const f = t.forced;
  if (!f) return;
  // The last step is cut to what is left, so a shove covers exactly the distance it was given.
  const dt = Math.min(ctx.dt, Math.max(0, f.time));
  t.x += f.vx * dt;
  t.z += f.vz * dt;
  f.time -= ctx.dt;
  if (f.kind === "knock") {
    for (const o of ctx.state.obstacles) {
      const pen = obstaclePenetration(o, t.x, t.z, t.radius);
      if (!pen) continue;
      t.x += pen.nx * pen.depth;
      t.z += pen.nz * pen.depth;
      if (o.kind === "bumper") bounceOffBumper(ctx, t, pen.nx, pen.nz, o);
      else slam(ctx, t, pen.nx, pen.nz, o, -1);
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
      slam(ctx, t, nx, nz, null, -1, companionDefOf(ctx, u)?.spiked ? rules.spikes.slamDamage : 0);
      return;
    }
    const wall = rimPenetration(ctx.state, t.x, t.z, arena.wallMargin);
    if (wall) {
      t.x += wall.nx * wall.depth;
      t.z += wall.nz * wall.depth;
      slam(ctx, t, wall.nx, wall.nz, null, wall.segment);
      return;
    }
  }
  if (f.time <= FORCED_EPS) {
    // A pull or a carry that ends over a hole is a fall credited to whoever moved them (terrain.ts reads draggedBy).
    if (f.skim) t.draggedBy = f.source;
    t.forced = null;
  }
}

/** Thrown into a bumper: no slam, it sends the body back out further, still credited to whoever threw it. */
function bounceOffBumper(ctx: Ctx, t: Unit, nx: number, nz: number, o: Obstacle): void {
  const source = t.forced && t.forced.source >= 0 ? (unitById(ctx.state, t.forced.source) ?? null) : null;
  t.forced = null;
  knock(ctx, t, nx, nz, rules.bumper.bounce, rules.bumper.duration, source);
  ctx.events.push({ t: "bumper", id: o.id, unit: t.id, x: t.x - nx * t.radius, z: t.z - nz * t.radius });
}

const companionDefOf = (ctx: Ctx, c: CompanionUnit) => {
  const owner = championById(ctx.state, c.owner);
  return owner ? getChampion(owner.champion).companion : undefined;
};

/** `rimSegment`: the section of the arena wall that was hit, or -1 when it was an obstacle. `spiked`: extra damage of what it hit. */
function slam(ctx: Ctx, t: Unit, nx: number, nz: number, obstacle: Obstacle | null, rimSegment: number, spiked = 0): void {
  const f = t.forced!;
  t.forced = null;
  // A carry that ends against something next to a hole: the fall is the carrier's, as at the normal end of moveForced.
  if (f.skim) t.draggedBy = f.source;
  const source = f.source >= 0 ? (unitById(ctx.state, f.source) ?? null) : null;
  // The thrower's quills stuck in the body are driven in: a harder knock on the wall, a harder slam, a longer stun.
  const barbs = barbsDriven(ctx, t, f.source);
  // The body breaks what it is thrown into: the next shove the same way may go through.
  const structure = rules.slam.structureDamage * barbs.structure;
  if (obstacle) damageObstacle(ctx, obstacle, structure);
  if (rimSegment >= 0) damageRim(ctx, rimSegment, structure, t.x - nx * t.radius, t.z - nz * t.radius);
  if (obstacle?.kind === "crate") {
    obstacle.vx -= nx * rules.slam.crateImpulse;
    obstacle.vz -= nz * rules.slam.crateImpulse;
    obstacle.pusher = f.source;
    obstacle.pusherTeam = source ? source.team : -1;
  }
  ctx.events.push({ t: "slam", unit: t.id, x: t.x - nx * t.radius, z: t.z - nz * t.radius, stacks: barbs.stacks });
  stun(ctx, t, f.slamStun + barbs.stun, source);
  // Inside a Colosseum the wall hits back harder.
  let factor = 1;
  for (const a of ctx.state.arenas) if (Math.hypot(t.x - a.x, t.z - a.z) < a.radius) factor = Math.max(factor, a.slamMultiplier);
  const spikes = obstacle?.kind === "spikes" ? rules.spikes.slamDamage : spiked;
  hurt(ctx, t, (rules.slam.damage + f.slamDamage + spikes + barbs.damage) * factor, source, { dot: true, blow: true });
}

/** What the quills `thrower` left in `t` add to a slam (Champion.barbs), spending them; nothing when there are none. */
function barbsDriven(ctx: Ctx, t: Unit, thrower: number): { stacks: number; damage: number; stun: number; structure: number } {
  const owner = thrower >= 0 ? championById(ctx.state, thrower) : undefined;
  const spec = owner ? getChampion(owner.champion).barbs : undefined;
  const stacks = owner ? barbStacks(t, owner.id) : 0;
  if (!spec || stacks <= 0) return { stacks: 0, damage: 0, stun: 0, structure: 1 };
  removeStatus(ctx, t, "quills", "consumed");
  return { stacks, damage: stacks * spec.slamDamage, stun: stacks * spec.slamStun, structure: 1 + stacks * spec.structureFactor };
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
    // What shoves a champion shoves the orb; a hook drags it in.
    const orb = ctx.state.orb;
    if (onHit.pull) pullOrb(ctx, ox, oz, onHit.pull.stopDistance, source);
    else if (onHit.knockback) {
      const dx = orb.x - ox;
      const dz = orb.z - oz;
      const d = Math.hypot(dx, dz);
      if (d > 1e-6) shoveOrb(ctx, dx / d, dz / d, onHit.knockback.distance * rules.orbPush.distanceFactor, source);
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
    knock(ctx, target, dx / d, dz / d, k.distance, k.duration, source, k.slamStun, k.slamDamage);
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

// ---------- the arena taking damage ----------

/** Walls, pillars and crates lose health and break. Nothing is rebuilt during a round; a raised wall is taken off the field. */
export function damageObstacle(ctx: Ctx, o: Obstacle, damage: number): void {
  if (!o.alive || !fighting(ctx) || o.kind === "bumper") return;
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
    if (o.resonator) ringResonator(ctx, o);
  } else {
    ctx.events.push({ t: "obstacleHit", id: o.id, kind: o.kind, x: o.x, z: o.z });
  }
}

/** Takes a raised wall off the field for good. */
export function removeObstacle(ctx: Ctx, o: Obstacle): void {
  o.alive = false;
  ctx.state.obstacles = ctx.state.obstacles.filter((q) => q !== o);
}

/** A section of the arena wall takes damage at (x, z). A broken section is a gap for the rest of the round. */
export function damageRim(ctx: Ctx, segment: number, damage: number, x: number, z: number): void {
  const rim = ctx.state.rim;
  if (rim[segment]! <= 0 || !fighting(ctx)) return;
  rim[segment] = Math.max(0, rim[segment]! - damage);
  if (rim[segment] === 0) ctx.events.push({ t: "rimBreak", segment, x, z, fell: false });
  else ctx.events.push({ t: "rimHit", segment, x, z });
}

/**
 * Something struck the ground: every tile with its centre inside the blast takes the damage (and the tile right
 * under it, however small the blast). A tile that runs out of health starts to crumble and drops a moment later.
 * `spare`: a tile left alone (the one a melee striker stands on), or -1.
 */
export function damageFloor(ctx: Ctx, x: number, z: number, radius: number, damage: number, spare = -1): void {
  const under = tileAt(x, z);
  const tiles: number[] = [];
  for (let i = 0; i < floorTiles.length; i++) {
    const t = floorTiles[i]!;
    if (i !== spare && (i === under || Math.hypot(t.x - x, t.z - z) < radius)) tiles.push(i);
  }
  damageFloorTiles(ctx, tiles, damage);
}

/** The named tiles take damage (a ground strike with a shape of its own, like a line). */
export function damageFloorTiles(ctx: Ctx, tiles: readonly number[], damage: number): void {
  if (damage <= 0 || !fighting(ctx)) return;
  const floor = ctx.state.floor;
  const cracked: number[] = [];
  const broken: number[] = [];
  for (const i of tiles) {
    if (floor.hp[i]! <= 0 || tileIndestructible(ctx.state, i)) continue;
    floor.hp[i] = Math.max(0, floor.hp[i]! - damage);
    if (floor.hp[i] === 0) {
      floor.crumbling.push({ tile: i, time: arena.floor.crumbleTime });
      broken.push(i);
    } else cracked.push(i);
  }
  if (cracked.length) ctx.events.push({ t: "floorCrack", tiles: cracked });
  if (broken.length) ctx.events.push({ t: "floorCrumble", tiles: broken });
}

// ---------- area helpers ----------

/** Everything `team` can damage: living enemy champions and companions, plus the orb. */
export function hittables(ctx: Ctx, team: 0 | 1): Target[] {
  const list: Target[] = ctx.state.units.filter((u) => u.team !== team && !u.dead);
  if (ctx.state.orb.alive) list.push("orb");
  return list;
}

export const targetPos = (ctx: Ctx, t: Target): { x: number; z: number; radius: number } => (t === "orb" ? ctx.state.orb : t);

/** Damages what stands within `radius` of a point: walls, pillars, crates and sections of the arena wall. */
export function damageStructuresInArea(ctx: Ctx, x: number, z: number, radius: number, damage: number): void {
  for (const o of ctx.state.obstacles) {
    if (o.alive && obstacleDistance(o, x, z) < radius) damageObstacle(ctx, o, damage);
  }
  if (Math.hypot(x, z) + radius <= arena.radius) return;
  for (let segment = 0; segment < ctx.state.rim.length; segment++) {
    if (ctx.state.rim[segment]! <= 0) continue;
    const p = rimPoint(segment, x, z);
    if (Math.hypot(p.x - x, p.z - z) < radius) damageRim(ctx, segment, damage, p.x, p.z);
  }
}

/** Sends crates within `radius` flying away from a point. */
export function pushCrates(ctx: Ctx, x: number, z: number, radius: number, speed: number, pusher: Unit): void {
  const credit = creditOf(ctx.state, pusher);
  for (const c of ctx.state.obstacles) {
    if (c.kind !== "crate" || !c.alive) continue;
    const dx = c.x - x;
    const dz = c.z - z;
    const d = Math.hypot(dx, dz) || 1;
    if (d >= radius + c.radius) continue;
    c.vx = (dx / d) * speed;
    c.vz = (dz / d) * speed;
    c.pusher = credit?.id ?? -1;
    c.pusherTeam = pusher.team;
  }
}

/**
 * A crystal resonator breaks and rings out: everyone near it is hurt and thrown away from it (both teams, and nobody
 * is credited: it is the arena's), structures around it crack, and the floor around it shatters: glass drops, stone
 * cracks.
 */
export function ringResonator(ctx: Ctx, o: Obstacle): void {
  const cfg = rules.resonator;
  ctx.events.push({ t: "resonator", id: o.id, x: o.x, z: o.z, radius: cfg.radius, floorRadius: cfg.floorRadius });
  for (const u of ctx.state.units) {
    if (u.dead || Math.hypot(u.x - o.x, u.z - o.z) >= cfg.radius + u.radius * rules.areaBodyFactor) continue;
    applyOnHit(ctx, u, cfg.onHit, null, o.x, o.z, { dot: true, blow: true, from: { x: o.x, z: o.z } });
  }
  damageStructuresInArea(ctx, o.x, o.z, cfg.radius, cfg.structureDamage);
  damageFloor(ctx, o.x, o.z, cfg.floorRadius, cfg.floorDamage);
}

/**
 * A powder barrel blows up: everyone around (both teams: the barrel takes no side) is hurt and thrown away from it,
 * walls, crates and other barrels take damage, and the floor under it is blown out. Credited to whoever last moved it.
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
  damageFloor(ctx, o.x, o.z, cfg.floorRadius, cfg.floorDamage);
}
