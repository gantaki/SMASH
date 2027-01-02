// A bat (the `bat` command: Varga's). It patrols the place it was sent to, bites the first enemy there a few times, and
// carries what it drank to the one of its side its owner points at. Nothing shoves or holds it meanwhile; it can be struck and
// killed. Its owner inside it (PossessAbility.intoCompanion), it is played as a fighter, and is held and shoved as one.

import { abilityById, botDifficulty, getChampion, rules, type CompanionCommand, type PossessAbility, type ProjectileAbility } from "@smash/content";
import { applyOnHit, heal, moveForced, type Target } from "./combat.ts";
import { leave } from "./companions.ts";
import type { Ctx } from "./context.ts";
import { hitsSolid, resolveSolid } from "./geometry.ts";
import { isImmaterial } from "./immaterial.ts";
import { spawnProjectile } from "./projectiles.ts";
import { contactAt } from "./solids.ts";
import { recordRelease } from "./stats.ts";
import { abilityOf, allyNearCursor, championById, champions, companionOf, onField, type ChampionUnit, type CompanionUnit, type MatchState } from "./state.ts";
import { blocked, statusSpeedFactor } from "./status.ts";
import { visibleTo } from "./vision.ts";

/** How far ahead along its circle a patrolling bat steers (radians: the shape of its flight, not balance). */
const PATROL_LEAD = 0.7;

type BatCommand = Extract<CompanionCommand, { kind: "bat" }>;
type Into = NonNullable<PossessAbility["intoCompanion"]>;

/** It has arrived where it was sent: it patrols, looking for prey. */
export function startHunt(ctx: Ctx, c: CompanionUnit, cmd: BatCommand): void {
  c.mode = "hunt";
  c.target = -1;
  c.modeTime = cmd.patrol.time;
  c.attackTimer = 0;
  c.sips = 0;
  ctx.events.push({ t: "batHunt", unit: c.id, target: -1, x: c.x, z: c.z });
}

/** The enemy champion nearest it of those on the ground it patrols whom its side sees. */
function prey(state: MatchState, c: CompanionUnit, radius: number): ChampionUnit | undefined {
  let best: ChampionUnit | undefined;
  let bestD = Infinity;
  for (const u of champions(state)) {
    if (u.team === c.team || !onField(u) || Math.hypot(u.x - c.tx, u.z - c.tz) >= radius + u.radius || !visibleTo(state, c.team, u)) continue;
    const d = Math.hypot(u.x - c.x, u.z - c.z);
    if (d < bestD) {
      best = u;
      bestD = d;
    }
  }
  return best;
}

/** Sample a free route with the body's radius. Varga's feet cannot cross even a low solid; the bat flies above low
 * obstacles as in flyRidden. A direct catch must not reach through a wall, even if the circles otherwise touch. */
const MEET_STEP = 0.10;
function freeRoute(state: MatchState, from: { x: number; z: number }, to: { x: number; z: number }, radius: number, flying: boolean, skipUnitId: number): boolean {
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  const n = Math.max(1, Math.ceil(d / MEET_STEP));
  for (let i = 1; i <= n; i++) {
    const x = from.x + (to.x - from.x) * i / n, z = from.z + (to.z - from.z) * i / n;
    if (flying ? hitsSolid(state, x, z, radius, { skipLow: true, skipOrb: true, skipUnitId })
      : contactAt(state, x, z, radius, { skipUnitId })) return false;
  }
  return true;
}

/** Bat touch has extra reach, but not through obstacles between it and its champion. */
export function canTouchBat(state: MatchState, c: CompanionUnit, owner: ChampionUnit): boolean {
  return onField(c) && !c.padFlight && !c.forced && c.mode !== "ridden" && freeRoute(state, owner, c, .01, false, owner.id);
}

/** The actual (clamped) endpoint, not the potentially further cursor. During the lunge its velocity fixes it even
 * when the player aims somewhere else. In the wind-up it follows the predicted release point until the cast fires. */
function meetingPoint(state: MatchState, c: CompanionUnit, owner: ChampionUnit): { x: number; z: number; remaining: number; spec: Into } | null {
  const P = owner.possess;
  const slot = P?.phase === "lunge" ? P.slot : owner.cast?.slot;
  const a = slot ? abilityOf(owner, slot) : undefined;
  if (state.phase !== "fight" || a?.kind !== "possess" || !a.intoCompanion || !onField(c) || c.padFlight || c.forced ||
    c.mode === "ridden" || blocked(c, "move") || !onField(owner)) return null;
  let x: number, z: number, remaining: number;
  if (P?.phase === "lunge") {
    const time = Math.max(0, P.time);
    x = owner.x + P.vx * time; z = owner.z + P.vz * time; remaining = time;
  } else {
    const dx = owner.aim.x - owner.x, dz = owner.aim.z - owner.z;
    const d = Math.hypot(dx, dz);
    const length = Math.min(a.range, Math.max(d, owner.radius));
    const nx = d > .05 ? dx / d : Math.sin(owner.face);
    const nz = d > .05 ? dz / d : Math.cos(owner.face);
    x = owner.x + nx * length; z = owner.z + nz * length;
    remaining = Math.max(0, owner.cast?.time ?? 0) + length * a.duration / a.range;
  }
  const end = { x, z };
  const spec = a.intoCompanion;
  if (Math.hypot(x - c.x, z - c.z) > spec.call + 1e-9) return null;
  // Both bodies have to reach the meeting point on a legal route. The orb and other champions are still handled
  // by the original lunge contact order; a bat cannot pull its champion past them.
  if (!freeRoute(state, owner, end, owner.radius, false, owner.id) || !freeRoute(state, c, end, c.radius, true, c.id)) return null;
  return { ...end, remaining, spec };
}

/** While a valid lunge is in progress its own update has already flown this bat this tick. */
export function meetingLunge(state: MatchState, c: CompanionUnit, owner: ChampionUnit): boolean {
  return owner.possess?.phase === "lunge" && meetingPoint(state, c, owner) !== null;
}

/** The command is paused instead of cancelled. It resumes if the aim changes, an obstacle blocks the way or the owner
 * is intercepted. During the lunge the hero updates first; adapt the speed to the still available ticks so a clear
 * short lunge cannot miss a bat inside the call radius. No teleport: each displacement traces the checked route. */
export function flyMeetup(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit): boolean {
  const end = meetingPoint(ctx.state, c, owner);
  if (!end) return false;
  const ox = c.x, oz = c.z;
  const remaining = end.remaining + (owner.possess?.phase === "lunge" ? ctx.dt : 0);
  const need = Math.hypot(end.x - c.x, end.z - c.z) / Math.max(ctx.dt, remaining);
  fly(ctx, c, end, Math.max(end.spec.meetSpeed, need), 0);
  c.vx = (c.x - ox) / ctx.dt; c.vz = (c.z - oz) / ctx.dt;
  return true;
}

/** Round the point it was sent to: always on toward a place a little further along its circle. */
function patrol(ctx: Ctx, c: CompanionUnit, P: BatCommand["patrol"]): void {
  const dx = c.x - c.tx;
  const dz = c.z - c.tz;
  const at = Math.hypot(dx, dz) > 1e-3 ? Math.atan2(dx, dz) : c.face;
  const ahead = at + PATROL_LEAD;
  fly(ctx, c, { x: c.tx + Math.sin(ahead) * P.orbit, z: c.tz + Math.cos(ahead) * P.orbit }, P.speed, 0);
}

function fly(ctx: Ctx, c: CompanionUnit, to: { x: number; z: number }, speed: number, stop: number): boolean {
  const dx = to.x - c.x;
  const dz = to.z - c.z;
  const d = Math.hypot(dx, dz);
  if (d > 1e-6) c.face = Math.atan2(dx, dz);
  const step = Math.min(Math.max(0, d - stop), speed * ctx.dt);
  if (d > 1e-6) {
    c.x += (dx / d) * step;
    c.z += (dz / d) * step;
  }
  return d - step <= stop + 1e-6;
}

/** It turns for home, with what it drank; with nothing it is simply gone. */
function carry(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit): void {
  if (!c.sips) return leave(ctx, c);
  const to = allyNearCursor(ctx.state, owner, owner.aim, Infinity);
  c.mode = "carry";
  c.target = to.id;
  ctx.events.push({ t: "batCarry", unit: c.id, to: to.id, x: c.x, z: c.z });
}

export function updateBat(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, cmd: BatCommand): void {
  const { state } = ctx;
  c.forced = null;
  if (c.mode === "carry") {
    // (Its friend fallen on the way, it goes to its owner.)
    const sent = championById(state, c.target);
    const to = sent && !sent.dead ? sent : owner;
    if (!fly(ctx, c, to, cmd.chaseSpeed, to.radius + c.radius)) return;
    const healed = heal(ctx, to, c.sips * cmd.heal, owner);
    ctx.events.push({ t: "batHome", unit: c.id, to: to.id, healed, x: to.x, z: to.z });
    return leave(ctx, c);
  }
  c.modeTime -= ctx.dt;
  let t = c.target >= 0 ? championById(state, c.target) : undefined;
  if (!t || !onField(t)) {
    // Its prey is gone: what it has goes home; with nothing yet it looks for another.
    if (c.target >= 0 && c.sips) return carry(ctx, c, owner);
    t = prey(state, c, cmd.patrol.radius);
    if (t) {
      c.modeTime = cmd.hunt;
      ctx.events.push({ t: "batHunt", unit: c.id, target: t.id, x: c.x, z: c.z });
    }
    c.target = t?.id ?? -1;
  }
  if (c.modeTime <= 0) return carry(ctx, c, owner);
  if (!t) return patrol(ctx, c, cmd.patrol);
  const close = fly(ctx, c, t, cmd.chaseSpeed, t.radius + c.radius);
  if (!close || state.phase !== "fight" || c.attackTimer > 0 || isImmaterial(t)) return;
  c.attackTimer = cmd.interval;
  const landed = applyOnHit(ctx, t, cmd.bite, c, c.x, c.z);
  ctx.events.push({ t: "companionAttack", unit: c.id, target: t.id, heavy: false, x: t.x, z: t.z });
  if (c.dead) return;
  if (landed) c.sips = c.sips + 1;
  if (c.sips >= cmd.bites) carry(ctx, c, owner);
}

/** A shot of `owner`'s with ProjectileAbility.hurriesCompanion struck `t`: a bat hanging on it bites at once. */
export function hurryBat(state: MatchState, owner: ChampionUnit, t: Target, abilityId: string | null): void {
  const a = abilityId ? abilityById(abilityId) : undefined;
  if (a?.kind !== "projectile" || !a.hurriesCompanion || t === "orb") return;
  const c = companionOf(state, owner);
  if (c && !c.dead && c.mode === "hunt" && c.target === t.id) c.attackTimer = 0;
}

/** Its owner goes in: the bat is theirs to play, and hardier for it. */
export function mountBat(c: CompanionUnit, spec: Into): void {
  c.mode = "ridden";
  c.target = -1;
  c.maxHp += spec.hp;
  c.hp += spec.hp;
  c.attackTimer = 0; // Exclusively the ranged wind-up timer in ridden mode.
}

/** Its owner is out of it: as frail as it was, it carries home what it drank. */
export function dismountBat(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, spec: Into): void {
  if (c.mode !== "ridden") return;
  cancelRiddenCast(ctx, c, owner);
  if (c.dead) return;
  c.maxHp -= spec.hp;
  c.hp = Math.min(c.hp, c.maxHp);
  c.forced = null;
  carry(ctx, c, owner);
}

/** It looks where its owner aims. */
function turnToAim(c: CompanionUnit, owner: ChampionUnit): void {
  const dx = owner.aim.x - c.x;
  const dz = owner.aim.z - c.z;
  if (!blocked(c, "turn") && Math.hypot(dx, dz) > 0.05) c.face = Math.atan2(dx, dz);
}

/** The ridden bat uses exactly its champion's primary projectile data, not a second damage spec. */
function riddenOrb(owner: ChampionUnit): ProjectileAbility | undefined {
  const a = getChampion(owner.champion).abilities.primary;
  return a?.kind === "projectile" ? a : undefined;
}

/** A pending shot is lost when the bat falls, is interrupted or loses its rider; an already fired shot stays on the field. */
export function cancelRiddenCast(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, reason: "cancelled" | "interrupted" = "interrupted"): boolean {
  if (c.mode !== "ridden" || c.attackTimer <= 1e-9) return false;
  c.attackTimer = 0;
  const a = riddenOrb(owner);
  if (a) ctx.events.push({ t: "castCancel", unit: c.id, slot: "primary", abilityId: a.id, reason });
  return true;
}

/** The same basic ranged shot (credits, counter target, projectile and cooldown) from the bat's own position. */
function fireRiddenOrb(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, a: ProjectileAbility): void {
  const setup = ctx.state.config.players[owner.slot];
  const botDelay = owner.controller === "bot" ? botDifficulty[setup?.difficulty ?? "normal"].primarySlack * ((a.castTime ?? 0) + a.cooldown) : 0;
  owner.cooldowns.primary = a.cooldown * ctx.state.tuning.cooldown + botDelay;
  recordRelease(ctx.state, owner, "primary", a);
  const aim = owner.aim;
  ctx.events.push({ t: "abilityFire", unit: c.id, slot: "primary", abilityId: a.id, x: c.x, z: c.z, aimX: aim.x, aimZ: aim.z, empowered: false });
  spawnProjectile(ctx, c, a, Math.sin(c.face), Math.cos(c.face), { release: ctx.state.tick, offset: rules.projectile.companionMuzzleOffset, abilityId: a.id });
}

/** One tick of a bat played by its owner: where their keys say, turned to their aim. Its owner goes along.
 * Only while its primary is winding up does it fly at the reduced cast pace, and a stun/shove cancels that wind-up. */
export function flyRidden(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, spec: Into): void {
  const casting = c.attackTimer > 1e-9;
  if (casting && (ctx.state.phase !== "fight" || blocked(c, "basic") || c.forced)) cancelRiddenCast(ctx, c, owner);
  if (c.forced) moveForced(ctx, c);
  else if (!blocked(c, "move") && ctx.state.phase === "fight") {
    const pace = c.attackTimer > 1e-9 ? spec.castMoveMultiplier : 1;
    const speed = spec.speed * pace * ctx.state.tuning.moveSpeed * statusSpeedFactor(c);
    c.x += owner.move.x * speed * ctx.dt;
    c.z += owner.move.z * speed * ctx.dt;
  }
  // (Over low things, as it flies; stopped by what is tall, like a champion afloat.)
  const p = resolveSolid(ctx.state, c.x, c.z, c.radius, { skipLow: true, skipUnitId: c.id });
  c.x = p.x;
  c.z = p.z;
  turnToAim(c, owner);
  owner.x = c.x;
  owner.z = c.z;
  owner.face = c.face;
  if (c.attackTimer > 1e-9) {
    c.attackTimer = Math.max(0, c.attackTimer - ctx.dt);
    if (c.attackTimer <= 1e-9) {
      c.attackTimer = 0;
      const a = riddenOrb(owner);
      if (a) fireRiddenOrb(ctx, c, owner, a);
    }
  }
}

/** Press the ridden primary: start a normal ranged wind-up. The hero's own cooldown prevents swapping bodies to
 * bypass it. Autonomous bites still belong to the Bat command, and their already collected sips carry home. */
export function castRiddenOrb(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit): boolean {
  const a = riddenOrb(owner);
  if (!a || c.dead || c.mode !== "ridden" || c.attackTimer > 1e-9 || owner.cooldowns.primary > 1e-9 ||
    c.forced || blocked(c, "basic") || ctx.state.phase !== "fight") return false;
  turnToAim(c, owner);
  c.attackTimer = (a.castTime ?? 0) * ctx.state.tuning.castTime;
  if (c.attackTimer > 1e-9) ctx.events.push({ t: "castStart", unit: c.id, slot: "primary", abilityId: a.id });
  else fireRiddenOrb(ctx, c, owner, a);
  return true;
}
