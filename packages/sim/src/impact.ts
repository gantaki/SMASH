// What a body gets from the solid thing it meets (docs/MECHANICS.md "Knockback and the slam"): a slam against what is hard, a bump against what
// is soft, a bounce off what is springy. One outcome for every way a body comes to something solid: thrown into it by
// a shove (combat.ts: moveForced), dragged into its puller's companion, or set down inside it (Fold Over). What the
// thing is made of is the contact's `body` (solids.ts); what each body does is BODY_IMPACT; the numbers are rules.slam,
// rules.bump, rules.spikes, rules.impact and rules.bumper.

import { BODY_IMPACT, OBSTACLES, getChampion, rules } from "@smash/content";
import { damageObstacle, hurt, knock, stun } from "./combat.ts";
import { spillCompanion } from "./companions.ts";
import type { Ctx } from "./context.ts";
import type { SolidId } from "./events.ts";
import type { Contact, Solid } from "./solids.ts";
import { championById, companionOf, creditOf, unitById, type Forced, type Unit } from "./state.ts";
import { applyStatuses, barbStacks, removeStatus, statusTime } from "./status.ts";

// All ways of hitting a hard surface share one window on the victim. The displacement
// still ends at the surface. Do not consume quills, damage cover or emit another event.
function acceptSlam(ctx: Ctx, target: Unit): boolean {
  if (ctx.state.tick < (target.nextSlamTick ?? 0)) return false;
  target.nextSlamTick = ctx.state.tick + Math.ceil(rules.slam.repeatDelay * rules.tickRate);
  return true;
}

/** A solid thing as an event names it. */
export const solidId = (s: Solid): SolidId =>
  s.what === "obstacle" ? { kind: "obstacle", id: s.obstacle.id } : s.what === "unit" ? { kind: "unit", id: s.unit.id } : { kind: "wall", id: -1 };

/** What spikes add to a slam into `c`: its own strength (SolidTraits.spikeDamage), else rules.spikes; nothing when it has none. */
const spikesOf = (c: Contact): number => (c.spiked ? (c.spikeDamage ?? rules.spikes.slamDamage) : 0);

/**
 * A shove (or a drag that slams) has run `t` into something solid: `c`, with `t` already set back beside it. The shove
 * ends there, and what the thing is made of decides how (BODY_IMPACT).
 */
export function shoveImpact(ctx: Ctx, t: Unit, c: Contact): void {
  const f = t.forced;
  if (!f) return;
  const source = f.source >= 0 ? (unitById(ctx.state, f.source) ?? null) : null;
  const impact = BODY_IMPACT[c.body];
  // The point of contact: on the body's edge, toward what it hit.
  const x = t.x - c.nx * t.radius;
  const z = t.z - c.nz * t.radius;
  t.forced = null;
  if (impact === "bounce") {
    // No slam: it sends the body back out further, still credited to whoever threw it.
    knock(ctx, t, c.nx, c.nz, rules.bumper.bounce, rules.bumper.duration, source);
    ctx.events.push({ t: "bumper", id: c.solid.what === "obstacle" ? c.solid.obstacle.id : -1, unit: t.id, x, z });
    return;
  }
  if (impact === "slam" && !acceptSlam(ctx, t)) return;
  // The thrower's quills stuck in the body are driven in, by wood as by stone: a harder blow, a longer stun.
  const barbs = barbsDriven(ctx, t, f.source);
  strike(ctx, c, f, source);
  if (impact === "bump") {
    // Wood gives: the body stumbles (a fading slow and a little damage) and is not stunned by the bump. One rule for
    // every shove: an ability's own slam numbers, spikes and a Colosseum are for a slam. The quills' stun is then the
    // only stun there is.
    ctx.events.push({ t: "bump", unit: t.id, into: solidId(c.solid), x, z, stacks: barbs.stacks });
    applyStatuses(ctx, t, rules.bump.status, { source });
    if (barbs.stun > 0) stun(ctx, t, barbs.stun * ctx.state.tuning.slamStun, source);
    hurt(ctx, t, rules.bump.damage + barbs.damage, source, { dot: true, blow: true });
    return;
  }
  ctx.events.push({ t: "slam", unit: t.id, by: f.source, into: solidId(c.solid), x, z, stacks: barbs.stacks });
  stun(ctx, t, (f.slamStun + barbs.stun) * ctx.state.tuning.slamStun, source);
  // Inside a Colosseum the wall hits back harder.
  let factor = 1;
  for (const a of ctx.state.arenas) if (Math.hypot(t.x - a.x, t.z - a.z) < a.radius) factor = Math.max(factor, a.slamMultiplier);
  hurt(ctx, t, (rules.slam.damage + f.slamDamage + spikesOf(c) + barbs.damage) * factor, source, { dot: true, blow: true });
}

/**
 * A body set down where something solid stands (FoldOverAbility: its mirror place was inside it), already put beside
 * it: it gets what a shove into that thing would end in, the rule's alone. Hard: the slam's damage, and its stun on
 * top of whatever stun already holds the body. Soft: the bump's slow and damage.
 * Springy: nothing. Credited to
 * `source`. Not a shove: no quills are driven in, spikes and a Colosseum add nothing, and what it was put beside takes
 * nothing and is not sent off. Returns what it was.
 */
export function setDownImpact(ctx: Ctx, t: Unit, c: Contact, source: Unit | null): "slam" | "bump" | null {
  const impact = BODY_IMPACT[c.body];
  if (impact === "bounce" || (impact === "slam" && !acceptSlam(ctx, t))) return null;
  ctx.events.push({ t: impact, unit: t.id, ...(impact === "slam" ? { by: creditOf(ctx.state, source ?? undefined)?.id ?? -1 } : {}), into: solidId(c.solid), x: t.x, z: t.z, stacks: 0 });
  if (impact === "slam") {
    stun(ctx, t, statusTime(t, "stun") + rules.slam.stun * ctx.state.tuning.slamStun, source);
    hurt(ctx, t, rules.slam.damage, source, { dot: true, blow: true });
  } else {
    applyStatuses(ctx, t, rules.bump.status, { source });
    hurt(ctx, t, rules.bump.damage, source, { dot: true, blow: true });
  }
  return impact;
}

/**
 * The Press's wall has run into `t` as it closes in (press.ts), with `t` already set back inside it: a slam into the
 * wall, the rule's own (rules.slam, and rules.spikes when the wall is spiked), credited to nobody. A shove under way
 * ends there: the wall has taken the body.
 */
export function pressStrike(ctx: Ctx, t: Unit, c: Contact): void {
  t.forced = null;
  if (!acceptSlam(ctx, t)) return;
  ctx.events.push({ t: "slam", unit: t.id, into: solidId(c.solid), x: t.x - c.nx * t.radius, z: t.z - c.nz * t.radius, stacks: 0 });
  stun(ctx, t, rules.slam.stun * ctx.state.tuning.slamStun, null);
  hurt(ctx, t, rules.slam.damage + spikesOf(c), null, { dot: true, blow: true });
}

/**
 * What a thrown body does to what it is thrown into, slam or bump (rules.impact). An obstacle is hurt if it can break
 * (a crate, a wooden barrier, a raised wall), and one that moves is sent off the way the body was going, credited to
 * the shover. A unit lying as cover takes the same blow, as a wall that can break does, unless its own side did
 * the throwing: then it takes nothing, and a jar that spills breaks and spills (the roll command's `spill`). The arena wall takes nothing.
 */
function strike(ctx: Ctx, c: Contact, f: Forced, source: Unit | null): void {
  const s = c.solid;
  if (s.what === "wall") return;
  if (s.what === "unit") {
    const owner = championById(ctx.state, s.unit.owner);
    // Its own side's throw into its own companion (not into an effigy the same champion raised).
    // It spills if it can, and is not worn down by the throws it stands there for.
    if (owner && source?.team === owner.team && companionOf(ctx.state, owner) === s.unit) spillCompanion(ctx, owner);
    else hurt(ctx, s.unit, rules.impact.structureDamage, source, { dot: true, blow: true });
    return;
  }
  const o = s.obstacle;
  damageObstacle(ctx, o, rules.impact.structureDamage, { by: source });
  if (!OBSTACLES[o.kind].movable) return;
  o.vx -= c.nx * rules.impact.crateImpulse;
  o.vz -= c.nz * rules.impact.crateImpulse;
  o.pusher = f.source;
  o.pusherTeam = source ? source.team : -1;
}

/** What the quills `thrower` left in `t` add to a slam or a bump (Champion.barbs), spending them; nothing when there are none. */
function barbsDriven(ctx: Ctx, t: Unit, thrower: number): { stacks: number; damage: number; stun: number } {
  const owner = thrower >= 0 ? championById(ctx.state, thrower) : undefined;
  const spec = owner ? getChampion(owner.champion).barbs : undefined;
  const stacks = owner ? barbStacks(t, owner.id) : 0;
  if (!spec || stacks <= 0) return { stacks: 0, damage: 0, stun: 0 };
  removeStatus(ctx, t, "quills", "consumed");
  return { stacks, damage: stacks * spec.slamDamage, stun: stacks * spec.slamStun };
}
