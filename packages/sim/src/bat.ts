// A bat (the `bat` command: Varga's). It patrols the place it was sent to, bites the first enemy there a few times, and
// carries what it drank to the one of its side its owner points at. Nothing shoves or holds it meanwhile; it can be struck and
// killed. Its owner inside it (PossessAbility.intoCompanion), it is played as a fighter, and is held and shoved as one.

import { abilityById, getChampion, type CompanionCommand, type PossessAbility } from "@smash/content";
import { applyOnHit, damageObstacle, heal, hittables, moveForced, targetPos, type Target } from "./combat.ts";
import { leave } from "./companions.ts";
import type { Ctx } from "./context.ts";
import { obstacleDistance, resolveSolid } from "./geometry.ts";
import { isImmaterial } from "./immaterial.ts";
import { angleDiff } from "./math.ts";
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

/** Its owner is about to go into it (PossessAbility.intoCompanion `call`): winding up or lunging, the cursor by it. It waits. */
function called(c: CompanionUnit, owner: ChampionUnit): boolean {
  const slot = owner.cast?.slot ?? (owner.possess?.phase === "lunge" ? owner.possess.slot : undefined);
  const a = slot ? abilityOf(owner, slot) : undefined;
  return a?.kind === "possess" && !!a.intoCompanion && Math.hypot(owner.aim.x - c.x, owner.aim.z - c.z) < a.intoCompanion.call;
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
    const healed = heal(ctx, to, (c.sips ?? 0) * cmd.heal, owner);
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
  if (!t) return called(c, owner) ? undefined : patrol(ctx, c, cmd.patrol);
  const close = fly(ctx, c, t, cmd.chaseSpeed, t.radius + c.radius);
  if (!close || state.phase !== "fight" || c.attackTimer > 0 || isImmaterial(t)) return;
  c.attackTimer = cmd.interval;
  const landed = applyOnHit(ctx, t, cmd.bite, c, c.x, c.z);
  ctx.events.push({ t: "companionAttack", unit: c.id, target: t.id, heavy: false, x: t.x, z: t.z });
  if (c.dead) return;
  if (landed) c.sips = (c.sips ?? 0) + 1;
  if ((c.sips ?? 0) >= cmd.bites) carry(ctx, c, owner);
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
  c.attackTimer = 0;
}

/** Its owner is out of it: as frail as it was, it carries home what it drank. */
export function dismountBat(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, spec: Into): void {
  if (c.dead || c.mode !== "ridden") return;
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

/** One tick of a bat played by its owner: where their keys say, turned to their aim. Its owner goes along. */
export function flyRidden(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, spec: Into): void {
  if (c.forced) moveForced(ctx, c);
  else if (!blocked(c, "move") && ctx.state.phase === "fight") {
    const speed = spec.speed * ctx.state.tuning.moveSpeed * statusSpeedFactor(c);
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
}

/** The basic attack's button inside it: a bite at everything ahead. Each enemy champion bitten is a sip it carries home. */
export function biteRidden(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, spec: Into, abilityId: string): boolean {
  if (c.dead || c.attackTimer > 1e-9 || c.forced || blocked(c, "basic") || ctx.state.phase !== "fight") return false;
  const { range, halfAngleDeg, interval, onHit } = spec.bite;
  c.attackTimer = interval;
  turnToAim(c, owner);
  const half = halfAngleDeg * (Math.PI / 180);
  const cmd = getChampion(owner.champion).companion?.command;
  const most = cmd?.kind === "bat" ? cmd.bites : 0;
  let hit = false;
  for (const t of hittables(ctx, c.team)) {
    const pos = targetPos(ctx, t);
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d > range + pos.radius || (d > 0.3 && Math.abs(angleDiff(Math.atan2(dx, dz), c.face)) > half + Math.atan2(pos.radius, d))) continue;
    // (The bat's own blow, credited to its owner: what answers it answers the bat, which can be reached.)
    if (!applyOnHit(ctx, t, onHit, c, c.x, c.z, { directed: true, impactId: abilityId })) continue;
    hit = true;
    if (t !== "orb" && t.kind === "champion") c.sips = Math.min(most, (c.sips ?? 0) + 1);
    // (A counter or a fall of its own may have thrown it out.)
    if (c.dead) break;
  }
  for (const o of ctx.state.obstacles) {
    if (!o.alive || obstacleDistance(o, c.x, c.z) > range || Math.abs(angleDiff(Math.atan2(o.x - c.x, o.z - c.z), c.face)) > half) continue;
    damageObstacle(ctx, o, onHit.damage, { by: owner, x: c.x, z: c.z });
  }
  ctx.events.push({ t: "batBite", unit: c.id, owner: owner.id, x: c.x, z: c.z, face: c.face, range, hit });
  return true;
}
