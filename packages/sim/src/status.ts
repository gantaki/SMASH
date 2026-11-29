// Status effects: putting them on, how they combine, immunities, ticking, and the queries the rest of the sim asks.
// What each status *is* (category, stacking, what it blocks) is data in packages/content/src/statuses.ts.
// Nothing else in the sim reads or writes `unit.status` directly: it goes through these functions.

import { STATUSES, STATUS_IDS, getChampion, type Ability, type AbilitySlot, type OnHit, type StatusBlocks, type StatusId, type StatusSpec } from "@smash/content";
import { cancelCast, heal, hurt } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { solidAt } from "./floor.ts";
import { angleDiff } from "./math.ts";
import { creditOf, unitById, type ChampionUnit, type StatusState, type Unit } from "./state.ts";

const DEG = Math.PI / 180;

/** Why a status came off before (or when) its time ran out. Reported in the statusEnd event. */
export type StatusEndReason = "expired" | "consumed" | "broken" | "cleansed";

const dec = (v: number, dt: number): number => (v > dt ? v - dt : 0);

// ---------- queries ----------

/** The status's state, if the unit is under it. */
export const statusOf = (u: Unit, id: StatusId): StatusState | undefined => {
  const s = u.status[id];
  return s && s.time > 0 ? s : undefined;
};

export const hasStatus = (u: Unit, id: StatusId): boolean => !!statusOf(u, id);

/** Seconds left, 0 when the unit is not under it. */
export const statusTime = (u: Unit, id: StatusId): number => statusOf(u, id)?.time ?? 0;

/** The ability slot that put a stance on, or null. */
export const statusSlot = (u: Unit, id: StatusId): AbilitySlot | null => statusOf(u, id)?.slot ?? null;

/** Strength right now: `amount`, scaled down linearly over the duration for a fading status. */
const strengthOf = (s: StatusState | undefined): number =>
  !s || s.time <= 0 ? 0 : s.fading && s.total > 0 ? s.amount * (s.time / s.total) : s.amount;

export const statusStrength = (u: Unit, id: StatusId): number => strengthOf(u.status[id]);

/** How strong the unit's slow is right now (0..1). A fading snare wears off linearly. */
export const currentSlow = (u: Unit): number => statusStrength(u, "slow");

/** Move speed multiplier from slow and haste. */
export const statusSpeedFactor = (u: Unit): number => (1 - statusStrength(u, "slow")) * (1 + statusStrength(u, "haste"));

/** The stance's ability, when the unit is a champion under it and the slot still holds an ability of that kind. */
export function stanceAbility<K extends "counter" | "veil" | "hover" | "reflect" | "bristle">(u: Unit, id: K): Extract<Ability, { kind: K }> | undefined {
  const slot = statusSlot(u, id);
  if (u.kind !== "champion" || !slot) return undefined;
  const a = getChampion(u.champion).abilities[slot];
  return a?.kind === id ? (a as Extract<Ability, { kind: K }>) : undefined;
}

/** A channel that cannot be stopped is running. */
function unstoppableChannel(u: ChampionUnit): boolean {
  if (!u.channel) return false;
  const a = getChampion(u.champion).abilities[u.channel.slot];
  return a?.kind === "channel" && a.unstoppable;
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
 * The share of a hit's damage a unit takes (1 = all of it): damage reduction, in one place. `guard` cuts everything;
 * a bristle stance cuts direct hits from inside its arc. They do not multiply: the stronger one counts.
 */
export function damageTaken(u: Unit, hit: HitShape): number {
  const bristle = inBristleArc(u, hit) ? (stanceAbility(u, "bristle")?.reduction ?? 0) : 0;
  return 1 - Math.min(1, Math.max(statusStrength(u, "guard"), bristle));
}

/** A roll is over, however it ended (it arrived, hit someone, was stopped): the guard it came with goes too. */
export function endRoll(ctx: Ctx, u: Unit): void {
  if (u.kind !== "champion" || !u.roll) return;
  const slot = u.roll.slot;
  u.roll = null;
  if (statusSlot(u, "guard") === slot) removeStatus(ctx, u, "guard", "expired");
  ctx.events.push({ t: "rollEnd", unit: u.id, x: u.x, z: u.z });
}

/** Takes no damage right now: invulnerable, or braced. */
export const isInvulnerable = (u: Unit): boolean => hasStatus(u, "invulnerable") || (u.kind === "champion" && !!u.brace);

/** Ignores control right now: unstoppable, invulnerable, braced, or in an unstoppable channel. */
export const isUnstoppable = (u: Unit): boolean =>
  hasStatus(u, "unstoppable") || isInvulnerable(u) || (u.kind === "champion" && unstoppableChannel(u));

/** Whether `id` would take on this unit right now (it is alive, can carry it, and is not immune to it). */
export function canReceive(u: Unit, id: StatusId): boolean {
  if (u.dead) return false;
  const def = STATUSES[id];
  if (u.kind === "companion" && !def.companions) return false;
  if (def.category === "control") return !isUnstoppable(u);
  if (def.category === "debuff") return !isInvulnerable(u);
  return true;
}

/** Some status the unit is under stops it from doing this. */
export function blocked(u: Unit, what: keyof StatusBlocks): boolean {
  for (const id of STATUS_IDS) if (STATUSES[id].blocks[what] && hasStatus(u, id)) return true;
  return false;
}

export const isMobility = (a: Ability): boolean =>
  a.kind === "blink" || a.kind === "leap" || a.kind === "dash" || a.kind === "scurry" || a.kind === "swap" || a.kind === "recoil" || a.kind === "roll";

/** Statuses forbid using this ability right now (cooldowns, costs and what the champion is busy with aside). */
export function abilityBlocked(u: Unit, slot: AbilitySlot, a: Ability): boolean {
  if (blocked(u, slot === "primary" ? "basic" : "abilities")) return true;
  return isMobility(a) && blocked(u, "mobility");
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
}

/**
 * Puts a status on a unit, following the status's rules in content (immunity, stacking, interrupts).
 * Returns whether it changed anything: false if the unit could not take it, or if a "strongest" status already on is
 * stronger. Emits a `status` event when it took. A stance needs the slot of the ability it belongs to.
 */
export function applyStatus(ctx: Ctx, u: Unit, spec: StatusSpec, opts: ApplyOptions = {}): boolean {
  const { id, duration } = spec;
  if (duration <= 0 || !canReceive(u, id)) return false;
  const def = STATUSES[id];
  // A stance does its work through its ability's own numbers (stanceAbility): without the slot it would half-work.
  if (def.category === "stance" && !opts.slot) return false;
  const amount = spec.amount ?? 0;
  const fading = !!spec.fading;
  const old = statusOf(u, id);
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
  } else {
    setStatus(u, id, { time: duration, amount, fading, source, slot });
  }
  if (def.interrupts) interrupt(ctx, u, id, source);
  ctx.events.push({ t: "status", unit: u.id, status: id, duration });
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
  if (was) ctx.events.push({ t: "statusEnd", unit: u.id, status: id, reason });
}

/** Removes control and debuffs. */
export function cleanse(ctx: Ctx, u: Unit): void {
  for (const id of STATUS_IDS) {
    const c = STATUSES[id].category;
    if (c === "control" || c === "debuff") removeStatus(ctx, u, id, "cleansed");
  }
}

/** Stacks of `owner`'s mark on the unit: 0 when there is none, or it is another champion's. */
export function markStacks(u: Unit, owner: number): number {
  const s = statusOf(u, "mark");
  return s && s.source === owner ? s.amount : 0;
}

/** One more stack of a mark (OnHit.mark) from `source`'s champion; another champion's mark is replaced. */
export function addMark(ctx: Ctx, u: Unit, spec: NonNullable<OnHit["mark"]>, source: Unit | null): void {
  const owner = creditOf(ctx.state, source ?? undefined)?.id ?? -1;
  if (owner < 0 || !canReceive(u, "mark")) return;
  const stacks = Math.min(spec.maxStacks, markStacks(u, owner) + 1);
  applyStatus(ctx, u, { id: "mark", duration: spec.duration, amount: stacks }, { source });
  ctx.events.push({ t: "mark", unit: u.id, source: owner, stacks });
}

/** Quills `owner` left stuck in the unit (status `quills`): 0 when there are none, or they are another champion's. */
export function barbStacks(u: Unit, owner: number): number {
  const s = statusOf(u, "quills");
  return s && s.source === owner ? s.amount : 0;
}

/** `count` more quills (OnHit.barbs) of `source`'s champion stuck in the unit, up to its Champion.barbs; another champion's are replaced. */
export function addBarbs(ctx: Ctx, u: Unit, count: number, source: Unit | null): void {
  const credit = creditOf(ctx.state, source ?? undefined);
  const spec = credit ? getChampion(credit.champion).barbs : undefined;
  if (!credit || !spec || count <= 0 || !canReceive(u, "quills")) return;
  const stacks = Math.min(spec.maxStacks, barbStacks(u, credit.id) + count);
  applyStatus(ctx, u, { id: "quills", duration: spec.duration, amount: stacks }, { source });
  ctx.events.push({ t: "barbs", unit: u.id, source: credit.id, stacks });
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
  if (u.kind !== "champion") return;
  const blocks = STATUSES[id].blocks;
  if (blocks.move) {
    // A charge, a scurry or a roll was passing over a hole: stopped above it, it is a fall credited to whoever stopped it.
    if ((u.dash || u.scurry || u.roll?.phase === "go") && !solidAt(ctx.state, u.x, u.z)) u.draggedBy = source;
    u.dash = null;
    u.scurry = null;
    endRoll(ctx, u);
  }
  if (u.cast && (u.cast.slot === "primary" ? blocks.basic : blocks.abilities)) cancelCast(ctx, u);
  if (u.channel && blocks.abilities && !unstoppableChannel(u)) {
    u.channel = null;
    ctx.events.push({ t: "channelEnd", unit: u.id });
  }
}

/**
 * Runs down every status that does not act on a clock, and takes off the ones whose time is up. Every tick, every
 * unit (a dead one too, so nothing is left over when it stands up again on the training range).
 */
export function runDownStatuses(ctx: Ctx, u: Unit): void {
  for (const id of STATUS_IDS) {
    const s = u.status[id];
    if (!s || STATUSES[id].tickInterval) continue;
    s.time = dec(s.time, ctx.dt);
    if (s.time <= 0) removeStatus(ctx, u, id, "expired");
  }
}

/** The statuses that act on a clock (`periodic`: burn, regen) act and run down. Only for a living unit while the round is fought. */
export function tickPeriodicStatuses(ctx: Ctx, u: Unit): void {
  if (ctx.state.phase !== "fight") return;
  for (const id of STATUS_IDS) {
    const s = u.status[id];
    const interval = STATUSES[id].tickInterval;
    if (!s || !interval || u.dead) continue;
    s.time = dec(s.time, ctx.dt);
    s.tick -= ctx.dt;
    if (s.tick <= 0) {
      s.tick += interval;
      const source = unitById(ctx.state, s.source) ?? null;
      // What a tick does is the status's own data, so a new damage-over-time or heal-over-time status is only a row.
      if (STATUSES[id].periodic === "damage") hurt(ctx, u, s.amount * interval, source, { dot: true });
      else if (STATUSES[id].periodic === "heal") heal(ctx, u, s.amount * interval, source);
    }
    if (u.status[id] === s && s.time <= 0) removeStatus(ctx, u, id, "expired");
  }
}
