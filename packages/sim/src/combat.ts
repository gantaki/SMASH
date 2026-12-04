// Damage, status effects, forced movement, slams and bumps. Every hit in the game goes through hurt().

import { BODY_IMPACT, OBSTACLES, arena, getChampion, rules, type OnHit } from "@smash/content";
import type { Ctx } from "./context.ts";
import { spikedWall, wallPenetration } from "./floor.ts";
import { obstacleDistance, obstaclePenetration, reach, resolveSolid } from "./geometry.ts";
import { surfaceAt } from "./surfaces.ts";
import { nearestRepeater, popDouble, riderOf, sicCompanion, spillCompanion } from "./companions.ts";
import { mawTurns, mouthHurt, mouthOnDeath } from "./mouth.ts";
import { leavePerch, vault } from "./perch.ts";
import { shoveOutcome } from "./preview.ts";
import { abilityOf, championById, companionOf, creditOf, enemiesOf, isDouble, onField, effigyAbilityOf, isEffigy, unitById, type ChampionUnit, type CompanionUnit, type Forced, type MatchState, type Obstacle, type StatusState, type Unit } from "./state.ts";
import {
  addBarbs,
  addStacks,
  displacementFactor,
  applyStatus,
  barbStacks,
  applyStatuses,
  blocked,
  breakOnDamage,
  clearStatuses,
  damageDealt,
  damageTaken,
  endRoll,
  feedDoom,
  hasStatus,
  inBristleArc,
  isInvulnerable,
  isUnstoppable,
  removeStatus,
  snuffDoom,
  stanceAbility,
  statusOf,
  statusSlot,
  statusTime,
} from "./status.ts";

export type Target = Unit | "orb";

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
  /** A shot (updateProjectiles): an open maw swallows shots by its own rule, before they land (mouth.ts). */
  shot?: boolean;
  /**
   * It reaches a unit that is inside another (UnitBase.inside): what a Big Gulp does to those it holds, a blow passed
   * on to a rider. Anything else finds nobody there.
   */
  inside?: boolean;
}

const fighting = (ctx: Ctx): boolean => ctx.state.phase === "fight";

/** Units that crowd control can affect right now (not one inside another unit: nothing reaches it there). */
export const controllable = (u: Unit): boolean => !u.dead && u.inside < 0 && !isUnstoppable(u);

/**
 * Units that can be shoved, dragged or carried right now: controllable, not floating or up on a perch, and not held
 * overhead by somebody. An effigy is never moved.
 */
export const movable = (u: Unit): boolean =>
  controllable(u) && !hasStatus(u, "hover") && !isEffigy(u) && !hasStatus(u, "perch") && u.forced?.kind !== "carry";

/**
 * Whatever is carrying a champion ends, with no landing and no payoff: a shove or a drag, a leap, a charge, a scurry,
 * a roll, its own line reeling it in, a perch, a ricochet. For what puts it somewhere else all at once (swallowed,
 * rewound): it must not arrive there still in the middle of going somewhere.
 */
export function endMovement(ctx: Ctx, u: ChampionUnit): void {
  endRoll(ctx, u);
  u.forced = null;
  u.leap = null;
  u.dash = null;
  u.scurry = null;
  u.reel = null;
  u.recast = null;
  u.ricochet = null;
  leavePerch(ctx, u);
  u.mvx = u.mvz = 0;
}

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
  const healer = creditOf(ctx.state, source ?? undefined);
  // Health given back pays the healer's bar as damage does (rules.energy.perHeal).
  if (healer && u.kind === "champion" && healer.team === u.team) addEnergy(healer, healed * rules.energy.perHeal);
  ctx.events.push({ t: "heal", unit: u.id, source: healer?.id ?? -1, amount: healed, x: u.x, z: u.z });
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
  // An effigy takes nothing as a unit does: its owner's side strikes its victim through it, anyone else breaks wax.
  if (target !== "orb" && target.kind === "companion" && isEffigy(target)) return hurtEffigy(ctx, target, damage, source, opts);
  const credit = creditOf(state, source ?? undefined);
  const creditId = credit?.id ?? -1;
  const dot = !!opts.dot;
  const origin = opts.from ? { fromX: opts.from.x, fromZ: opts.from.z } : {};
  // A weakened unit's own blows land lighter, on whatever they land. What it has already set going (a burn, a zone,
  // a slam) is not a blow of its own any more.
  if (source && !dot && !opts.exact) damage *= damageDealt(source);
  // Inside another unit (swallowed, a rider on its host): out of the fight for everything that does not reach in.
  if (target !== "orb" && target.inside >= 0 && !opts.inside) return false;

  // A touch that deals nothing (a lullaby's circle, a vigil's slowing tick) is not a blow: it wakes nobody, breaks no
  // veil, is not turned by a parry and gives nobody away. What it carries (its statuses) still lands, unless the
  // target takes nothing at all.
  if (damage <= 0) {
    if (target === "orb") return state.orb.alive;
    // (Nor does a ground strike that deals nothing reach a perch: a circle that only puts a status on, a Paper Frog.)
    if (opts.ground && hasStatus(target, "perch")) return false;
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
  // Up on a perch, what strikes the ground does not reach (status `perch`).
  if (opts.ground && hasStatus(target, "perch")) return false;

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
    // A double is popped by anything that hurts it, whatever its health, and nothing is earned by it: no damage is
    // counted, no energy paid (the `double` command).
    if (isDouble(state, target)) {
      popDouble(ctx, target, creditId);
      return true;
    }
    target.hp -= damage;
    breakOnDamage(ctx, target, damage);
    events.push({ t: "damage", target: target.id, targetKind: "companion", source: creditId, amount: damage, absorbed: 0, reduced, x: target.x, z: target.z, dot, ...origin });
    if (credit && credit.team !== target.team) addEnergy(credit, damage * rules.energy.perCompanionDamage);
    if (target.hp <= 0) companionDie(ctx, target, credit);
    return true;
  }

  // Invulnerable (or braced): nothing gets through.
  if (isInvulnerable(target)) return false;

  // A fake-out turns what a parry turns: the blow lands on a double, and the champion was somewhere else.
  if (target.fakeOut && !dot && !opts.ground && source && source !== target) {
    fakeOutHit(ctx, target, source);
    return false;
  }

  // An open maw swallows a direct blow from in front that is not a shot (shots: mouth.ts mawCatch).
  if (!dot && !opts.ground && !opts.shot && source && source.team !== target.team && mawTurns(ctx, target, source, opts.from)) return false;

  // A ground strike comes from below: no stance turns it, a parry included.
  if (hasStatus(target, "counter") && !dot && !opts.ground && source && source !== target) {
    counterHit(ctx, target, source);
    return false;
  }

  // A hit in a bristling back is answered with a volley (units.ts fires it, on the stance's own clock).
  if (source && source.team !== target.team && inBristleArc(target, opts)) target.retaliate.pending = true;

  // A rider on it (the `ride` command) takes the damage in its host's place: the blow has landed (what it carries
  // still reaches the host), the health it takes is the rider's.
  // After the stances: a parry, an open maw or a fake-out of the host's turns the blow before the rider is asked.
  const rider = riderOf(state, target);
  if (rider) {
    hurt(ctx, rider, damage, source, { ...opts, exact: true, inside: true });
    return true;
  }

  let absorbed = 0;
  // A bubble closed on it takes the damage first, and bursts when it has taken its fill: the hold ends there.
  const bubble = statusOf(target, "bubble");
  if (bubble) {
    absorbed = Math.min(bubble.amount, damage);
    bubble.amount -= absorbed;
    damage -= absorbed;
    if (bubble.amount <= 0) removeStatus(ctx, target, "bubble", "broken");
  }
  const shield = statusOf(target, "shield");
  if (shield && shield.amount > 0) {
    const took = Math.min(shield.amount, damage);
    absorbed += took;
    shield.amount -= took;
    damage -= took;
    if (shield.amount <= 0) removeStatus(ctx, target, "shield", "broken");
  }
  // A direct hit or a blow shows where a veiled champion is; burns and zones do not. The ambush it was saving goes with it.
  if ((!dot || opts.blow) && hasStatus(target, "veil")) breakVeil(ctx, target, true);
  target.hp -= damage;
  // The heal cap follows the health down: what is lost beyond the margin is lost for the round.
  target.healCap = Math.min(target.healCap, Math.max(0, target.hp) + rules.healCap.margin);
  // What a shield took counts as damage taken, as it does for waking a sleeper.
  breakOnDamage(ctx, target, damage + absorbed);
  target.revealUntil = until;
  target.lastHurtAt = state.roundTime;
  events.push({ t: "damage", target: target.id, targetKind: "champion", source: creditId, amount: damage, absorbed, reduced, x: target.x, z: target.z, dot, ...origin });
  if (credit && credit !== target) addEnergy(credit, damage * rules.energy.perDamage);
  if (target.hp <= 0) {
    target.hp = 0;
    die(ctx, target);
  } else if (target.mouth) mouthHurt(ctx, target, damage + absorbed);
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
  const slot = statusSlot(t, "counter");
  removeStatus(ctx, t, "counter", "consumed");
  ctx.events.push({ t: "counter", unit: t.id, attacker: source.id });
  if (!a) return;
  // A counter that vaults (CounterAbility.vault) punishes nobody: it is over the attacker, and empowered when it lands.
  if (a.vault && slot) return vault(ctx, t, source, a, slot);
  applyStatus(ctx, t, { id: "empowered", duration: a.empowerDuration });
  if (!source.dead && Math.hypot(source.x - t.x, source.z - t.z) < a.punishRange) {
    applyOnHit(ctx, source, a.punish, t, t.x, t.z, { dot: true, blow: true });
    // Its hunter, if out, is set on whoever struck the stance from within reach (the champion behind a companion's blow).
    const attacker = source.kind === "companion" ? championById(ctx.state, source.owner) : source;
    if (a.sendsCompanion && attacker && !attacker.dead) sicCompanion(ctx, t, attacker);
  }
}

/**
 * A fake-out stance is struck (FakeOutAbility): the one that was hit pops, and the champion is somewhere else. With a
 * double out it was the double: the champion stands where its Double stood (failing that, the double nearest its
 * cursor), and that double is spent. With none it steps away toward its aim under a veil. Where the pop is, the
 * stance's cloud is left on the enemies around.
 */
function fakeOutHit(ctx: Ctx, t: ChampionUnit, source: Unit): void {
  const { state } = ctx;
  const slot = t.fakeOut!.slot;
  const a = abilityOf(t, slot);
  t.fakeOut = null;
  if (a?.kind !== "fakeOut") return;
  const x = t.x;
  const z = t.z;
  const pet = companionOf(state, t);
  const other = pet && !pet.dead && pet.echo > 0 ? pet : nearestRepeater(state, t, t.aim);
  if (other) {
    t.x = other.x;
    t.z = other.z;
    popDouble(ctx, other, -1, x, z);
  } else {
    const dx = t.aim.x - t.x;
    const dz = t.aim.z - t.z;
    const d = Math.hypot(dx, dz);
    const nx = d > 0.05 ? dx / d : Math.sin(t.face);
    const nz = d > 0.05 ? dz / d : Math.cos(t.face);
    const to = reach(state, t, { x: t.x + nx * a.step, z: t.z + nz * a.step }, a.step);
    const p = resolveSolid(state, to.x, to.z, t.radius);
    t.x = p.x;
    t.z = p.z;
    applyStatus(ctx, t, { id: "veil", duration: a.veil.duration }, { slot });
  }
  t.mvx = t.mvz = 0;
  ctx.events.push({ t: "fakeOut", unit: t.id, attacker: source.id, double: other?.id ?? -1, x, z, toX: t.x, toZ: t.z, abilityId: a.id });
  if (a.cloud) {
    // Not a hit: nothing to counter, only what the feathers leave on whoever stands in them.
    for (const e of enemiesOf(state, t.team)) {
      if (Math.hypot(e.x - x, e.z - z) < a.cloud.radius + e.radius * rules.areaBodyFactor) applyStatuses(ctx, e, a.cloud.status, { source: t });
    }
    ctx.events.push({ t: "puff", unit: t.id, x, z, radius: a.cloud.radius, abilityId: a.id });
  }
}

function companionDie(ctx: Ctx, c: CompanionUnit, credit: ChampionUnit | undefined): void {
  c.hp = 0;
  c.dead = true;
  c.inside = -1;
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
  // What its mouth held comes out; inside somebody else's, it lies where that one stands.
  mouthOnDeath(ctx, u);
  cancelCast(ctx, u);
  u.channel = null;
  u.forced = null;
  u.leap = null;
  u.dash = null;
  u.scurry = null;
  u.roll = null;
  u.retaliate = { pending: false, timer: 0 };
  u.brace = null;
  u.fakeOut = null;
  u.mirrors = 0;
  u.melt = null;
  u.perch = u.reel = u.recast = u.ricochet = null;
  dropCarried(ctx, u);
  clearStatuses(u);
  u.buffer = [];
  ctx.events.push({ t: "death", unit: u.id });
}

// ---------- an effigy (EffigyAbility, ADR 0033) ----------

/** The ability an effigy was raised by, and the champion it stands for while that champion lives. */
function effigyLink(ctx: Ctx, e: CompanionUnit): { share: number; victim: ChampionUnit } | null {
  const owner = championById(ctx.state, e.owner);
  const a = owner ? effigyAbilityOf(owner.champion) : undefined;
  const victim = championById(ctx.state, e.target);
  return a && victim && !victim.dead ? { share: a.share, victim } : null;
}

/**
 * Damage to an effigy. From its owner's side it lands on the victim instead, the ability's share of it, as the same
 * blow from the same side of the victim. From anybody else it takes the effigy's own health, and the victim feels
 * nothing; at none left the effigy is broken.
 */
function hurtEffigy(ctx: Ctx, e: CompanionUnit, damage: number, source: Unit | null, opts: HurtOptions): boolean {
  if (e.dead) return false;
  if (source && source.team === e.team) {
    // What is not a blow of theirs (a body they threw slamming into the wax) goes nowhere: the wax is theirs.
    if (opts.dot) return false;
    const link = effigyLink(ctx, e);
    if (!link) return false;
    const { victim, share } = link;
    const from = opts.from ? { x: opts.from.x + victim.x - e.x, z: opts.from.z + victim.z - e.z } : undefined;
    return hurt(ctx, victim, damage * share, source, { ...opts, ...(from ? { from } : {}) });
  }
  if (source && !opts.dot && !opts.exact) damage *= damageDealt(source);
  // A touch breaks nothing.
  if (damage <= 0) return true;
  if (!opts.exact) damage *= ctx.state.tuning.damage;
  e.hp -= damage;
  const origin = opts.from ? { fromX: opts.from.x, fromZ: opts.from.z } : {};
  ctx.events.push({ t: "damage", target: e.id, targetKind: "companion", source: creditOf(ctx.state, source ?? undefined)?.id ?? -1, amount: damage, absorbed: 0, reduced: 0, x: e.x, z: e.z, dot: !!opts.dot, ...origin });
  if (e.hp <= 0) {
    // Broken: gone from the field, with none of what a companion's death costs or gives.
    e.hp = 0;
    e.dead = true;
    ctx.events.push({ t: "effigy", unit: e.id, victim: e.target, x: e.x, z: e.z, phase: "break" });
  }
  return true;
}

/**
 * A hit on an effigy. Its owner's side: the whole hit lands on the victim where it stands (the share of its damage,
 * its statuses, and its shove or pull as the same displacement the effigy would have been given), and the result is
 * the victim's. Anybody else: only the damage, to the effigy.
 */
function hitEffigy(ctx: Ctx, e: CompanionUnit, onHit: OnHit, source: Unit | null, ox: number, oz: number, opts: HurtOptions): boolean {
  if (e.dead) return false;
  if (!source || source.team !== e.team) return hurt(ctx, e, onHit.damage, source, { ...opts, from: opts.from ?? { x: ox, z: oz } });
  const link = effigyLink(ctx, e);
  if (!link) return false;
  const { victim, share } = link;
  const dx = victim.x - e.x;
  const dz = victim.z - e.z;
  let hit: OnHit = { ...onHit, damage: onHit.damage * share };
  let fx = ox + dx;
  let fz = oz + dz;
  const k = onHit.knockback;
  if (k && k.over !== undefined) {
    // A throw over the thrower: the flight the effigy would have made (to the thrower and `over` past it), as a shove.
    const sx = source.x - e.x;
    const sz = source.z - e.z;
    const sd = Math.hypot(sx, sz) || 1;
    const { over, ...plain } = k;
    hit = { ...hit, knockback: { ...plain, distance: sd + over } };
    fx = victim.x - sx / sd;
    fz = victim.z - sz / sd;
  }
  const from = opts.from ? { x: opts.from.x + dx, z: opts.from.z + dz } : { x: fx, z: fz };
  return applyOnHit(ctx, victim, hit, source, fx, fz, { ...opts, from });
}

// ---------- a doom going off ----------

/**
 * A doom goes off on `u` (its time ran out, or it was `snuffed`): its damage, credited to the champion that put it on
 * (a blow that is not an attack: it cannot be countered). A doom that throws (StatusSpec.throws) also throws its
 * bearer straight away from where that champion stands at this moment, a slam as any shove; the throw needs the
 * champion alive and able to use its abilities then (not stunned, asleep, in fear or silenced): otherwise the doom
 * only burns.
 */
export function burstDoom(ctx: Ctx, u: Unit, s: StatusState, snuffed: boolean): void {
  const source = unitById(ctx.state, s.source) ?? null;
  if (!hurt(ctx, u, s.amount, source, { dot: true, blow: true })) return;
  const throws = s.throws && !u.dead && source && !source.dead && !blocked(source, "abilities") && movable(u) ? s.throws : undefined;
  ctx.events.push({ t: "doomBurst", unit: u.id, source: s.source, x: u.x, z: u.z, snuffed, thrown: !!throws, fromX: source?.x ?? u.x, fromZ: source?.z ?? u.z });
  if (!throws || !source) return;
  const dx = u.x - source.x;
  const dz = u.z - source.z;
  const d = Math.hypot(dx, dz);
  // Standing right on her there is no "away": thrown the way she faces.
  const nx = d > 1e-6 ? dx / d : Math.sin(source.face);
  const nz = d > 1e-6 ? dz / d : Math.cos(source.face);
  knock(ctx, u, nx, nz, throws.distance, throws.duration, source);
}

/** A champion holding a catch overhead (HeaveAbility) lets go of it without a throw: it stands where it was held. */
export function dropCarried(ctx: Ctx, u: ChampionUnit): void {
  if (!u.heave) return;
  const t = unitById(ctx.state, u.heave.target);
  if (t?.forced?.kind === "carry" && t.forced.source === u.id) t.forced = null;
  u.heave = null;
}

/**
 * `by` lifts `t` overhead for `time` seconds (HeaveAbility): it can do nothing, and goes where its carrier goes
 * (units.ts sets it there every tick). Returns whether it was caught: what cannot be moved cannot be lifted.
 */
export function carry(ctx: Ctx, t: Unit, by: ChampionUnit, time: number): boolean {
  if (!movable(t)) return false;
  clearGroundDash(ctx, t);
  t.forced = { vx: 0, vz: 0, time, total: time, kind: "carry", source: by.id, slamStun: 0, slamDamage: 0, through: by.id };
  cancelCast(ctx, t);
  // A channel that can be stopped ends in his hands (one that cannot is not caught at all).
  if (t.kind === "champion" && t.channel) {
    t.channel = null;
    ctx.events.push({ t: "channelEnd", unit: t.id });
  }
  return true;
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

/**
 * Knockback along (nx, nz). What it runs into on the way decides the end (BODY_IMPACT): something hard (stone,
 * concrete, a raised wall, a companion lying as cover, the arena wall) is a slam, something soft (wood) a bump, a
 * bumper throws it back.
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
  /** Carried rather than shoved (a charge): neither light, adrift nor the floor changes the distance. */
  carried = false,
  /** The body travels no further than this, whatever its light and the floor make of the distance (a tug that ends against its source). */
  limit = Infinity,
): void {
  if (!movable(t)) return;
  clearGroundDash(ctx, t);
  // Ice carries a shove further, mud cuts it short (the surface where the shove starts). A carry keeps pace with
  // the charge that carries it, so the floor does not change it.
  // Lune's light and adrift carry it further (rules.displacement), a charge's carry excepted.
  const lighter = carried ? 1 : displacementFactor(t);
  const d = Math.min(carried ? distance : distance * ctx.state.tuning.knockback * lighter * surfaceAt(ctx.state, t.x, t.z).knockback, limit);
  t.forced = {
    vx: (nx * d) / duration,
    vz: (nz * d) / duration,
    time: duration,
    total: duration,
    kind: "knock",
    source: creditOf(ctx.state, source ?? undefined)?.id ?? -1,
    slamStun: slamStun || rules.slam.stun,
    slamDamage,
    ...(carried ? { steady: true as const } : {}),
  };
  cancelCast(ctx, t);
}

/**
 * Yanks `t` toward the point, stopping `stopDistance` short of it. Pulls do not slam.
 * `source`: the champion who pulls (-1 when a champion pulls itself).
 * `anchor`: the one thing this pull does slam into (OnHit.pull.slamsIntoCompanion): the id of the puller's companion.
 */
export function pull(ctx: Ctx, t: Unit, toX: number, toZ: number, stopDistance: number, duration: number, source = -1, anchor = -1): void {
  if (!movable(t)) return;
  clearGroundDash(ctx, t);
  const dx = toX - t.x;
  const dz = toZ - t.z;
  const d = Math.hypot(dx, dz) || 1;
  const go = Math.max(0, d - stopDistance);
  t.forced = { vx: ((dx / d) * go) / duration, vz: ((dz / d) * go) / duration, time: duration, total: duration, kind: "pull", source, slamStun: 0, slamDamage: 0 };
  if (anchor >= 0) {
    t.forced.anchor = anchor;
    t.forced.slamStun = rules.slam.stun;
  }
  cancelCast(ctx, t);
}

/**
 * How far along its distance a shove is at `s` (0 to 1) of its duration (rules.shove): a cubic that leaves at slope
 * `launch` and arrives at slope 0, so 0 at 0 and 1 at 1 whatever `launch` is.
 */
export const shoveProgress = (s: number, launch = rules.shove.launch): number => {
  const c = Math.min(1, Math.max(0, s));
  return ((launch - 2) * c + (3 - 2 * launch)) * c * c + launch * c;
};

/** Advances a knockback/pull by one tick. */
export function moveForced(ctx: Ctx, t: Unit): void {
  const f = t.forced;
  if (!f) return;
  // The last step is cut to what is left, so a shove covers exactly the distance it was given.
  const dt = Math.min(ctx.dt, Math.max(0, f.time));
  // Seconds at the average speed this tick is worth: a knock eases out (rules.shove); a pull, a carry and a charge's
  // carry (`steady`, in front of the charger the whole way) keep pace.
  let worth = dt;
  if (f.kind === "knock" && !f.steady && f.total > 0) {
    const s0 = 1 - f.time / f.total;
    worth = (shoveProgress(s0 + dt / f.total) - shoveProgress(s0)) * f.total;
  }
  t.x += f.vx * worth;
  t.z += f.vz * worth;
  f.time -= ctx.dt;
  if (f.kind === "knock") {
    for (const o of ctx.state.obstacles) {
      const pen = obstaclePenetration(o, t.x, t.z, t.radius);
      if (!pen) continue;
      t.x += pen.nx * pen.depth;
      t.z += pen.nz * pen.depth;
      const impact = BODY_IMPACT[OBSTACLES[o.kind].body];
      if (impact === "bounce") bounceOffBumper(ctx, t, pen.nx, pen.nz, o);
      else if (impact === "bump") bump(ctx, t, pen.nx, pen.nz, o);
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
      // A body its own side throws into it breaks a jar that spills (the roll command's `spill`); anything else
      // takes the blow as a wall does.
      const owner = championById(ctx.state, u.owner);
      const spilled = !!owner && f.source >= 0 && source?.team === owner.team && spillCompanion(ctx, owner);
      if (!spilled) hurt(ctx, u, rules.impact.structureDamage, source, { dot: true, blow: true });
      // A curled-up hoglet is a spiked wall.
      slam(ctx, t, nx, nz, null, companionDefOf(ctx, u)?.cover?.spiked ? rules.spikes.slamDamage : 0);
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
  // A drag that slams into its puller's companion (OnHit.pull.slamsIntoCompanion): into it while it lies as cover, the
  // body is slammed there, as a shove into it would be, and the drag is over.
  const anchor = f.kind === "pull" && f.anchor !== undefined ? unitById(ctx.state, f.anchor) : undefined;
  if (anchor && anchor.kind === "companion" && !anchor.dead && anchor.mode === "cover" && anchor !== t) {
    const dx = t.x - anchor.x;
    const dz = t.z - anchor.z;
    const d = Math.hypot(dx, dz);
    const min = t.radius + anchor.radius;
    if (d < min) {
      const nx = d > 1e-4 ? dx / d : 1;
      const nz = d > 1e-4 ? dz / d : 0;
      t.x = anchor.x + nx * min;
      t.z = anchor.z + nz * min;
      const source = f.source >= 0 ? (unitById(ctx.state, f.source) ?? null) : null;
      hurt(ctx, anchor, rules.impact.structureDamage, source, { dot: true, blow: true });
      slam(ctx, t, nx, nz, null, companionDefOf(ctx, anchor)?.cover?.spiked ? rules.spikes.slamDamage : 0);
      return;
    }
  }
  if (f.time <= FORCED_EPS) {
    t.forced = null;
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

/**
 * What a shoved body does to the obstacle it runs into, slam or bump (rules.impact): it hurts it if it can break (a
 * crate, a wooden barrier, a raised wall), and sends a crate off the way the body was going, credited to the shover.
 * A crate only gets here through a bump today (it is soft: OBSTACLES.crate); the push stays shared so that a heavy
 * movable thing that slams would need no code of its own.
 */
function strikeObstacle(ctx: Ctx, o: Obstacle, nx: number, nz: number, f: Forced, source: Unit | null): void {
  damageObstacle(ctx, o, rules.impact.structureDamage);
  if (!OBSTACLES[o.kind].movable) return;
  o.vx -= nx * rules.impact.crateImpulse;
  o.vz -= nz * rules.impact.crateImpulse;
  o.pusher = f.source;
  o.pusherTeam = source ? source.team : -1;
}

/** Ends a shove that ran into something: the body stops dead. Returns the shove and whoever it is credited to. */
function stopShove(ctx: Ctx, t: Unit): { f: Forced; source: Unit | null } {
  const f = t.forced!;
  t.forced = null;
  return { f, source: f.source >= 0 ? (unitById(ctx.state, f.source) ?? null) : null };
}

/**
 * Shoved into something soft (BODY_IMPACT "bump": wood): the body stops against it, stumbles (rules.bump: a
 * fading slow and a little damage) and is not stunned by the bump. One rule for every shove: an ability's own slam
 * numbers and a Colosseum are for a slam. The thrower's quills are driven in all the same, with all they add: their
 * damage, and their stun, which is then the only stun there is.
 */
function bump(ctx: Ctx, t: Unit, nx: number, nz: number, o: Obstacle): void {
  const { f, source } = stopShove(ctx, t);
  const barbs = barbsDriven(ctx, t, f.source);
  strikeObstacle(ctx, o, nx, nz, f, source);
  ctx.events.push({ t: "bump", unit: t.id, obstacle: o.id, x: t.x - nx * t.radius, z: t.z - nz * t.radius, stacks: barbs.stacks });
  applyStatuses(ctx, t, rules.bump.status, { source });
  if (barbs.stun > 0) stun(ctx, t, barbs.stun * ctx.state.tuning.slamStun, source);
  hurt(ctx, t, rules.bump.damage + barbs.damage, source, { dot: true, blow: true });
}

/**
 * Shoved into something hard (BODY_IMPACT "slam"). `obstacle`: what the body was thrown into, or null for the
 * arena wall or a companion. `spiked`: extra damage of what it hit.
 */
function slam(ctx: Ctx, t: Unit, nx: number, nz: number, obstacle: Obstacle | null, spiked = 0): void {
  const { f, source } = stopShove(ctx, t);
  // The thrower's quills stuck in the body are driven in: a harder slam, a longer stun.
  const barbs = barbsDriven(ctx, t, f.source);
  // The body hurts what it is thrown into, if that can break (a raised wall).
  if (obstacle) strikeObstacle(ctx, obstacle, nx, nz, f, source);
  ctx.events.push({ t: "slam", unit: t.id, x: t.x - nx * t.radius, z: t.z - nz * t.radius, stacks: barbs.stacks });
  stun(ctx, t, (f.slamStun + barbs.stun) * ctx.state.tuning.slamStun, source);
  // Inside a Colosseum the wall hits back harder.
  let factor = 1;
  for (const a of ctx.state.arenas) if (Math.hypot(t.x - a.x, t.z - a.z) < a.radius) factor = Math.max(factor, a.slamMultiplier);
  const spikes = obstacle && OBSTACLES[obstacle.kind].spiked ? rules.spikes.slamDamage : spiked;
  hurt(ctx, t, (rules.slam.damage + f.slamDamage + spikes + barbs.damage) * factor, source, { dot: true, blow: true });
}

/**
 * A body set down where something solid stands (FoldOverAbility: its mirror place was inside a wall) is slammed where
 * it is put, beside it: the rule's damage, and the rule's stun on top of whatever stun already holds it (rules.slam).
 * Credited to `source`. Not a shove: no quills are driven in, and what it was put beside takes nothing.
 */
export function slamInPlace(ctx: Ctx, t: Unit, source: Unit | null): void {
  ctx.events.push({ t: "slam", unit: t.id, x: t.x, z: t.z, stacks: 0 });
  stun(ctx, t, statusTime(t, "stun") + rules.slam.stun * ctx.state.tuning.slamStun, source);
  hurt(ctx, t, rules.slam.damage, source, { dot: true, blow: true });
}

/**
 * What a body put down at (x, z) would stand inside (FoldOverAbility), as a shove into it would end (BODY_IMPACT):
 * "slam" for something hard (stone, a raised wall, a companion lying as cover, the arena wall), the obstacle itself
 * for something light (wood gives: a bump), null for nothing a body is hurt by (open floor, a bumper, the orb).
 * Something hard wins over wood beside it.
 */
export function standsIn(state: MatchState, x: number, z: number, radius: number, skipUnitId: number): "slam" | Obstacle | null {
  if (wallPenetration(state, x, z, arena.wallMargin)) return "slam";
  let light: Obstacle | null = null;
  for (const o of state.obstacles) {
    if (!obstaclePenetration(o, x, z, radius)) continue;
    const impact = BODY_IMPACT[OBSTACLES[o.kind].body];
    if (impact === "slam") return "slam";
    if (impact === "bump") light ??= o;
  }
  for (const u of state.units) {
    if (u.kind !== "companion" || u.dead || u.mode !== "cover" || u.id === skipUnitId) continue;
    if (Math.hypot(x - u.x, z - u.z) < u.radius + radius) return "slam";
  }
  return light;
}

/**
 * A body set down where something light stands (wood, a crate) stumbles beside it as one shoved into it would
 * (rules.bump): the fading slow and the bump's damage, no stun. Not a shove: the wood takes nothing and no crate moves.
 */
export function bumpInPlace(ctx: Ctx, t: Unit, o: Obstacle, source: Unit | null): void {
  ctx.events.push({ t: "bump", unit: t.id, obstacle: o.id, x: t.x, z: t.z, stacks: 0 });
  applyStatuses(ctx, t, rules.bump.status, { source });
  hurt(ctx, t, rules.bump.damage, source, { dot: true, blow: true });
}

/** What the quills `thrower` left in `t` add to a slam or a bump (Champion.barbs), spending them; nothing when there are none. */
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
  if (target !== "orb" && target.kind === "companion" && isEffigy(target)) return hitEffigy(ctx, target, onHit, source, ox, oz, opts);
  if (!hurt(ctx, target, onHit.damage, source, { ...opts, from: opts.from ?? { x: ox, z: oz } })) return false;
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
  applyStatuses(ctx, target, onHit.status, { source });
  // A blow that heals whoever dealt it (OnHit.healsCaster): only off an enemy champion.
  if (onHit.healsCaster && target.kind === "champion") {
    const dealer = creditOf(ctx.state, source ?? undefined);
    if (dealer && dealer.team !== target.team) heal(ctx, dealer, onHit.healsCaster, dealer);
  }
  // Before the shove: a slam it ends in drives in the quill this hit just left, too.
  if (onHit.barbs && !opts.noBarbs) addBarbs(ctx, target, onHit.barbs, source);
  // Before the shove: the light this hit leaves already carries it.
  if (onHit.light) {
    const on = addStacks(ctx, target, "light", 1, onHit.light.maxStacks, onHit.light.duration, source);
    if (on) ctx.events.push({ t: "lighten", unit: target.id, source: on.owner, stacks: on.stacks });
  }
  // A doom its own champion put on the target: fed by this hit, or snuffed (it goes off now, and may throw).
  if (onHit.feedsDoom) feedDoom(ctx, target, onHit.feedsDoom, source);
  if (onHit.snuffsDoom) snuffDoom(ctx, target, source);
  if (onHit.pull) {
    const puller = creditOf(ctx.state, source ?? undefined);
    // The puller's own companion is the one thing a pull that asks for it slams into.
    const anchor = onHit.pull.slamsIntoCompanion && puller ? puller.companion : -1;
    pull(ctx, target, ox, oz, onHit.pull.stopDistance, onHit.pull.duration, puller?.id ?? -1, anchor);
  }
  if (onHit.knockback) {
    const dx = target.x - ox;
    const dz = target.z - oz;
    const d = Math.hypot(dx, dz) || 1;
    const k = onHit.knockback;
    const far = shoveDistance(k, d);
    if (k.over !== undefined && source) {
      // A throw over the source: toward it, through it (a shove passes bodies), to land `over` behind it.
      const sx = source.x - target.x;
      const sz = source.z - target.z;
      const sd = Math.hypot(sx, sz) || 1;
      // Thrown, not shoved: it lands where the throw says whatever its light and the floor (as a charge carries).
      if (movable(target)) {
        knock(ctx, target, sx / sd, sz / sd, sd + k.over, k.duration, source, k.slamStun, k.slamDamage, true);
        if (target.forced) target.forced.through = source.id;
      }
    } else if (k.toward) {
      // A tug: back the way the blow came, and no further than up against whoever dealt it.
      const gap = source ? Math.max(0, Math.hypot(target.x - source.x, target.z - source.z) - target.radius - source.radius) : Infinity;
      knock(ctx, target, -dx / d, -dz / d, far, k.duration, source, k.slamStun, k.slamDamage, false, gap);
    } else knock(ctx, target, dx / d, dz / d, far, k.duration, source, k.slamStun, k.slamDamage);
  }
  // The blow points its champion's hunter at whoever it hit.
  if (onHit.sendsCompanion && source?.kind === "champion" && !target.dead) sicCompanion(ctx, source, target);
  if (onHit.wallThrow) {
    // A shove that needs a wall: thrown to what is solid behind it along the blow, or not moved at all.
    const w = onHit.wallThrow;
    const dx = target.x - ox;
    const dz = target.z - oz;
    const d = Math.hypot(dx, dz) || 1;
    if (movable(target) && shoveOutcome(ctx.state, target, dx / d, dz / d, w.reach, true).slam) knock(ctx, target, dx / d, dz / d, w.reach, w.reach / w.speed, source, 0, 0, true);
    else applyStatuses(ctx, target, w.otherwise, { source });
  }
  return true;
}

// ---------- obstacles taking damage ----------

/**
 * What can be broken (OBSTACLES: `breaks`): everything wooden (crates, barrels and wooden barriers, gone for the round)
 * and walls raised by an ability. Stone, concrete and spiked walls stand (ADR 0016).
 */
export const breakable = (o: Obstacle): boolean => OBSTACLES[o.kind].breaks;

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

/**
 * Everything `team` can damage: living enemy champions and companions on the field (not inside another unit), plus the orb. And its own side's effigy: what
 * the team does to that is done to the enemy it stands for (hitEffigy).
 */
export function hittables(ctx: Ctx, team: 0 | 1): Target[] {
  const list: Target[] = ctx.state.units.filter((u) => onField(u) && (u.team !== team || isEffigy(u)));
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
