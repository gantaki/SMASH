// A mouth (Champion.mouth: Chanchu). It holds one thing at a time, and everything about being held is here: what goes in
// (a shot caught by an open maw, what a tongue brings, whoever a Big Gulp takes), what it is like inside
// (UnitBase.inside: off the field, tied to the holder), and how a thing comes out (spat, dropped, coughed up).

import { getChampion, rules, type Ability, type AbilitySlot, type CompanionCommand, type LeapAbility, type MouthSpec } from "@smash/content";
import { applyOnHit, cancelCast, dropCarried, endMovement, explodeBarrel, heal, hurt, movable } from "./combat.ts";
import { rideOn } from "./companions.ts";
import type { Ctx } from "./context.ts";
import type { MouthKind, ProjectileEndReason } from "./events.ts";
import { obstaclePenetration, reach, resolveSolid } from "./geometry.ts";
import { angleDiff } from "./math.ts";
import { domePace, spawnProjectile, stolenBy } from "./projectiles.ts";
import { abilityOf, championById, champions, companionOf, onField, raised, type ChampionUnit, type CompanionUnit, type Obstacle, type Projectile, type Unit } from "./state.ts";
import { applyStatus, applyStatuses, blocked, clearStatuses, endMeltStatuses, endRoll, removeStatus } from "./status.ts";

const DEG = Math.PI / 180;
/** A tongue reaches at least this far from its mouth (numerical: a shot of no length would end before it began). */
const TONGUE_MIN = 0.5;
/** Room between a mouth and what it sets down (numerical: they do not start out overlapped). */
const DROP_PAD = 0.1;
/** How far round from the facing those set down by a mouth stand apart (radians). */
const DROP_SPREAD = 0.7;
/** A barrel burning inside a mouth is burnt down at this much health (numerical cut-off, as in obstacles.ts). */
const BURNT = 1e-6;

type AbilityOf<K extends Ability["kind"]> = Extract<Ability, { kind: K }>;

export const mouthSpec = (u: ChampionUnit): MouthSpec | undefined => getChampion(u.champion).mouth;

const rideCommand = (u: ChampionUnit): Extract<CompanionCommand, { kind: "ride" }> | undefined => {
  const cmd = getChampion(u.champion).companion?.command;
  return cmd?.kind === "ride" ? cmd : undefined;
};

/** Unit vector from the champion toward its aim point (its facing when the cursor is on top of it). */
function aimDir(u: ChampionUnit): { x: number; z: number } {
  const dx = u.aim.x - u.x;
  const dz = u.aim.z - u.z;
  const d = Math.hypot(dx, dz);
  return d > 0.05 ? { x: dx / d, z: dz / d } : { x: Math.sin(u.face), z: Math.cos(u.face) };
}

/** The point is inside the arc `halfAngleDeg` either side of the champion's facing (right on top of it: yes). */
function inArc(u: ChampionUnit, x: number, z: number, halfAngleDeg: number): boolean {
  const dx = x - u.x;
  const dz = z - u.z;
  if (Math.hypot(dx, dz) < 1e-6) return true;
  return Math.abs(angleDiff(Math.atan2(dx, dz), u.face)) <= halfAngleDeg * DEG;
}

/** The buttons a champion full of a Big Gulp can still use (GulpAbility.usable). */
function gulpUsable(u: ChampionUnit, gulpSlot: AbilitySlot): readonly AbilitySlot[] {
  const g = abilityOf(u, gulpSlot);
  return g?.kind === "gulp" ? g.usable : [];
}

/**
 * What a full mouth forbids its champion (abilityBlocked asks): while a Big Gulp is held, every button but those it
 * leaves usable (the same button again lets them out: mouthPress); otherwise what would put a second thing in (a
 * tongue, a maw) and, with its own companion in the mouth, the command.
 */
export function mouthBlocks(u: ChampionUnit, a: Ability): boolean {
  const c = u.mouth?.content;
  if (!c) return false;
  if (c.kind === "gulp") {
    const kit = getChampion(u.champion).abilities;
    return !gulpUsable(u, c.slot).some((s) => kit[s] === a || kit[s]?.ex === a);
  }
  if (a.kind === "companionCommand") return c.kind === "companion";
  return a.kind === "maw" || (a.kind === "projectile" && !!a.tongue);
}

/** How fast a champion walks for what its mouth is doing: open (a maw), or full of champions (a Big Gulp). */
export function mouthMoveFactor(u: ChampionUnit): number {
  let m = 1;
  const maw = u.maw ? abilityOf(u, u.maw.slot) : undefined;
  if (maw?.kind === "maw") m *= maw.moveMultiplier;
  const c = u.mouth?.content;
  const gulp = c?.kind === "gulp" ? abilityOf(u, c.slot) : undefined;
  if (gulp?.kind === "gulp") m *= gulp.moveMultiplier;
  return m;
}

/** The mouth holds this champion: an ally on a tongue, anybody in a Big Gulp, a rider of the leap it is in (LeapAbility.hitch). */
const holds = (holder: ChampionUnit, id: number): boolean => {
  const c = holder.mouth?.content;
  return (c?.kind === "ally" && c.unit === id) || (c?.kind === "gulp" && c.units.includes(id)) || !!holder.leap?.riders?.includes(id);
};

/**
 * A press a mouth answers by itself, before anything else is asked of it (tryCast): true or false when it does, null
 * when the press is an ordinary one. Somebody inside can do nothing, except that an ally held by a tongue gets out
 * with its own mobility key. A champion full of a Big Gulp lets everyone out with the same button again.
 */
export function mouthPress(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): boolean | null {
  if (u.inside >= 0) {
    const holder = championById(ctx.state, u.inside);
    const c = holder?.mouth?.content;
    if (slot !== "mobility" || !holder || c?.kind !== "ally" || c.unit !== u.id || ctx.state.phase !== "fight") return false;
    letGo(ctx, holder, "out");
    return true;
  }
  const c = u.mouth?.content;
  if (c?.kind !== "gulp") return null;
  // What a Big Gulp leaves usable is pressed as ever.
  if (slot !== c.slot && gulpUsable(u, c.slot).includes(slot)) return null;
  if (slot !== c.slot || ctx.state.phase !== "fight" || u.dead) return false;
  letGo(ctx, u, "spit");
  return true;
}

// ---------- going in ----------

function fill(ctx: Ctx, u: ChampionUnit, content: NonNullable<ChampionUnit["mouth"]>["content"], time: number, target: number, x: number, z: number): void {
  // A basic attack being wound up would fire as a Spit Out (the button's ability is read again when it fires): it is
  // dropped, and the spit gets its own wind-up from the next press.
  if (u.cast?.slot === "primary") cancelCast(ctx, u, "cancelled");
  u.mouth = { content, time, total: time };
  ctx.events.push({ t: "swallow", unit: u.id, what: content.kind, target, x, z });
}

/** `t` goes inside `holder`: whatever it was doing is over, and it is off the field until it is let out. */
function takeIn(ctx: Ctx, holder: ChampionUnit, t: ChampionUnit): void {
  // A swallower that is swallowed lets go of what it held.
  if (t.mouth) letGo(ctx, t, "cough");
  t.maw = null;
  cancelCast(ctx, t, "interrupted", holder.id);
  if (t.channel) {
    t.channel = null;
    ctx.events.push({ t: "channelEnd", unit: t.id, by: holder.id });
  }
  // What it was in the middle of, the other kits' actions included, is over: nothing runs on while it is inside.
  endMovement(ctx, t);
  dropCarried(ctx, t);
  t.brace = null;
  t.burst = null;
  // The melt's guard ends with the puddle: out early, it would walk and cast untouchable (or unstoppable) for the rest of it.
  if (t.melt) endMeltStatuses(ctx, t, t.melt.slot, "consumed");
  t.melt = null;
  // (Hidden in its own jar it is off the field and cannot be taken; the clock goes all the same, ADR 0059.)
  t.hide = null;
  t.fakeOut = null;
  t.yank = null;
  t.buffer = [];
  t.inside = holder.id;
  t.x = holder.x;
  t.z = holder.z;
}

/** `t` is out again, at (x, z) or the nearest free spot. */
function setDown(ctx: Ctx, t: ChampionUnit, x: number, z: number): void {
  const p = resolveSolid(ctx.state, x, z, t.radius, { skipUnitId: t.id });
  t.inside = -1;
  t.x = p.x;
  t.z = p.z;
  t.mvx = t.mvz = 0;
}

/** Its own companion goes into the mouth: off the field, with the health it has and the time it had left to ride. */
function stow(ctx: Ctx, u: ChampionUnit, pet: CompanionUnit): void {
  const spec = mouthSpec(u);
  const cmd = rideCommand(u);
  if (!spec || !cmd) return;
  const at = { x: pet.x, z: pet.z };
  const left = pet.mode === "ride" ? Math.max(0, pet.modeTime) : cmd.duration;
  pet.dead = true;
  pet.inside = -1;
  pet.forced = null;
  pet.target = -1;
  pet.vx = pet.vz = 0;
  clearStatuses(pet);
  fill(ctx, u, { kind: "companion", hp: pet.hp, left }, spec.hold, pet.id, at.x, at.z);
}

/** The Open Wide stance goes up (MawAbility). */
export function openMaw(u: ChampionUnit, a: AbilityOf<"maw">, slot: AbilitySlot): void {
  u.maw = { slot, time: a.duration };
}

/**
 * A tongue is thrown (ProjectileAbility.tongue): a shot that ends at the aim point. Aimed at its own feet with its
 * own companion riding on it, it licks the companion off at once instead.
 */
export function lash(ctx: Ctx, u: ChampionUnit, a: AbilityOf<"projectile">): void {
  const { state } = ctx;
  if (!a.tongue) return;
  const pet = companionOf(state, u);
  if (pet && !pet.dead && pet.inside === u.id && !u.mouth && Math.hypot(u.aim.x - u.x, u.aim.z - u.z) <= u.radius + a.tongue.allyRadius) {
    stow(ctx, u, pet);
    return;
  }
  const tip = reach(state, u, u.aim, a.range);
  const offset = rules.projectile.muzzleOffset;
  const length = Math.max(TONGUE_MIN, Math.hypot(tip.x - u.x, tip.z - u.z) - offset);
  // (`hook`: drawn with a line back to its mouth, as a hook is; what a hook does to a crate, the tongue does first.)
  const p = spawnProjectile(ctx, u, { ...a, range: length }, tip.x - u.x, tip.z - u.z, { offset, hook: true, abilityId: a.id, release: ctx.state.tick });
  p.tongue = { allyRadius: a.tongue.allyRadius, allyHeal: a.tongue.allyHeal };
}

/** Whether the champion `p` is the tongue of could swallow something now: on the field, its mouth empty. */
const canSwallow = (owner: ChampionUnit | undefined): owner is ChampionUnit => !!owner && !!mouthSpec(owner) && !owner.dead && owner.inside < 0 && !owner.mouth;

/** A tongue that touches the orb will swallow it: its hit leaves out the drag (updateProjectiles). */
export const tongueTakesOrb = (ctx: Ctx, p: Projectile): boolean => !!p.tongue && canSwallow(championById(ctx.state, p.owner));

/** A tongue has struck the orb: what its blow did not break goes into the mouth, with the health it has left. */
export function swallowOrb(ctx: Ctx, p: Projectile): void {
  const owner = championById(ctx.state, p.owner);
  const orb = ctx.state.orb;
  if (!orb.alive || !canSwallow(owner)) return;
  takeOrb(ctx);
  fill(ctx, owner, { kind: "orb" }, mouthSpec(owner)!.hold, -1, orb.x, orb.z);
}

/** The orb leaves the field for a mouth: at rest, its flight off a jump pad over. */
function takeOrb(ctx: Ctx): void {
  const orb = ctx.state.orb;
  delete orb.padFlight;
  orb.alive = false;
  orb.vx = orb.vz = 0;
}

/** What a tongue swallows where it is now: a crate it touches, its champion's companion, and at its tip the nearest ally. */
function tongueCatch(ctx: Ctx, p: Projectile): boolean {
  const { state } = ctx;
  const owner = championById(state, p.owner);
  const spec = owner ? mouthSpec(owner) : undefined;
  if (!spec || !p.tongue || !canSwallow(owner)) return false;
  for (const o of state.obstacles) {
    // (A burning barrel is left alone: it would go off inside.)
    if (o.kind !== "crate" || !o.alive || o.lit || !obstaclePenetration(o, p.x, p.z, p.radius)) continue;
    o.alive = false;
    o.vx = o.vz = 0;
    fill(ctx, owner, { kind: "crate", obstacle: o.id }, spec.hold, -1, o.x, o.z);
    return true;
  }
  // Its own companion, on its way or on a host (riding its owner, it is licked off by a tongue aimed at his feet: lash).
  const pet = companionOf(state, owner);
  if (pet && !pet.dead && pet.inside !== owner.id && rideCommand(owner) && Math.hypot(p.x - pet.x, p.z - pet.z) < p.radius + pet.radius + rules.projectile.companionTouchPad) {
    stow(ctx, owner, pet);
    return true;
  }
  // The last step of its flight: the tip is at the aim point. The allied champion nearest it, if one is close enough.
  if (p.dist + p.speed * ctx.dt * domePace(state, p) <= p.range) return false;
  let best: ChampionUnit | null = null;
  let bestD = p.tongue.allyRadius;
  for (const t of champions(state)) {
    if (t.team !== owner.team || t === owner || !onField(t)) continue;
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    if (d <= bestD) {
      best = t;
      bestD = d;
    }
  }
  if (!best) return false;
  const at = { x: best.x, z: best.z };
  // Health for the ally it saves, given before it goes in (ProjectileAbility.tongue.allyHeal).
  if (p.tongue.allyHeal) heal(ctx, best, p.tongue.allyHeal, owner);
  takeIn(ctx, owner, best);
  fill(ctx, owner, { kind: "ally", unit: best.id }, spec.allyHold, best.id, at.x, at.z);
  return true;
}

/** An open maw of the other side that the shot has come into swallows it: the shot is held, off the field. */
function mawCatch(ctx: Ctx, p: Projectile): boolean {
  for (const u of champions(ctx.state)) {
    if (!u.maw || u.team === p.team || !onField(u)) continue;
    const a = abilityOf(u, u.maw.slot);
    const spec = mouthSpec(u);
    if (a?.kind !== "maw" || !spec) continue;
    // Room for it: an empty mouth, or one that holds only shots so far.
    const c = u.mouth?.content;
    if (c && c.kind !== "shots") continue;
    if (Math.hypot(p.x - u.x, p.z - u.z) > a.reach + p.radius || !inArc(u, p.x, p.z, a.halfAngleDeg)) continue;
    // A rider in it is spent: what it would have done where it landed stays on the shot.
    const shot: Projectile = { ...p, rider: undefined };
    if (c?.kind === "shots") {
      c.shots.push(shot);
      ctx.events.push({ t: "swallow", unit: u.id, what: "shots", target: -1, x: p.x, z: p.z });
    } else fill(ctx, u, { kind: "shots", shots: [shot] }, spec.hold, -1, p.x, p.z);
    // The stance stays open for the rest: everything comes back out as it shuts (updateMouth).
    return true;
  }
  return false;
}

/** A rider spat out by its owner settles on the first allied champion it passes (never the one who spat it). */
function riderLands(ctx: Ctx, p: Projectile): boolean {
  const { state } = ctx;
  const owner = championById(state, p.owner);
  const pet = owner ? companionOf(state, owner) : undefined;
  if (!owner || !pet || !p.rider || owner.dead) return false;
  for (const t of champions(state)) {
    if (t.team !== p.team || t === owner || !onField(t) || Math.hypot(t.x - p.x, t.z - p.z) >= p.radius + t.radius) continue;
    rideOn(ctx, pet, owner, t, p.rider.left, p.rider.hp);
    return true;
  }
  return false;
}

/**
 * What mouths make of a shot where it is this tick (updateProjectiles asks before anything else stops it): the reason
 * it ends, or null when it flies on. A tongue swallows what it reaches; a rider lands on a friend; any other shot is
 * swallowed by an enemy's open maw.
 */
export function mouthProjectile(ctx: Ctx, p: Projectile): ProjectileEndReason | null {
  if (p.tongue && tongueCatch(ctx, p)) return "swallowed";
  if (p.rider && riderLands(ctx, p)) return "hit";
  return mawCatch(ctx, p) ? "swallowed" : null;
}

/**
 * A direct blow that is not a shot lands on a champion holding its mouth open, from inside the arc: swallowed.
 * Nothing of it lands, and whoever dealt it gets the stance's `punish`. Returns whether it was.
 */
export function mawTurns(ctx: Ctx, t: ChampionUnit, source: Unit, from: { x: number; z: number } | undefined): boolean {
  const a = t.maw ? abilityOf(t, t.maw.slot) : undefined;
  if (a?.kind !== "maw" || !from || !inArc(t, from.x, from.z, a.halfAngleDeg)) return false;
  applyStatuses(ctx, source, a.punish, { source: t });
  ctx.events.push({ t: "mawBlock", unit: t.id, attacker: source.id });
  return true;
}

/** Big Gulp fires (GulpAbility): everything in the cone goes inside, champions (friend and foe), crates, barrels and the orb. */
export function bigGulp(ctx: Ctx, u: ChampionUnit, a: AbilityOf<"gulp">, slot: AbilitySlot): void {
  const { state } = ctx;
  // What was in the mouth makes room.
  if (u.mouth) letGo(ctx, u, "drop");
  const half = a.halfAngleDeg * DEG;
  /** A body of radius `r` at (x, z) is in the cone. */
  const inCone = (x: number, z: number, r: number): boolean => {
    const dx = x - u.x;
    const dz = z - u.z;
    const d = Math.hypot(dx, dz);
    if (d > a.range + r) return false;
    return d <= 0.3 || Math.abs(angleDiff(Math.atan2(dx, dz), u.face)) <= half + Math.atan2(r, d);
  };
  const taken: number[] = [];
  for (const t of champions(state)) {
    if (t === u || !onField(t) || t.leap) continue;
    // An enemy is taken as a shove takes it: not one that no control stops, nor one that floats.
    if (t.team !== u.team && !movable(t)) continue;
    if (!inCone(t.x, t.z, t.radius)) continue;
    takeIn(ctx, u, t);
    taken.push(t.id);
  }
  // Crates and powder barrels, lit or not: a lit one goes on burning inside (updateMouth).
  const things: number[] = [];
  for (const o of state.obstacles) {
    if (o.kind !== "crate" || !o.alive || raised(o) || !inCone(o.x, o.z, o.radius)) continue;
    o.alive = false;
    o.vx = o.vz = 0;
    // What comes out of him is his: the credit for what it hits, or for a barrel's blast.
    o.pusher = u.id;
    o.pusherTeam = u.team;
    things.push(o.id);
  }
  const orb = state.orb;
  const tookOrb = orb.alive && inCone(orb.x, orb.z, orb.radius);
  if (tookOrb) takeOrb(ctx);
  if (taken.length === 0 && things.length === 0 && !tookOrb) return;
  u.radius = getChampion(u.champion).stats.radius * a.swell;
  fill(ctx, u, { kind: "gulp", slot, units: taken, obstacles: things, orb: tookOrb, tick: a.tickInterval, hurt: 0 }, a.hold, -1, u.x, u.z);
  applyStatus(ctx, u, { id: "unstoppable", duration: a.hold }, { source: u });
}

/**
 * A leap with a hitch (LeapAbility.hitch) leaves the ground: every allied champion close enough goes into the mouth
 * for the flight (none when the mouth is full). They are set down where it lands (unloadRiders).
 */
export function hitch(ctx: Ctx, u: ChampionUnit, a: LeapAbility): void {
  if (!a.hitch || !u.leap || u.mouth || !mouthSpec(u)) return;
  const riders: number[] = [];
  for (const t of champions(ctx.state)) {
    if (t === u || t.team !== u.team || !onField(t) || t.leap) continue;
    if (Math.hypot(t.x - u.x, t.z - u.z) > a.hitch.radius + t.radius) continue;
    const at = { x: t.x, z: t.z };
    takeIn(ctx, u, t);
    riders.push(t.id);
    ctx.events.push({ t: "swallow", unit: u.id, what: "ally", target: t.id, x: at.x, z: at.z });
  }
  if (riders.length > 0) u.leap.riders = riders;
}

/**
 * A leap has come down (or ended in the air): its riders step out beside the champion, and the hitch's statuses go on
 * them and on the champion (LeapAbility.hitch; the champion's whether it carried anybody or not, if it landed).
 */
export function unloadRiders(ctx: Ctx, u: ChampionUnit, leap: NonNullable<ChampionUnit["leap"]>, landed: boolean): void {
  const riders = (leap.riders ?? []).map((id) => championById(ctx.state, id)).filter((t): t is ChampionUnit => !!t && !t.dead && t.inside === u.id);
  riders.forEach((t, k) => {
    // Beside him, one to each side in turn, as a Big Gulp's allies are.
    const at = beside(u, t.radius, (k % 2 ? -1 : 1) * (Math.PI / 2 + Math.floor(k / 2) * DROP_SPREAD));
    setDown(ctx, t, at.x, at.z);
  });
  if (riders.length > 0) ctx.events.push({ t: "spit", unit: u.id, what: "ally", how: "out", x: u.x, z: u.z });
  // (A jump pad's throw, or a friend's spit, is no leap of his: the EX version may still be in play on the slot.)
  if (!landed || leap.pad || ctx.state.phase !== "fight") return;
  const a = abilityOf(u, leap.slot);
  if (a?.kind !== "leap" || !a.hitch) return;
  for (const t of [u, ...riders]) if (!t.dead) applyStatuses(ctx, t, a.hitch.status, { source: u });
}

// ---------- inside ----------

/** One tick of a champion that is inside another: it goes where its holder goes, and is let out if nothing holds it any more. */
export function carried(ctx: Ctx, u: ChampionUnit): void {
  const holder = championById(ctx.state, u.inside);
  if (!holder || holder.dead || !holds(holder, u.id)) {
    setDown(ctx, u, u.x, u.z);
    return;
  }
  u.x = holder.x;
  u.z = holder.z;
  u.face = holder.face;
  u.mvx = u.mvz = 0;
}

/** One tick of a champion's mouth: an open maw runs down; what is held is held for its time, and a Big Gulp works on those inside. */
export function updateMouth(ctx: Ctx, u: ChampionUnit): void {
  const { state, dt } = ctx;
  if (u.maw) {
    u.maw.time -= dt;
    // Whatever shuts its abilities (a stun, a silence) closes the mouth; a shove does not (docs/MECHANICS.md "Counters and stances").
    const shut = blocked(u, "abilities") || abilityOf(u, u.maw.slot)?.kind !== "maw";
    if (u.maw.time <= 0 || shut) {
      u.maw = null;
      // What it swallowed comes back out as it shuts, every shot along the aim; shut on it, it is lost.
      const c = u.mouth?.content;
      if (c?.kind === "shots") {
        if (shut || state.phase !== "fight") letGo(ctx, u, "drop");
        else spitShots(ctx, u, c.shots);
      }
    }
  }
  const m = u.mouth;
  if (!m || state.phase !== "fight") return;
  m.time -= dt;
  const c = m.content;
  if (c.kind === "ally") {
    const t = championById(state, c.unit);
    if (!t || t.dead || t.inside !== u.id) {
      u.mouth = null;
      return;
    }
  }
  if (c.kind === "gulp") {
    const a = abilityOf(u, c.slot);
    c.units = c.units.filter((id) => {
      const t = championById(state, id);
      return !!t && !t.dead && t.inside === u.id;
    });
    // A lit barrel goes on burning inside him (rules.barrel), and if it goes off there it blows up in his belly.
    for (const id of c.obstacles) {
      const o = state.obstacles.find((q) => q.id === id);
      if (!o?.lit) continue;
      o.hp -= rules.barrel.burnRate * dt;
      if (o.hp <= BURNT) return blowsInside(ctx, u, o);
    }
    c.tick -= dt;
    if (a?.kind === "gulp" && c.tick <= 0) {
      c.tick += a.tickInterval;
      for (const id of c.units) {
        const t = championById(state, id)!;
        if (t.team === u.team) applyStatuses(ctx, t, a.allyTick, { source: u, slot: "ultimate" });
        else hurt(ctx, t, a.enemyTick, u, { dot: true, inside: true, metric: a.id });
      }
      // (One of them may have died of it: it lies where its holder stands, and is no longer held.)
    }
    const empty = c.units.length === 0 && c.obstacles.length === 0 && !c.orb;
    if (u.mouth === m && (m.time <= 0 || empty || a?.kind !== "gulp")) letGo(ctx, u, "spit");
    return;
  }
  if (m.time <= 0) letGo(ctx, u, "drop");
}

/**
 * A barrel in a Big Gulp burnt down: everything else comes out where he stands, with nothing more (coughed up), and
 * the barrel goes off there, on him and on all of them.
 */
function blowsInside(ctx: Ctx, u: ChampionUnit, o: Obstacle): void {
  const c = u.mouth?.content;
  if (c?.kind !== "gulp") return;
  c.obstacles = c.obstacles.filter((id) => id !== o.id);
  letGo(ctx, u, "cough");
  o.x = u.x;
  o.z = u.z;
  explodeBarrel(ctx, o);
}

/** A champion with a full mouth took `amount` damage: enough of it since a Big Gulp makes it cough everyone up. */
export function mouthHurt(ctx: Ctx, u: ChampionUnit, amount: number): void {
  const c = u.mouth?.content;
  if (c?.kind !== "gulp" || u.dead) return;
  c.hurt += amount;
  const a = abilityOf(u, c.slot);
  if (a?.kind === "gulp" && c.hurt >= a.cough) letGo(ctx, u, "cough");
}

/** A champion died: what it held comes out where it lies, and if it was inside somebody it is no longer. */
export function mouthOnDeath(ctx: Ctx, u: ChampionUnit): void {
  u.maw = null;
  if (u.mouth) letGo(ctx, u, "cough");
  if (u.inside < 0) return;
  const holder = championById(ctx.state, u.inside);
  const c = holder?.mouth?.content;
  if (holder && c?.kind === "ally" && c.unit === u.id) holder.mouth = null;
  if (c?.kind === "gulp") c.units = c.units.filter((id) => id !== u.id);
  u.inside = -1;
}

// ---------- coming out ----------

/** A spot `r` wide, `k` steps round from in front of the champion (0: straight ahead). */
function beside(u: ChampionUnit, r: number, angle: number): { x: number; z: number } {
  const a = u.face + angle;
  const d = u.radius + r + DROP_PAD;
  return { x: u.x + Math.sin(a) * d, z: u.z + Math.cos(a) * d };
}

/**
 * The mouth lets go of what it holds without spitting it (`drop`: its time ran out; `cough`: damage or death; `out`:
 * an ally left by itself): an ally steps out in front, a crate or the orb drops there, a shot is gone, its companion rides its
 * owner for the time it had left. A Big Gulp lets everyone out: with `spit` the enemies are thrown along the aim and
 * the allies set down beside the champion with what the ability gives them; otherwise all of them stand around it.
 */
export function letGo(ctx: Ctx, u: ChampionUnit, how: "spit" | "drop" | "cough" | "out"): void {
  const { state } = ctx;
  const m = u.mouth;
  if (!m) return;
  const c = m.content;
  // A Spit Out being wound up has nothing left to spit.
  if (u.cast && abilityOf(u, u.cast.slot)?.kind === "spit") cancelCast(ctx, u);
  u.mouth = null;
  ctx.events.push({ t: "spit", unit: u.id, what: c.kind, how, x: u.x, z: u.z });
  if (c.kind === "ally") {
    const t = championById(state, c.unit);
    const at = t ? beside(u, t.radius, 0) : null;
    if (t && at && t.inside === u.id) setDown(ctx, t, at.x, at.z);
  } else if (c.kind === "crate") {
    const o = state.obstacles.find((q) => q.id === c.obstacle);
    if (!o) return;
    const at = beside(u, o.radius, 0);
    const p = resolveSolid(state, at.x, at.z, o.radius);
    o.x = p.x;
    o.z = p.z;
    o.vx = o.vz = 0;
    o.alive = true;
  } else if (c.kind === "orb") {
    const at = beside(u, state.orb.radius, 0);
    setOrb(ctx, at.x, at.z);
  } else if (c.kind === "companion") {
    const pet = companionOf(state, u);
    if (pet && !u.dead && c.left > 0) rideOn(ctx, pet, u, u, c.left, c.hp);
  } else if (c.kind === "gulp") {
    const a = abilityOf(u, c.slot);
    u.radius = getChampion(u.champion).stats.radius;
    removeStatus(ctx, u, "unstoppable", "consumed");
    const out = c.units.map((id) => championById(state, id)).filter((t): t is ChampionUnit => !!t && t.inside === u.id);
    const things = c.obstacles.map((id) => state.obstacles.find((o) => o.id === id)).filter((o): o is Obstacle => !!o && !o.alive);
    const thrown = how === "spit" && a?.kind === "gulp" ? a : null;
    if (thrown) spitGulp(ctx, u, thrown, out, things, c.orb);
    else {
      // Coughed up or dropped: all of it stands around him, in front first.
      let k = 0;
      const round = () => {
        const n = k++;
        return (n % 2 ? -1 : 1) * Math.ceil(n / 2) * DROP_SPREAD;
      };
      for (const t of out) {
        const at = beside(u, t.radius, round());
        setDown(ctx, t, at.x, at.z);
      }
      for (const o of things) {
        const at = beside(u, o.radius, round());
        setThing(ctx, o, at.x, at.z, 0, 0);
      }
      if (c.orb) {
        const at = beside(u, state.orb.radius, round());
        setOrb(ctx, at.x, at.z);
      }
    }
  }
}

/** A crate or a barrel back on the field at (x, z) or the nearest free spot, moving at (vx, vz). */
function setThing(ctx: Ctx, o: Obstacle, x: number, z: number, vx: number, vz: number): void {
  const p = resolveSolid(ctx.state, x, z, o.radius);
  o.x = p.x;
  o.z = p.z;
  o.vx = vx;
  o.vz = vz;
  o.alive = true;
}

/** The orb back on the field at (x, z) or the nearest free spot, at rest. */
function setOrb(ctx: Ctx, x: number, z: number): void {
  const orb = ctx.state.orb;
  const p = resolveSolid(ctx.state, x, z, orb.radius, { skipOrb: true });
  orb.x = p.x;
  orb.z = p.z;
  orb.vx = orb.vz = 0;
  orb.alive = true;
}

/**
 * A Big Gulp spat out (the button again, or its time up): everything comes out ahead, each its own way at random
 * inside the cone. Enemies are set at his lips and thrown that way (into what is solid: a slam); allies land at a
 * random point of the cone with what the ability gives them; crates and barrels fly; the orb is set down in it.
 * The cone is cut into as many equal slices as there are things, dealt out in a random order, and each comes out
 * at random inside its own: at random, but never two on top of each other at his lips.
 */
function spitGulp(ctx: Ctx, u: ChampionUnit, a: AbilityOf<"gulp">, out: ChampionUnit[], things: Obstacle[], orb: boolean): void {
  const { state, rng } = ctx;
  const aim = aimDir(u);
  const base = Math.atan2(aim.x, aim.z);
  const half = a.halfAngleDeg * DEG;
  const count = out.length + things.length + (orb ? 1 : 0);
  const slices = Array.from({ length: count }, (_, k) => k);
  for (let k = count - 1; k > 0; k--) {
    const j = rng.int(k + 1);
    [slices[k], slices[j]] = [slices[j]!, slices[k]!];
  }
  const width = (2 * half) / Math.max(1, count);
  let dealt = 0;
  /** A way out at random inside the next slice of the cone. */
  const way = (): { x: number; z: number } => {
    const slice = slices[dealt++] ?? 0;
    const ang = base - half + width * (slice + rng.next());
    return { x: Math.sin(ang), z: Math.cos(ang) };
  };
  /** A point at random in the cone, between `allyReach` of its length and its end. */
  const spot = (): { x: number; z: number } => {
    const w = way();
    const d = a.range * rng.range(a.allyReach, 1);
    return reach(state, u, { x: u.x + w.x * d, z: u.z + w.z * d }, d);
  };
  for (const t of out) {
    if (t.team !== u.team) {
      // Out of his mouth: set in front of him and thrown on from there.
      const w = way();
      t.inside = -1;
      t.x = u.x + w.x * (u.radius + t.radius);
      t.z = u.z + w.z * (u.radius + t.radius);
      applyOnHit(ctx, t, a.release, u, t.x - w.x, t.z - w.z, { dot: true, blow: true, metric: a.id });
    } else {
      // Thrown through the air to a point of the cone, set on its feet there: a landing without a blow (as Spit Out's).
      const to = spot();
      const land = resolveSolid(state, to.x, to.z, t.radius, { skipUnitId: t.id });
      t.inside = -1;
      t.x = u.x;
      t.z = u.z;
      t.mvx = t.mvz = 0;
      t.leap = { slot: "mobility", x0: u.x, z0: u.z, x1: land.x, z1: land.z, t: 0, duration: a.allyFlight, pad: true };
      applyStatuses(ctx, t, a.allyRelease, { source: u });
    }
  }
  for (const o of things) {
    // Already flying, from his lips: fast enough to hurt whoever of the other side it hits (rules.obstacles).
    const w = way();
    const d = u.radius + o.radius + DROP_PAD;
    setThing(ctx, o, u.x + w.x * d, u.z + w.z * d, w.x * a.crateSpeed, w.z * a.crateSpeed);
    o.pusher = u.id;
    o.pusherTeam = u.team;
  }
  if (orb) {
    const at = spot();
    setOrb(ctx, at.x, at.z);
  }
}

/** Caught shots fly out along the aim, each as his own with what it carried: one along the aim, several as a fan around it. */
function spitShots(ctx: Ctx, u: ChampionUnit, shots: Projectile[]): void {
  const { state } = ctx;
  const spec = mouthSpec(u);
  u.mouth = null;
  ctx.events.push({ t: "spit", unit: u.id, what: "shots", how: "spit", x: u.x, z: u.z });
  if (!spec) return;
  const aim = aimDir(u);
  const base = Math.atan2(aim.x, aim.z);
  shots.forEach((shot, k) => {
    const ang = base + (k - (shots.length - 1) / 2) * spec.spit.spreadDeg * DEG;
    const dx = Math.sin(ang);
    const dz = Math.cos(ang);
    // The whole of its own range again, from his lips.
    const q: Projectile = {
      ...shot,
      id: state.nextId++,
      x: u.x + dx * rules.projectile.muzzleOffset,
      z: u.z + dz * rules.projectile.muzzleOffset,
      vx: dx * shot.speed,
      vz: dz * shot.speed,
      dist: 0,
      age: 0,
      pierced: 0,
      inPortal: false,
    };
    stolenBy(ctx, q, u);
    state.projectiles.push(q);
    ctx.events.push({ t: "projectileSpawn", id: q.id, owner: u.id, abilityId: q.abilityId, x: q.x, z: q.z });
  });
}

/** Spit Out fires (SpitAbility): what the mouth holds flies out along the aim. */
export function spitOut(ctx: Ctx, u: ChampionUnit, a: AbilityOf<"spit">): void {
  const { state } = ctx;
  const m = u.mouth;
  if (!m || m.content.kind === "gulp") return;
  const c = m.content;
  if (c.kind === "shots") return spitShots(ctx, u, c.shots);
  const aim = aimDir(u);
  u.mouth = null;
  ctx.events.push({ t: "spit", unit: u.id, what: c.kind as MouthKind, how: "spit", x: u.x, z: u.z });
  if (c.kind === "companion") {
    // His own companion, as a shot: on an enemy champion its bubble closes; passing a friend, it rides (riderLands).
    const cmd = rideCommand(u);
    if (!cmd) return;
    const shield = Math.min(cmd.bubble.maxShield, c.hp);
    const onHit = { damage: 0, status: [{ id: "bubble" as const, duration: cmd.bubble.duration, amount: shield }] };
    const p = spawnProjectile(ctx, u, { ...a.companion, onHit }, aim.x, aim.z, { offset: rules.projectile.muzzleOffset, abilityId: a.id });
    p.rider = { hp: c.hp, left: c.left };
  } else if (c.kind === "crate") {
    const o = state.obstacles.find((q) => q.id === c.obstacle);
    if (!o) return;
    // In front of him, already flying: fast enough to hurt whoever of the other side it hits (rules.obstacles).
    const d = u.radius + o.radius + DROP_PAD;
    o.x = u.x + aim.x * d;
    o.z = u.z + aim.z * d;
    o.vx = aim.x * a.crateSpeed;
    o.vz = aim.z * a.crateSpeed;
    o.pusher = u.id;
    o.pusherTeam = u.team;
    o.alive = true;
  } else if (c.kind === "orb") {
    // In front of him, already rolling: fast enough to ram the first of the other side in its way (rules.orbPush).
    const orb = state.orb;
    const d = u.radius + orb.radius + DROP_PAD;
    setOrb(ctx, u.x + aim.x * d, u.z + aim.z * d);
    orb.vx = aim.x * a.orbSpeed;
    orb.vz = aim.z * a.orbSpeed;
    orb.pusher = u.id;
    orb.pusherTeam = u.team;
    orb.through = -1;
    ctx.events.push({ t: "orbShove", x: orb.x, z: orb.z, vx: orb.vx, vz: orb.vz });
  } else if (c.kind === "ally") {
    const t = championById(state, c.unit);
    if (!t || t.inside !== u.id) return;
    // Thrown through the air to where the aim says, and set on its feet there: a landing without a blow.
    const to = reach(state, u, { x: u.x + aim.x * a.ally.distance, z: u.z + aim.z * a.ally.distance }, a.ally.distance);
    const land = resolveSolid(state, to.x, to.z, t.radius, { skipUnitId: t.id });
    t.inside = -1;
    t.x = u.x;
    t.z = u.z;
    t.mvx = t.mvz = 0;
    t.leap = { slot: "mobility", x0: u.x, z0: u.z, x1: land.x, z1: land.z, t: 0, duration: a.ally.duration, pad: true };
    applyStatuses(ctx, t, a.ally.status, { source: u });
  }
}
