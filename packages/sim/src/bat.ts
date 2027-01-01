// A bat (the `bat` command: Varga's). It hunts an enemy near where it was sent, bites it a few times, and carries what it
// drank to the one of its side its owner points at. Nothing shoves or holds it meanwhile; it can be struck and killed.

import { getChampion, type CompanionCommand } from "@smash/content";
import { applyOnHit, heal, type Target } from "./combat.ts";
import { leave } from "./companions.ts";
import type { Ctx } from "./context.ts";
import { isImmaterial } from "./immaterial.ts";
import { allyNearCursor, championById, champions, companionOf, kitAbility, onField, type ChampionUnit, type CompanionUnit, type MatchState } from "./state.ts";
import { visibleTo } from "./vision.ts";

type BatCommand = Extract<CompanionCommand, { kind: "bat" }>;

/** It has arrived where it was sent: it looks round for prey. */
export function startHunt(ctx: Ctx, c: CompanionUnit, cmd: BatCommand): void {
  c.mode = "hunt";
  c.target = -1;
  c.modeTime = cmd.wait;
  c.attackTimer = 0;
  c.sips = 0;
  ctx.events.push({ t: "batHunt", unit: c.id, target: -1, x: c.x, z: c.z });
}

/** The enemy champion on the field nearest it within `seek` whom its side sees. */
function prey(state: MatchState, c: CompanionUnit, seek: number): ChampionUnit | undefined {
  let best: ChampionUnit | undefined;
  let bestD = Infinity;
  for (const u of champions(state)) {
    if (u.team === c.team || !onField(u) || !visibleTo(state, c.team, u)) continue;
    const d = Math.hypot(u.x - c.x, u.z - c.z);
    if (d < seek + u.radius && d < bestD) {
      best = u;
      bestD = d;
    }
  }
  return best;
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
    t = prey(state, c, cmd.seek);
    if (t) {
      c.modeTime = cmd.hunt;
      ctx.events.push({ t: "batHunt", unit: c.id, target: t.id, x: c.x, z: c.z });
    }
    c.target = t?.id ?? -1;
  }
  if (c.modeTime <= 0) return carry(ctx, c, owner);
  if (!t) return;
  const close = fly(ctx, c, t, cmd.chaseSpeed, t.radius + c.radius);
  if (!close || state.phase !== "fight" || c.attackTimer > 0 || isImmaterial(t)) return;
  c.attackTimer = cmd.interval;
  const landed = applyOnHit(ctx, t, cmd.bite, c, c.x, c.z);
  ctx.events.push({ t: "companionAttack", unit: c.id, target: t.id, heavy: false, x: t.x, z: t.z });
  if (c.dead) return;
  if (landed) c.sips = (c.sips ?? 0) + 1;
  if ((c.sips ?? 0) >= cmd.bites) carry(ctx, c, owner);
}

/** A shot of `owner`'s with ProjectileAbility.hurriesCompanion landed on `target`: a bat hanging on it bites at once. */
export function hurryBat(state: MatchState, owner: ChampionUnit, target: Target, abilityId: string | null): void {
  if (target === "orb" || !abilityId || getChampion(owner.champion).companion?.command.kind !== "bat") return;
  const a = kitAbility(owner, "primary");
  const c = companionOf(state, owner);
  if (a?.kind !== "projectile" || !a.hurriesCompanion || a.id !== abilityId || !c || c.dead || c.mode !== "hunt" || c.target !== target.id) return;
  c.attackTimer = 0;
}

