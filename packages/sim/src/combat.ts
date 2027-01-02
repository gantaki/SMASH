// Damage, status effects and forced movement. Every hit in the game goes through hurt(). What a shove ends in when it
// runs into something solid is impact.ts.

import { getChampion, COOLDOWN_SLOTS, OBSTACLES, STATUSES, arena, rules, type AbilitySlot, type ObstacleKind, type OnHit, type StatusSpec } from "@smash/content";
import { recordContact } from "./stats.ts";
import type { Ctx } from "./context.ts";
import { obstacleDistance, reach, resolveSolid } from "./geometry.ts";
import { arenaOf } from "./floor.ts";
import { surfaceAt } from "./surfaces.ts";
import { nearestRepeater, popDouble, riderOf } from "./companions.ts";
import { onLine } from "./fling.ts";
import { shoveImpact } from "./impact.ts";
import { drawBlood } from "./blood.ts";
import { endLunge } from "./possess.ts";
import { drip } from "./vein.ts";
import { breakJar, jarCommand } from "./jar.ts";
import { mawTurns, mouthHurt, mouthOnDeath } from "./mouth.ts";
import { dropEssence } from "./objectives.ts";
import { leavePerch, vault } from "./perch.ts";
import { shoveOutcome } from "./preview.ts";
import { isImmaterial } from "./immaterial.ts";
import { contactAt, coverContact, shoveImpacts } from "./solids.ts";
import { abilityOf, championById, companionOf, creditOf, enemiesOf, isDouble, onField, effigyAbilityOf, isEffigy, raised, unitById, type ChampionUnit, type CompanionUnit, type MatchState, type Obstacle, type StatusState, type Unit } from "./state.ts";
import {
  addBarbs,
  addStacks,
  adriftFactor,
  litDistance,
  applyStatus,
  applyStatuses,
  blocked,
  breakOnDamage,
  clearStatuses,
  damageDealt,
  damageTaken,
  endRoll,
  doomOf,
  feedDoom,
  hasStatus,
  inBlockArc,
  inBristleArc,
  isInvulnerable,
  isUnstoppable,
  removeStatus,
  snuffDoom,
  prolongStatus,
  stanceAbility, storeStopped,
  statFactor,
  statusOf,
  statusStrength,
  statusSlot,
} from "./status.ts";

export type Target = Unit | "orb";

/** A forced movement with less than this left is over (numerical: 0.2 s is not a whole number of ticks in floating point). */
const FORCED_EPS = 1e-9;
const clearGroundDash = (ctx: Ctx, t: Unit): void => {
  if (t.kind === "champion") {
    t.dash = null;
    t.scurry = null;
    endLunge(t);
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
   * The blow comes at the target from its dealer along a line (a shot, a cone or a strike in front, a charge, a roll,
   * a slide, a throw), not out of an area round a point (a nova, a burst, a blast). Its shove then breaks through a
   * counter stance (`pierces`, set by applyOnHit): docs/MECHANICS.md "Counters and stances".
   */
  directed?: boolean;
  /** A directed blow that shoves (applyOnHit): a counter or a fake-out it meets is broken, and the blow lands whole. */
  pierces?: boolean;
  /** The ability whose hit it is, reported in the damage event for presentation (voice lines and impact sounds). */
  ability?: string;
  /** Attribution for a delayed effect without changing its existing presentation or sound. */
  metric?: string;
  /** A touch that deals nothing but takes hold of its target (a lunge into a body): what turns a blow turns it too. */
  grasps?: boolean;
  /** Visual identity for abilities that have separate contact audio and damage accounting. */
  impactId?: string;
  release?: number;
  /** A shot that went through a gate pair: its pull drags the target back through it (`pull`'s `via`). */
  via?: PullVia;
  /**
   * It reaches a unit that is inside another (UnitBase.inside): what a Big Gulp does to those it holds, a blow passed
   * on to a rider. Anything else finds nobody there.
   */
  inside?: boolean;
  /**
   * The unit a status of this hit that walks its bearer (a fear) walks it from, in place of the champion credited
   * (ApplyOptions.from): a burst round Efua's hanging Spirit.
   */
  walksFrom?: Unit;
}

const fighting = (ctx: Ctx): boolean => ctx.state.phase === "fight";

/** Units that crowd control can affect right now (not one inside another unit: nothing reaches it there). */
export const controllable = (u: Unit): boolean => !u.dead && u.inside < 0 && !isUnstoppable(u);

/**
 * Units that can be shoved, dragged or carried right now: controllable, not floating or up on a perch, and not held
 * overhead by somebody. An effigy is never moved.
 */
export const movable = (u: Unit): boolean => movableOffPerch(u) && !hasStatus(u, "perch");
/** `movable` but for the perch: what its own line, which lets go of the perch, can still move (perch.ts reel). */
export const movableOffPerch = (u: Unit): boolean => controllable(u) && !hasStatus(u, "hover") && !isEffigy(u) && u.forced?.kind !== "carry";

/**
 * Whatever is carrying a champion ends, with no landing and no payoff: a shove or a drag, a leap, a charge, a scurry,
 * a roll, its own line reeling it in, a perch; and its line holding its companion before a fling. For what puts it somewhere else all at once (swallowed,
 * rewound): it must not arrive there still in the middle of going somewhere.
 */
export function endMovement(ctx: Ctx, u: ChampionUnit): void {
  endRoll(ctx, u);
  u.forced = null;
  u.leap = null;
  u.dash = null;
  u.scurry = null;
  endLunge(u);
  u.reel = null;
  u.recast = null;
  u.reappear = null;
  // A line holding its own companion lets go (CompanionInteraction `fling`).
  u.yank = null;
  // A chain of swings is broken by it too (ConeAbility.combo).
  u.weapon.chain = 0;
  leavePerch(ctx, u);
  u.mvx = u.mvz = 0;
}

export function cancelCast(ctx: Ctx, u: Unit, reason: "cancelled" | "interrupted" | "replaced" = "interrupted", by?: number): void {
  if (u.kind !== "champion" || !u.cast) return;
  const a = abilityOf(u, u.cast.slot);
  ctx.events.push({ t: "castCancel", unit: u.id, slot: u.cast.slot, abilityId: a?.id ?? "", reason, ...(by !== undefined ? { by } : {}) });
  u.cast = null;
}

/**
 * A channel ends, cut short (no finale): what forced movement does to it. One that cannot be stopped never gets here,
 * as its champion cannot be moved (`movable`).
 */
export function breakChannel(ctx: Ctx, u: Unit, by: number): void {
  if (u.kind !== "champion" || !u.channel) return;
  u.channel = null;
  ctx.events.push({ t: "channelEnd", unit: u.id, by });
}

export function addEnergy(u: ChampionUnit, amount: number): void {
  u.energy = Math.min(rules.energy.max, u.energy + amount);
}

/**
 * Restores health, up to the champion's heal cap (rules.healCap): damage takes the cap down with it, so a heal gives
 * back only part of what was lost. Returns how much was actually healed.
 */
export function heal(ctx: Ctx, u: Unit, amount: number, source: Unit | null, slot?: AbilitySlot | null): number {
  if (u.dead || amount <= 0 || !fighting(ctx)) return 0;
  // Reduce the healer's output before the cap. Incoming heals from other sources are unaffected.
  if (source) amount *= statFactor(source, "healingDealt");
  const healed = Math.min(amount, (u.kind === "champion" ? u.healCap : u.maxHp) - u.hp);
  if (healed <= 0) return 0;
  u.hp += healed;
  const healer = creditOf(ctx.state, source ?? undefined);
  // Health given back pays the healer's bar as damage does (rules.energy.perHeal).
  if (healer && u.kind === "champion" && healer.team === u.team) addEnergy(healer, healed * rules.energy.perHeal);
  if (slot === "ultimate" && healer && u.kind === "champion" && healer.team === u.team && ctx.state.config.mode !== "training") {
    const row = ctx.state.stats.players.find(p => p.unit === healer.id);
    if (row) row.ultimateHealing += healed;
  }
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
  const metric = opts.metric ?? opts.ability;
  const ability = opts.ability ? { abilityId: opts.ability } : {};
  // A weakened unit's own blows land lighter, on whatever they land. What it has already set going (a burn, a zone,
  // a slam) is not a blow of its own any more.
  if (source && !dot && !opts.exact) damage *= damageDealt(source);
  // Inside another unit (swallowed, a rider on its host): out of the fight for everything that does not reach in.
  if (target !== "orb" && target.inside >= 0 && !opts.inside) return false;

  // Ground hits, including control without damage, pass under a perch. (Who is in a jump is out of reach of everything.)
  if (opts.ground && target !== "orb" && hasStatus(target, "perch")) return false;
  // A raised shield (BlockAbility) stops a direct hit from in front whole, before anything else is asked: no damage,
  // nothing it carries (a status, a shove, a pull), a touch that deals nothing included. A blow is punished.
  if (source && target !== "orb" && target.kind === "champion" && source.team !== target.team && !target.dead && inBlockArc(target, opts)) {
    shieldHit(ctx, target, source, !opts.shot, opts.exact ? damage : damage * state.tuning.damage);
    return false;
  }
  // A touch that deals nothing (a lullaby's circle, a vigil's slowing tick) is not a blow: it wakes nobody, breaks no
  // veil, is not turned by a parry and gives nobody away. What it carries (its statuses) still lands, unless the
  // target takes nothing at all.
  if (opts.pierces && !dot && !opts.ground && source && target !== "orb" && target.kind === "champion" &&
      target !== source && !target.dead && !isInvulnerable(target) && (target.fakeOut || hasStatus(target, "counter"))) {
    breakCounter(ctx, target, source);
  }
  if (damage <= 0) {
    if (target === "orb") return state.orb.alive;
    if (target.dead || isInvulnerable(target)) return false;
    if (opts.grasps && source && target.kind === "champion" && source.team !== target.team) {
      if (target.fakeOut) {
        fakeOutHit(ctx, target, source);
        return false;
      }
      if (mawTurns(ctx, target, source, opts.from)) return false;
      if (hasStatus(target, "counter")) {
        counterHit(ctx, target, source);
        return false;
      }
    }
    if (metric && credit && target.kind === "champion") recordContact(state, credit, target, metric, 0, opts.release);
    return true;
  }
  // The training range's damage multiplier, after that test: at 0% a blow is still a blow (it breaks a veil, wakes a
  // sleeper, can be parried), it only takes no health.
  if (!opts.exact) damage *= state.tuning.damage;

  if (target === "orb") {
    const orb = state.orb;
    if (!orb.alive) return false;
    orb.hp -= damage;
    orb.lastHitter = creditId;
    events.push({ t: "damage", target: -1, targetKind: "orb", source: creditId, amount: damage, absorbed: 0, reduced: 0, x: orb.x, z: orb.z, dot, ...origin, ...ability });
    if (orb.hp <= 0) breakOrb(ctx);
    return true;
  }

  if (target.dead) return false;

  // Fog of war: a hit gives away both ends of it for a moment. A countered or braced hit still shows the attacker.
  const until = state.roundTime + rules.vision.revealTime;
  if (!dot) for (const who of [source, credit]) if (who) who.revealUntil = until;

  // Invulnerable (or braced): nothing gets through. Nor to a companion on its owner's line for a fling (fling.ts).
  if (target.kind === "companion" && (isInvulnerable(target) || onLine(state, target))) return false;

  // Damage reduction (a guard, a bristling back): what is left of the hit is what everything below works with.
  const full = damage;
  // (Read before the blow: it may end with it.)
  const pact = target.kind === "champion" ? statusOf(target, "pact") : undefined;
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
    // Energy is paid for the health the blow takes, not for what it would have taken past the last of it.
    const taken = Math.min(damage, Math.max(0, target.hp));
    target.hp -= damage;
    breakOnDamage(ctx, target, damage);
    events.push({ t: "damage", target: target.id, targetKind: "companion", source: creditId, amount: damage, absorbed: 0, reduced, x: target.x, z: target.z, dot, ...origin, ...ability });
    if (credit && credit.team !== target.team) addEnergy(credit, taken * rules.energy.perCompanionDamage);
    if (target.hp <= 0) companionDie(ctx, target, credit);
    return true;
  }

  // Invulnerable (or braced): nothing gets through.
  if (isInvulnerable(target)) return false;

  // A fake-out turns what a counter turns: the blow lands on a double, and the champion was somewhere else.
  if (target.fakeOut && !dot && !opts.ground && source && source !== target) {
    fakeOutHit(ctx, target, source);
    return false;
  }

  // An open maw swallows a direct blow from in front that is not a shot (shots: mouth.ts mawCatch).
  if (!dot && !opts.ground && !opts.shot && source && source.team !== target.team && mawTurns(ctx, target, source, opts.from)) return false;

  // A ground strike comes from below: no stance turns it, a counter included (and it stays up: what it carries lands).
  if (hasStatus(target, "counter") && !dot && !opts.ground && source && source !== target) {
    counterHit(ctx, target, source);
    return false;
  }

  // A hit in a bristling back is answered with a volley (units.ts fires it, on the stance's own clock).
  if (source && source.team !== target.team && inBristleArc(target, opts)) target.retaliate.pending = true;

  // A direct hit or a blow shows where a veiled champion is; burns and zones do not. The ambush it was saving stays (`breakVeil`).
  if ((!dot || opts.blow) && hasStatus(target, "veil")) breakVeil(ctx, target);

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
  const bubbleAbsorbed = absorbed;
  const shield = statusOf(target, "shield");
  const shieldOwner = shield?.source;
  if (shield && shield.amount > 0) {
    const took = Math.min(shield.amount, damage);
    absorbed += took;
    shield.amount -= took;
    damage -= took;
    if (shield.amount <= 0) {
      const giver = shield.slot && shieldOwner === target.id ? abilityOf(target, shield.slot) : undefined;
      removeStatus(ctx, target, "shield", "broken");
      if (giver?.kind === "brace" && giver.empowerOnBreak) {
        target.weapon.power = "primary";
        target.weapon.charge = 0;
      }
    }
  }
  // Past the barriers, what is left is made less by an ally's link (BuffAbility.ward), then shared with a disc close by.
  const beforeCover = damage;
  const guard = coverOwner(ctx, target);
  if (guard && target.cover) damage *= 1 - target.cover.share;
  const disc = damage > 0 ? shareWithDisc(ctx, target, damage, credit) : undefined;
  if (disc) damage -= disc.took;
  const saver = guard?.id ?? disc?.owner;
  // Energy is paid for the health the blow takes: a killing blow pays for what was left, not for its whole size.
  const taken = Math.min(damage, Math.max(0, target.hp));
  target.hp -= damage;
  if (credit && metric) recordContact(state, credit, target, metric, taken + absorbed, opts.release);
  // A save is the final ally barrier that changed this hit from lethal to survivable.
  // Never infer a save from overhealing, a self shield, enemy bubbles or a later death.
  if (target.hp > 0 && state.config.mode !== "training") {
    const blocked = absorbed - bubbleAbsorbed;
    const giver = beforeCover - damage >= target.hp ? saver
      : saver === undefined && blocked >= target.hp ? shieldOwner
      : saver === undefined && !inBristleArc(target, opts) && reduced >= target.hp + (shield?.amount ?? 0) + (bubble?.amount ?? 0) ? statusOf(target, "guard")?.source : undefined;
    if (giver !== undefined && giver !== target.id && championById(state, giver)?.team === target.team) {
      const row = state.stats.players.find(p => p.unit === giver);
      if (row) row.saves++;
    }
  }
  // The heal cap follows the health down: what is lost beyond the margin is lost for the round.
  target.healCap = Math.min(target.healCap, Math.max(0, target.hp) + rules.healCap.margin);
  // What a shield took counts as damage taken, as it does for waking a sleeper.
  breakOnDamage(ctx, target, damage + absorbed);
  target.revealUntil = until;
  target.lastHurtAt = state.roundTime;
  // An open wound (status `wound`): whoever struck it drinks a share of the health the blow took.
  const wound = !dot && credit && credit.team !== target.team ? statusStrength(target, "wound") : 0;
  if (wound > 0) heal(ctx, credit!, taken * wound, credit!);
  // And whoever struck feeds the one its vein holds (VeinAbility).
  if (!dot && credit?.vein && credit.team !== target.team) drip(ctx, credit, target.id);
  // A delayed blast can have its centre exactly on the victim. Preserve its identity without
  // retriggering the voice and hit sounds attached to abilityId, or promoting DoT ticks.
  const impactId = opts.impactId ?? opts.metric
    ?? (source?.kind === "companion" && credit && !isDouble(state, source) ? abilityOf(credit, "companion")?.id : undefined);
  const impact = !dot && !opts.ability && impactId ? { impactId } : {};
  events.push({ t: "damage", target: target.id, targetKind: "champion", source: creditId, amount: damage, absorbed,
    ...(bubbleAbsorbed ? { bubbleAbsorbed } : {}), reduced, x: target.x, z: target.z, dot, ...origin, ...ability, ...impact });
  if (credit && credit !== target) addEnergy(credit, taken * rules.energy.perDamage);
  if (target.hp <= 0) {
    target.hp = 0;
    die(ctx, target);
  } else if (target.mouth) mouthHurt(ctx, target, damage + absorbed);
  // Last, the blow over: a blood pact turns its share back on whoever struck.
  if (pact && !dot && source && source.team !== target.team) turnBack(ctx, target, source, full * pact.amount, pact.source);
  return true;
}

/**
 * A blood pact (status `pact`) sends `amount` of a blow back: `source` takes it, as it came (no stance turns it, and it
 * is not turned back again), credited to the champion who made the pact, who is healed by as much if somebody else wears it.
 */
function turnBack(ctx: Ctx, bearer: ChampionUnit, source: Unit, amount: number, maker: number): void {
  const giver = championById(ctx.state, maker);
  if (!giver) return;
  ctx.events.push({ t: "pactTurn", unit: bearer.id, to: source.id, by: giver.id, x: bearer.x, z: bearer.z });
  const hurtBack = hurt(ctx, source, amount, giver, { dot: true, exact: true, from: { x: bearer.x, z: bearer.z } });
  // (Worn by its maker it only turns the share: a guard, a blow and a heal at once was every trade won.)
  if (hurtBack && bearer !== giver) heal(ctx, giver, amount, giver);
}

/** Revealing a champion leaves the weapon charged. */
export function breakVeil(ctx: Ctx, u: ChampionUnit): void {
  if (!hasStatus(u, "veil")) return;
  removeStatus(ctx, u, "veil", "broken");
  ctx.events.push({ t: "unveil", unit: u.id });
}

/** A counter stance (a counter, a fake-out) broken through by a directed shove: over, with nothing turned or answered. */
function breakCounter(ctx: Ctx, t: ChampionUnit, source: Unit): void {
  t.fakeOut = null;
  removeStatus(ctx, t, "counter", "broken");
  ctx.events.push({ t: "counterBroken", unit: t.id, attacker: source.id });
}

function counterHit(ctx: Ctx, t: ChampionUnit, source: Unit): void {
  const a = stanceAbility(t, "counter");
  const slot = statusSlot(t, "counter");
  removeStatus(ctx, t, "counter", "consumed");
  ctx.events.push({ t: "counter", unit: t.id, attacker: source.id });
  if (!a) return;
  // The caster earns the response on the block, even if the punishment comes later.
  applyStatuses(ctx, t, a.answered, { source: t });
  // A counter that vaults (CounterAbility.vault) punishes nobody: it is over the attacker, and empowered when it lands.
  if (a.vault && slot) return vault(ctx, t, source, a, slot);
  if (a.knot && slot && t.kind === "champion" && t.sewing && !source.dead) {
    const limit = Math.hypot(source.x - t.x, source.z - t.z) + a.knot.distance;
    t.sewing.knot = { slot, target: source.id, limit, left: a.knot.duration };
    return;
  }
  if (!source.dead && Math.hypot(source.x - t.x, source.z - t.z) < a.punishRange) {
    applyOnHit(ctx, source, a.punish, t, t.x, t.z, { dot: true, blow: true });
  }
}

/**
 * A raised shield takes a direct hit from in front (BlockAbility): stopped whole, the stance stays up. A blow that is
 * not a shot gets its dealer the stance's `punish` (which may send the champion's hunter after it); with `punishShots`
 * a shot's dealer gets it too. With `stores`, the `damage` stopped is counted toward the shield it leaves.
 */
function shieldHit(ctx: Ctx, t: ChampionUnit, source: Unit, blow: boolean, damage: number): void {
  ctx.events.push({ t: "shieldBlock", unit: t.id, attacker: source.id, blow });
  const a = stanceAbility(t, "block");
  if (a?.stores) storeStopped(t, damage);
  if (!a?.punish || (!blow && !a.punishShots) || source.dead) return;
  applyOnHit(ctx, source, a.punish, t, t.x, t.z, { dot: true, blow: true });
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
    // She stands where it stood: a split's slide (the double command's `split`) is over.
    if (t.scurry && abilityOf(t, t.scurry.slot)?.kind === "companionCommand") t.scurry = null;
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
  // A jar broken spills, and lets out whoever hid in it: stunned when an enemy broke it, not by the arena (jar.ts).
  const owner = championById(ctx.state, c.owner);
  if (!c.dead && !isEffigy(c) && owner && jarCommand(owner) && companionOf(ctx.state, owner) === c) breakJar(ctx, c, !credit || credit.team === owner.team, credit);
  c.hp = 0;
  c.dead = true;
  c.inside = -1;
  clearStatuses(c);
  c.respawn = (owner && companionOf(ctx.state, owner) === c ? getChampion(owner.champion).companion?.respawn : undefined) ?? rules.companion.respawn;
  c.forced = null;
  c.target = -1;
  ctx.events.push({ t: "companionDeath", unit: c.id, killer: credit?.id ?? -1 });
  if (credit && credit.team !== c.team) {
    addEnergy(credit, rules.companion.killEnergy);
    ctx.events.push({ t: "energy", unit: credit.id, amount: rules.companion.killEnergy });
  }
}

/** Training's Kill Opponent uses the usual death and directional ragdoll, even through a shield or stance. */
export function strikeDown(ctx: Ctx, u: ChampionUnit, player: ChampionUnit): void {
  ctx.events.push({ t: "damage", target: u.id, targetKind: "champion", source: player.id, amount: u.hp, absorbed: 0, reduced: 0,
    x: u.x, z: u.z, fromX: player.x, fromZ: player.z, dot: false });
  u.hp = 0;
  die(ctx, u);
}

function die(ctx: Ctx, u: ChampionUnit): void {
  u.dead = true;
  u.deadTime = 0;
  // Its energy is left lying for its team-mates, if any still stand (objectives.ts).
  dropEssence(ctx, u);
  // What its mouth held comes out; inside somebody else's, it lies where that one stands.
  mouthOnDeath(ctx, u);
  cancelCast(ctx, u);
  u.channel = null;
  u.forced = null;
  u.leap = null;
  u.dash = null;
  u.scurry = null;
  u.possess = null;
  u.vein = null;
  u.blood = { charges: 0, time: 0 };
  u.roll = null;
  u.retaliate = { pending: false, timer: 0 };
  u.brace = null;
  u.fakeOut = null;
  u.mirrors = 0;
  u.reappear = null;
  u.melt = null;
  u.perch = u.reel = u.recast = null;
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
 * An effigy is gone from the field (EffigyAbility), and its hold on its victim with it: what it holds the victim with
 * comes off, unless somebody else has put on a longer one.
 */
export function endEffigy(ctx: Ctx, e: CompanionUnit, phase: "break" | "end" | "snap"): void {
  if (e.dead) return;
  e.dead = true;
  const owner = championById(ctx.state, e.owner);
  const victim = championById(ctx.state, e.target);
  for (const id of (owner && effigyAbilityOf(owner.champion)?.holds) ?? []) {
    if (victim && (statusOf(victim, id)?.time ?? 0) <= Math.max(0, e.modeTime) + ctx.dt * 2) removeStatus(ctx, victim, id, "consumed");
  }
  ctx.events.push({ t: "effigy", unit: e.id, victim: e.target, x: e.x, z: e.z, phase });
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
    endEffigy(ctx, e, "break");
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
 * (a blow that is not an attack: it cannot be countered). A doom that drains (StatusSpec.drain) heals that champion a
 * share of it, if it is alive and the damage landed.
 */
export function burstDoom(ctx: Ctx, u: Unit, s: StatusState, snuffed: boolean): void {
  const source = unitById(ctx.state, s.source) ?? null;
  if (!hurt(ctx, u, s.amount, source, { dot: true, blow: true })) {
    // Outlived: invulnerable, braced or immaterial (a leap, a blink, a melt) as it went off, its bearer takes nothing,
    // nobody is healed, and both sides are shown the candle go out (ADR 0047).
    if (fighting(ctx) && !u.dead && u.inside < 0 && isInvulnerable(u)) {
      ctx.events.push({ t: "doomBurst", unit: u.id, source: s.source, x: u.x, z: u.z, snuffed, fed: s.fed ?? 0, outlived: true });
    }
    return;
  }
  ctx.events.push({ t: "doomBurst", unit: u.id, source: s.source, x: u.x, z: u.z, snuffed, fed: s.fed ?? 0 });
  if (s.drain && source && source.kind === "champion") heal(ctx, source, s.amount * s.drain, source);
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
  cancelCast(ctx, t, "interrupted", t.forced.source);
  // A channel that can be stopped ends in his hands (one that cannot is not caught at all).
  breakChannel(ctx, t, t.forced.source);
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

/**
 * A damage-over-time status (burn) put on the orb: it has no statuses, but what burns an enemy burns it, by the same
 * rule as on a unit (stacking "most": the one with more left to give wins, the clock of the ticks runs on).
 */
function burnOrb(ctx: Ctx, specs: readonly StatusSpec[] | undefined, source: Unit | null): void {
  const orb = ctx.state.orb;
  for (const spec of specs ?? []) {
    const def = STATUSES[spec.id];
    if (def.periodic !== "damage" || !def.tickInterval || !spec.amount) continue;
    const old = orb.burn;
    if (old && old.amount * old.time > spec.amount * spec.duration) continue;
    orb.burn = { id: spec.id, amount: spec.amount, time: spec.duration, tick: old?.tick ?? def.tickInterval, source: source?.id ?? -1 };
  }
}

/** The orb's burn ticks and runs down (Orb.burn). Only while the round is fought. */
export function tickOrbBurn(ctx: Ctx): void {
  const orb = ctx.state.orb;
  const b = orb.burn;
  if (!b || ctx.state.phase !== "fight") return;
  if (!orb.alive) {
    orb.burn = null;
    return;
  }
  const interval = STATUSES[b.id].tickInterval!;
  b.time -= ctx.dt;
  b.tick -= ctx.dt;
  if (b.tick <= 0) {
    b.tick += interval;
    hurt(ctx, "orb", b.amount * interval, unitById(ctx.state, b.source) ?? null, { dot: true });
  }
  if (orb.burn === b && b.time <= 1e-9) orb.burn = null;
}

/** Sends the orb sliding along (nx, nz) for about `distance` (it bounces off whatever is in the way). */
export function shoveOrb(ctx: Ctx, nx: number, nz: number, distance: number, source: Unit | null, through = -1): void {
  const orb = ctx.state.orb;
  if (!orb.alive) return;
  orb.through = through;
  // Like a body, the orb goes further on ice (the floor where the shove starts).
  const v = orbLaunchSpeed(distance * surfaceAt(ctx.state, orb.x, orb.z).knockback);
  orb.vx = nx * v;
  orb.vz = nz * v;
  creditOrb(ctx, source);
  ctx.events.push({ t: "orbShove", x: orb.x, z: orb.z, vx: orb.vx, vz: orb.vz });
}

/**
 * Draws the orb in toward (x, z) for a tick, as a whirl or a well draws a body in: at `speed` m/s while it lies within
 * `radius`, stopping `stop` from the middle. It is sent rolling (it bounces off what stands in the way), not set down.
 */
export function dragOrb(ctx: Ctx, x: number, z: number, radius: number, speed: number, stop: number, source: Unit | null): void {
  const orb = ctx.state.orb;
  if (!orb.alive) return;
  const dx = x - orb.x;
  const dz = z - orb.z;
  const d = Math.hypot(dx, dz);
  if (d >= radius + orb.radius * rules.areaBodyFactor || d <= stop) return;
  // No faster than gets it to the stop this tick; its own slide is not cut short when it is faster already.
  const v = Math.min(speed, (d - stop) / ctx.dt);
  if (orb.vx * (dx / d) + orb.vz * (dz / d) >= v) return;
  orb.vx = (dx / d) * v;
  orb.vz = (dz / d) * v;
  creditOrb(ctx, source);
}

/**
 * Blows the orb straight away from (x, z) at `speed` m/s while it is within `radius` (a wind round a caster:
 * GustAbility); its own slide is not cut short when it is faster already.
 */
export function blowOrb(ctx: Ctx, x: number, z: number, radius: number, speed: number, source: Unit | null): void {
  const orb = ctx.state.orb;
  if (!orb.alive) return;
  const dx = orb.x - x;
  const dz = orb.z - z;
  const d = Math.hypot(dx, dz);
  if (d >= radius + orb.radius * rules.areaBodyFactor || d < 1e-6) return;
  if (orb.vx * (dx / d) + orb.vz * (dz / d) >= speed) return;
  orb.vx = (dx / d) * speed;
  orb.vz = (dz / d) * speed;
  creditOrb(ctx, source);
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
 * bumper throws it back. That is a strong shove's: a weak one (fewer than rules.impact.minShove meters) is only
 * stopped there.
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
  // Lune's light adds its meters and adrift multiplies (rules.displacement), a charge's carry excepted.
  const lit = carried ? distance : litDistance(t, distance);
  const d = Math.min(carried ? distance : lit * ctx.state.tuning.knockback * adriftFactor(t) * surfaceAt(ctx.state, t.x, t.z).knockback, limit);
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
    // Only a strong shove makes an impact (rules.impact.minShove): the distance its ability gives it with the meters
    // the body's light adds, not what adrift or the floor then make of it.
    ...(shoveImpacts(lit, carried) ? {} : { weak: true as const }),
  };
  // Only a strong shove interrupts, a wind-up and a channel alike: a weak one moves the body, and a wind-up goes on
  // (units.ts holds it back until the shove is over), a channel too.
  if (!t.forced.weak) {
    cancelCast(ctx, t, "interrupted", t.forced.source);
    breakChannel(ctx, t, t.forced.source);
  }
}

/** The way through a gate pair a pull goes (Projectile.gate): into the ring at `enter`, out of the one at `exit`. */
export interface PullVia {
  enter: { x: number; z: number };
  exit: { x: number; z: number };
}

/**
 * Yanks `t` toward the point, stopping `stopDistance` short of it. Pulls do not slam.
 * `source`: the champion who pulls (-1 when a champion pulls itself).
 * `anchor`: the one thing this pull does slam into (OnHit.pull.slamsIntoCompanion): the id of the puller's companion.
 * `via`: the point is on the far side of a gate pair (the hook or the line went through it): the pull goes into the
 * ring at `enter` first and on from `exit` once a portal has taken it (Forced.fold), the whole way in `duration`.
 */
export function pull(ctx: Ctx, t: Unit, toX: number, toZ: number, stopDistance: number, duration: number, source = -1, anchor = -1, via?: PullVia): void {
  if (!movable(t)) return;
  clearGroundDash(ctx, t);
  const aimX = via ? via.enter.x : toX;
  const aimZ = via ? via.enter.z : toZ;
  const dx = aimX - t.x;
  const dz = aimZ - t.z;
  const d = Math.hypot(dx, dz) || 1;
  if (via) {
    // The way to the ring, and from the other ring to the point less the stop: one pace over both.
    const far = Math.hypot(toX - via.exit.x, toZ - via.exit.z);
    const speed = Math.max(0, d + far - stopDistance) / duration;
    if (speed <= 0) return;
    t.forced = { vx: (dx / d) * speed, vz: (dz / d) * speed, time: d / speed, total: d / speed, kind: "pull", source, slamStun: 0, slamDamage: 0, fold: { x: toX, z: toZ, stop: stopDistance, speed } };
  } else {
    const go = Math.max(0, d - stopDistance);
    t.forced = { vx: ((dx / d) * go) / duration, vz: ((dz / d) * go) / duration, time: duration, total: duration, kind: "pull", source, slamStun: 0, slamDamage: 0 };
  }
  if (anchor >= 0) {
    t.forced.anchor = anchor;
    t.forced.slamStun = rules.slam.stun;
  }
  cancelCast(ctx, t, "interrupted", t.forced.source);
  breakChannel(ctx, t, t.forced.source);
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
  // A shove ends at the first solid thing it runs into, and what that is made of decides how (impact.ts). A drag does
  // not, with one exception a pull asks for itself: into its puller's companion while that lies as cover
  // (OnHit.pull.slamsIntoCompanion), the body is slammed there as a shove into it would be.
  const anchor = f.kind === "pull" && f.anchor !== undefined ? unitById(ctx.state, f.anchor) : undefined;
  const contact =
    f.kind === "knock" ? contactAt(ctx.state, t.x, t.z, t.radius, { skipUnitId: t.id }) : anchor && anchor !== t ? coverContact(ctx.state, anchor, t.x, t.z, t.radius) : null;
  if (contact) {
    t.x += contact.nx * contact.depth;
    t.z += contact.nz * contact.depth;
    // A weak shove is only stopped by what it runs into.
    if (f.weak) t.forced = null;
    else shoveImpact(ctx, t, contact);
    return;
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
  // A directed blow that shoves breaks through a counter stance (HurtOptions.directed).
  const pierces = !!opts.directed && (!!onHit.knockback || !!opts.pierces);
  // Read sleep before damage breaks it. A single hit keeps the usual shield, energy and healing rules.
  const wakes = onHit.wakeDamage !== undefined && target !== "orb" && target.kind === "champion"
    && source?.kind === "champion" && target.team !== source.team && statusOf(target, "sleep")?.source === source.id;
  const damage = wakes ? onHit.wakeDamage! : onHit.damage;
  if (!hurt(ctx, target, damage, source, { ...opts, pierces, from: opts.from ?? { x: ox, z: oz } })) return false;
  if (target === "orb") {
    // The orb is everyone's enemy (docs/ARENAS.md): what shoves a champion shoves it (a tug tugs it); a hook drags it
    // in; a nail drives it into what stands within reach behind it; a burn burns it; a blow that heals its dealer off an
    // enemy heals them off the orb; one that sends its dealer's hunter sends it at the orb. It has no other status.
    const orb = ctx.state.orb;
    burnOrb(ctx, onHit.status, source);
    const dx = orb.x - ox;
    const dz = orb.z - oz;
    const d = Math.hypot(dx, dz);
    if (onHit.pull) pullOrb(ctx, ox, oz, onHit.pull.stopDistance, source);
    else if (onHit.knockback?.over !== undefined && source) {
      // A throw over the source: toward it, past it, to come to rest `over` behind it, wherever the blow came from.
      const sx = source.x - orb.x;
      const sz = source.z - orb.z;
      const sd = Math.hypot(sx, sz);
      if (sd > 1e-6) shoveOrb(ctx, sx / sd, sz / sd, sd + onHit.knockback.over, source, source.id);
    } else if (onHit.knockback) {
      const way = onHit.knockback.toward ? -1 : 1;
      if (d > 1e-6) shoveOrb(ctx, (way * dx) / d, (way * dz) / d, shoveDistance(onHit.knockback, d) * rules.orbPush.distanceFactor, source);
    }
    if (onHit.pin && d > 1e-6 && solidWithin(ctx.state, orb, dx / d, dz / d, onHit.pin.reach)) shoveOrb(ctx, dx / d, dz / d, onHit.pin.reach * rules.orbPush.distanceFactor, source);
    const drawer = onHit.drawsBlood ? creditOf(ctx.state, source ?? undefined) : undefined;
    if (drawer) drawBlood(ctx, drawer, onHit.drawsBlood!);
    // And feeds the one its dealer's vein holds, as a hit on a champion does.
    const feeder = onHit.damage > 0 ? creditOf(ctx.state, source ?? undefined) : undefined;
    if (feeder?.vein) drip(ctx, feeder, -1);
    if (onHit.healsCaster && !onHit.heroesOnlyDrain) {
      const dealer = creditOf(ctx.state, source ?? undefined);
      if (dealer) heal(ctx, dealer, onHit.healsCaster, dealer);
    }
    return true;
  }
  // Before what it puts on: a burn it keeps going is the one that ran, not one it lights.
  if (onHit.prolongs) prolongStatus(target, onHit.prolongs.id, onHit.prolongs.seconds);
  // A candle filled by this hit is one that was burning before it (OnHit.fillsDoom), not one it lights.
  // The doom it carries is not put on again over the one it fills (that would start its clock over).
  const filled = onHit.fillsDoom && doomOf(target, creditOf(ctx.state, source ?? undefined)?.id ?? -1) ? onHit.fillsDoom : undefined;
  applyStatuses(ctx, target, filled ? onHit.status?.filter((st) => st.id !== "doom") : onHit.status, { source, from: opts.walksFrom });
  // A blow that heals whoever dealt it (OnHit.healsCaster): off an enemy champion (or the orb, above), not a companion.
  if (onHit.healsCaster && target.kind === "champion") {
    const dealer = creditOf(ctx.state, source ?? undefined);
    if (dealer && dealer.team !== target.team) heal(ctx, dealer, onHit.healsCaster, dealer);
  }
  if (onHit.drawsBlood && target.kind === "champion") {
    const dealer = creditOf(ctx.state, source ?? undefined);
    if (dealer && dealer.team !== target.team) drawBlood(ctx, dealer, onHit.drawsBlood);
  }
  // What the champion it lands on is waiting for comes later (OnHit.delaysCooldowns); what is ready stays ready.
  if (onHit.delaysCooldowns && target.kind === "champion") {
    for (const s of COOLDOWN_SLOTS) if (target.cooldowns[s] > 0) target.cooldowns[s] += onHit.delaysCooldowns;
  }
  // Before the shove: a slam it ends in drives in the quill this hit just left, too.
  if (onHit.barbs && !opts.noBarbs) addBarbs(ctx, target, onHit.barbs, source);
  // Before the shove: the light this hit leaves already carries it.
  if (onHit.light) {
    const on = addStacks(ctx, target, "light", onHit.light.stacks ?? 1, onHit.light.maxStacks, onHit.light.duration, source);
    if (on) ctx.events.push({ t: "lighten", unit: target.id, source: on.owner, stacks: on.stacks, ...(on.refresh && { refresh: true }) });
  }
  // A doom its own champion put on the target: fed by this hit (or filled), or snuffed (it goes off now).
  if (onHit.feedsDoom) feedDoom(ctx, target, onHit.feedsDoom, source);
  if (filled) feedDoom(ctx, target, filled, source, true);
  if (onHit.snuffsDoom) snuffDoom(ctx, target, source);
  if (onHit.pull) {
    const puller = creditOf(ctx.state, source ?? undefined);
    // The puller's own companion is the one thing a pull that asks for it slams into.
    const anchor = onHit.pull.slamsIntoCompanion && puller ? puller.companion : -1;
    pull(ctx, target, ox, oz, onHit.pull.stopDistance, onHit.pull.duration, puller?.id ?? -1, anchor, opts.via);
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
  if (onHit.pin) {
    // A nail: driven along the blow into what stands within reach behind the target, and only then (OnHit.pin).
    const dx = target.x - ox;
    const dz = target.z - oz;
    const d = Math.hypot(dx, dz) || 1;
    const p = onHit.pin;
    if (shoveOutcome(ctx.state, target, dx / d, dz / d, p.reach, true).impact) knock(ctx, target, dx / d, dz / d, p.reach, p.duration, source, p.stun, 0, true);
  }
  return true;
}

/** Meters between two looks along a line for something solid (solidWithin): a numerical step, not balance. */
const SOLID_STEP = 0.1;

/**
 * Whether something solid (an obstacle that stands, a unit lying as cover, the arena wall) lies within `reach` meters
 * of a round body along (nx, nz): what a nail drives the orb into (OnHit.pin). A champion's nail asks shoveOutcome.
 */
function solidWithin(state: MatchState, body: { x: number; z: number; radius: number }, nx: number, nz: number, reach: number): boolean {
  for (let done = 0; done < reach - 1e-9; ) {
    done = Math.min(reach, done + SOLID_STEP);
    if (contactAt(state, body.x + nx * done, body.z + nz * done, body.radius)) return true;
  }
  return false;
}

// ---------- obstacles taking damage ----------

/**
 * What can be broken (OBSTACLES: `breaks`): everything wooden (crates, barrels and wooden barriers, gone for the round)
 * and walls raised by an ability. Stone, concrete and spiked walls stand (ADR 0016).
 */
export const breakable = (o: Obstacle): boolean => OBSTACLES[o.kind].breaks;

/**
 * Where a blow on an obstacle comes from. `by` is credited with what it does: a barrel it sets off is that unit's blast
 * (rules.barrel). `x`, `z`: the point it is struck from, which a barrel is nudged away from (rules.barrel.nudge); left
 * out, credit only (a tick of an area, a hook that yanks it its own way).
 */
export interface ObstacleBlow {
  by: Unit | null;
  x?: number;
  z?: number;
}

/** What can be broken loses health and breaks; stone and concrete take nothing. A raised wall is taken off the field. */
export function damageObstacle(ctx: Ctx, o: Obstacle, damage: number, blow?: ObstacleBlow): void {
  if (!o.alive || damage <= 0 || !fighting(ctx)) return;
  // A damaging blow rings the pair. Walking into a bumper and bouncing off it stay passive.
  if (o.kind === "bumper" && blow?.by) {
    const s = ctx.state;
    if (!s.training.lab && arenaOf(s).echo && (!s.echo || s.roundTime - s.echo.at >= rules.echo.cooldown - 1e-9)) {
      s.echo = { at: s.roundTime, dir: o.x < 0 ? -1 : 1, source: creditOf(s, blow.by)?.id ?? blow.by.id, hit: [], orb: false };
      ctx.events.push({ t: "drum", id: o.id, x: o.x, answer: false });
    }
  }
  if (!breakable(o)) return;
  if (o.explosive) return hurtBarrel(ctx, o, damage, blow);
  o.hp -= damage;
  if (o.hp <= 0) {
    o.alive = false;
    o.hp = 0;
    o.vx = o.vz = 0;
    ctx.events.push({ t: "obstacleBreak", id: o.id, kind: o.kind, x: o.x, z: o.z });
    if (raised(o)) removeObstacle(ctx, o);
  } else {
    ctx.events.push({ t: "obstacleHit", id: o.id, kind: o.kind, x: o.x, z: o.z });
  }
}

/**
 * A powder barrel hurt (rules.barrel): down to `lightAt` it catches and burns (obstacles.ts), and at 0 it goes off on
 * the spot, whether it was burning or whole (all of it taken at once). Hurting a burning one burns it down sooner. The
 * blow is credited with it and rolls it away.
 */
function hurtBarrel(ctx: Ctx, o: Obstacle, damage: number, blow: ObstacleBlow | undefined): void {
  if (damage <= 0) return;
  if (blow?.by) creditCrate(ctx, o, blow.by);
  o.hp -= damage;
  if (o.hp <= 0) return explodeBarrel(ctx, o);
  if (blow?.x !== undefined && blow.z !== undefined) nudgeBarrel(o, o.x - blow.x, o.z - blow.z);
  if (!o.lit && o.hp <= rules.barrel.lightAt) {
    o.lit = true;
    ctx.events.push({ t: "barrelLit", id: o.id, x: o.x, z: o.z });
  } else {
    ctx.events.push({ t: "obstacleHit", id: o.id, kind: o.kind, x: o.x, z: o.z });
  }
}

/** Whoever moved or struck a crate last: credited with what it does (a crate it rams, a barrel it sets off). */
export function creditCrate(ctx: Ctx, o: Obstacle, by: Unit): void {
  o.pusher = creditOf(ctx.state, by)?.id ?? -1;
  o.pusherTeam = by.team;
}

/** A barrel is light: whatever strikes or shoves it sends it at least rules.barrel.nudge m/s along (dx, dz). */
export function nudgeBarrel(o: Obstacle, dx: number, dz: number): void {
  const d = Math.hypot(dx, dz);
  if (!o.explosive || d < 1e-6) return;
  const nx = dx / d;
  const nz = dz / d;
  const short = rules.barrel.nudge - (o.vx * nx + o.vz * nz);
  if (short <= 0) return;
  o.vx += nx * short;
  o.vz += nz * short;
}

/**
 * A blow sends a crate off along (nx, nz), a unit vector, at `speed`, credited to `by`; a barrel at least at
 * rules.barrel.nudge.
 */
export function sendCrate(ctx: Ctx, o: Obstacle, nx: number, nz: number, speed: number, by: Unit): void {
  o.vx = nx * speed;
  o.vz = nz * speed;
  nudgeBarrel(o, nx, nz);
  creditCrate(ctx, o, by);
}

/** Stands a wall (a furrow) up at (x, z), its long side across the direction `facing` (radians). */
export function raiseWall(
  ctx: Ctx,
  u: ChampionUnit,
  source: string,
  x: number,
  z: number,
  facing: number,
  halfWidth: number,
  halfDepth: number,
  hp: number,
  duration: number,
  kind: Extract<ObstacleKind, "wall" | "furrow"> = "wall",
): Obstacle {
  // The box's long axis is (cos rot, sin rot); across the facing direction (sin f, cos f) that is rot = -f.
  const o = putUp(ctx, u, source, kind, x, z, hp, duration, { shape: "box", radius: Math.hypot(halfWidth, halfDepth), halfWidth, halfDepth, rot: -facing });
  if (kind === "wall") ctx.events.push({ t: "wallRaise", id: o.id, x, z });
  return o;
}

/** Drives a round post (a stake) into the floor at (x, z). */
export function raisePost(ctx: Ctx, u: ChampionUnit, source: string, x: number, z: number, radius: number, hp: number, duration: number, kind: Extract<ObstacleKind, "stake">): Obstacle {
  return putUp(ctx, u, source, kind, x, z, hp, duration, { shape: "circle", radius, halfWidth: radius, halfDepth: radius, rot: 0 });
}

/** What an ability puts up on the field (ADR 0016: it breaks, and stands for its time): one obstacle, of its owner's. */
function putUp(
  ctx: Ctx,
  u: ChampionUnit,
  source: string,
  kind: ObstacleKind,
  x: number,
  z: number,
  hp: number,
  duration: number,
  shape: Pick<Obstacle, "shape" | "radius" | "halfWidth" | "halfDepth" | "rot">,
): Obstacle {
  const o: Obstacle = {
    id: ctx.state.nextId++,
    kind,
    ...shape,
    x,
    z,
    alive: true,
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
    explosive: false,
    lit: false,
    inPortal: false,
  };
  ctx.state.obstacles.push(o);
  return o;
}

/** Takes what an ability raised (a wall, a furrow, a stake) off the field for good. */
export function removeObstacle(ctx: Ctx, o: Obstacle): void {
  o.alive = false;
  ctx.state.obstacles = ctx.state.obstacles.filter((q) => q !== o);
}

// ---------- area helpers ----------

/**
 * Everything `team` can damage: living enemy champions and companions on the field (not inside another unit), plus the orb. And its own side's effigy
 * while it stands: what the team does to that is done to the enemy it stands for (hitEffigy).
 */
export function hittables(ctx: Ctx, team: 0 | 1): Target[] {
  // A champion in the air (ADR 0067) or in its immaterial frames (ADR 0047) is not there to be hit: a shot flies on.
  const list: Target[] = ctx.state.units.filter((u) => onField(u) && (u.team !== team || isEffigy(u)) && !isImmaterial(u));
  // A spirit sitting on a champion is on its back (the `spirit` command): of the two, what reaches both in one tick
  // (a fast shot from behind) meets the spirit. It comes before its host here, where the first one touched is taken.
  for (let i = 0; i < list.length; i++) {
    const u = list[i]!;
    if (u === "orb" || u.kind !== "companion" || u.mode !== "sit") continue;
    const host = list.findIndex((t) => t !== "orb" && t.id === u.target);
    if (host < 0 || host > i) continue;
    list.splice(i, 1);
    list.splice(host, 0, u);
  }
  if (ctx.state.orb.alive) list.push("orb");
  return list;
}

export const targetPos = (ctx: Ctx, t: Target): { x: number; z: number; radius: number } => (t === "orb" ? ctx.state.orb : t);

/**
 * Damages what can be broken within `radius` of a point: crates, barrels, wooden barriers and raised walls. `by`: who
 * is credited. `nudge`: a blow (a barrel in it is rolled away from the point); false for what only burns or ticks.
 */
export function damageStructuresInArea(ctx: Ctx, x: number, z: number, radius: number, damage: number | ((distance: number) => number), by: Unit | null, nudge = true): void {
  const blow: ObstacleBlow = nudge ? { by, x, z } : { by };
  for (const o of ctx.state.obstacles) {
    const d = o.alive ? obstacleDistance(o, x, z) : Infinity;
    if (d < radius) damageObstacle(ctx, o, typeof damage === "number" ? damage : damage(d), blow);
  }
}

/** Sends crates within `radius` flying away from a point. */
export function pushCrates(ctx: Ctx, x: number, z: number, radius: number, speed: number, pusher: Unit): void {
  for (const c of ctx.state.obstacles) {
    if (c.kind !== "crate" || !c.alive) continue;
    const dx = c.x - x;
    const dz = c.z - z;
    const d = Math.hypot(dx, dz) || 1;
    if (d >= radius + c.radius) continue;
    sendCrate(ctx, c, dx / d, dz / d, speed, pusher);
  }
}

/**
 * A powder barrel blows up: everyone around (both teams: the barrel takes no side) and the orb are hurt and thrown away from it,
 * and crates, raised walls and other barrels take damage (another barrel is lit by it, or set off if it was already
 * burning low). Credited to whoever last moved or struck it.
 */
export function explodeBarrel(ctx: Ctx, o: Obstacle): void {
  const cfg = rules.barrel;
  o.alive = false;
  o.lit = false;
  o.hp = 0;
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
  // The orb is everyone's enemy: hurt and thrown as a body is, and the blow is the pusher's.
  const orb = ctx.state.orb;
  if (orb.alive && Math.hypot(orb.x - o.x, orb.z - o.z) < cfg.radius + orb.radius * rules.areaBodyFactor) {
    applyOnHit(ctx, "orb", cfg.onHit, pusher, o.x, o.z, { dot: true, blow: true, from: { x: o.x, z: o.z } });
  }
  damageStructuresInArea(ctx, o.x, o.z, cfg.radius, cfg.structureDamage, pusher);
}

/**
 * The disc a champion is linked to (the `sanctuary` command): one of its own side's, standing within its radius. Of two
 * in reach, the first; what a hit costs is shared once.
 */
export function discOf(state: MatchState, u: ChampionUnit): { disc: CompanionUnit; share: number } | undefined {
  if (!onField(u)) return undefined;
  for (const c of state.units) {
    if (c.kind !== "companion" || c.team !== u.team || c.dead || c.mode !== "stand" || c.hp <= 0) continue;
    const owner = championById(state, c.owner);
    const cmd = owner && getChampion(owner.champion).companion?.command;
    if (cmd?.kind === "sanctuary" && Math.hypot(c.x - u.x, c.z - u.z) <= cmd.radius) return { disc: c, share: cmd.share };
  }
  return undefined;
}

/**
 * The linked disc takes its share of `damage` on its own health, as much as it has. Not a hit on it (nothing on it is
 * asked again), but whoever dealt it is paid energy for it, and for breaking it, as if it were.
 */
function shareWithDisc(ctx: Ctx, target: ChampionUnit, damage: number, credit: ChampionUnit | undefined): { took: number; owner: number } | undefined {
  const link = discOf(ctx.state, target);
  if (!link) return undefined;
  const c = link.disc;
  const took = Math.min(c.hp, damage * link.share);
  c.hp -= took;
  ctx.events.push({ t: "discShare", unit: c.id, target: target.id, amount: took, x: c.x, z: c.z });
  if (credit && credit.team !== c.team) addEnergy(credit, took * rules.energy.perCompanionDamage);
  if (c.hp <= 0) companionDie(ctx, c, credit);
  return { took, owner: c.owner };
}

/** Whose link (BuffAbility.ward) makes the hits on `t` less, while both are on the field and close enough. */
export function coverOwner(ctx: Ctx, t: ChampionUnit): ChampionUnit | undefined {
  const link = t.cover;
  if (!link || link.end <= ctx.state.roundTime || !onField(t)) return;
  const owner = championById(ctx.state, link.owner);
  if (owner && onField(owner) && Math.hypot(t.x - owner.x, t.z - owner.z) <= link.range) return owner;
}
