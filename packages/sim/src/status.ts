// Status effects: putting them on, how they combine, immunities, ticking, and the queries the rest of the sim asks.
// What each status *is* (category, stacking, what it blocks) is data in packages/content/src/statuses.ts.
// Nothing else in the sim reads or writes `unit.status` directly: it goes through these functions.

import { endLunge } from "./possess.ts";
import { STATUSES, STATUS_IDS, getChampion, hound, rules, type Ability, type AbilitySlot, type OnHit, type StatusBlocks, type StatusId, type StatusSpec, type StatusStat } from "@smash/content";
import { addEnergy, breakVeil, burstDoom, cancelCast, heal, hurt } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { blocker, resolveSolid } from "./geometry.ts";
import { isImmaterial } from "./immaterial.ts";
import { angleDiff } from "./math.ts";
import { mouthBlocks } from "./mouth.ts";
import { abilityOf, companionOf, creditOf, isDouble, isEffigy, kitAbility, offGround, onField, unitById, type ChampionUnit, type MatchState, type StatusState, type Unit } from "./state.ts";

/** Meters a second under which a champion counts as standing (a numerical tolerance: drift after a stop). */
const WALK_EPS = 0.3;

const DEG = Math.PI / 180;

/** Why a status came off before (or when) its time ran out. Reported in the statusEnd event. */
export type StatusEndReason = "expired" | "consumed" | "broken" | "cleansed" | "snapped";

const dec = (v: number, dt: number): number => (v > dt ? v - dt : 0);

// ---------- queries ----------

const running = (s: StatusState | undefined): s is StatusState => !!s && s.time > 0;

/** For each status, the ones that hold it off while they are on (StatusDef.suppresses, read the other way round). */
const HELD_OFF_BY = Object.fromEntries(
  STATUS_IDS.map((id) => [id, STATUS_IDS.filter((by) => STATUSES[by].suppresses?.includes(id))]),
) as unknown as Record<StatusId, readonly StatusId[]>;

// The statuses that have each property, in STATUS_IDS's order: a query walks only those, not all of them, and in the
// same order as before (a product of factors is the same to the last bit only multiplied in the same order).
const idsWhere = (has: (def: (typeof STATUSES)[StatusId]) => unknown): readonly StatusId[] => STATUS_IDS.filter((id) => has(STATUSES[id]));
const BLOCKING = new Map<keyof StatusBlocks, readonly StatusId[]>();
const blocking = (what: keyof StatusBlocks): readonly StatusId[] => {
  let ids = BLOCKING.get(what);
  if (!ids) BLOCKING.set(what, (ids = idsWhere((d) => d.blocks[what])));
  return ids;
};
const SEES_ENEMIES = idsWhere((d) => d.seesEnemies === true);
const OVER_WALLS = idsWhere((d) => d.overWalls === true);
const WALKING = idsWhere((d) => d.walks);
const TETHERS = idsWhere((d) => d.tether);
const PERIODIC = idsWhere((d) => d.tickInterval);
const ON_TIMER = idsWhere((d) => !d.tickInterval);
const MODIFYING = new Map<StatusStat, readonly StatusId[]>();
const modifying = (stat: StatusStat): readonly StatusId[] => {
  let ids = MODIFYING.get(stat);
  if (!ids) MODIFYING.set(stat, (ids = idsWhere((d) => d.modifies?.[stat])));
  return ids;
};

/**
 * On the unit, its clock running, but held off by another status (StatusDef.suppresses: a slow under a haste): it
 * does nothing until that one ends. A status that holds others off is never held off itself, so this reads them raw.
 */
export const isSuppressed = (u: Unit, id: StatusId): boolean => HELD_OFF_BY[id].some((by) => running(u.status[by]));

/** The status's state as it is, held off or not: its clock and its strength, for stacking and running down. */
const onClock = (u: Unit, id: StatusId): StatusState | undefined => {
  const s = u.status[id];
  return running(s) ? s : undefined;
};

/** The status's state, if the unit is under it: on, and not held off by another (isSuppressed). */
export const statusOf = (u: Unit, id: StatusId): StatusState | undefined => {
  const s = onClock(u, id);
  return s && !isSuppressed(u, id) ? s : undefined;
};

export const hasStatus = (u: Unit, id: StatusId): boolean => !!statusOf(u, id);
/** Stored on the weapon until release. Frenzy only powers strikes begun during the buff. */
export const powerReady = (u: Unit): boolean => u.kind === "champion" && (!!u.weapon.power || !!u.cast?.heavy || hasStatus(u, "frenzy"));

/** Under a status that sees every enemy champion (`seesEnemies`: Atrax's Frenzy). */
export const seesEnemies = (u: Unit): boolean => SEES_ENEMIES.some((id) => !!statusOf(u, id));
/** Under a status that puts it up above the walls (`overWalls`: Atrax up on a perch): no wall cuts a line of sight from it or to it. */
export const overWalls = (u: Unit): boolean => OVER_WALLS.some((id) => !!statusOf(u, id));

/** Seconds left, 0 when the unit is not under it. */
export const statusTime = (u: Unit, id: StatusId): number => statusOf(u, id)?.time ?? 0;

/** The ability slot that put a stance on, or null. */
export const statusSlot = (u: Unit, id: StatusId): AbilitySlot | null => statusOf(u, id)?.slot ?? null;

/** Strength right now: `amount`, scaled down linearly over the duration for a fading status. */
const strengthOf = (s: StatusState | undefined): number =>
  !s || s.time <= 0 ? 0 : s.fading && s.total > 0 ? s.amount * (s.time / s.total) : s.amount;

export const statusStrength = (u: Unit, id: StatusId): number => strengthOf(statusOf(u, id));

/** How strong the unit's slow is right now (0..1). A fading snare wears off linearly. */
export const currentSlow = (u: Unit): number => statusStrength(u, "slow");

/**
 * What the unit's statuses make of one of its numbers (StatusDef.modifies): 1 when nothing changes it, and every
 * status that does multiplies in, at its strength right now. A new status that changes one of these is only a row.
 * `except`: a status left out of it.
 */
export function statFactor(u: Unit, stat: StatusStat, except?: StatusId): number {
  let f = 1;
  for (const id of modifying(stat)) {
    if (!u.status[id] || id === except) continue;
    const way = STATUSES[id].modifies![stat];
    const k = strengthOf(statusOf(u, id));
    if (k > 0) f *= way === "less" ? Math.max(0, 1 - k) : 1 + k;
  }
  if (stat === "damageTaken") f *= 1 + (statusOf(u, "frog")?.damageTakenBonus ?? 0);
  // A slow a status carries of its own, beside its amount (a frog: StatusSpec.slow), steady while it lasts.
  if (stat === "moveSpeed") {
    for (const id of STATUS_IDS) {
      if (!u.status[id]) continue;
      const s = statusOf(u, id);
      if (s?.slow && s.time > 0) f *= Math.max(0, 1 - s.slow);
    }
  }
  return f;
}

/** How fast a slot's cooldown runs (1 = as ever): `tempo` and `lento` change them all, but a lento may spare the basic attack. */
export const cooldownRate = (u: Unit, slot: AbilitySlot): number =>
  statFactor(u, "cooldownRate", slot === "primary" && statusOf(u, "lento")?.sparesBasic ? "lento" : undefined);

/** The meters the unit's `light` adds to a shove or a tug (rules.displacement.lightPerStack a stack), anybody's. */
export function lightReach(u: Unit): number {
  return rules.displacement.lightPerStack * (statusOf(u, "light")?.amount ?? 0);
}

/**
 * A shove's or a tug's distance once the target's light has added its meters: what decides whether it is strong
 * (rules.impact.minShove), before adrift and the floor scale it.
 */
export const litDistance = (u: Unit, distance: number): number => distance + lightReach(u);

/** What adrift multiplies a shove's or a tug's distance by, after its light (rules.displacement.cap at most). */
export function adriftFactor(u: Unit): number {
  return Math.min(rules.displacement.cap, statFactor(u, "displacement"));
}

/**
 * How much faster than its speed a drag pulls the unit (a pull that has no distance: the Moon, a dragging shot, a
 * gust): each `light` stack adds rules.displacement.dragPerStack, adrift multiplies on top, never past the cap.
 */
export function dragFactor(u: Unit): number {
  const cfg = rules.displacement;
  const stacks = statusOf(u, "light")?.amount ?? 0;
  return Math.min(cfg.cap, (1 + cfg.dragPerStack * stacks) * statFactor(u, "displacement"));
}

/** Move speed multiplier from the statuses that change it (slow, haste). */
export const statusSpeedFactor = (u: Unit): number => statFactor(u, "moveSpeed");

/** The share of its direct hits' damage the unit deals right now (1 = all of it; less while it is weakened). */
export const damageDealt = (u: Unit): number => statFactor(u, "damageDealt");

/** How far the unit's own eyes reach (packages/sim/src/vision.ts): rules.vision.range, or less while it is blinded. */
export const sightRange = (u: Unit): number => Math.min(rules.vision.range, statusOf(u, "blind")?.amount ?? Infinity);

/**
 * Where a status walks its champion, whatever the player wants (StatusDef.walks): a unit vector, or null when no
 * status does. A fear walks away from the champion that put it on (or from the unit it was put on from,
 * ApplyOptions.from: Efua's hanging Spirit); with nobody to run from, it stands. A lure walks
 * toward it: toward that champion's Double if it is out (the `double` command), and stands once it has got there. A puppet
 * walks where the champion inside it would.
 */
export function drivenWalk(state: MatchState, u: ChampionUnit): { x: number; z: number } | null {
  for (const id of WALKING) {
    const way = STATUSES[id].walks;
    const s = u.status[id] && statusOf(u, id);
    if (!s) continue;
    // From a unit of its own (StatusState.from: Efua's hanging Spirit) while that unit is on the field; else from the
    // champion that put it on.
    const origin = s.from === undefined ? undefined : unitById(state, s.from);
    const from = origin && onField(origin) ? origin : unitById(state, s.source);
    if (!from) return { x: 0, z: 0 };
    // Whoever is inside it walks it by their own keys (the `puppet`); with nobody in there it stands.
    if (way === "led") return from.kind === "champion" && from.inside === u.id ? { x: from.move.x, z: from.move.z } : { x: 0, z: 0 };
    if (way === "toward") {
      const pet = from.kind === "champion" ? companionOf(state, from) : undefined;
      const to = pet && !pet.dead && isDouble(state, pet) ? pet : from;
      const tx = to.x - u.x;
      const tz = to.z - u.z;
      const td = Math.hypot(tx, tz);
      return td > u.radius + to.radius ? { x: tx / td, z: tz / td } : { x: 0, z: 0 };
    }
    const dx = u.x - from.x;
    const dz = u.z - from.z;
    const d = Math.hypot(dx, dz);
    // Standing right on it there is no way that is "away": it backs off the way it faces away from.
    return d > 1e-6 ? { x: dx / d, z: dz / d } : { x: -Math.sin(u.face), z: -Math.cos(u.face) };
  }
  return null;
}

/** The stance's ability, when the unit is a champion under it and the slot still holds an ability of that kind. */
export function stanceAbility<K extends "counter" | "veil" | "hover" | "bristle" | "block">(u: Unit, id: K): Extract<Ability, { kind: K }> | undefined {
  const slot = statusSlot(u, id);
  if (u.kind !== "champion" || !slot) return undefined;
  const a = abilityOf(u, slot);
  return a?.kind === id ? (a as Extract<Ability, { kind: K }>) : undefined;
}

/**
 * What hides a veiled champion and how fast it walks meanwhile: its veil ability's numbers, or those of the fake-out
 * that put the veil on (FakeOutAbility.veil).
 */
export function veilOf(u: Unit): { moveMultiplier: number } | undefined {
  const slot = statusSlot(u, "veil");
  if (u.kind !== "champion" || !slot) return undefined;
  const a = abilityOf(u, slot);
  return a?.kind === "veil" ? a : a?.kind === "fakeOut" ? a.veil : undefined;
}

/** A channel that cannot be stopped is running, or a charge that cannot be: from the start of its wind-up to its end. */
function unstoppableAction(u: ChampionUnit): boolean {
  if (u.channel) {
    const a = abilityOf(u, u.channel.slot);
    if (a?.kind === "channel" && a.unstoppable) return true;
  }
  const slot = u.dash?.slot ?? u.cast?.slot;
  const a = slot ? abilityOf(u, slot) : undefined;
  return a?.kind === "dash" && !!a.unstoppable;
}

/** What a hit is, as far as damage reduction cares (a subset of combat.ts HurtOptions). */
export interface HitShape {
  /** Damage over time, a zone, a slam: it has no direction. */
  dot?: boolean;
  /** A ground strike: it comes from below, whatever side its centre is on. */
  ground?: boolean;
  /** Where it physically comes from. */
  from?: { x: number; z: number };
}

/** The hit comes from inside the arc a bristling champion guards (around its facing). Only a direct hit has a side. */
export function inBristleArc(u: Unit, hit: HitShape): boolean {
  const a = stanceAbility(u, "bristle");
  if (!a || hit.dot || hit.ground || !hit.from) return false;
  const dx = hit.from.x - u.x;
  const dz = hit.from.z - u.z;
  // Right on top of it there is no side to speak of: the quills take it.
  if (Math.hypot(dx, dz) < 1e-6) return true;
  return Math.abs(angleDiff(Math.atan2(dx, dz), u.face)) <= a.halfAngleDeg * DEG;
}

/**
 * The hit comes from inside the arc a raised shield guards (BlockAbility, around its facing): it is stopped whole
 * (combat.ts hurt). Only a direct hit has a side; a ground strike comes from below.
 */
export function inBlockArc(u: Unit, hit: HitShape): boolean {
  const a = stanceAbility(u, "block");
  if (!a || hit.dot || hit.ground || !hit.from) return false;
  const dx = hit.from.x - u.x;
  const dz = hit.from.z - u.z;
  // Struck from right where it stands, there is no side: the shield does not take it.
  if (Math.hypot(dx, dz) < 1e-6) return false;
  return Math.abs(angleDiff(Math.atan2(dx, dz), u.face)) <= a.halfAngleDeg * DEG;
}

/**
 * The share of a hit's damage a unit takes (1 = all of it): damage reduction, in one place. The statuses that change
 * what it takes (`guard`) cut everything; a bristle stance cuts direct hits from inside its arc. A stance and a status
 * do not multiply: the stronger one counts.
 */
export function damageTaken(u: Unit, hit: HitShape): number {
  const bristle = inBristleArc(u, hit) ? (stanceAbility(u, "bristle")?.reduction ?? 0) : 0;
  const f = statFactor(u, "damageTaken");
  // (What makes it take more, a `prey`, counts in full where no bristle stands in the way.)
  return Math.max(0, bristle > 0 ? Math.min(f, 1 - bristle) : f);
}

/** A roll is over, however it ended (it arrived, hit someone, was stopped): the guard it came with goes too. */
export function endRoll(ctx: Ctx, u: Unit): void {
  if (u.kind !== "champion" || !u.roll) return;
  const slot = u.roll.slot;
  u.roll = null;
  if (statusSlot(u, "guard") === slot) removeStatus(ctx, u, "guard", "expired");
  ctx.events.push({ t: "rollEnd", unit: u.id, x: u.x, z: u.z });
}

/**
 * Takes no damage right now: invulnerable, braced, in the air or in its immaterial frames (immaterial.ts; what can be
 * hit leaves the last two out as well, `hittables`, so a shot flies through instead of being spent).
 */
export function isInvulnerable(u: Unit): boolean {
  if (hasStatus(u, "invulnerable") || isImmaterial(u)) return true;
  if (u.kind !== "champion" || !u.brace) return false;
  const a = abilityOf(u, u.brace.slot);
  return a?.kind === "brace" && !a.empowerOnBreak;
}

/** Ignores control right now: unstoppable, invulnerable, braced, immaterial, or in an unstoppable channel or charge. */
export const isUnstoppable = (u: Unit): boolean =>
  hasStatus(u, "unstoppable") || isInvulnerable(u) || (u.kind === "champion" && unstoppableAction(u));

/** Whether `id` would take on this unit right now (it is alive, can carry it, and is not immune to it). */
export function canReceive(u: Unit, id: StatusId): boolean {
  // An effigy is wax: nothing takes on it (what its owner's side puts on it lands on its victim instead, combat.ts).
  if (u.dead || isEffigy(u)) return false;
  const def = STATUSES[id];
  if (u.kind === "companion" && !def.companions) return false;
  // Inside another unit (swallowed, a rider on its host): nothing an enemy does reaches it there.
  if (u.inside >= 0 && (def.category === "control" || def.category === "debuff")) return false;
  if (def.category === "control") return !isUnstoppable(u);
  if (def.category === "debuff") return !isInvulnerable(u);
  return true;
}

/** The status that stops the unit from doing this right now, if one does: of several, the one that reads first (the highest rank). */
export function blockerOf(u: Unit, what: keyof StatusBlocks): StatusId | null {
  let best: StatusId | null = null;
  for (const id of blocking(what)) {
    if (!u.status[id] || !hasStatus(u, id)) continue;
    if (!best || STATUSES[id].rank > STATUSES[best].rank) best = id;
  }
  return best;
}

/** Some status the unit is under stops it from doing this. */
export function blocked(u: Unit, what: keyof StatusBlocks): boolean {
  for (const id of blocking(what)) if (u.status[id] && hasStatus(u, id)) return true;
  return false;
}

/**
 * An ability that takes its champion somewhere, or off the ground: what a root or a ground forbids. A flight counts:
 * it is how its champion gets away (over crates, out of a shove's reach), whatever it is drawn as. So does a melt
 * that carries it faster than it walks (Tenebra's Smoke); one it only crawls in (her Melt) is a guard, not a way out.
 */
export const isMobility = (a: Ability): boolean =>
  a.kind === "blink" || a.kind === "leap" || a.kind === "dash" || a.kind === "scurry" || a.kind === "roll" || a.kind === "hover" || a.kind === "recoil" || a.kind === "switch" || a.kind === "possess" || (a.kind === "melt" && a.moveMultiplier > 1);

/** Its weapon lies where it threw it (ProjectileSpec.thrown): nothing to strike with, nothing to throw. */
export const lacksWeapon = (u: ChampionUnit, slot: AbilitySlot, a: Ability): boolean =>
  !!u.unarmed && (slot === "primary" || (a.kind === "projectile" && !!a.thrown));

/** Statuses forbid using this ability right now (cooldowns, costs and what the champion is busy with aside). */
export function abilityBlocked(u: Unit, slot: AbilitySlot, a: Ability): boolean {
  // (A full mouth forbids what would fill it again: not a status, but asked wherever a status is: mouth.ts.)
  if (u.kind === "champion" && mouthBlocks(u, a)) return true;
  if (u.kind === "champion" && lacksWeapon(u, slot, a)) return true;
  if (blocked(u, slot === "primary" ? "basic" : "abilities")) return true;
  return isMobility(a) && blocked(u, "mobility");
}

/** The status that forbids this ability right now (see abilityBlocked), for the interface to name it; null when none does. */
export function abilityBlocker(u: Unit, slot: AbilitySlot, a: Ability): StatusId | null {
  return blockerOf(u, slot === "primary" ? "basic" : "abilities") ?? (isMobility(a) ? blockerOf(u, "mobility") : null);
}

// ---------- changing them ----------

/** A fresh state for `id`; the caller fills in what it needs. */
const blank = (): StatusState => ({ time: 0, total: 0, amount: 0, fading: false, source: -1, slot: null, tick: 0 });

/**
 * Writes a status as it is, with no rules, immunities or events: for tests, the training range and the sim's own
 * bookkeeping. Gameplay goes through applyStatus.
 */
export function setStatus(u: Unit, id: StatusId, fields: Partial<StatusState> & { time: number }): StatusState {
  const s: StatusState = { ...blank(), total: fields.time, tick: STATUSES[id].tickInterval ?? 0, ...fields };
  u.status[id] = s;
  return s;
}

export interface ApplyOptions {
  /** The unit that caused it (champion or companion); its champion is credited for a damage tick. */
  source?: Unit | null;
  /** The ability slot a stance belongs to. */
  slot?: AbilitySlot | null;
  /**
   * For a status that walks its bearer (StatusDef.walks): the unit it walks from or toward in place of the champion
   * credited (StatusState.from): a fear that runs from Efua's hanging Spirit, not from her.
   */
  from?: Unit | null;
}

/**
 * Puts a status on a unit, following the status's rules in content (immunity, stacking, interrupts).
 * Returns whether it changed anything: false if the unit could not take it, or if a "strongest" status already on is
 * stronger. Emits a `status` event when it took. A stance needs the slot of the ability it belongs to.
 */
export function applyStatus(ctx: Ctx, u: Unit, spec: StatusSpec, opts: ApplyOptions = {}): boolean {
  const { id, duration } = spec;
  if (duration <= 0 || !canReceive(u, id)) return false;
  // Earned by a condition (StatusSpec.ifOn): only on a bearer of that status.
  if (spec.ifOn && !u.status[spec.ifOn]) return false;
  const def = STATUSES[id];
  // A stance does its work through its ability's own numbers (stanceAbility): without the slot it would half-work.
  if (def.category === "stance" && !opts.slot) return false;
  const amount = spec.amount ?? 0;
  const fading = !!spec.fading;
  // What is on already, held off or not: a slow put on under a haste still meets the one it holds off.
  const old = onClock(u, id);
  const source = creditOf(ctx.state, opts.source ?? undefined)?.id ?? -1;
  const slot = opts.slot ?? null;
  if (def.stacking === "longest") {
    const s = old ?? setStatus(u, id, { time: 0 });
    s.time = Math.max(s.time, duration);
    s.total = Math.max(s.total, s.time);
    s.amount = Math.max(s.amount, amount);
    s.source = source;
    if (slot) s.slot = slot;
  } else if (def.stacking === "strongest") {
    const now = strengthOf(old);
    if (amount < now) return false;
    // Re-applying an equal flat one keeps whichever lasts longer.
    const time = old && !fading && !old.fading && amount === now ? Math.max(old.time, duration) : duration;
    setStatus(u, id, { time, total: time, amount, fading, source, slot });
  } else if (def.stacking === "most") {
    // What each still has to give. The one already on wins a tie only by having more: an equal one put on again
    // (a puddle's tick) takes over, with its fresh time and its own credit.
    if (old && old.amount * old.time > amount * duration) return false;
    // The clock of the ticks runs on: putting it on again never holds the next tick back.
    setStatus(u, id, { time: duration, amount, fading, source, slot, ...(old ? { tick: old.tick } : {}) });
  } else {
    setStatus(u, id, { time: duration, amount, fading, source, slot });
  }
  // What a spec adds for its one status (a doom that heals, a jinx's price) is kept with the status it put on.
  const on = u.status[id];
  if (on && id === "maul") {
    // Emerge beside the quarry, clear of cover. A new ultimate starts a fresh pursuit.
    const from = opts.source;
    const side = from ? Math.atan2(u.z - from.z, from.x - u.x) : u.face;
    const offset = u.radius + hound.radius;
    const at = resolveSolid(ctx.state, u.x + Math.sin(side) * offset, u.z + Math.cos(side) * offset, hound.radius);
    on.hound = { ...at, bites: 0 };
    on.tick = def.tickInterval!;
  }
  // Whoever put it on last is whom it walks from (as `source` follows the last one, above).
  if (on && def.walks) {
    if (opts.from) on.from = opts.from.id;
    else delete on.from;
  }
  if (on && spec.drain) on.drain = spec.drain;
  if (on && spec.fizzle) on.fizzle = spec.fizzle;
  if (on && spec.snap) on.snap = spec.snap;
  if (on && spec.slow) on.slow = spec.slow;
  if (on && spec.damageTakenBonus) on.damageTakenBonus = spec.damageTakenBonus;
  if (on && spec.sparesBasic) on.sparesBasic = true;
  if (def.interrupts) interrupt(ctx, u, id, source);
  ctx.events.push({ t: "status", unit: u.id, status: id, duration, source });
  return true;
}

/** Several specs at once (an OnHit's or an ability's list). */
export function applyStatuses(ctx: Ctx, u: Unit, specs: readonly StatusSpec[] | undefined, opts: ApplyOptions = {}): void {
  if (specs) for (const spec of specs) applyStatus(ctx, u, spec, opts);
}

/** Takes a status off. No event if it was not on. */
export function removeStatus(ctx: Ctx, u: Unit, id: StatusId, reason: StatusEndReason): void {
  const was = u.status[id];
  delete u.status[id];
  if (!was) return;
  ctx.events.push({ t: "statusEnd", unit: u.id, status: id, reason });
  // A raised shield that stores what it stops (BlockAbility.stores): however it ended, it leaves its champion a shield.
  const stance = id === "block" && u.kind === "champion" && was.slot ? abilityOf(u, was.slot) : undefined;
  const stores = stance?.kind === "block" ? stance.stores : undefined;
  const amount = stores ? Math.min(stores.max, (was.stopped ?? 0) * stores.share) : 0;
  if (stores && amount > 0) applyStatus(ctx, u, { id: "shield", duration: stores.duration, amount }, { source: u, slot: was.slot });
}

/** A raised shield took a hit of `damage` (BlockAbility.stores): counted toward the shield it leaves. */
export function storeStopped(u: Unit, damage: number): void {
  const s = u.status.block;
  if (s && damage > 0) s.stopped = (s.stopped ?? 0) + damage;
}

/** Removes control and debuffs. */
export function cleanse(ctx: Ctx, u: Unit): void {
  for (const id of STATUS_IDS) {
    const c = STATUSES[id].category;
    if (c === "control" || c === "debuff") removeStatus(ctx, u, id, "cleansed");
  }
}

/** Throws off control, and only control (a spirit that sits on an ally: the `spirit` command): debuffs stay. */
export function throwOffControl(ctx: Ctx, u: Unit): void {
  for (const id of STATUS_IDS) if (STATUSES[id].category === "control") removeStatus(ctx, u, id, "cleansed");
}

/**
 * Throws off what holds back a walk (MeltAbility.frees): a control or debuff that slows it or keeps it from walking or
 * moving, and leaves the rest of the unit free to act (a slow, a root, a ground, adrift; not a stun, a fear or a lure).
 */
export function freeMovement(ctx: Ctx, u: Unit): void {
  for (const id of STATUS_IDS) {
    const d = STATUSES[id];
    if (d.category !== "control" && d.category !== "debuff") continue;
    if (d.blocks.abilities || d.walks) continue;
    if (d.blocks.move || d.blocks.mobility || d.modifies?.moveSpeed === "less") removeStatus(ctx, u, id, "cleansed");
  }
}

/**
 * A melt is over (risen, re-formed early, or swallowed): what going under put on the champion (its `self` statuses and
 * its invulnerability) lasts only as long as the melt, so it comes off with it.
 */
export function endMeltStatuses(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot, reason: "expired" | "consumed"): void {
  const a = abilityOf(u, slot);
  if (a?.kind !== "melt") return;
  for (const id of [...(a.self ?? []).map((st) => st.id), "invulnerable" as const]) {
    if (statusSlot(u, id) === slot) removeStatus(ctx, u, id, reason);
  }
}

/** Numerical slack on a status's damage budget (StatusDef.breaksAfterDamage). */
const BUDGET_EPS = 1e-6;

/**
 * The unit took `damage`: what any damage ends (StatusDef.breaksOnDamage: a sleep) is over, and what a set amount of
 * damage ends (StatusDef.breaksAfterDamage: a frog) has that much less left to take, and ends when nothing is left.
 */
export function breakOnDamage(ctx: Ctx, u: Unit, damage = 0): void {
  for (const id of STATUS_IDS) {
    const s = u.status[id];
    if (!s) continue;
    if (STATUSES[id].breaksOnDamage) removeStatus(ctx, u, id, "broken");
    else if (STATUSES[id].breaksAfterDamage) {
      s.amount -= damage;
      if (s.amount <= BUDGET_EPS) removeStatus(ctx, u, id, "broken");
    }
  }
}

// ---------- stacks ----------
// A status that counts (`amount: "stacks"`: a mark, quills) belongs to the champion whose hits left it: `amount` is
// how many, `source` is whose. What spends them is the status's own rule (combat.ts); counting them is the same for all.

/** Stacks of `owner`'s on the unit: 0 when there are none, or they are another champion's. */
export function stacksOf(u: Unit, id: StatusId, owner: number): number {
  const s = statusOf(u, id);
  return s && s.source === owner ? s.amount : 0;
}

/**
 * `count` more stacks from `source`'s champion, up to `max`, the time started afresh; another champion's are replaced.
 * Returns the stacks now on and whose they are, or null when none could be left (nobody to credit, or the unit cannot take the status).
 */
export function addStacks(ctx: Ctx, u: Unit, id: StatusId, count: number, max: number, duration: number, source: Unit | null): { owner: number; stacks: number; refresh?: boolean } | null {
  const owner = creditOf(ctx.state, source ?? undefined)?.id ?? -1;
  if (owner < 0 || count <= 0 || !canReceive(u, id)) return null;
  const before = stacksOf(u, id, owner);
  const stacks = Math.min(max, before + count);
  if (!applyStatus(ctx, u, { id, duration, amount: stacks }, { source })) return null;
  return before === stacks ? { owner, stacks, refresh: true } : { owner, stacks };
}

/** Quills `owner` left stuck in the unit (status `quills`): 0 when there are none, or they are another champion's. */
export const barbStacks = (u: Unit, owner: number): number => stacksOf(u, "quills", owner);

/** `count` more quills (OnHit.barbs) of `source`'s champion stuck in the unit, up to its Champion.barbs; another champion's are replaced. */
export function addBarbs(ctx: Ctx, u: Unit, count: number, source: Unit | null): void {
  const credit = creditOf(ctx.state, source ?? undefined);
  const spec = credit ? getChampion(credit.champion).barbs : undefined;
  if (!spec) return;
  const on = addStacks(ctx, u, "quills", count, spec.maxStacks, spec.duration, source);
  if (on) ctx.events.push({ t: "barbs", unit: u.id, source: on.owner, stacks: on.stacks, ...(on.refresh && { refresh: true }) });
}

// ---------- a doom that is fed and snuffed, a jinx that is spent ----------

/** The doom `owner` (a champion's id) put on the unit, if it carries one of that champion's. */
export function doomOf(u: Unit, owner: number): StatusState | undefined {
  const s = statusOf(u, "doom");
  return s && s.source === owner ? s : undefined;
}

/**
 * A hit makes a status the unit has run `seconds` longer (OnHit.prolongs), never past the length it was put on for.
 * Returns whether it ran longer.
 */
export function prolongStatus(u: Unit, id: StatusId, seconds: number): boolean {
  // Held off or not, as applyStatus reads it: a slow under a haste still runs longer.
  const s = onClock(u, id);
  if (!s || s.time >= s.total) return false;
  s.time = Math.min(s.total, s.time + seconds);
  return true;
}

/**
 * A status the unit has lasts at least `seconds` more (its length grows with it when it must). For a charge pressed
 * into a wind-up: what was charged at the press is what lands.
 */
export function holdStatus(u: Unit, id: StatusId, seconds: number): void {
  const s = onClock(u, id);
  if (!s || s.time >= seconds) return;
  s.time = seconds;
  s.total = Math.max(s.total, seconds);
}

/**
 * A hit feeds the doom its own champion put on the unit (OnHit.feedsDoom): `damage` more when it goes off, at most
 * `times` times a doom. Returns whether there was one to feed, with room.
 */
export function feedDoom(ctx: Ctx, u: Unit, feed: { damage: number; times: number }, source: Unit | null, full = false): boolean {
  const owner = creditOf(ctx.state, source ?? undefined)?.id ?? -1;
  const s = owner >= 0 ? doomOf(u, owner) : undefined;
  if (!s || (s.fed ?? 0) >= feed.times) return false;
  // Filled (OnHit.fillsDoom): every feed it has room for, at once.
  const feeds = full ? feed.times - (s.fed ?? 0) : 1;
  s.fed = (s.fed ?? 0) + feeds;
  s.amount += feed.damage * feeds;
  ctx.events.push({ t: "doomFed", unit: u.id, source: owner, fed: s.fed, amount: s.amount });
  return true;
}

/**
 * A hit snuffs the doom its own champion put on the unit (OnHit.snuffsDoom): it goes off now, as when its time runs
 * out. Returns whether there was one.
 */
export function snuffDoom(ctx: Ctx, u: Unit, source: Unit | null): boolean {
  const owner = creditOf(ctx.state, source ?? undefined)?.id ?? -1;
  const s = owner >= 0 ? doomOf(u, owner) : undefined;
  if (!s) return false;
  removeStatus(ctx, u, "doom", "consumed");
  burstDoom(ctx, u, s, true);
  return true;
}

/**
 * A jinxed champion is about to start an ability in `slot` (never its basic attack): the ability is lost instead. The
 * button goes on the jinx's cooldown (or keeps its own, if that is longer), the champion is silenced, and the jinx is
 * spent. Returns whether it fizzled.
 */
export function jinxFizzle(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot, abilityId: string): boolean {
  const s = slot === "primary" ? undefined : statusOf(u, "jinx");
  if (!s) return false;
  removeStatus(ctx, u, "jinx", "consumed");
  ctx.events.push({ t: "fizzle", unit: u.id, slot, abilityId });
  if (s.fizzle) {
    const cooldown = s.fizzle.cooldown * ctx.state.tuning.cooldown;
    if (kitAbility(u, slot)?.uses) {
      const locks = u.chargeLocks ??= {};
      locks[slot] = Math.max(locks[slot] ?? 0, cooldown);
    } else u.cooldowns[slot] = Math.max(u.cooldowns[slot], cooldown);
    applyStatus(ctx, u, { id: "silence", duration: s.fizzle.silence }, { source: unitById(ctx.state, s.source) ?? null });
  }
  return true;
}

/** Drops everything (death, a new round). No events. */
export function clearStatuses(u: Unit): void {
  u.status = {};
}

/**
 * What an interrupting status stops, by what it blocks: a wind-up in a slot it blocks is lost (a silence spares a
 * basic attack, a disarm spares the rest), a ground dash ends if it blocks moving, and a channel that can be stopped
 * ends if it blocks abilities.
 */
function interrupt(ctx: Ctx, u: Unit, id: StatusId, source: number): void {
  // An unstoppable channel or charge is not stopped by whatever did take hold.
  if (u.kind !== "champion" || unstoppableAction(u)) return;
  const blocks = STATUSES[id].blocks;
  if (blocks.move) {
    u.dash = null;
    u.scurry = null;
    endLunge(u);
    endRoll(ctx, u);
  }
  if (u.cast && (u.cast.slot === "primary" ? blocks.basic : blocks.abilities)) cancelCast(ctx, u, "interrupted", source);
  if (u.channel && blocks.abilities) {
    u.channel = null;
    ctx.events.push({ t: "channelEnd", unit: u.id, by: source });
  }
  // A stance kept up by its champion (StatusDef.breaksOnControl) drops when its abilities are shut (an open maw closes
  // by its own rule, mouth.ts). A veil goes as a direct hit takes it: seen again, the ambush it saved kept.
  if (blocks.abilities) {
    for (const s of STATUS_IDS) {
      if (!STATUSES[s].breaksOnControl || !u.status[s]) continue;
      if (s === "veil") breakVeil(ctx, u);
      else removeStatus(ctx, u, s, "broken");
    }
  }
}

/**
 * Runs down every status that does not act on a clock, and takes off the ones whose time is up. Every tick, every
 * unit (a dead one too, so nothing is left over when it stands up again on the training range).
 */
export function runDownStatuses(ctx: Ctx, u: Unit): void {
  for (const id of ON_TIMER) {
    const s = u.status[id];
    if (!s) continue;
    const before = s.time;
    s.time = dec(s.time, ctx.dt);
    if (id === "doom" && before > 0.6 && s.time <= 0.6 && s.time > 0 && !u.dead)
      ctx.events.push({ t: "doomWarning", unit: u.id, source: s.source });
    if (s.time > 0) continue;
    removeStatus(ctx, u, id, "expired");
    // What its time running out does (a doom): after it is off, so a blow that kills finds nothing left to clear.
    if (STATUSES[id].onExpire === "damage") burstDoom(ctx, u, s, false);
  }
  if (!u.dead) holdTethers(ctx, u);
}

/**
 * A rope to its holder (StatusDef.tether): further off than its length, however its bearer got there, it snaps into
 * its `snap` (StatusSpec.snap); its holder or its bearer gone from the field (dead, swallowed), it simply ends.
 */
function holdTethers(ctx: Ctx, u: Unit): void {
  for (const id of TETHERS) {
    const s = u.status[id];
    if (!s) continue;
    const holder = unitById(ctx.state, s.source);
    if (!holder || !onField(holder) || !onField(u)) {
      removeStatus(ctx, u, id, "broken");
      continue;
    }
    if (Math.hypot(u.x - holder.x, u.z - holder.z) <= s.amount) continue;
    removeStatus(ctx, u, id, "snapped");
    if (s.snap) applyStatus(ctx, u, s.snap, { source: holder });
  }
}

/**
 * Whether a champion is walking now (StatusDef.walking): moving under its own legs, its own steps or driven ones (a
 * fear walks it). A leap, a dash, a slide (scurry), a roll, a blink or a shove is not walking, nor is standing rooted
 * or being carried inside another unit (asked by name, not left to `mvx` being cleared when each starts).
 */
function walking(u: Unit): boolean {
  if (u.kind !== "champion" || u.inside >= 0 || u.forced || u.leap || u.dash || u.scurry || u.possess || u.roll || blocked(u, "move")) return false;
  return Math.hypot(u.mvx, u.mvz) > WALK_EPS;
}

/** A ground pursuit. Distance lost to a blink or a corner must be made up on foot. */
function chaseQuarry(ctx: Ctx, u: Unit, dog: NonNullable<StatusState["hound"]>): void {
  if (!onField(u) || hound.attack.kind !== "melee") return;
  const dx = u.x - dog.x;
  const dz = u.z - dog.z;
  const d = Math.hypot(dx, dz);
  const gap = d - u.radius - hound.radius / 2;
  if (gap <= 0) return;
  const step = Math.min(gap, hound.attack.chaseSpeed * ctx.state.tuning.moveSpeed * ctx.dt) / d;
  const at = resolveSolid(ctx.state, dog.x + dx * step, dog.z + dz * step, hound.radius);
  dog.x = at.x;
  dog.z = at.z;
}

function canBite(ctx: Ctx, u: Unit, dog: StatusState["hound"]): boolean {
  return !!dog && onField(u) && !offGround(u) && !isImmaterial(u)
    && Math.hypot(dog.x - u.x, dog.z - u.z) <= hound.radius + u.radius + rules.companion.bitePad
    && !blocker(ctx.state, dog, u, 0, true);
}

/** The statuses that act on a clock (`periodic`: burn, regen, surge) act and run down. Only for a living unit while the round is fought. */
export function tickPeriodicStatuses(ctx: Ctx, u: Unit): void {
  if (ctx.state.phase !== "fight") return;
  for (const id of PERIODIC) {
    const s = u.status[id];
    const interval = STATUSES[id].tickInterval!;
    if (!s || u.dead) continue;
    s.time = dec(s.time, ctx.dt);
    if (s.hound) chaseQuarry(ctx, u, s.hound);
    // A bleed (StatusDef.walking) ticks faster while its champion walks.
    const pace = STATUSES[id].walking;
    const accelerated = pace && walking(u);
    s.tick -= accelerated ? ctx.dt * pace : ctx.dt;
    if (s.tick <= 0) {
      s.tick += interval;
      const source = unitById(ctx.state, s.source) ?? null;
      // What a tick does is the status's own data, so a new damage-over-time or heal-over-time status is only a row.
      if (STATUSES[id].periodic === "damage") {
        // The hound's bites are the damage of Run to Ground itself. Shared burns and bleeds can
        // be refreshed by unrelated abilities, so they do not inherit the last ultimate's credit.
        const metric = id === "maul" && source?.kind === "champion" ? abilityOf(source, "ultimate")?.id : undefined;
        // Missing a bite spends that beat. Catching up never pays out missed damage.
        const landed = (id !== "maul" || canBite(ctx, u, s.hound)) && hurt(ctx, u, s.amount * interval, source, { dot: true, metric });
        if (landed && s.hound) s.hound.bites++;
        if (landed && id === "bleed" && accelerated) ctx.events.push({ t: "bleedStep", unit: u.id });
      } else if (STATUSES[id].periodic === "heal") heal(ctx, u, s.amount * interval, source, s.slot);
      else if (STATUSES[id].periodic === "energy" && u.kind === "champion") addEnergy(u, s.amount * interval);
    }
    if (u.status[id] === s && s.time <= 0) removeStatus(ctx, u, id, "expired");
  }
}
