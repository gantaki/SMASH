// A spirit that hangs or sits (the `spirit` command: Efua's Spirit, docs/champions/efua.md, ADR 0065). Sent to a
// point, it sits on the champion it lands on or that touches it, friend, foe or its owner, and otherwise hangs there.
// Everything about it is here: settling, what it does to its host, the clock it is out by, its owner's shot that it
// flies for (ProjectileAbility.companionCharge), its owner's burst that goes off round it too
// (NovaAbility.companionBurst) and the hits that keep it out longer (the command's `feed`).
//
// Sitting is not being inside (ADR 0031): the spirit stays on the field, on its host's back, and can be struck there.
// It follows its host by position; nothing carries it, so nothing has to let it go.

import { STATUSES, arena, getChampion, type Ability, type CompanionCommand, type OnHit } from "@smash/content";
import { applyOnHit, hittables, sendCrate, targetPos, type Target } from "./combat.ts";
import { leave } from "./companions.ts";
import type { Ctx } from "./context.ts";
import { wallPenetration } from "./floor.ts";
import { obstaclePenetration } from "./geometry.ts";
import { isImmaterial } from "./immaterial.ts";
import { championById, champions, companionOf, kitAbility, onField, type ChampionUnit, type CompanionUnit, type MatchState, type Unit } from "./state.ts";
import { applyStatuses, throwOffControl } from "./status.ts";

export type SpiritCommand = Extract<CompanionCommand, { kind: "spirit" }>;
type RushAbility = Extract<Ability, { kind: "projectile" }>;

/** Under this the cursor is on the spirit itself and gives no direction (numerical). */
const AIM_EPS = 0.05;

/** The champion's spirit command, if its companion is a spirit. */
export function spiritCommand(u: ChampionUnit): SpiritCommand | undefined {
  const cmd = getChampion(u.champion).companion?.command;
  return cmd?.kind === "spirit" ? cmd : undefined;
}

/** The champion's spirit while it is out (flying to its point, hanging, sitting or flying for a shot). */
export function spiritOf(state: MatchState, owner: ChampionUnit): CompanionUnit | undefined {
  const c = spiritCommand(owner) ? companionOf(state, owner) : undefined;
  return c && !c.dead ? c : undefined;
}

/** The champion's spirit where its owner's burst goes off a second time: while it hangs, or sits on anybody but her. */
export function burstingSpirit(state: MatchState, owner: ChampionUnit): CompanionUnit | undefined {
  const c = spiritOf(state, owner);
  if (!c) return undefined;
  return c.mode === "hang" || (c.mode === "sit" && c.target !== owner.id) ? c : undefined;
}

/** The champion's spirit while it hangs. */
export function hangingSpirit(state: MatchState, owner: ChampionUnit): CompanionUnit | undefined {
  const c = spiritOf(state, owner);
  return c?.mode === "hang" ? c : undefined;
}

/** The champion a spirit sits on, if it sits. */
export function spiritHost(state: MatchState, c: CompanionUnit): ChampionUnit | undefined {
  return c.mode === "sit" && !c.dead ? championById(state, c.target) : undefined;
}

/** The enemy champion on the field that `owner`'s spirit currently sits on (not yet yanking), if any. */
export function spiritEnemyHost(state: MatchState, owner: ChampionUnit): ChampionUnit | undefined {
  const c = spiritOf(state, owner);
  const host = c ? spiritHost(state, c) : undefined;
  return host && host.team !== owner.team && onField(host) ? host : undefined;
}

/** The spirit sitting on this champion, if one does (anybody's). */
export const spiritOn = (state: MatchState, host: ChampionUnit): CompanionUnit | undefined =>
  state.units.find((u): u is CompanionUnit => u.kind === "companion" && !u.dead && u.mode === "sit" && u.target === host.id);

/** Its clock starts the first time it hangs or flies for a shot on a summons; sitting has a time of its own (`sit`). */
function startClock(c: CompanionUnit, cmd: SpiritCommand): void {
  if (c.mode === "hang" || c.mode === "sit" || c.mode === "rush" || c.mode === "yank") return;
  c.modeTime = cmd.duration;
}

/** Direction to yank `host`: toward `owner`'s cursor if aimed off the host (>= 0.7 m), else away from `owner`. */
function yankDir(owner: ChampionUnit, host: ChampionUnit): { x: number; z: number } {
  const dx = owner.aim.x - host.x;
  const dz = owner.aim.z - host.z;
  const d = Math.hypot(dx, dz);
  if (d >= 0.7) return { x: dx / d, z: dz / d };
  const fx = host.x - owner.x;
  const fz = host.z - owner.z;
  const fd = Math.hypot(fx, fz);
  if (fd > AIM_EPS) return { x: fx / fd, z: fz / fd };
  return { x: Math.sin(owner.face), z: Math.cos(owner.face) };
}

/** It hangs at (x, z) for the time it has left. */
function hang(ctx: Ctx, c: CompanionUnit, cmd: SpiritCommand, x: number, z: number): void {
  startClock(c, cmd);
  c.mode = "hang";
  c.target = -1;
  c.forced = null;
  c.rolledOver = [];
  c.x = c.tx = x;
  c.z = c.tz = z;
  const owner = championById(ctx.state, c.owner);
  if (owner) owner.whistle = null;
  ctx.events.push({ t: "companionSpirit", unit: c.id, host: -1, x, z });
}

/** Where it is on its host: on its back (the command's `sit.behind`). */
function ride(c: CompanionUnit, host: ChampionUnit, cmd: SpiritCommand): void {
  c.x = c.tx = host.x - Math.sin(host.face) * cmd.sit.behind;
  c.z = c.tz = host.z - Math.cos(host.face) * cmd.sit.behind;
  c.face = host.face;
}

/**
 * It sits on `host` for `sit.duration`, however long it had waited. On its own side (an ally, its owner) control is
 * thrown off at once. What it gives while it sits is put on at once and then on its clock (`updateSpirit`).
 */
function sit(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, cmd: SpiritCommand, host: ChampionUnit): void {
  c.modeTime = cmd.sit.duration;
  c.mode = "sit";
  c.target = host.id;
  c.forced = null;
  c.attackTimer = 0;
  ride(c, host, cmd);
  ctx.events.push({ t: "companionSpirit", unit: c.id, host: host.id, x: c.x, z: c.z });
  if (host.team !== c.team) {
    if (ctx.state.phase === "fight") owner.whistle = { time: c.modeTime };
    return;
  }
  owner.whistle = null;
  if (ctx.state.phase !== "fight") return;
  throwOffControl(ctx, host);
}

/** The champion on the field nearest (x, z) within `reach` of it (middle to middle), whoever's side it is on. */
function championNear(state: MatchState, x: number, z: number, reach: (u: ChampionUnit) => number): ChampionUnit | undefined {
  let best: ChampionUnit | undefined;
  let bestD = Infinity;
  for (const u of champions(state)) {
    // (Not one in the air or in its immaterial frames: there is nobody there to sit on.)
    if (!onField(u) || u.leap || isImmaterial(u)) continue;
    const d = Math.hypot(u.x - x, u.z - z);
    if (d < reach(u) && d < bestD) {
      best = u;
      bestD = d;
    }
  }
  return best;
}

/** It has arrived where it was sent: it sits on the champion nearest that point within its reach (`sit`), or hangs there. */
export function settleSpirit(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, cmd: SpiritCommand): void {
  const host = championNear(ctx.state, c.tx, c.tz, (u) => (u.team === c.team ? cmd.sit.radius : cmd.sit.reach));
  if (host) sit(ctx, c, owner, cmd, host);
  else hang(ctx, c, cmd, c.tx, c.tz);
}

/** The time it is out runs down; returns whether it is over (the spirit has left). */
function runClock(ctx: Ctx, c: CompanionUnit): boolean {
  c.modeTime -= ctx.dt;
  if (c.modeTime > 0) return false;
  leave(ctx, c);
  return true;
}

/** How far it is from its owner: the length of the link between them. */
const linkLength = (c: CompanionUnit, owner: ChampionUnit): number => Math.hypot(c.x - owner.x, c.z - owner.z);

/** The link to its owner is stretched past its length: it snaps, and the spirit is gone. Returns whether it did. */
function snap(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, cmd: SpiritCommand): boolean {
  if (linkLength(c, owner) <= cmd.leash.range) return false;
  leave(ctx, c, true);
  return true;
}

/**
 * One tick of a spirit that hangs, sits or flies for a shot. Nothing moves it and nothing holds it meanwhile (a shove,
 * a stun): it is where it hangs or where its host is. It can be struck all the same.
 */
export function updateSpirit(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, cmd: SpiritCommand): void {
  const { state } = ctx;
  c.forced = null;
  if (runClock(ctx, c) || snap(ctx, c, owner, cmd)) return;
  if (c.mode === "rush") return rush(ctx, c, owner, cmd);
  if (c.mode === "hang") {
    c.x = c.tx;
    c.z = c.tz;
    // The first enemy to come near, or friend to touch it: it sits on them (the nearest, of two at once).
    const host = championNear(state, c.x, c.z, (u) => (u.team === c.team ? c.radius + u.radius : cmd.sit.reach));
    if (host) sit(ctx, c, owner, cmd, host);
    return;
  }
  if (c.mode === "yank") {
    const host = championById(state, c.target);
    if (!host || !onField(host)) return hang(ctx, c, cmd, c.x, c.z);
    ride(c, host, cmd);
    const dir = yankDir(owner, host);
    c.rollX = dir.x;
    c.rollZ = dir.z;
    c.face = Math.atan2(dir.x, dir.z);
    c.travel -= ctx.dt;
    if (c.travel > 0) return;
    const hx = host.x;
    const hz = host.z;
    if (state.phase === "fight" && !host.leap && !isImmaterial(host)) {
      applyOnHit(ctx, host, cmd.yank.onHit, c, hx - c.rollX, hz - c.rollZ, { directed: true, ability: kitAbility(owner, "companion")?.id });
      ctx.events.push({ t: "companionAttack", unit: c.id, target: host.id, heavy: true, x: hx, z: hz });
    }
    leave(ctx, c);
    return;
  }
  const host = spiritHost(state, c);
  // Its host gone from the field (dead, swallowed, hidden in a jar): it hangs where the host was.
  if (!host || !onField(host)) return hang(ctx, c, cmd, c.x, c.z);
  ride(c, host, cmd);
  if (host.team !== c.team && state.phase === "fight") owner.whistle = { time: c.modeTime };
  if (state.phase !== "fight" || c.attackTimer > 0) return;
  c.attackTimer = cmd.interval;
  applyStatuses(ctx, host, host.team === c.team ? cmd.ally.status : cmd.enemy.status, { source: owner });
}

/**
 * Second press of R while the Spirit sits on an enemy: starts a short telegraphed wind-up, then yanks the host
 * toward the cursor and dismisses the Spirit.
 */
export function yankSpirit(ctx: Ctx, owner: ChampionUnit): boolean {
  const c = spiritOf(ctx.state, owner);
  const cmd = spiritCommand(owner);
  const host = c ? spiritHost(ctx.state, c) : undefined;
  if (!c || !cmd || c.mode !== "sit" || !host || host.team === c.team || !onField(host)) return false;
  const dir = yankDir(owner, host);
  c.mode = "yank";
  c.travel = cmd.yank.windup;
  c.modeTime = Math.max(c.modeTime, cmd.yank.windup + ctx.dt);
  c.rollX = dir.x;
  c.rollZ = dir.z;
  c.face = Math.atan2(dir.x, dir.z);
  owner.whistle = null;
  const far = cmd.yank.onHit.knockback?.distance ?? 3.5;
  ctx.events.push({ t: "companionWhistle", unit: c.id, x: host.x + dir.x * far, z: host.z + dir.z * far });
  return true;
}

/** The shot of its owner's kit a spirit flies for (ProjectileAbility.companionCharge), if the kit has one. */
function rushOf(owner: ChampionUnit): RushAbility | undefined {
  for (const a of Object.values(getChampion(owner.champion).abilities)) if (a?.kind === "projectile" && a.companionCharge) return a;
  return undefined;
}

/**
 * Its owner's shot is the spirit itself (ProjectileAbility.companionCharge): from where it is (on its way or hanging) it
 * tears off toward the cursor, the shot's range at its speed. Returns whether there was a spirit to send: with none out,
 * or one that sits on somebody (friend or foe) and stays there, the shot leaves its owner's hand.
 */
export function rushSpirit(ctx: Ctx, owner: ChampionUnit, a: RushAbility): boolean {
  const c = spiritOf(ctx.state, owner);
  const cmd = spiritCommand(owner);
  if (!c || !cmd || c.mode === "yank" || c.mode === "sit") return false;
  const dx = owner.aim.x - c.x;
  const dz = owner.aim.z - c.z;
  const d = Math.hypot(dx, dz);
  startClock(c, cmd);
  c.mode = "rush";
  c.target = -1;
  c.forced = null;
  c.rollX = d > AIM_EPS ? dx / d : Math.sin(owner.face);
  c.rollZ = d > AIM_EPS ? dz / d : Math.cos(owner.face);
  c.travel = a.range;
  c.kickSpeed = a.speed;
  c.rolledOver = [];
  c.face = Math.atan2(c.rollX, c.rollZ);
  ctx.events.push({ t: "companionSpirit", unit: c.id, host: -1, x: c.x, z: c.z, rush: { dx: c.rollX, dz: c.rollZ } });
  return true;
}

/**
 * One tick of a spirit flying for its owner's shot: straight on, over what stands on the floor. The first enemy it
 * touches takes the shot's onHit, thrown the way it flies (the orb too, and a crate is sent on without stopping it);
 * if that is a champion it sits on it, otherwise it hangs where it struck. At the end of its range or of the link to
 * its owner, or against the arena wall, it hangs there.
 */
function rush(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, cmd: SpiritCommand): void {
  const { state } = ctx;
  const a = rushOf(owner);
  if (!a) return hang(ctx, c, cmd, c.x, c.z);
  const step = Math.min(c.travel, c.kickSpeed * ctx.dt);
  const from = { x: c.x, z: c.z };
  c.x += c.rollX * step;
  c.z += c.rollZ * step;
  c.travel -= step;
  if (state.phase === "fight") {
    let struck: Target | undefined;
    for (const t of hittables(ctx, c.team)) {
      const pos = targetPos(ctx, t);
      if (t !== "orb" && (c.rolledOver.includes(t.id) || (t.kind === "champion" && !!t.leap))) continue;
      if (Math.hypot(pos.x - c.x, pos.z - c.z) >= a.radius + pos.radius) continue;
      struck = t;
      break;
    }
    if (a.cratePush) {
      for (const o of state.obstacles) {
        if (o.kind === "crate" && o.alive && obstaclePenetration(o, c.x, c.z, a.radius)) sendCrate(ctx, o, c.rollX, c.rollZ, a.cratePush, c);
      }
    }
    if (struck) {
      const pos = targetPos(ctx, struck);
      const landed = applyOnHit(ctx, struck, a.onHit, c, pos.x - c.rollX, pos.z - c.rollZ, { directed: true, ability: a.id });
      const id = struck === "orb" ? -1 : struck.id;
      ctx.events.push({ t: "companionAttack", unit: c.id, target: id, heavy: true, x: pos.x, z: pos.z });
      // (A blow that was turned, a parry, a shield: it has struck all the same, and hangs where it did.)
      if (landed && struck !== "orb" && struck.kind === "champion" && onField(struck)) return sit(ctx, c, owner, cmd, struck);
      return hang(ctx, c, cmd, c.x, c.z);
    }
  }
  // The arena wall stops it; it hangs just inside.
  const wall = wallPenetration(state, c.x, c.z, arena.wallMargin);
  if (wall) return hang(ctx, c, cmd, c.x + wall.nx * wall.depth, c.z + wall.nz * wall.depth);
  if (linkLength(c, owner) > cmd.leash.range) return hang(ctx, c, cmd, from.x, from.z);
  if (c.travel <= 0) hang(ctx, c, cmd, c.x, c.z);
}

/**
 * What its owner's burst lands on `target` (NovaAbility: Efua's Dread): on the enemy her spirit sits on, a status that
 * walks its bearer (a fear) lasts longer by the command's `enemy.fearLonger`.
 */
export function burstOnHit(state: MatchState, owner: ChampionUnit, target: Target, onHit: OnHit): OnHit {
  const c = spiritOf(state, owner);
  const cmd = spiritCommand(owner);
  if (!c || !cmd || target === "orb" || !onHit.status || spiritHost(state, c) !== target || target.team === c.team) return onHit;
  return { ...onHit, status: onHit.status.map((s) => (STATUSES[s.id].walks ? { ...s, duration: s.duration * (1 + cmd.enemy.fearLonger) } : s)) };
}

/**
 * A shot of `owner`'s landed on `target` (projectiles.ts): if it is the button the command's `feed` names, the spirit
 * stays where it sits `seconds` longer. Sitting on an enemy, for a hit on that enemy
 * (which also brings the button of `cutCooldown` back sooner); on its own side, for a hit on anything (the orb, a
 * companion).
 */
export function feedSpirit(state: MatchState, owner: ChampionUnit, target: Target, abilityId: string | null): void {
  const c = spiritOf(state, owner);
  const cmd = spiritCommand(owner);
  const host = c && spiritHost(state, c);
  if (!cmd || !host || !abilityId || (host.team !== owner.team && host !== target)) return;
  const fed = kitAbility(owner, cmd.feed.slot);
  if (fed?.id !== abilityId && fed?.ex?.id !== abilityId) return;
  c.modeTime += cmd.feed.seconds;
  if (cmd.feed.cutCooldown && host === target) {
    owner.cooldowns[cmd.feed.cutCooldown.slot] = Math.max(0, owner.cooldowns[cmd.feed.cutCooldown.slot] - cmd.feed.cutCooldown.seconds);
  }
}

/**
 * A shot its owner's spirit would fly for (ProjectileAbility.companionCharge), thrown by hand because the spirit sits on
 * `target`: it hurts them and does not shove them. Throwing its host is the spirit's own (`yank`).
 */
export function spiritHolds(state: MatchState, owner: ChampionUnit, target: Target, abilityId: string | null): boolean {
  const c = spiritOf(state, owner);
  if (!c || target === "orb" || c.target !== target.id || (c.mode !== "sit" && c.mode !== "yank")) return false;
  return !!abilityId && rushOf(owner)?.id === abilityId;
}
