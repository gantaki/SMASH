// Muran's glass (ADR 0068): domes that stop the enemy's shots at their edge, and the flasks he leaves lying.
//
// A dome is a shell for shots alone: bodies, blows, ground strikes and sight pass it, and so does any shot of its own side.
// An enemy shot ends on it when it crosses it from outside; one fired from under it, or come there by a gate or a
// jump, is under it already and flies on, out through the glass too. There are two sorts: what his R puts down (the `dome` command: a
// companion in the middle, whose health the stopped shots take) and a Glasshouse (MatchState.glass: nothing breaks it).

import { abilityById, getChampion, rules } from "@smash/content";
import { applyOnHit, damageStructuresInArea, heal, hittables, hurt, pushCrates, targetPos } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { resolveSolid } from "./geometry.ts";
import { applyStatuses } from "./status.ts";
import { champions, companionOf, isAirborne, onField, unitById, type ChampionUnit, type CompanionUnit, type Flask, type MatchState, type Projectile, type Team } from "./state.ts";

/** One dome standing now. `pet`: the companion that holds it up, when it can be broken. */
export interface GlassShell {
  owner: number;
  team: Team;
  x: number;
  z: number;
  radius: number;
  pet?: CompanionUnit;
}

/** The dome a champion's own R holds up right now (the `dome` command, landed), if it has one. */
export function domeOf(state: MatchState, u: ChampionUnit): GlassShell | undefined {
  const cmd = getChampion(u.champion).companion?.command;
  const pet = cmd?.kind === "dome" ? companionOf(state, u) : undefined;
  if (!pet || cmd?.kind !== "dome" || !onField(pet) || pet.mode !== "dome") return undefined;
  return { owner: u.id, team: u.team, x: pet.x, z: pet.z, radius: cmd.radius, pet };
}

/** Every dome standing on the field. */
export function glassShells(state: MatchState): GlassShell[] {
  const out: GlassShell[] = state.glass.map((g) => ({ owner: g.owner, team: g.team, x: g.x, z: g.z, radius: g.radius }));
  for (const u of champions(state)) {
    const d = domeOf(state, u);
    if (d) out.push(d);
  }
  return out;
}

/** Whether a point is under a dome. */
export const under = (d: { x: number; z: number; radius: number }, x: number, z: number): boolean => Math.hypot(x - d.x, z - d.z) < d.radius;

/**
 * The shot `p` has flown from (x0, z0) to where it is now: its owner's glass on the way boosts it, once, and the other
 * team's stops it. Returns whether it was stopped; it then stands at the glass and its damage is done, and the caller
 * ends it. `damage`: what it is hit for now.
 */
export function throughGlass(ctx: Ctx, p: Projectile, shells: readonly GlassShell[], x0: number, z0: number, damage: number): boolean {
  const { state } = ctx;
  for (const d of shells) {
    // (Broken by another shot this tick, it stops nothing more.)
    if (d.pet && !onField(d.pet)) continue;
    const was = under(d, x0, z0);
    const is = under(d, p.x, p.z);
    if (was === is) continue;
    if (d.team === p.team) {
      const a = p.abilityId ? abilityById(p.abilityId) : undefined;
      if (d.owner !== p.credit || a?.kind !== "projectile" || !a.throughGlass || p.glazed) continue;
      p.glazed = true;
      p.range += a.throughGlass.range;
      p.onHit = { ...p.onHit, damage: p.onHit.damage + a.throughGlass.damage };
      ctx.events.push({ t: "shotBoost", id: p.id, x: p.x, z: p.z, abilityId: a.id });
      continue;
    }
    if (!is) continue;
    // Back to where it met the glass.
    const dx = p.x - d.x;
    const dz = p.z - d.z;
    const k = Math.hypot(dx, dz);
    p.x = d.x + (k > 1e-6 ? dx / k : -p.vx / p.speed) * d.radius;
    p.z = d.z + (k > 1e-6 ? dz / k : -p.vz / p.speed) * d.radius;
    ctx.events.push({ t: "glassHit", owner: d.owner, x: p.x, z: p.z, cx: d.x, cz: d.z, heavy: !!p.visual.heavy });
    if (d.pet && damage > 0) {
      const source = unitById(state, p.owner) ?? unitById(state, p.credit) ?? null;
      hurt(ctx, d.pet, damage, source, { shot: true, from: { x: p.x, z: p.z }, ...(p.abilityId ? { ability: p.abilityId } : {}) });
    }
    return true;
  }
  return false;
}

/**
 * His breath reaches his dome (ConeAbility.blowsGlass): every enemy under it that the cone did not strike (`struck`:
 * ids, -1 the orb) takes the cone's blow, thrown away from the middle, and crates are sent off.
 */
export function blowGlass(ctx: Ctx, u: ChampionUnit, a: { id: string; range: number; halfAngleDeg: number; onHit: Parameters<typeof applyOnHit>[2]; cratePush?: number }, struck: readonly number[]): void {
  const d = domeOf(ctx.state, u);
  if (!d) return;
  const dx = d.x - u.x;
  const dz = d.z - u.z;
  const dist = Math.hypot(dx, dz);
  if (dist >= d.radius) {
    // From outside: the cone has to touch the circle, as wide as it looks from where he stands.
    if (dist > a.range + d.radius) return;
    let off = Math.abs(Math.atan2(dx, dz) - u.face) % (2 * Math.PI);
    if (off > Math.PI) off = 2 * Math.PI - off;
    if (off > (a.halfAngleDeg * Math.PI) / 180 + Math.asin(Math.min(1, d.radius / dist))) return;
  }
  for (const t of hittables(ctx, u.team)) {
    const key = t === "orb" ? -1 : t.id;
    const pos = targetPos(ctx, t);
    if (struck.includes(key) || Math.hypot(pos.x - d.x, pos.z - d.z) >= d.radius + pos.radius * rules.areaBodyFactor) continue;
    applyOnHit(ctx, t, a.onHit, u, d.x, d.z, { ability: a.id });
  }
  if (a.cratePush) pushCrates(ctx, d.x, d.z, d.radius, a.cratePush, u);
  ctx.events.push({ t: "glassBlow", unit: u.id, x: d.x, z: d.z, radius: d.radius, abilityId: a.id });
}

/** Glasshouses run down, guard whoever of their side stands under them, and burst when their time is up. */
export function updateGlass(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.glass.length - 1; i >= 0; i--) {
    const g = state.glass[i]!;
    const a = abilityById(g.abilityId);
    g.time -= dt;
    if (a?.kind !== "glasshouse" || g.time <= 0) {
      state.glass.splice(i, 1);
      if (a?.kind === "glasshouse") burst(ctx, g, a);
      continue;
    }
    if (state.phase !== "fight") continue;
    g.tick -= dt;
    if (g.tick > 0) continue;
    g.tick += a.tickInterval;
    const owner = unitById(state, g.owner) ?? null;
    for (const u of champions(state)) if (u.team === g.team && onField(u) && under(g, u.x, u.z)) applyStatuses(ctx, u, a.status, { source: owner });
  }
}

function burst(ctx: Ctx, g: MatchState["glass"][number], a: { id: string; blast: { radius: number; onHit: Parameters<typeof applyOnHit>[2]; cratePush?: number } }): void {
  const owner = unitById(ctx.state, g.owner) ?? null;
  const { radius, onHit, cratePush } = a.blast;
  for (const t of hittables(ctx, g.team)) {
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - g.x, pos.z - g.z) < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, onHit, owner, g.x, g.z, { ability: a.id });
  }
  damageStructuresInArea(ctx, g.x, g.z, radius, onHit.damage, owner);
  if (cratePush && owner) pushCrates(ctx, g.x, g.z, radius, cratePush, owner);
  ctx.events.push({ t: "glassBurst", owner: g.owner, x: g.x, z: g.z, radius, abilityId: a.id });
}

/** Puts a flask where it was thrown (FlaskAbility), beside what is solid, never in it; the oldest goes past `maxActive`. */
export function throwFlask(ctx: Ctx, u: ChampionUnit, a: { id: string; radius: number; maxActive: number }, at: { x: number; z: number }): void {
  const { state } = ctx;
  const p = resolveSolid(state, at.x, at.z, a.radius / 2);
  const id = state.nextId++;
  state.flasks.push({ id, owner: u.id, team: u.team, x: p.x, z: p.z, fromX: u.x, fromZ: u.z, age: 0, abilityId: a.id });
  ctx.events.push({ t: "flaskSet", id, owner: u.id, x: p.x, z: p.z, abilityId: a.id });
  const mine = state.flasks.filter((f) => f.owner === u.id && f.abilityId === a.id);
  for (const old of mine.slice(0, Math.max(0, mine.length - a.maxActive))) endFlask(ctx, old, "worn", -1);
}

function endFlask(ctx: Ctx, f: Flask, how: "drunk" | "broken" | "spilled" | "worn", unit: number): void {
  ctx.state.flasks = ctx.state.flasks.filter((x) => x !== f);
  ctx.events.push({ t: "flaskEnd", id: f.id, owner: f.owner, how, unit, x: f.x, z: f.z, abilityId: f.abilityId });
}

/** Flasks age, and the first champion to touch one drinks it (its side, with health to get back) or spills it. */
export function updateFlasks(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (const f of [...state.flasks]) {
    const a = abilityById(f.abilityId);
    f.age += dt;
    if (a?.kind !== "flask" || f.age > a.land + a.duration) {
      endFlask(ctx, f, "worn", -1);
      continue;
    }
    if (f.age < a.land || state.phase !== "fight") continue;
    const near = champions(state).filter((u) => onField(u) && !isAirborne(state, u) && Math.hypot(u.x - f.x, u.z - f.z) < a.radius + u.radius * rules.areaBodyFactor);
    // Its own side first. Of two friends, the one with more to get back.
    const room = (u: ChampionUnit) => u.healCap - u.hp;
    const thirsty = near.filter((u) => u.team === f.team && room(u) > 0).sort((p, q) => room(q) - room(p) || p.id - q.id)[0];
    if (thirsty) {
      endFlask(ctx, f, "drunk", thirsty.id);
      heal(ctx, thirsty, a.heal, unitById(state, f.owner) ?? null);
      continue;
    }
    const foe = near.find((u) => u.team !== f.team);
    if (foe) endFlask(ctx, f, "spilled", foe.id);
  }
}

/** A shot of its thrower's that touches a flask breaks it: its side heals, the enemy is hurt. Returns whether it did (the shot is spent). */
export function breakFlask(ctx: Ctx, p: Projectile): boolean {
  const { state } = ctx;
  for (const f of state.flasks) {
    const a = abilityById(f.abilityId);
    if (a?.kind !== "flask" || f.owner !== p.credit || f.team !== p.team || f.age < a.land || Math.hypot(p.x - f.x, p.z - f.z) >= p.radius + a.radius) continue;
    endFlask(ctx, f, "broken", -1);
    const owner = unitById(state, f.owner) ?? null;
    const { radius, onHit } = a.burst;
    for (const u of champions(state)) if (u.team === f.team && onField(u) && Math.hypot(u.x - f.x, u.z - f.z) < radius + u.radius * rules.areaBodyFactor) heal(ctx, u, a.burst.heal, owner);
    for (const t of hittables(ctx, f.team)) {
      const pos = targetPos(ctx, t);
      if (Math.hypot(pos.x - f.x, pos.z - f.z) < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, onHit, owner, f.x, f.z, { ground: true, ability: a.id });
    }
    damageStructuresInArea(ctx, f.x, f.z, radius, onHit.damage, owner);
    return true;
  }
  return false;
}
