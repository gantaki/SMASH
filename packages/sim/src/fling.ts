// A companion swung round its owner on his line (CompanionInteraction `fling`: Haul's Harpoon into his Anchor). The
// shot hooks it where it lies as cover; the line holds it for its `latch` (the owner's `yank`); then he swings it round
// himself toward the cursor and it is gone when the swing ends. The swing is laid out once, at the end of the latch
// (`planFlight`), and read by the companion's tick (companions.ts: `fly`) and by the client's telegraph alike; only its
// middle moves after that, with its owner while he swings it.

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

/** The radius of a swing at `t` (0..1): it bends from `r0` to `r1` by the time it reaches the cursor's direction. */
const radiusAt = (f: Flight, t: number): number => f.r0 + (f.r1 - f.r0) * Math.min(1, t / Math.max(1e-6, f.bendAt));

/**
 * The swing its owner would give the companion if the latch ended now, toward `aim` (the client draws this while the
 * line holds; the end of the latch lays it out for good). Duration: its length at the fling's speed.
 */
export function planFlight(owner: { x: number; z: number; face: number }, pet: { x: number; z: number; radius: number }, spec: FlingSpec, slot: AbilitySlot, ex: boolean, aim: { x: number; z: number }): Flight {
  const minR = spec.stopDistance + pet.radius;
  const r0 = Math.min(spec.range, Math.max(Math.hypot(pet.x - owner.x, pet.z - owner.z), minR));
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

/** The length of a swing's way, in metres: its radius bends from `r0` to `r1` over `bendAt` of it, then holds. */
export function flightLength(f: Flight): number {
  return Math.abs(f.a1 - f.a0) * (f.bendAt * (f.r0 + f.r1) / 2 + (1 - f.bendAt) * f.r1);
}

/** Where a swing is at `t` (0..1), round its middle as it is now, and which way it is going there (a unit vector). */
export function flightPoint(f: Flight, t: number): { x: number; z: number; dx: number; dz: number } {
  const k = Math.max(0, Math.min(1, t));
  const turn = f.a1 - f.a0;
  const a = f.a0 + turn * k;
  const r = radiusAt(f, k);
  const s = Math.sign(turn) || 1;
  // Round the circle, and out (or in) by as much as its radius grows a radian of the way while it bends.
  const grow = k < f.bendAt ? (f.r1 - f.r0) / Math.max(1e-6, f.bendAt * Math.abs(turn)) : 0;
  const dx = s * Math.cos(a) * r + Math.sin(a) * grow;
  const dz = -s * Math.sin(a) * r + Math.cos(a) * grow;
  const d = Math.hypot(dx, dz) || 1;
  return { x: f.px + Math.sin(a) * r, z: f.pz + Math.cos(a) * r, dx: dx / d, dz: dz / d };
}

/** The shot hooked its owner's companion lying as cover: the line holds it for the fling's latch. */
export function startYank(ctx: Ctx, owner: ChampionUnit, pet: CompanionUnit, slot: AbilitySlot, ex: boolean, spec: FlingSpec): void {
  owner.yank = { slot, ex, pet: pet.id, time: spec.latch, total: spec.latch, spin: false };
  ctx.events.push({ t: "yank", unit: owner.id, pet: pet.id, phase: "start" });
}

/** What lets go of a line: control on its owner; while it holds, the companion no longer lying where it was. */
function yankLost(u: ChampionUnit, pet: CompanionUnit | undefined, spinning: boolean): boolean {
  if (u.dead || u.inside >= 0 || !!u.forced || !!u.leap || blocked(u, "abilities") || !pet) return true;
  return spinning ? pet.mode !== "fling" || !onField(pet) : !liesAsCover(pet);
}

/** Whether `c` is held on its owner's line (it cannot run out of its time meanwhile). */
export function heldOnLine(state: MatchState, c: CompanionUnit): boolean {
  const owner = unitById(state, c.owner);
  return owner?.kind === "champion" && owner.yank?.pet === c.id && !owner.yank.spin;
}

/**
 * One tick of a line holding its owner's companion: let go of (`lost`); its latch over, the swing (`rip`: it goes
 * round him, companions.ts); the swing over (the companion is gone), the line is done.
 */
export function updateYank(ctx: Ctx, u: ChampionUnit, rip: (u: ChampionUnit, pet: CompanionUnit, spec: FlingSpec, slot: AbilitySlot, ex: boolean) => void): void {
  const y = u.yank;
  if (!y) return;
  const found = unitById(ctx.state, y.pet);
  const pet = found?.kind === "companion" ? found : undefined;
  const spec = flingOf(u, y.slot, y.ex);
  if (y.spin) {
    // Swinging it: done when it is (it is gone); let go of under control, and it goes on round where he stood.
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
