// A companion ripped out by its owner's line (CompanionInteraction `fling`: Haul's Harpoon into his Anchor). The shot
// hooks it where it lies as cover; the line holds for its `latch` (the owner's `yank`, here); then he rips it out and it
// flies one of the ways of FlingPath toward the cursor. Where it goes is laid out once, at the rip (`planFlight`), and
// read by the companion's tick (companions.ts: `fly`) and by the client's telegraph alike, from the same function.

import { ABILITY_SLOTS, getChampion, type AbilitySlot, type CompanionInteraction, type FlingPath } from "@smash/content";
import type { Ctx } from "./context.ts";
import { blocked } from "./status.ts";
import { liesAsCover, unitById, type ChampionUnit, type CompanionUnit, type Flight, type MatchState } from "./state.ts";

export type FlingSpec = Extract<CompanionInteraction, { kind: "fling" }>;

/** Shorter than this (numerical), the cursor gives no way: the owner's facing does. */
const NO_WAY = 0.2;

/** The fling a champion's shot in `slot` makes of its companion, if it makes one (its EX version flings the same). */
export function flingOf(u: ChampionUnit, slot: AbilitySlot): FlingSpec | undefined {
  const a = getChampion(u.champion).abilities[slot];
  const inter = a?.kind === "projectile" ? a.throughCompanion : undefined;
  return inter?.kind === "fling" ? inter : undefined;
}

/** The slot of a champion's kit that ability `abilityId` (or its EX version) is on. */
export function slotOfAbility(u: ChampionUnit, abilityId: string | null): AbilitySlot | undefined {
  const kit = getChampion(u.champion).abilities;
  return ABILITY_SLOTS.find((s) => kit[s]?.id === abilityId || kit[s]?.ex?.id === abilityId);
}

/** The way a fling flies in this match: the training range's pick (MatchState.training.fling), or its content's own. */
export const flingPath = (state: MatchState, spec: FlingSpec): FlingPath => state.training.fling ?? spec.path;

const wrap = (a: number): number => {
  let d = a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
};

/** The unit way from (x, z) to `to`, or the owner's facing when `to` is on top of it. */
function way(x: number, z: number, to: { x: number; z: number }, face: number): { x: number; z: number } {
  const dx = to.x - x;
  const dz = to.z - z;
  const d = Math.hypot(dx, dz);
  return d < NO_WAY ? { x: Math.sin(face), z: Math.cos(face) } : { x: dx / d, z: dz / d };
}

/** The length of a flight's way, in metres. */
export function flightLength(f: Flight): number {
  switch (f.path) {
    case "line":
    case "lob":
      return Math.hypot(f.x1 - f.x0, f.z1 - f.z0);
    case "sling":
      return Math.hypot(f.px - f.x0, f.pz - f.z0) + Math.hypot(f.x1 - f.px, f.z1 - f.pz);
    case "swing":
      return Math.abs(wrap(f.a1 - f.a0)) * f.r;
  }
}

/**
 * Where the companion would fly if its owner ripped it out now, toward `aim` (the client draws this while the line
 * holds; the rip lays it out for good). Duration: its length at the fling's speed; a lob, which goes over everything,
 * takes at least what half the range would.
 */
export function planFlight(owner: ChampionUnit, pet: { x: number; z: number; radius: number }, spec: FlingSpec, path: Exclude<FlingPath, "pull">, slot: AbilitySlot, aim: { x: number; z: number }): Flight {
  const f: Flight = { path, slot, x0: pet.x, z0: pet.z, x1: pet.x, z1: pet.z, px: owner.x, pz: owner.z, a0: 0, a1: 0, r: 0, t: 0, duration: 0, hit: [] };
  if (path === "line") {
    const w = way(pet.x, pet.z, aim, owner.face);
    f.x1 = pet.x + w.x * spec.range;
    f.z1 = pet.z + w.z * spec.range;
  } else if (path === "lob") {
    const dx = aim.x - pet.x;
    const dz = aim.z - pet.z;
    const d = Math.hypot(dx, dz);
    const k = d > spec.range ? spec.range / d : 1;
    f.x1 = pet.x + dx * k;
    f.z1 = pet.z + dz * k;
  } else if (path === "sling") {
    const w = way(owner.x, owner.z, aim, owner.face);
    f.x1 = owner.x + w.x * spec.range;
    f.z1 = owner.z + w.z * spec.range;
  } else {
    // Round him on the chain as long as it lies from him (no shorter than his reach to it), toward the cursor's side.
    f.r = Math.min(spec.range, Math.max(Math.hypot(pet.x - owner.x, pet.z - owner.z), spec.stopDistance + pet.radius));
    f.a0 = Math.atan2(pet.x - owner.x, pet.z - owner.z);
    f.a1 = f.a0 + wrap(Math.atan2(aim.x - owner.x, aim.z - owner.z) - f.a0);
    f.x0 = owner.x + Math.sin(f.a0) * f.r;
    f.z0 = owner.z + Math.cos(f.a0) * f.r;
    f.x1 = owner.x + Math.sin(f.a1) * f.r;
    f.z1 = owner.z + Math.cos(f.a1) * f.r;
  }
  const length = path === "lob" ? Math.max(flightLength(f), spec.range / 2) : flightLength(f);
  f.duration = Math.max(length / spec.speed, 1e-3);
  return f;
}

/** Where a flight is at `t` (0..1), and which way it is going there (a unit vector). */
export function flightPoint(f: Flight, t: number): { x: number; z: number; dx: number; dz: number } {
  const k = Math.max(0, Math.min(1, t));
  if (f.path === "swing") {
    const a = f.a0 + (f.a1 - f.a0) * k;
    const s = Math.sign(f.a1 - f.a0) || 1;
    return { x: f.px + Math.sin(a) * f.r, z: f.pz + Math.cos(a) * f.r, dx: Math.cos(a) * s, dz: -Math.sin(a) * s };
  }
  if (f.path === "sling") {
    const l1 = Math.hypot(f.px - f.x0, f.pz - f.z0);
    const l2 = Math.hypot(f.x1 - f.px, f.z1 - f.pz);
    const s = k * (l1 + l2);
    if (s < l1 && l1 > 1e-6) {
      const q = s / l1;
      return { x: f.x0 + (f.px - f.x0) * q, z: f.z0 + (f.pz - f.z0) * q, dx: (f.px - f.x0) / l1, dz: (f.pz - f.z0) / l1 };
    }
    const q = l2 > 1e-6 ? (s - l1) / l2 : 1;
    return { x: f.px + (f.x1 - f.px) * q, z: f.pz + (f.z1 - f.pz) * q, dx: l2 > 1e-6 ? (f.x1 - f.px) / l2 : 0, dz: l2 > 1e-6 ? (f.z1 - f.pz) / l2 : 1 };
  }
  const d = Math.hypot(f.x1 - f.x0, f.z1 - f.z0);
  return { x: f.x0 + (f.x1 - f.x0) * k, z: f.z0 + (f.z1 - f.z0) * k, dx: d > 1e-6 ? (f.x1 - f.x0) / d : 0, dz: d > 1e-6 ? (f.z1 - f.z0) / d : 1 };
}

/** The shot hooked its owner's companion lying as cover: the line holds it for the fling's latch. */
export function startYank(ctx: Ctx, owner: ChampionUnit, pet: CompanionUnit, slot: AbilitySlot, spec: FlingSpec): void {
  owner.yank = { slot, pet: pet.id, time: spec.latch, total: spec.latch };
  ctx.events.push({ t: "yank", unit: owner.id, pet: pet.id, phase: "start" });
}

/** What lets go of a line holding a companion: control on its owner, or the companion no longer lying where it was. */
function yankLost(state: MatchState, u: ChampionUnit, pet: CompanionUnit | undefined): boolean {
  return u.dead || u.inside >= 0 || !!u.forced || !!u.leap || blocked(u, "abilities") || !pet || !liesAsCover(pet);
}

/**
 * One tick of a line holding its owner's companion: let go of (`lost`), or, its latch over, the rip (`rip`: the
 * companion flies, companions.ts). Path `pull` never holds a line: its owner is dragged at once (projectiles.ts).
 */
export function updateYank(ctx: Ctx, u: ChampionUnit, rip: (u: ChampionUnit, pet: CompanionUnit, spec: FlingSpec, slot: AbilitySlot) => void): void {
  const y = u.yank;
  if (!y) return;
  const found = unitById(ctx.state, y.pet);
  const pet = found?.kind === "companion" ? found : undefined;
  const spec = flingOf(u, y.slot);
  if (!spec || yankLost(ctx.state, u, pet)) {
    u.yank = null;
    ctx.events.push({ t: "yank", unit: u.id, pet: y.pet, phase: "lost" });
    return;
  }
  y.time -= ctx.dt;
  if (y.time > 1e-9) return;
  u.yank = null;
  ctx.events.push({ t: "yank", unit: u.id, pet: y.pet, phase: "rip" });
  rip(u, pet!, spec, y.slot);
}
