// A companion swung round its owner on his line (CompanionInteraction `fling`: Rosmar's Harpoon into his Anchor). The
// shot hooks it where it lies as cover; the line holds it for its `latch` (the owner's `yank`); then he swings it round
// himself toward the cursor, and where the swing ends it lies as cover again for what its time has left. The swing is
// laid out once, at the end of the latch (`planFlight`), and read by the companion's tick (companions.ts: `fly`) and by
// the client's telegraph alike; only its middle moves after that, with its owner while he swings it.

import { getChampion, type AbilitySlot, type CompanionInteraction } from "@smash/content";
import type { Ctx } from "./context.ts";
import { blocked } from "./status.ts";
import { liesAsCover, onField, unitById, type ChampionUnit, type CompanionUnit, type Flight, type MatchState } from "./state.ts";

export type FlingSpec = Extract<CompanionInteraction, { kind: "fling" }>;

const DEG = Math.PI / 180;
/** Shorter than this (numerical), the cursor gives no direction: the swing goes round the way it faces. */
const NO_WAY = 0.2;
/** A sweep of this many degrees or more is the full circle (numerical). */
const FULL = 359.9;

/** The fling its shot in `slot` makes of its companion, in the version that hooked it (`ex`: its EX's), if it makes one. */
export function flingOf(u: ChampionUnit, slot: AbilitySlot, ex = false): FlingSpec | undefined {
  const base = getChampion(u.champion).abilities[slot];
  const a = ex && base?.ex ? base.ex : base;
  const inter = a?.kind === "projectile" ? a.throughCompanion : undefined;
  return inter?.kind === "fling" ? inter : undefined;
}

/** The slot of a champion's kit that ability `abilityId` (or its EX version) is on, and whether it was the EX. */
export function slotOfAbility(u: ChampionUnit, abilityId: string | null): { slot: AbilitySlot; ex: boolean } | undefined {
  const kit = getChampion(u.champion).abilities;
  for (const [slot, a] of Object.entries(kit) as [AbilitySlot, (typeof kit)[AbilitySlot]][]) {
    if (a?.id === abilityId) return { slot, ex: false };
    if (a?.ex?.id === abilityId) return { slot, ex: true };
  }
  return undefined;
}

const wrap = (a: number): number => {
  let d = a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
};


/** Steps the bend (a spiral) is measured in, to go along it at one pace (numerical). */
const BEND_STEPS = 32;

/** How fast the bend's way grows with `u`, how far through the bend it is (0..1): its radius grows as its angle turns. */
function bendRate(f: Flight, u: number): number {
  const round = Math.abs(f.a1 - f.a0) * f.bendAt;
  return Math.hypot((f.r0 + (f.r1 - f.r0) * u) * round, f.r1 - f.r0);
}

/** The length of the bend's way, in metres, measured in BEND_STEPS. */
function bendLength(f: Flight): number {
  let len = 0;
  for (let i = 0; i < BEND_STEPS; i++) len += (bendRate(f, i / BEND_STEPS) + bendRate(f, (i + 1) / BEND_STEPS)) / (2 * BEND_STEPS);
  return len;
}

/** How far through the bend (`u`, 0..1) it is once it has gone `s` metres along it, measured as bendLength measures. */
function bentAfter(f: Flight, s: number): number {
  let gone = 0;
  for (let i = 0; i < BEND_STEPS; i++) {
    const step = (bendRate(f, i / BEND_STEPS) + bendRate(f, (i + 1) / BEND_STEPS)) / (2 * BEND_STEPS);
    if (gone + step >= s) return (i + (step > 1e-12 ? (s - gone) / step : 1)) / BEND_STEPS;
    gone += step;
  }
  return 1;
}

/** The length of a swing's two parts, in metres: the bending part (a spiral, as round and as far in or out as it goes) and the rest (round at `r1`). */
function parts(f: Flight): { bend: number; rest: number } {
  return { bend: bendLength(f), rest: Math.abs(f.a1 - f.a0) * (1 - f.bendAt) * f.r1 };
}

/**
 * How far round its turn (`k`, 0..1) a swing is `t` (0..1) of its time in, and how far through its bend (`bent`, 0..1:
 * its radius is that share of the way from `r0` to `r1`): at one pace over its whole length. The bend is timed by its
 * own length and gone along by the way covered, so one with no turn to speak of (the cursor on the line from him
 * through it, a full circle) still goes in or out at that pace, at the start, rather than jumping, and one that turns
 * far while it bends keeps the pace too.
 */
function progressAt(f: Flight, t: number): { k: number; bent: number } {
  const { bend, rest } = parts(f);
  const share = bend + rest > 1e-9 ? bend / (bend + rest) : 1;
  if (t <= share) {
    // Along the spiral by the way gone, not by its angle: its radius changes the pace an angle is gone at.
    const bent = share > 1e-9 ? bentAfter(f, (t / share) * bend) : 1;
    return { k: f.bendAt * bent, bent };
  }
  return { k: f.bendAt + (1 - f.bendAt) * ((t - share) / Math.max(1e-9, 1 - share)), bent: 1 };
}

/**
 * The swing its owner would give the companion if the latch ended now, toward `aim` (the client draws this while the
 * line holds; the end of the latch lays it out for good). Duration: its length at the fling's speed.
 */
export function planFlight(owner: { x: number; z: number; face: number }, pet: { x: number; z: number; radius: number }, spec: FlingSpec, slot: AbilitySlot, ex: boolean, aim: { x: number; z: number }): Flight {
  const minR = spec.stopDistance + pet.radius;
  // Where it lies, even out of the swing's reach (a harpoon flies further, and he walks on the line): what is out of
  // it is brought in over the bend, never jumped.
  const r0 = Math.hypot(pet.x - owner.x, pet.z - owner.z);
  const a0 = Math.atan2(pet.x - owner.x, pet.z - owner.z);
  const ax = aim.x - owner.x;
  const az = aim.z - owner.z;
  const dc = Math.hypot(ax, az);
  // The cursor's direction from him, the shorter way round from where it lies; on top of him, the way he faces.
  const toCursor = wrap((dc < NO_WAY ? owner.face : Math.atan2(ax, az)) - a0);
  const cap = Math.min(spec.sweep, 360) * DEG;
  const way = Math.sign(toCursor) || 1;
  const turn = spec.sweep >= FULL ? way * 2 * Math.PI : Math.max(-cap, Math.min(cap, toCursor));
  // Bent toward the cursor's distance, freely in toward him, hardly out (and never past its reach either way).
  const want = dc < NO_WAY ? r0 : dc;
  const r1 = Math.min(spec.range, Math.max(minR, Math.max(r0 - spec.bendIn, Math.min(r0 + spec.bendOut, want))));
  const bendAt = Math.abs(turn) > 1e-6 ? Math.min(1, Math.abs(toCursor) / Math.abs(turn)) : 1;
  const f: Flight = { slot, ex, px: owner.x, pz: owner.z, a0, a1: a0 + turn, r0, r1, bendAt, t: 0, duration: 0, hit: [] };
  f.duration = Math.max(flightLength(f) / spec.speed, 1e-3);
  return f;
}

/** The length of a swing's way, in metres: round and in (or out) while its radius bends, then round at `r1`. */
export function flightLength(f: Flight): number {
  const { bend, rest } = parts(f);
  return bend + rest;
}

/**
 * Where a swing is `t` (0..1) of its time in, round its middle as it is now, and which way it is going there (a unit
 * vector). It goes at one pace along its whole way, the bend included.
 */
export function flightPoint(f: Flight, t: number): { x: number; z: number; dx: number; dz: number } {
  const { k, bent } = progressAt(f, Math.max(0, Math.min(1, t)));
  const turn = f.a1 - f.a0;
  const a = f.a0 + turn * k;
  const r = f.r0 + (f.r1 - f.r0) * bent;
  const s = Math.sign(turn) || 1;
  // Round the circle (by its radius a radian), and out or in by as much as its radius grows a radian while it bends.
  // (A swing that is all bend ends going the way the bend goes, not round: its last blow is struck that way.)
  const bending = bent < 1 || f.bendAt >= 1 - 1e-9;
  const roundBy = Math.abs(turn) * f.bendAt;
  let dx: number;
  let dz: number;
  if (bending && roundBy < 1e-6) {
    // No way round to speak of: straight in or out.
    const out = Math.sign(f.r1 - f.r0) || 1;
    dx = Math.sin(a) * out;
    dz = Math.cos(a) * out;
  } else {
    const grow = bending ? (f.r1 - f.r0) / roundBy : 0;
    dx = s * Math.cos(a) * r + Math.sin(a) * grow;
    dz = -s * Math.sin(a) * r + Math.cos(a) * grow;
  }
  const d = Math.hypot(dx, dz) || 1;
  return { x: f.px + Math.sin(a) * r, z: f.pz + Math.cos(a) * r, dx: dx / d, dz: dz / d };
}

/** The shot hooked its owner's companion lying as cover: the line holds it for the fling's latch. */
export function startYank(ctx: Ctx, owner: ChampionUnit, pet: CompanionUnit, slot: AbilitySlot, ex: boolean, spec: FlingSpec): void {
  owner.yank = { slot, ex, pet: pet.id, time: spec.latch, total: spec.latch, spin: false };
  ctx.events.push({ t: "yank", unit: owner.id, pet: pet.id, phase: "start" });
}

/** Lets go of a line at once (its owner was taken somewhere else: a portal): a companion swinging stops where it is. */
export function letGo(ctx: Ctx, u: ChampionUnit): void {
  if (!u.yank) return;
  ctx.events.push({ t: "yank", unit: u.id, pet: u.yank.pet, phase: "lost" });
  u.yank = null;
}

/** What lets go of a line: control on its owner; while it holds, the companion no longer lying where it was. */
function yankLost(u: ChampionUnit, pet: CompanionUnit | undefined, spinning: boolean): boolean {
  if (u.dead || u.inside >= 0 || !!u.forced || !!u.leap || blocked(u, "abilities") || !pet) return true;
  return spinning ? pet.mode !== "fling" || !onField(pet) : !liesAsCover(pet);
}

/**
 * Whether `c` is on its owner's line for a fling: held through the latch or swung round (let go of mid-swing, until its
 * next tick lays it down where it is). Nothing hurts it meanwhile (combat.ts `hurt`): the swing is not cut short by a
 * stray shot.
 */
export function onLine(state: MatchState, c: CompanionUnit): boolean {
  if (c.dead) return false;
  if (c.mode === "fling") return true;
  const owner = unitById(state, c.owner);
  return owner?.kind === "champion" && owner.yank?.pet === c.id;
}

/** Whether `c` is held on its owner's line through the latch (its time runs on, but cannot end it meanwhile). */
export function heldOnLine(state: MatchState, c: CompanionUnit): boolean {
  const owner = unitById(state, c.owner);
  return owner?.kind === "champion" && owner.yank?.pet === c.id && !owner.yank.spin;
}

/**
 * One tick of a line holding its owner's companion: let go of (`lost`); its latch over, the swing (`rip`: it goes
 * round him, companions.ts); the swing over (the companion lies as cover or is gone), the line is done.
 */
export function updateYank(ctx: Ctx, u: ChampionUnit, rip: (u: ChampionUnit, pet: CompanionUnit, spec: FlingSpec, slot: AbilitySlot, ex: boolean) => void): void {
  const y = u.yank;
  if (!y) return;
  const found = unitById(ctx.state, y.pet);
  const pet = found?.kind === "companion" ? found : undefined;
  const spec = flingOf(u, y.slot, y.ex);
  if (y.spin) {
    // Swinging it: done when it is (it lies as cover again, or is gone); let go of under control (a stun, a silence,
    // a shove), and it stops where it is (companions.ts `fly`).
    if (!pet || pet.mode !== "fling" || !onField(pet)) u.yank = null;
    else if (!spec || yankLost(u, pet, true)) {
      u.yank = null;
      ctx.events.push({ t: "yank", unit: u.id, pet: y.pet, phase: "lost" });
    }
    return;
  }
  if (!spec || yankLost(u, pet, false)) {
    u.yank = null;
    ctx.events.push({ t: "yank", unit: u.id, pet: y.pet, phase: "lost" });
    return;
  }
  y.time -= ctx.dt;
  if (y.time > 1e-9) return;
  ctx.events.push({ t: "yank", unit: u.id, pet: y.pet, phase: "rip" });
  rip(u, pet!, spec, y.slot, y.ex);
  u.yank = pet!.mode === "fling" ? { ...y, spin: true, time: pet!.flight?.duration ?? 0, total: pet!.flight?.duration ?? 0 } : null;
}
