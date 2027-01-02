// Companions. A companion is not on the field until its owner commands it: it appears beside the owner, carries the
// command out (CompanionDef.command) and leaves. Killed while out, it cannot be summoned again for a while.

import { OBSTACLES, arena, getChampion, rules, type Ability, type AbilitySlot, type CompanionDef, type OnHit, type StatusSpec } from "@smash/content";
import { applyOnHit, damageObstacle, damageStructuresInArea, dragOrb, endEffigy, heal, hittables, hurt, movable, moveForced, pushCrates, raisePost, removeObstacle, sendCrate, targetPos } from "./combat.ts";
import { flightPoint, flingOf, heldOnLine, planFlight, type FlingSpec } from "./fling.ts";
import { contactAt } from "./solids.ts";
import type { Ctx } from "./context.ts";
import { wallPenetration } from "./floor.ts";
import { clearLine, hitsSolid, obstaclePenetration, reach, resolveSolid } from "./geometry.ts";
import { angleDiff, type Vec2 } from "./math.ts";
import { spawnProjectile, spawnZone } from "./projectiles.ts";
import { aimGate } from "./surfaces.ts";
import { isImmaterial } from "./immaterial.ts";
import { allyNearCursor, championById, champions, chargeShareOf, companionOf, effigyAbilityOf, effigyOf, enemiesOf, liesAsCover, holdCharge, isEffigy, offGround, onField, resetCompanion, seemsChampion, unitById, type ChampionUnit, type CompanionUnit, type Flight, type MatchState, type Obstacle, type Unit } from "./state.ts";
import { applyStatus, blocked, clearStatuses, dragFactor, runDownStatuses, statusOf, statusSpeedFactor, tickPeriodicStatuses } from "./status.ts";
import { visibleTo } from "./vision.ts";
import { breakJar, climbOut, inJar } from "./jar.ts";
import { countStreak, streakOf } from "./streak.ts";
import { flyRidden, startHunt, updateBat } from "./bat.ts";
import { settleSpirit, updateSpirit } from "./spirit.ts";

// Path-finding and presentation helpers (not balance): how long to keep sliding around an obstacle, turn smoothing.
const SLIDE_TIME = 0.6;
const TURN_RATE = 12;
/** A companion that has not reached its point in this many times the direct trip (plus a second) gives up: the way is cut off. */
const GO_PATIENCE = 2;
/** The step a split's clear run is measured in (m): a tolerance, not balance. */
const SPLIT_STEP = 0.1;
/** How near its point a double has arrived (m): just past where a companion's step stops short, a tolerance. */
const DOUBLE_ARRIVE = 0.06;
/** Room a flying companion keeps between itself and an obstacle it was sent onto: the pad of the line-of-sight test. */
const SIGHT_PAD = 0.4;
/** How much sooner than the effigy its hold on the victim may run out before it is put on again (s): numerical, their clocks run apart by a tick. */
const EFFIGY_HOLD_SLACK = 0.05;
/** Extra reach when a rolling companion runs into someone. */
const ROLL_PAD = 0.15;
/** In `rolledOver`, in place of a unit id: the orb, rolled into once a roll like anybody else. */
const ORB_MARK = -1;
/** Things pulled by a gravity well stop this close to it. */
const WELL_STOP = 0.8;
/** Extra reach when a mine touches someone (numerical: it stops a little short of its prey, like anything that walks up to a unit). */
const MINE_PAD = 0.2;
/** Room a lantern blown on keeps from the arena wall (numerical: it hangs over the floor, not in the wall). */
const LANTERN_WALL_PAD = 1;

export const companionDef = (state: Ctx["state"], c: CompanionUnit): CompanionDef => {
  const owner = championById(state, c.owner)!;
  return getChampion(owner.champion).companion!;
};

/** Only a recall or natural expiry pays out. Losing the Core loses its catches. */
export function returnCore(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit): void {
  const cmd = companionDef(ctx.state, c).command;
  if (cmd.kind !== "magnet" || c.dead) return;
  const discs = c.caughtDiscs ?? 0;
  c.caughtDiscs = undefined;
  owner.whistle = null;
  if (discs && !owner.dead) {
    applyStatus(ctx, owner, { id: "shield", amount: discs * cmd.shieldPerDisc, duration: cmd.shieldDuration }, { source: owner, slot: "companion" });
  }
  leave(ctx, c);
}

/** The command is over (or the owner is dead): the companion leaves the field unharmed. */
export function leave(ctx: Ctx, c: CompanionUnit, snapped = false): void {
  c.dead = true;
  c.inside = -1;
  c.forced = null;
  c.target = -1;
  c.vx = c.vz = 0;
  ctx.events.push({ t: "companionLeave", unit: c.id, x: c.x, z: c.z, ...(snapped ? { snapped } : {}) });
}

/**
 * A stake is driven in where it came down (the `stake` command): a round iron post, standing for its time (OBSTACLES
 * `stake`: hard, tall, it breaks). One more than `maxActive` of its owner's makes the oldest come down.
 */
function driveStake(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, cmd: Extract<CompanionDef["command"], { kind: "stake" }>): void {
  // Credited to the command that threw it, as a raised wall is to its ability.
  const source = getChampion(owner.champion).abilities.companion?.id ?? c.id.toString();
  const o = raisePost(ctx, owner, source, c.x, c.z, cmd.radius, cmd.hp, cmd.duration, "stake");
  ctx.events.push({ t: "stakeDrive", id: o.id, unit: owner.id, x: o.x, z: o.z, radius: o.radius, duration: cmd.duration });
  const mine = ctx.state.obstacles.filter((w) => w.kind === "stake" && w.owner === owner.id);
  for (const old of mine.slice(0, Math.max(0, mine.length - cmd.maxActive))) {
    ctx.events.push({ t: "wallExpire", id: old.id, kind: old.kind, x: old.x, z: old.z });
    removeObstacle(ctx, old);
  }
}

/** Summons the companion if it is not out yet, and sends it to the aim point. */
export function commandCompanion(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, aim: Vec2): void {
  const { state } = ctx;
  const def = companionDef(state, c);
  const cmd = def.command;
  let t = reach(state, owner, aim, cmd.maxRange);
  if (cmd.kind === "gate") {
    const spot = aimGate(ctx, owner, t, cmd.radius);
    if (!spot) return;
    t = spot;
  }
  const summoned = c.dead;
  if (summoned) {
    resetCompanion(c, owner);
    // A split double comes out of its owner, not beside it (`splitRun`).
    if (cmd.kind === "double" && cmd.split) {
      c.x = owner.x;
      c.z = owner.z;
    }
    ctx.events.push({ t: "companionSummon", unit: c.id, x: c.x, z: c.z });
  }
  // A lantern comes with its light at the base; one already out keeps what it was fed.
  if (cmd.kind === "lantern" && c.light <= 0) c.light = cmd.light.base;
  // A double repeats its owner from the moment it is sent, on the run as well as standing.
  if (cmd.kind === "double") c.echo = cmd.damage;
  // A split double just summoned: the owner splits in two where it stands.
  if (cmd.kind === "double" && cmd.split && summoned) return splitRun(ctx, c, owner, aim, cmd.split);
  c.target = -1;
  // A new command may pin again; its run-up starts from here.
  c.pinned = false;
  c.run = 0;
  if (cmd.kind === "gate") {
    // aimGate has already found a clear landing and saved the origin. Never re-enter on arrival.
    c.mode = "gate";
    c.modeTime = cmd.duration;
    ctx.events.push({ t: "portal", unit: owner.id, fromX: owner.x, fromZ: owner.z, toX: t.x, toZ: t.z });
    owner.x = c.x = t.x;
    owner.z = c.z = t.z;
    owner.inPortal = true;
  } else if (cmd.kind === "roll") {
    // A straight line from where it is, whatever lies on it.
    const dx = t.x - c.x;
    const dz = t.z - c.z;
    const d = Math.hypot(dx, dz);
    c.rollX = d > 0.05 ? dx / d : Math.sin(owner.face);
    c.rollZ = d > 0.05 ? dz / d : Math.cos(owner.face);
    // Charged (the command key held): it starts at its shortest and grows as it curls up (`roll`).
    c.travel = cmd.charge ? cmd.minRange : Math.max(cmd.minRange, d);
    c.chargeHold = cmd.charge ? { held: 0, released: false } : null;
    c.bounces = 0;
    c.rolledOver = [];
    c.coverLeft = -1;
    c.mode = "roll";
    // It curls up first: the time everyone has to read where it is going.
    c.modeTime = cmd.windup;
    c.face = Math.atan2(c.rollX, c.rollZ);
  } else {
    // A rider goes to a champion of its side, not to a point; one already riding gets off its host first.
    if (cmd.kind === "ride") {
      const host = rideHost(state, owner, aim, cmd.maxRange);
      c.inside = -1;
      c.target = host.id;
      t = { x: host.x, z: host.z };
    }
    // A mine is thrown over whatever stands in the way, and comes down beside what it cannot lie inside (a fork too,
    // and a stake, which is driven in beside what is solid, never into it).
    if (cmd.kind === "chase" || cmd.kind === "fork" || cmd.kind === "sanctuary" || cmd.kind === "jar") t = resolveSolid(state, t.x, t.z, c.radius);
    if (cmd.kind === "stake") t = resolveSolid(state, t.x, t.z, cmd.radius);
    // A flying one can hold a point over anything, but from inside a wall or a pillar it would see nothing: it
    // takes the nearest spot beside it.
    if (def.flying) {
      for (const o of state.obstacles) {
        const pen = obstaclePenetration(o, t.x, t.z, c.radius + SIGHT_PAD);
        if (pen) t = { x: t.x + pen.nx * pen.depth, z: t.z + pen.nz * pen.depth };
      }
    }
    c.mode = "go";
    c.modeTime = (Math.hypot(t.x - c.x, t.z - c.z) / def.commandSpeed) * GO_PATIENCE + 1;
  }
  c.tx = t.x;
  c.tz = t.z;
  ctx.events.push({ t: "companionCommand", unit: c.id, x: t.x, z: t.z });
}

/** How far a body of radius `r` can slide from `from` along (dx, dz), up to `max`, before it touches anything solid. */
function clearRun(state: MatchState, from: Vec2, dx: number, dz: number, max: number, r: number, skip: number): number {
  let d = 0;
  while (d < max) {
    const next = Math.min(max, d + SPLIT_STEP);
    if (contactAt(state, from.x + dx * next, from.z + dz * next, r, { skipUnitId: skip })) break;
    d = next;
  }
  return d;
}

/**
 * The `split` of a double just summoned: the owner and the double each step `distance` to either side of where the
 * owner stands, across its aim, in `time`; which side the owner takes is drawn by lot. The step is the shorter of the
 * two clear ones, so both end together, and both keep facing the aim.
 */
function splitRun(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, aim: Vec2, split: { distance: number; time: number }): void {
  const { state } = ctx;
  const ax = aim.x - owner.x;
  const az = aim.z - owner.z;
  const d = Math.hypot(ax, az);
  const fx = d > 0.05 ? ax / d : Math.sin(owner.face);
  const fz = d > 0.05 ? az / d : Math.cos(owner.face);
  // Across the aim, to her right or her left: nobody can tell from the step which one she is.
  const side = ctx.rng.next() < 0.5 ? 1 : -1;
  const nx = fz * side;
  const nz = -fx * side;
  const run = Math.min(clearRun(state, owner, nx, nz, split.distance, owner.radius, owner.id), clearRun(state, owner, -nx, -nz, split.distance, c.radius, owner.id));
  const speed = run / split.time;
  c.tx = owner.x - nx * run;
  c.tz = owner.z - nz * run;
  c.face = owner.face;
  // Both step the same way (straight, at the same pace): mode `split`, toward (tx, tz).
  c.rollX = -nx;
  c.rollZ = -nz;
  c.mode = "split";
  c.modeTime = split.time;
  // Her step is a slide, as long whether or not there is room for it: the immaterial frames are cut from it.
  owner.scurry = { slot: "companion", vx: nx * speed, vz: nz * speed, time: split.time, total: split.time, dropped: 0 };
  owner.mvx = owner.mvz = 0;
  ctx.events.push({ t: "companionCommand", unit: c.id, x: c.tx, z: c.tz });
}

/**
 * The owner knocks its companion on while it lies as cover (an ability with `companionPush`): it rolls again along
 * (nx, nz) for `distance` meters, as on its first roll (over enemies, off walls) but without curling up: the blow
 * that sent it was the warning. The cover time it had left keeps running, and it lies for what remains when the roll
 * ends. Returns whether it went.
 */
export function pushCompanion(ctx: Ctx, owner: ChampionUnit, nx: number, nz: number, distance: number): boolean {
  const c = companionOf(ctx.state, owner);
  if (!c || !liesAsCover(c) || c.forced || distance <= 0) return false;
  if (!rollSpec(companionDef(ctx.state, c))) return false;
  c.coverLeft = Math.max(0, c.modeTime);
  c.mode = "roll";
  c.modeTime = 0;
  c.rollX = nx;
  c.rollZ = nz;
  c.travel = distance;
  c.bounces = 0;
  c.rolledOver = [];
  c.chargeHold = null;
  c.face = Math.atan2(nx, nz);
  ctx.events.push({ t: "companionPush", unit: c.id, x: c.x, z: c.z, dx: nx, dz: nz });
  return true;
}

/**
 * The owner sends its companion off while it lies as cover with a roll (RollAbility.launchCompanion): it goes the
 * command's `launch` distance. Returns whether it went.
 */
export function launchCompanion(ctx: Ctx, owner: ChampionUnit, nx: number, nz: number): boolean {
  const c = companionOf(ctx.state, owner);
  const cmd = c ? companionDef(ctx.state, c).command : undefined;
  return cmd?.kind === "post" && !!cmd.launch && pushCompanion(ctx, owner, nx, nz, cmd.launch.distance);
}

/**
 * The owner kicks its mine on (RecoilAbility.kicksCompanion): from where it lies or runs, it flies its command's
 * `kick` distance along (nx, nz), armed, and goes off on the first enemy in its way. Returns whether it went.
 */
export function kickCompanion(ctx: Ctx, owner: ChampionUnit, nx: number, nz: number, how?: { distance: number; speed: number; wake: boolean }): boolean {
  const c = companionOf(ctx.state, owner);
  const cmd = c ? companionDef(ctx.state, c).command : undefined;
  if (!c || c.dead || c.forced || cmd?.kind !== "chase") return false;
  // The kick of a recoil is the command's own, and wakes it; a shot that knocks it on (`how`) does not.
  const kick = how ?? (cmd.kick ? { ...cmd.kick, wake: true } : undefined);
  if (!kick || (c.mode !== "arm" && c.mode !== "chase" && c.mode !== "kicked")) return false;
  if (c.mode === "arm") {
    // Kicked before it woke, it wakes in the air: the kick was the warning. Knocked on by a shot, it goes on
    // sleeping for the time it had left, wherever it comes to rest.
    c.armLeft = kick.wake ? 0 : c.modeTime;
    c.modeTime = cmd.fuse;
  } else if (kick.wake) c.armLeft = 0;
  c.mode = "kicked";
  c.target = -1;
  c.rollX = nx;
  c.rollZ = nz;
  c.travel = kick.distance;
  c.kickSpeed = kick.speed;
  c.face = Math.atan2(nx, nz);
  if (kick.wake) ctx.events.push({ t: "companionKick", unit: c.id, x: c.x, z: c.z, dx: nx, dz: nz });
  return true;
}

/**
 * Its owner's side breaks its companion standing as cover (a shot with `throughCompanion: spill`, a body slammed into
 * it): it leaves the field, without the penalty of a death, and spills the roll command's zone where it stood.
 * Returns whether it did.
 */
export function spillCompanion(ctx: Ctx, owner: ChampionUnit): boolean {
  const c = companionOf(ctx.state, owner);
  const cmd = c ? companionDef(ctx.state, c).command : undefined;
  // A jar breaks by its own rule: whoever is in it comes out (jar.ts).
  if (c && liesAsCover(c) && cmd?.kind === "jar") {
    breakJar(ctx, c, true);
    leave(ctx, c);
    return true;
  }
  if (!c || !liesAsCover(c) || cmd?.kind !== "roll" || !cmd.spill) return false;
  const command = getChampion(owner.champion).abilities.companion;
  spawnZone(ctx, owner.id, owner.team, c.x, c.z, cmd.spill, command?.id ?? c.def);
  ctx.events.push({ t: "companionSpill", unit: c.id, x: c.x, z: c.z });
  leave(ctx, c);
  return true;
}

/** The champion's doubles on the field that repeat its shots (the `double` command): not a still image. */
export const repeatersOf = (state: Ctx["state"], owner: ChampionUnit): CompanionUnit[] =>
  state.units.filter((u): u is CompanionUnit => u.kind === "companion" && u.owner === owner.id && !u.dead && u.echo > 0);

/** Of the champion's doubles that shoot, the one standing nearest `p`: the one it trades places with. */
export function nearestRepeater(state: Ctx["state"], owner: ChampionUnit, p: Vec2): CompanionUnit | undefined {
  let best: CompanionUnit | undefined;
  for (const c of repeatersOf(state, owner)) if (!best || Math.hypot(c.x - p.x, c.z - p.z) < Math.hypot(best.x - p.x, best.z - p.z)) best = c;
  return best;
}

/**
 * Stands one more double of the champion's at (x, z) for `time` seconds, turned as the champion is: a unit the
 * `double` command keeps ready (its `spares`). `echo`: the share of their damage it repeats the champion's shots for
 * (0: a still image). Returns it, or null when every unit is out already.
 */
export function placeDouble(ctx: Ctx, owner: ChampionUnit, x: number, z: number, time: number, echo: number): CompanionUnit | null {
  const cmd = getChampion(owner.champion).companion?.command;
  if (cmd?.kind !== "double" || time <= 0) return null;
  // The Double itself is the command's; the others stand in for the kit's other buttons.
  const c = ctx.state.units.find((u): u is CompanionUnit => u.kind === "companion" && u.owner === owner.id && u.dead && u.id !== owner.companion);
  if (!c) return null;
  resetCompanion(c, owner);
  c.x = c.tx = x;
  c.z = c.tz = z;
  c.mode = "double";
  c.modeTime = time;
  c.echo = echo;
  ctx.events.push({ t: "doublePlace", unit: c.id, x, z });
  return c;
}

/**
 * A double is popped (it was hit, or its champion's fake-out spent it): gone from the field at (x, z), which is where
 * it is seen to pop. Not a death: nothing is paid for it and it can be made again at once.
 */
export function popDouble(ctx: Ctx, c: CompanionUnit, by: number, x = c.x, z = c.z): void {
  c.dead = true;
  c.hp = 0;
  c.forced = null;
  c.target = -1;
  c.vx = c.vz = 0;
  c.echo = 0;
  clearStatuses(c);
  ctx.events.push({ t: "doublePop", unit: c.id, x, z, by });
}

/**
 * What a hunter's pounce lands: its onHit, with what its run-up adds (the `pounce` command's `runUp`), and without what
 * holds (a root, a stun, a fear) once it has pinned this command.
 */
function pounceOnHit(c: CompanionUnit, cmd: Extract<CompanionDef["command"], { kind: "pounce" }>): OnHit {
  const onHit = cmd.runUp ? { ...cmd.onHit, damage: Math.min(cmd.runUp.max, cmd.onHit.damage + cmd.runUp.perMeter * c.run) } : cmd.onHit;
  if (!c.pinned) return onHit;
  return { ...onHit, status: onHit.status?.filter((x) => x.id !== "root" && x.id !== "stun" && x.id !== "fear") };
}

/** The owner sets its mine off (a shot with `throughCompanion: detonate`): at once, awake or not. Returns whether it went. */
export function detonateCompanion(ctx: Ctx, owner: ChampionUnit): boolean {
  const c = companionOf(ctx.state, owner);
  const cmd = c ? companionDef(ctx.state, c).command : undefined;
  if (!c || c.dead || cmd?.kind !== "chase" || (c.mode !== "arm" && c.mode !== "chase" && c.mode !== "kicked")) return false;
  blast(ctx, c, cmd);
  return true;
}

/**
 * Its owner feeds its lantern (a shot with `throughCompanion: feed`, a channel that `feedsCompanion`): the light grows,
 * up to its most, and only non-projectile feeds restore lantern health. Returns whether there was a lantern to feed.
 */
export function feedCompanion(ctx: Ctx, owner: ChampionUnit, restoreHealth = true): boolean {
  const c = companionOf(ctx.state, owner);
  const cmd = c ? companionDef(ctx.state, c).command : undefined;
  if (!c || c.dead || cmd?.kind !== "lantern" || (c.mode !== "lantern" && c.mode !== "go")) return false;
  c.light = Math.min(cmd.light.max, c.light + cmd.feed.light);
  if (restoreHealth) heal(ctx, c, cmd.feed.heal, owner);
  ctx.events.push({ t: "companionFeed", unit: c.id, x: c.x, z: c.z, light: c.light });
  return true;
}

/**
 * Its owner blows its hanging lantern on (ConeAbility.blowsCompanion): it flies `distance` meters along (nx, nz),
 * stopping short of the arena wall, and hangs there for the time it had left. Returns whether it went.
 */
export function blowCompanion(ctx: Ctx, owner: ChampionUnit, nx: number, nz: number, distance: number): boolean {
  const c = companionOf(ctx.state, owner);
  if (!c || c.dead || c.mode !== "lantern" || distance <= 0) return false;
  let tx = c.tx + nx * distance;
  let tz = c.tz + nz * distance;
  // Twice: past a polygon's corner the first push-out lands on one side's line, the second clears the other.
  for (let i = 0; i < 2; i++) {
    const wall = wallPenetration(ctx.state, tx, tz, arena.wallMargin + LANTERN_WALL_PAD);
    if (!wall) break;
    tx += wall.nx * wall.depth;
    tz += wall.nz * wall.depth;
  }
  c.tx = tx;
  c.tz = tz;
  ctx.events.push({ t: "companionBlow", unit: c.id, x: c.x, z: c.z, dx: nx, dz: nz });
  return true;
}

/**
 * Whom a rider is sent to (the `ride` command): of the champions of its side on the field within `maxRange` of its
 * owner, the owner included, the one nearest the aim point.
 */
export function rideHost(state: MatchState, owner: ChampionUnit, aim: Vec2, maxRange: number): ChampionUnit {
  return allyNearCursor(state, owner, aim, maxRange);
}

/**
 * A rider settles on `host` for `time` seconds with `hp` health (summoned there if it was off the field: spat out of
 * its owner's mouth, or dropped from it). It is inside its host from now on (UnitBase.inside): what would hurt the
 * host hurts it (combat.ts hurt), and nothing targets it by itself.
 */
export function rideOn(ctx: Ctx, c: CompanionUnit, owner: ChampionUnit, host: ChampionUnit, time: number, hp: number): void {
  if (c.dead) resetCompanion(c, owner);
  c.hp = Math.min(c.maxHp, hp);
  c.mode = "ride";
  c.modeTime = time;
  c.inside = host.id;
  c.target = host.id;
  c.forced = null;
  c.x = c.tx = host.x;
  c.z = c.tz = host.z;
  c.vx = c.vz = 0;
  ctx.events.push({ t: "companionRide", unit: c.id, host: host.id, x: host.x, z: host.z });
}

/** The rider on this champion, if one rides it. */
export const riderOf = (state: MatchState, host: ChampionUnit): CompanionUnit | undefined =>
  state.units.find((u): u is CompanionUnit => u.kind === "companion" && !u.dead && u.mode === "ride" && u.inside === host.id);

/** One tick of a rider on its host: it goes where the host goes, until its time is up or the host is gone. */
function ride(ctx: Ctx, c: CompanionUnit): void {
  const host = c.inside >= 0 ? unitById(ctx.state, c.inside) : undefined;
  c.modeTime -= ctx.dt;
  if (!host || host.dead || c.modeTime <= 0) {
    // Its time up on a host still standing: a share of what is left of the bubble heals it (the ride command's leftoverHeal).
    const cmd = companionDef(ctx.state, c).command;
    if (host && !host.dead && c.modeTime <= 0 && cmd.kind === "ride" && cmd.leftoverHeal) heal(ctx, host, c.hp * cmd.leftoverHeal, unitById(ctx.state, c.owner) ?? null);
    return leave(ctx, c);
  }
  c.x = host.x;
  c.z = host.z;
  c.face = host.face;
}

/** The enemy champions standing inside a companion's circle (the `circle` command), drawn or still closing. */
function circled(ctx: Ctx, c: CompanionUnit, radius: number): ChampionUnit[] {
  return champions(ctx.state).filter((e) => e.team !== c.team && !e.dead && Math.hypot(e.x - c.tx, e.z - c.tz) < radius);
}

/**
 * Its owner's shot hits the companion that has drawn a circle (a shot with `throughCompanion: stamp`): the shot's
 * onHit lands on every enemy champion standing inside the circle, and on the orb. Returns whether there was a circle to stamp through.
 */
export function stampCompanion(ctx: Ctx, owner: ChampionUnit, onHit: OnHit, metric?: string | null, release?: number): boolean {
  const c = companionOf(ctx.state, owner);
  const cmd = c ? companionDef(ctx.state, c).command : undefined;
  if (!c || c.dead || c.mode !== "circle" || cmd?.kind !== "circle") return false;
  for (const e of circled(ctx, c, cmd.radius)) applyOnHit(ctx, e, onHit, owner, c.tx, c.tz, { metric: metric ?? undefined, release });
  // The orb lying inside is struck as an enemy would be.
  const orb = ctx.state.orb;
  if (orb.alive && Math.hypot(orb.x - c.tx, orb.z - c.tz) < cmd.radius) applyOnHit(ctx, "orb", onHit, owner, c.tx, c.tz);
  return true;
}

/**
 * One tick of a circle (the `circle` command): it closes, then stands. Once it has closed, the first enemy champion
 * to cross its line on the ground, either way, takes the command's onCross, and the circle breaks. In the air the
 * line is not touched: a leap counts as being where it comes down from the moment it leaves the ground, a flight
 * crosses nothing, and a blink goes from one side to the other without passing the line.
 */
function circle(ctx: Ctx, c: CompanionUnit, cmd: Extract<CompanionDef["command"], { kind: "circle" }>): void {
  c.modeTime -= ctx.dt;
  if (c.modeTime <= 0) return leave(ctx, c);
  const closed = c.modeTime <= cmd.duration;
  const inside: number[] = [];
  let crossed: ChampionUnit | undefined;
  for (const e of champions(ctx.state)) {
    if (e.team === c.team || e.dead) continue;
    const at = e.leap ? { x: e.leap.x1, z: e.leap.z1 } : e;
    const isIn = Math.hypot(at.x - c.tx, at.z - c.tz) < cmd.radius;
    if (isIn) inside.push(e.id);
    if (!closed || crossed || isIn === c.ringed.includes(e.id) || offGround(e) || isImmaterial(e)) continue;
    // A blink this tick took it from one side to the other without touching the line.
    if (ctx.events.some((ev) => ev.t === "blink" && ev.unit === e.id)) continue;
    crossed = e;
  }
  c.ringed = inside;
  if (!crossed || ctx.state.phase !== "fight") return;
  applyOnHit(ctx, crossed, cmd.onCross, c, c.tx, c.tz);
  ctx.events.push({ t: "circleBreak", unit: c.id, target: crossed.id, x: c.tx, z: c.tz, radius: cmd.radius });
  leave(ctx, c);
}

/** Where an effigy raised by `owner` now would stand (EffigyAbility): `distance` in front of it, toward `aim`, beside whatever solid stands there. */
export function effigySpot(state: MatchState, owner: ChampionUnit, a: Extract<Ability, { kind: "effigy" }>, aim: Vec2 = owner.aim): Vec2 {
  const dx = aim.x - owner.x;
  const dz = aim.z - owner.z;
  const d = Math.hypot(dx, dz);
  const nx = d > 0.05 ? dx / d : Math.sin(owner.face);
  const nz = d > 0.05 ? dz / d : Math.cos(owner.face);
  return resolveSolid(state, owner.x + nx * a.distance, owner.z + nz * a.distance, a.radius);
}

/**
 * The enemy champion an effigy raised at `at` takes (EffigyAbility.link): of those of the other side within `link`
 * meters of it that its side sees, the nearest. Null when nobody is in reach.
 */
export function effigyTakes(state: MatchState, team: 0 | 1, at: Vec2, link: number): ChampionUnit | null {
  let best: ChampionUnit | null = null;
  let bestD = Infinity;
  for (const c of champions(state)) {
    // (On the field: one held in a mouth is seen through its holder, and stands where the holder does.)
    if (c.team === team || !onField(c)) continue;
    const d = Math.hypot(c.x - at.x, c.z - at.z);
    if (d > link || d >= bestD || !visibleTo(state, team, c)) continue;
    bestD = d;
    best = c;
  }
  return best;
}

/**
 * An effigy rises (EffigyAbility): its owner's effigy unit comes onto the field `distance` meters in front of the
 * owner, toward its aim, standing for whoever it takes there: solid like a companion lying as cover, with the
 * ability's health, for its duration, and holding its victim. One that already stands is replaced.
 */
export function raiseEffigy(ctx: Ctx, owner: ChampionUnit, a: Extract<Ability, { kind: "effigy" }>): void {
  const { state } = ctx;
  const e = effigyOf(state, owner);
  if (!e) return;
  const p = effigySpot(state, owner, a);
  const victim = effigyTakes(state, owner.team, p, a.link);
  if (!victim) return;
  endEffigy(ctx, e, "end");
  resetCompanion(e, owner, true);
  const face = Math.atan2(victim.x - p.x, victim.z - p.z);
  Object.assign(e, { x: p.x, z: p.z, tx: p.x, tz: p.z, hp: a.hp, maxHp: a.hp, radius: a.radius, dead: false, mode: "cover", modeTime: a.duration, target: victim.id, face } satisfies Partial<CompanionUnit>);
  ctx.events.push({ t: "effigy", unit: e.id, victim: e.target, x: e.x, z: e.z, phase: "rise" });
  holdVictim(ctx, e, a, owner, victim);
}

/** An effigy's hold on its victim (EffigyAbility.holds): on for as long as it stands, and back on when something took it off. */
function holdVictim(ctx: Ctx, e: CompanionUnit, a: Extract<Ability, { kind: "effigy" }>, owner: ChampionUnit, victim: ChampionUnit): void {
  for (const id of a.holds) {
    if ((statusOf(victim, id)?.time ?? 0) < e.modeTime - EFFIGY_HOLD_SLACK) applyStatus(ctx, victim, { id, duration: e.modeTime }, { source: owner });
  }
}

/**
 * One tick of an effigy: it stands until its time is up or its victim dies, and holds the victim meanwhile. A victim
 * found on the ground outside its link has left: it takes `onLeave`, and the effigy is gone. (One in the air is asked
 * where it lands, one inside another unit where it is let out.)
 */
function effigy(ctx: Ctx, e: CompanionUnit, a: Extract<Ability, { kind: "effigy" }>, owner: ChampionUnit): void {
  e.vx = e.vz = 0;
  e.forced = null;
  e.modeTime -= ctx.dt;
  const victim = championById(ctx.state, e.target);
  if (e.modeTime <= 0 || !victim || victim.dead) return endEffigy(ctx, e, "end");
  if (onField(victim) && !isImmaterial(victim) && Math.hypot(victim.x - e.x, victim.z - e.z) > a.link) {
    endEffigy(ctx, e, "snap");
    // (A blow that is not an attack: no stance answers it.)
    applyOnHit(ctx, victim, a.onLeave, owner, e.x, e.z, { dot: true, blow: true, metric: a.id });
    return;
  }
  holdVictim(ctx, e, a, owner, victim);
}

/** A lantern's light falls on its side: allied champions within its reach are healed at its strength for a moment. */
function shine(ctx: Ctx, c: CompanionUnit, cmd: Extract<CompanionDef["command"], { kind: "lantern" }>, owner: ChampionUnit): void {
  for (const u of ctx.state.units) {
    if (u.kind !== "champion" || u.team !== c.team || !onField(u)) continue;
    if (Math.hypot(u.x - c.x, u.z - c.z) >= cmd.radius + u.radius * rules.areaBodyFactor) continue;
    applyStatus(ctx, u, { id: "regen", amount: c.light, duration: cmd.linger }, { source: owner });
  }
}

/** A fork's hum falls on its side: allied champions within its reach (its owner too) get what its aura carries, for a moment. */
function hum(ctx: Ctx, c: CompanionUnit, aura: { radius: number; status: readonly StatusSpec[] }, owner: ChampionUnit): void {
  for (const u of ctx.state.units) {
    if (u.kind !== "champion" || u.team !== c.team || !onField(u)) continue;
    if (Math.hypot(u.x - c.x, u.z - c.z) >= aura.radius + u.radius * rules.areaBodyFactor) continue;
    for (const spec of aura.status) applyStatus(ctx, u, spec, { source: owner });
  }
}

/**
 * Its owner's shot rings its standing fork (a shot with `throughCompanion: ring`): a pulse around it hits everyone of
 * the other team within its reach, thrown away from the fork, at most once per the pulse's cooldown. Returns whether
 * it rang.
 */
export function ringCompanion(ctx: Ctx, owner: ChampionUnit): boolean {
  const c = companionOf(ctx.state, owner);
  const cmd = c ? companionDef(ctx.state, c).command : undefined;
  if (!c || c.dead || cmd?.kind !== "fork" || c.mode !== "stand" || c.ringLock > 0) return false;
  const { radius, onHit, cooldown, cratePush } = cmd.pulse;
  c.ringLock = cooldown;
  ctx.events.push({ t: "companionPulse", unit: c.id, x: c.x, z: c.z, radius });
  if (ctx.state.phase !== "fight") return true;
  for (const t of hittables(ctx, c.team)) {
    const pos = targetPos(ctx, t);
    // A pulse through the floor it stands on, like a mine's blast: no stance turns it.
    if (Math.hypot(pos.x - c.x, pos.z - c.z) < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, onHit, c, c.x, c.z, { ground: true });
  }
  damageStructuresInArea(ctx, c.x, c.z, radius, onHit.damage, c);
  if (cratePush) pushCrates(ctx, c.x, c.z, radius, cratePush, c);
  return true;
}

/** The enemy a mine has run into, if any: whoever is on the ground within its touch. */
function touched(c: CompanionUnit, enemies: Unit[]): Unit | undefined {
  return enemies.find((e) => !isImmaterial(e) && Math.hypot(e.x - c.x, e.z - c.z) < c.radius + e.radius + MINE_PAD);
}

/**
 * A mine goes off: everyone of the other team around it is hit and thrown away from it, and it is gone from the field
 * (not killed: it can be thrown again as soon as its command is ready).
 */
function blast(ctx: Ctx, c: CompanionUnit, cmd: Extract<CompanionDef["command"], { kind: "chase" }>): void {
  // Gone before the blow lands: a counter that answers it finds nothing to punish.
  c.dead = true;
  c.forced = null;
  c.target = -1;
  c.vx = c.vz = 0;
  clearStatuses(c);
  ctx.events.push({ t: "companionBlast", unit: c.id, x: c.x, z: c.z, radius: cmd.radius });
  if (ctx.state.phase !== "fight") return;
  for (const t of hittables(ctx, c.team)) {
    const pos = targetPos(ctx, t);
    // A blast comes from below, like any ground strike: no stance turns it.
    if (Math.hypot(pos.x - c.x, pos.z - c.z) < cmd.radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, cmd.onHit, c, c.x, c.z, { ground: true });
  }
  damageStructuresInArea(ctx, c.x, c.z, cmd.radius, cmd.structureDamage, c);
  if (cmd.cratePush) pushCrates(ctx, c.x, c.z, cmd.radius, cmd.cratePush, c);
}

/** One tick of a mine that was kicked on: straight ahead until it has gone its distance, hits something solid, or touches an enemy. */
function kicked(ctx: Ctx, c: CompanionUnit, def: CompanionDef, enemies: Unit[]): void {
  const cmd = def.command;
  if (cmd.kind !== "chase") return leave(ctx, c);
  // Still asleep (knocked on by a shot before it woke): its time to lie runs on in the air, and it harms nobody yet.
  const asleep = c.armLeft > 0;
  if (asleep) {
    c.armLeft = Math.max(0, c.armLeft - ctx.dt);
    if (c.armLeft <= 0) ctx.events.push({ t: "companionArmed", unit: c.id, x: c.x, z: c.z, acquireRadius: cmd.acquireRadius, fuse: cmd.fuse });
  } else c.modeTime -= ctx.dt;
  const step = Math.min(c.travel, c.kickSpeed * ctx.state.tuning.moveSpeed * ctx.dt);
  c.x += c.rollX * step;
  c.z += c.rollZ * step;
  c.travel -= step;
  const n = pushOut(ctx, c, false);
  if (!asleep && (touched(c, enemies) || c.modeTime <= 0)) return blast(ctx, c, cmd);
  if (c.travel > 0 && n.x * c.rollX + n.z * c.rollZ >= 0) return;
  // Where it comes to rest it is awake, with what is left of its fuse; or lies on for what it had left to sleep.
  if (c.armLeft > 0) {
    c.mode = "arm";
    c.modeTime = c.armLeft;
    c.armLeft = 0;
  } else c.mode = "chase";
}

/** How a companion rolls, when it does: on its own roll command, or sent off from its post (CompanionCommand `launch`). */
function rollSpec(def: CompanionDef): { onHit: OnHit; bounces: number; bounceExtra: number; coverTime: number; speed: number; cratePush: number; stopsOnHit?: boolean; cratesAside?: boolean; settle?: { distance: number; minShare: number } } | null {
  const cmd = def.command;
  if (cmd.kind === "roll") return { onHit: cmd.onHit, bounces: cmd.bounces, bounceExtra: cmd.bounceExtra, coverTime: cmd.coverTime, speed: def.commandSpeed, cratePush: cmd.cratePush ?? 0, stopsOnHit: cmd.stopsOnHit, cratesAside: cmd.cratesAside, settle: cmd.settle };
  if (cmd.kind === "post" && cmd.launch) return { onHit: cmd.launch.onHit, bounces: 0, bounceExtra: 0, coverTime: cmd.coverTime, speed: cmd.launch.speed, cratePush: cmd.launch.cratePush ?? 0 };
  return null;
}

/** A roll is over: the companion lies as cover, for the full time or for what a roll it was knocked into left of it. */
function rest(ctx: Ctx, c: CompanionUnit, coverTime: number): void {
  const time = c.coverLeft < 0 ? coverTime : c.coverLeft;
  c.coverLeft = -1;
  if (time <= 0) return leave(ctx, c);
  c.mode = "cover";
  c.modeTime = time;
}

function nearestEnemy(ctx: Ctx, c: CompanionUnit, list: Unit[], range: number, needSight: boolean): Unit | null {
  let best: Unit | null = null;
  let bestScore = Infinity;
  for (const e of list) {
    const d = Math.hypot(e.x - c.x, e.z - c.z);
    if (d > range + e.radius) continue;
    if (needSight && (!clearLine(ctx.state, c, e) || !visibleTo(ctx.state, c.team, e))) continue;
    const score = d - (seemsChampion(ctx.state, e) ? rules.companion.championPriority : 0);
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

function shoot(ctx: Ctx, c: CompanionUnit, def: CompanionDef, t: Unit): void {
  if (def.attack.kind !== "ranged") return;
  c.face = Math.atan2(t.x - c.x, t.z - c.z);
  // Charged by its owner's firewall, it shoots the charged shot.
  const projectile = c.charged && def.charged ? def.charged.projectile : def.attack.projectile;
  spawnProjectile(ctx, c, projectile, t.x - c.x, t.z - c.z, { offset: rules.projectile.companionMuzzleOffset });
  ctx.events.push({ t: "companionAttack", unit: c.id, target: t.id, heavy: false, x: c.x, z: c.z });
}

/** Pushes the companion out of obstacles and the arena wall; returns the summed push normal. */
function pushOut(ctx: Ctx, c: CompanionUnit, flying: boolean, skipMovable = false): Vec2 {
  let nx = 0;
  let nz = 0;
  if (!flying) {
    for (const o of ctx.state.obstacles) {
      if (skipMovable && OBSTACLES[o.kind].movable) continue;
      const pen = obstaclePenetration(o, c.x, c.z, c.radius);
      if (!pen) continue;
      c.x += pen.nx * pen.depth;
      c.z += pen.nz * pen.depth;
      nx += pen.nx;
      nz += pen.nz;
    }
  }
  const wall = wallPenetration(ctx.state, c.x, c.z, arena.wallMargin);
  if (wall) {
    c.x += wall.nx * wall.depth;
    c.z += wall.nz * wall.depth;
    nx += wall.nx;
    nz += wall.nz;
  }
  return { x: nx, z: nz };
}

/** One tick of rolling: straight on, over whoever is in the way, bouncing off anything solid. */
function roll(ctx: Ctx, c: CompanionUnit, def: CompanionDef, enemies: Unit[]): void {
  const cmd = rollSpec(def);
  if (!cmd) return;
  // Curling up. Charged by its owner holding the command key, it curls on while the key is held (to the full charge),
  // turned to the cursor, its roll growing from the shortest to the longest.
  const hold = c.chargeHold;
  if (hold && def.command.kind === "roll" && def.command.charge) {
    const spec = def.command;
    const owner = championById(ctx.state, c.owner);
    const time = spec.charge!.time;
    const charging = holdCharge(hold, !!owner?.held.includes("companion"), time, ctx.dt);
    if (owner) {
      const dx = owner.aim.x - c.x;
      const dz = owner.aim.z - c.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        c.rollX = dx / d;
        c.rollZ = dz / d;
        c.face = Math.atan2(c.rollX, c.rollZ);
      }
    }
    c.travel = spec.minRange + (spec.maxRange - spec.minRange) * chargeShareOf(hold, time);
    c.modeTime -= ctx.dt;
    if (c.modeTime > 0 || charging) return;
    c.chargeHold = null;
    c.modeTime = 0;
  } else if (c.modeTime > 0) {
    c.modeTime -= ctx.dt;
    return;
  }
  // Knocked on by its owner: the cover time it had left runs on while it rolls.
  if (c.coverLeft > 0) c.coverLeft = Math.max(0, c.coverLeft - ctx.dt);
  // Over its last meters it slows with what is left to go (`settle`), and comes to rest rather than stopping dead.
  const settle = cmd.settle ? Math.max(cmd.settle.minShare, Math.min(1, c.travel / cmd.settle.distance)) : 1;
  const step = Math.min(c.travel, cmd.speed * settle * ctx.state.tuning.moveSpeed * statusSpeedFactor(c) * ctx.dt);
  c.x += c.rollX * step;
  c.z += c.rollZ * step;
  c.travel -= step;
  if (ctx.state.phase === "fight") {
    for (const e of enemies) {
      // (Nor one in its immaterial frames, ADR 0047: it rolls through, and meets it again if it is still there after.)
      if (c.rolledOver.includes(e.id) || isImmaterial(e)) continue;
      if (Math.hypot(e.x - c.x, e.z - c.z) >= c.radius + e.radius + ROLL_PAD) continue;
      c.rolledOver.push(e.id);
      // Thrown the way the boulder rolls.
      applyOnHit(ctx, e, cmd.onHit, c, e.x - c.rollX, e.z - c.rollZ, { directed: true });
      ctx.events.push({ t: "companionAttack", unit: c.id, target: e.id, heavy: true, x: e.x, z: e.z });
      // A thrown anchor ends in whoever it hits first, and lies there.
      if (cmd.stopsOnHit) {
        c.travel = 0;
        break;
      }
    }
    // What it throws, it throws the orb and the crates too (the shove rule): the orb once a roll, sent the way it rolls.
    const orb = ctx.state.orb;
    if (orb.alive && !c.rolledOver.includes(ORB_MARK) && Math.hypot(orb.x - c.x, orb.z - c.z) < c.radius + orb.radius + ROLL_PAD) {
      c.rolledOver.push(ORB_MARK);
      applyOnHit(ctx, "orb", cmd.onHit, c, orb.x - c.rollX, orb.z - c.rollZ);
    }
    if (cmd.cratePush > 0) {
      for (const o of ctx.state.obstacles) {
        if (o.kind !== "crate" || !o.alive || !obstaclePenetration(o, c.x, c.z, c.radius + ROLL_PAD)) continue;
        if (cmd.cratesAside) {
          // Off its line, to the side the crate already lies on (its left when dead ahead): out of its way.
          const side = (o.x - c.x) * -c.rollZ + (o.z - c.z) * c.rollX >= 0 ? 1 : -1;
          sendCrate(ctx, o, -c.rollZ * side, c.rollX * side, cmd.cratePush, c);
          continue;
        }
        o.vx = c.rollX * cmd.cratePush;
        o.vz = c.rollZ * cmd.cratePush;
        o.pusher = c.owner;
        o.pusherTeam = c.team;
      }
    }
  }
  // What it throws aside does not stop it.
  const n = pushOut(ctx, c, false, !!cmd.cratesAside);
  const nl = Math.hypot(n.x, n.z);
  let stop = c.travel <= 0;
  if (nl > 0) {
    const ux = n.x / nl;
    const uz = n.z / nl;
    const into = c.rollX * ux + c.rollZ * uz;
    if (into < 0) {
      if (c.bounces >= cmd.bounces) stop = true;
      else {
        c.rollX -= 2 * into * ux;
        c.rollZ -= 2 * into * uz;
        c.bounces++;
        c.travel += cmd.bounceExtra;
        stop = false;
        ctx.events.push({ t: "companionBounce", unit: c.id, x: c.x, z: c.z });
      }
    }
  }
  c.face = Math.atan2(c.rollX, c.rollZ);
  if (stop) rest(ctx, c, cmd.coverTime);
}

/**
 * Its owner throws its jar over himself while it stands as cover (ConeAbility.tossesCompanion): it flies its command's
 * `toss` along (nx, nz), its cover time running on. Returns whether it went.
 */
export function tossCompanion(ctx: Ctx, owner: ChampionUnit, nx: number, nz: number): boolean {
  const c = companionOf(ctx.state, owner);
  const cmd = c ? companionDef(ctx.state, c).command : undefined;
  if (!c || !liesAsCover(c) || c.forced || cmd?.kind !== "jar" || inJar(ctx.state, c)) return false;
  c.coverLeft = Math.max(0, c.modeTime);
  c.mode = "toss";
  c.modeTime = 0;
  c.rollX = nx;
  c.rollZ = nz;
  c.travel = cmd.toss.distance;
  c.bounces = 0;
  c.rolledOver = [];
  c.face = Math.atan2(nx, nz);
  ctx.events.push({ t: "companionToss", unit: c.id, x: c.x, z: c.z, dx: nx, dz: nz });
  return true;
}

/** The ability its owner throws a jar with (ConeAbility.tossesCompanion): what its trail is credited to. */
function tosserOf(owner: ChampionUnit): string | undefined {
  for (const a of Object.values(getChampion(owner.champion).abilities)) if (a?.kind === "cone" && a.tossesCompanion) return a.id;
  return undefined;
}

/**
 * One tick of a jar thrown over its owner: straight on, low over the floor, laying its trail. The first enemy it meets
 * takes the toss's onHit and the jar breaks on them; so it does on anything solid (a crate it meets is sent on). Flown
 * its whole way, it stands where it came down for the cover time it had left.
 */
function toss(ctx: Ctx, c: CompanionUnit, def: CompanionDef, enemies: Unit[]): void {
  const { state } = ctx;
  const cmd = def.command;
  const owner = championById(state, c.owner);
  if (cmd.kind !== "jar" || !owner) return leave(ctx, c);
  const spec = cmd.toss;
  if (c.coverLeft > 0) c.coverLeft = Math.max(0, c.coverLeft - ctx.dt);
  const step = Math.min(c.travel, spec.speed * ctx.dt);
  c.x += c.rollX * step;
  c.z += c.rollZ * step;
  c.travel -= step;
  // Its trail: one zone where it left, then one every `every` meters of its flight.
  const flown = spec.distance - c.travel;
  const laid = 1 + Math.floor(flown / spec.trail.every + 1e-6);
  while (c.bounces < laid) {
    spawnZone(ctx, owner.id, owner.team, c.x, c.z, spec.trail.zone, tosserOf(owner) ?? c.def);
    c.bounces++;
  }
  const smash = (): void => {
    breakJar(ctx, c, true);
    leave(ctx, c);
  };
  if (state.phase === "fight") {
    for (const e of enemies) {
      // (Over one in its immaterial frames, ADR 0047, or in the air.)
      if (isImmaterial(e)) continue;
      if (Math.hypot(e.x - c.x, e.z - c.z) >= c.radius + e.radius + ROLL_PAD) continue;
      applyOnHit(ctx, e, spec.onHit, c, c.x - c.rollX, c.z - c.rollZ, { directed: true });
      ctx.events.push({ t: "companionAttack", unit: c.id, target: e.id, heavy: true, x: e.x, z: e.z });
      return smash();
    }
    const orb = state.orb;
    if (orb.alive && Math.hypot(orb.x - c.x, orb.z - c.z) < c.radius + orb.radius + ROLL_PAD) {
      applyOnHit(ctx, "orb", spec.onHit, c, c.x - c.rollX, c.z - c.rollZ);
      return smash();
    }
    for (const o of state.obstacles) {
      if (o.kind !== "crate" || !o.alive || !obstaclePenetration(o, c.x, c.z, c.radius + ROLL_PAD)) continue;
      if (spec.cratePush) sendCrate(ctx, o, c.rollX, c.rollZ, spec.cratePush, owner);
      return smash();
    }
  }
  // Anything else solid (a wall, a pillar, the arena's edge, a unit lying as cover) breaks it.
  if (contactAt(state, c.x, c.z, c.radius, { skipUnitId: c.id })) {
    const p = resolveSolid(state, c.x, c.z, c.radius, { skipUnitId: c.id });
    c.x = p.x;
    c.z = p.z;
    return smash();
  }
  if (c.travel <= 0) rest(ctx, c, cmd.coverTime);
}

/**
 * Its owner swings it round himself on his line (CompanionInteraction `fling`, fling.ts): it leaves its cover for the
 * swing laid out toward his cursor as it is now. Its cover time runs on through the swing (`modeTime`, never below 0).
 */
export function ripCompanion(ctx: Ctx, owner: ChampionUnit, c: CompanionUnit, spec: FlingSpec, slot: AbilitySlot, ex: boolean): void {
  c.mode = "fling";
  c.modeTime = Math.max(0, c.modeTime);
  c.flight = planFlight(owner, c, spec, slot, ex, owner.aim);
  const p = flightPoint(c.flight, 0);
  c.face = Math.atan2(p.dx, p.dz);
  ctx.events.push({ t: "companionFling", unit: c.id, owner: owner.id, full: Math.abs(c.flight.a1 - c.flight.a0) > Math.PI + 1e-6, x: c.x, z: c.z });
}

/**
 * The swing is over (its end, something solid, its owner letting go): it lies where it stopped as cover for the time it has left, or is
 * gone if that ran out on the line. Its owner gone mid-swing, it is gone.
 */
function endSwing(ctx: Ctx, c: CompanionUnit, ownerGone = false): void {
  c.flight = null;
  // Nothing could take hold of it on the line: a shove set on it meanwhile is not played out after.
  c.forced = null;
  if (ownerGone || c.modeTime <= 0) return leave(ctx, c);
  c.mode = "cover";
  c.vx = c.vz = 0;
}

/** What a swung companion does to something it meets: the fling's onHit, the shove along (dx, dz) from (ox, oz). */
function flingHit(ctx: Ctx, c: CompanionUnit, spec: FlingSpec, t: Unit | "orb", ox: number, oz: number): void {
  applyOnHit(ctx, t, spec.onHit, c, ox, oz, { directed: true });
  if (t !== "orb") ctx.events.push({ t: "companionAttack", unit: c.id, target: t.id, heavy: true, x: t.x, z: t.z });
}

/** A crate it meets: sent on along (dx, dz) and struck for the fling's damage, once a swing. */
function flingCrate(ctx: Ctx, c: CompanionUnit, f: Flight, spec: FlingSpec, o: Obstacle, dx: number, dz: number): void {
  if (f.hit.includes(o.id)) return;
  f.hit.push(o.id);
  sendCrate(ctx, o, dx, dz, spec.cratePush, c);
  damageObstacle(ctx, o, spec.onHit.damage, { by: c });
}

/**
 * One tick of a swing (fling.ts): round its owner as he stands now while he swings it; broken off where it is once he
 * lets go of it. Every enemy on its way takes the blow once and does not stop it, nor do the orb and a crate; anything else
 * solid it runs into ends it there. Its cover time runs on meanwhile but cannot end it before the swing does.
 */
function fly(ctx: Ctx, c: CompanionUnit, enemies: Unit[]): void {
  const f = c.flight;
  const owner = championById(ctx.state, c.owner);
  const spec = owner ? flingOf(owner, f?.slot ?? "secondary", f?.ex) : undefined;
  if (!f || !spec) return endSwing(ctx, c, true);
  // Swung round him as he stands now; let go of (control on him: a stun, a silence, a shove; a portal), the swing is
  // broken off where it is, and it lies there.
  if (!owner || owner.yank?.pet !== c.id || !owner.yank.spin || !onField(owner)) return endSwing(ctx, c);
  f.px = owner.x;
  f.pz = owner.z;
  c.modeTime = Math.max(0, c.modeTime - ctx.dt);
  f.t = Math.min(1, f.t + ctx.dt / f.duration);
  const p = flightPoint(f, f.t);
  c.x = p.x;
  c.z = p.z;
  c.face = Math.atan2(p.dx, p.dz);
  if (ctx.state.phase === "fight") {
    for (const e of enemies) {
      if (f.hit.includes(e.id) || isImmaterial(e)) continue;
      if (Math.hypot(e.x - c.x, e.z - c.z) >= c.radius + e.radius + ROLL_PAD) continue;
      f.hit.push(e.id);
      flingHit(ctx, c, spec, e, e.x - p.dx, e.z - p.dz);
    }
    const orb = ctx.state.orb;
    if (orb.alive && !f.hit.includes(ORB_MARK) && Math.hypot(orb.x - c.x, orb.z - c.z) < c.radius + orb.radius + ROLL_PAD) {
      f.hit.push(ORB_MARK);
      flingHit(ctx, c, spec, "orb", orb.x - p.dx, orb.z - p.dz);
    }
    for (const o of ctx.state.obstacles) {
      if (o.kind === "crate" && o.alive && obstaclePenetration(o, c.x, c.z, c.radius + ROLL_PAD)) flingCrate(ctx, c, f, spec, o, p.dx, p.dz);
    }
  }
  // Anything else solid it runs into (not what it is leaving behind it) ends it against it.
  const hard = contactAt(ctx.state, c.x, c.z, c.radius, { skipUnitId: c.id, skipMovable: true });
  if (hard && hard.nx * p.dx + hard.nz * p.dz < 0) {
    c.x += hard.nx * hard.depth;
    c.z += hard.nz * hard.depth;
    return endSwing(ctx, c);
  }
  if (f.t >= 1) endSwing(ctx, c);
}

/** One tick of a gravity well: enemies and the orb drift toward it, crates are flung at it. */
function well(ctx: Ctx, c: CompanionUnit, def: CompanionDef, owner: ChampionUnit, enemies: Unit[]): void {
  const cmd = def.command;
  if (cmd.kind !== "well" || ctx.state.phase !== "fight") return;
  for (const e of enemies) {
    if (!movable(e) || offGround(e)) continue;
    const dx = c.x - e.x;
    const dz = c.z - e.z;
    const d = Math.hypot(dx, dz);
    if (d >= cmd.radius || d <= WELL_STOP) continue;
    // A light or adrift body drifts in faster (rules.displacement).
    const move = Math.min(d - WELL_STOP, cmd.unitPull * dragFactor(e) * ctx.dt);
    e.x += (dx / d) * move;
    e.z += (dz / d) * move;
  }
  const orb = ctx.state.orb;
  for (const o of ctx.state.obstacles) {
    if (o.kind !== "crate" || !o.alive || c.letGo.includes(o.id)) continue;
    const dx = c.x - o.x;
    const dz = c.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d >= cmd.radius || d <= WELL_STOP) continue;
    // A crate that has reached a body is let go for the rest of this well: drawn in again every tick, it would strike
    // whoever stands at the middle tick after tick.
    const touching =
      enemies.some((e) => !offGround(e) && Math.hypot(e.x - o.x, e.z - o.z) < o.radius + e.radius) ||
      (orb.alive && Math.hypot(orb.x - o.x, orb.z - o.z) < o.radius + orb.radius);
    if (touching) {
      c.letGo.push(o.id);
      continue;
    }
    o.vx = (dx / d) * cmd.cratePull;
    o.vz = (dz / d) * cmd.cratePull;
    o.pusher = owner.id;
    o.pusherTeam = owner.team;
  }
  dragOrb(ctx, c.x, c.z, cmd.radius, cmd.unitPull, WELL_STOP, owner);
}

export function updateCompanion(ctx: Ctx, c: CompanionUnit): void {
  const { state, dt } = ctx;
  const owner = championById(state, c.owner);
  if (!owner) return;
  const def = getChampion(owner.champion).companion!;
  const fight = state.phase === "fight";

  if (c.dead) {
    c.vx = c.vz = 0;
    if (fight && c.respawn > 0) c.respawn = Math.max(0, c.respawn - dt);
    return;
  }
  if (isEffigy(c)) {
    // Not a companion in anything but its kind: it stands, and ends with its owner (ADR 0033).
    const a = effigyAbilityOf(owner.champion);
    if (owner.dead || !a) endEffigy(ctx, c, "end");
    else effigy(ctx, c, a, owner);
    return;
  }
  if (owner.dead) return leave(ctx, c);
  runDownStatuses(ctx, c);
  tickPeriodicStatuses(ctx, c);
  if (c.dead || c.padFlight) return;
  c.attackTimer -= dt;
  c.ringLock = Math.max(0, c.ringLock - dt);
  const ox = c.x;
  const oz = c.z;
  const finish = () => {
    c.vx = (c.x - ox) / dt;
    c.vz = (c.z - oz) / dt;
  };
  // A circle stands on the floor where it was drawn, whatever happens to the companion over it meanwhile (a shove, a stun).
  if (c.mode === "circle") {
    const cmd = def.command;
    if (cmd.kind !== "circle") return leave(ctx, c);
    circle(ctx, c, cmd);
    if (c.dead) return;
  }

  if (c.mode === "ride") {
    ride(ctx, c);
    finish();
    return;
  }
  // A spirit that hangs, sits, flies for its owner's shot or winds up a yank (spirit.ts): nothing moves or holds it meanwhile.
  if (c.mode === "hang" || c.mode === "sit" || c.mode === "rush" || c.mode === "yank") {
    const cmd = def.command;
    if (cmd.kind !== "spirit") return leave(ctx, c);
    updateSpirit(ctx, c, owner, cmd);
    finish();
    return;
  }
  // A bat at its prey or on its way home (bat.ts): nothing moves or holds it either.
  if (c.mode === "hunt" || c.mode === "carry") {
    const cmd = def.command;
    if (cmd.kind !== "bat") return leave(ctx, c);
    updateBat(ctx, c, owner, cmd);
    finish();
    return;
  }
  // Its owner inside it, playing it (PossessAbility.intoCompanion).
  if (c.mode === "ridden") {
    const a = getChampion(owner.champion).abilities.mobility;
    if (a?.kind !== "possess" || !a.intoCompanion || owner.inside !== c.id) return leave(ctx, c);
    flyRidden(ctx, c, owner, a.intoCompanion);
    finish();
    return;
  }
  // Swung round its owner on his line: nothing that takes hold of a unit takes hold of it until the swing ends.
  if (c.mode === "fling") {
    fly(ctx, c, enemiesOf(state, c.team));
    finish();
    return;
  }
  if (c.forced) {
    moveForced(ctx, c);
    pushOut(ctx, c, def.flying);
    finish();
    return;
  }
  // (A split's slide goes on as its owner's does: started, neither stops for a status.)
  if (blocked(c, "move") && blocked(c, "basic") && c.mode !== "split") {
    // Can neither move nor attack (a stun): it does nothing at all. Rooted, it still bites what is in reach (below).
    // A command that holds a point for a time (a sentry, a lantern, a fork) loses that time all the same.
    if (c.mode === "sentry" || c.mode === "lantern" || c.mode === "stand" || c.mode === "gate") {
      c.modeTime -= dt;
      if (c.modeTime <= 0) return leave(ctx, c);
    }
    finish();
    return;
  }

  const enemies = enemiesOf(state, c.team);
  let gx = c.x;
  let gz = c.z;
  let speed = def.moveSpeed;
  let target: Unit | undefined;
  // A mine on its way to the point was thrown: it passes over what a walker goes round. So was a fork, and a stake.
  const thrown = def.command.kind === "chase" || def.command.kind === "fork" || def.command.kind === "sanctuary" || def.command.kind === "stake" || def.command.kind === "jar" || (def.command.kind === "post" && !!def.command.thrown);
  const aloft = def.flying || (thrown && c.mode === "go");

  switch (c.mode) {
    case "go": {
      gx = c.tx;
      gz = c.tz;
      speed = def.commandSpeed;
      const cmd = def.command;
      c.modeTime -= dt;
      if (c.modeTime <= 0) return leave(ctx, c);
      if (cmd.kind === "pounce" && fight) {
        // (What passes for a champion, a double, is pounced on as one.)
        const t = enemies.find((e) => seemsChampion(state, e) && !isImmaterial(e) && Math.hypot(e.x - c.x, e.z - c.z) < c.radius + e.radius + rules.companion.pounceTouchPad);
        if (t) {
          applyOnHit(ctx, t, pounceOnHit(c, cmd), c, c.x, c.z, { directed: true });
          c.pinned = true;
          c.face = Math.atan2(t.x - c.x, t.z - c.z);
          ctx.events.push({ t: "companionAttack", unit: c.id, target: t.id, heavy: true, x: t.x, z: t.z });
          c.mode = "engage";
          c.modeTime = cmd.engageTime;
          c.target = t.id;
          c.attackTimer = def.attack.kind === "melee" ? def.attack.interval : 0;
          break;
        }
      }
      if (cmd.kind === "ride") {
        // It follows its host as the host moves (its owner, if the host is gone), and settles on it at a touch.
        const sent = c.target >= 0 ? unitById(state, c.target) : undefined;
        const host = sent?.kind === "champion" && onField(sent) ? sent : owner;
        gx = c.tx = host.x;
        gz = c.tz = host.z;
        if (Math.hypot(c.x - host.x, c.z - host.z) < c.radius + host.radius) {
          rideOn(ctx, c, owner, host, cmd.duration, c.hp);
          finish();
          return;
        }
        break;
      }
      // A double runs all the way, as its owner would (a split's two runs end together): it is there when it is there.
      const arrive = cmd.kind === "double" ? DOUBLE_ARRIVE : rules.companion.arriveDistance;
      if (Math.hypot(c.x - c.tx, c.z - c.tz) < arrive) {
        if (cmd.kind === "sentry") {
          c.mode = "sentry";
          c.modeTime = cmd.duration;
        } else if (cmd.kind === "post" || cmd.kind === "jar") {
          // Where it was sent, it curls up and stays (a jar: lands and stands): cover, and something to be thrown into.
          c.mode = "cover";
          c.modeTime = cmd.coverTime;
          // A post with an aura (Grakk's Standard) holds it at once, then every interval.
          c.attackTimer = 0;
          ctx.events.push({ t: "companionCover", unit: c.id, x: c.x, z: c.z, duration: cmd.coverTime });
        } else if (cmd.kind === "well") {
          c.mode = "well";
          c.modeTime = cmd.duration;
          c.letGo = [];
          ctx.events.push({ t: "companionWell", unit: c.id, x: c.x, z: c.z, radius: cmd.radius, duration: cmd.duration });
        } else if (cmd.kind === "lantern") {
          // Where it was sent, it hangs and shines, at once and then every interval.
          c.mode = "lantern";
          c.modeTime = cmd.duration;
          c.attackTimer = 0;
          ctx.events.push({ t: "companionLantern", unit: c.id, x: c.x, z: c.z, radius: cmd.radius, duration: cmd.duration });
        } else if (cmd.kind === "circle") {
          // Where it was sent, it draws its circle on the floor round that point: closing first, then standing.
          c.mode = "circle";
          c.modeTime = cmd.closeTime + cmd.duration;
          c.ringed = circled(ctx, c, cmd.radius).map((e) => e.id);
          ctx.events.push({ t: "companionCircle", unit: c.id, x: c.tx, z: c.tz, radius: cmd.radius, closeTime: cmd.closeTime, duration: cmd.duration });
        } else if (cmd.kind === "stake") {
          // Where it was thrown, the stake is driven in, and the thrown one is gone: what stands is the post.
          driveStake(ctx, c, owner, cmd);
          return leave(ctx, c);
        } else if (cmd.kind === "chase") {
          // Down where it was thrown: it lies there in plain sight until it wakes.
          c.mode = "arm";
          c.modeTime = cmd.armTime;
          c.target = -1;
        } else if (cmd.kind === "magnet") {
          c.mode = "stand";
          c.modeTime = cmd.duration;
          owner.whistle = { time: cmd.duration };
        } else if (cmd.kind === "sanctuary") {
          c.mode = "stand";
          c.modeTime = cmd.duration;
          ctx.events.push({ t: "companionStand", unit: c.id, x: c.x, z: c.z, radius: cmd.radius, pulseRadius: 0, duration: cmd.duration });
        } else if (cmd.kind === "fork") {
          // Down where it was thrown: it stands and hums, at once and then every interval.
          c.mode = "stand";
          c.modeTime = cmd.duration;
          c.attackTimer = 0;
          ctx.events.push({ t: "companionStand", unit: c.id, x: c.x, z: c.z, radius: cmd.aura.radius, pulseRadius: cmd.pulse.radius, duration: cmd.duration });
        } else if (cmd.kind === "pounce") {
          const t = nearestEnemy(
            ctx,
            c,
            enemies.filter((e) => seemsChampion(state, e)),
            cmd.searchRange,
            false,
          );
          if (!t) return leave(ctx, c);
          c.mode = "engage";
          c.modeTime = cmd.searchEngageTime;
          c.target = t.id;
        } else if (cmd.kind === "bat") {
          startHunt(ctx, c, cmd);
          finish();
          return;
        } else if (cmd.kind === "spirit") {
          // Where it was sent it sits on whoever is there, or hangs (spirit.ts).
          settleSpirit(ctx, c, owner, cmd);
          finish();
          return;
        } else if (cmd.kind === "double") {
          // Where it was sent, it stands, as its owner would.
          c.x = c.tx;
          c.z = c.tz;
          c.mode = "double";
          c.modeTime = cmd.duration;
        } else return leave(ctx, c);
      }
      break;
    }
    case "sentry": {
      gx = c.tx;
      gz = c.tz;
      c.modeTime -= dt;
      const cmd = def.command;
      if (fight && cmd.kind === "sentry" && c.attackTimer <= 0 && !blocked(c, "basic")) {
        const t = nearestEnemy(ctx, c, enemies, cmd.range, true);
        if (t) {
          shoot(ctx, c, def, t);
          c.attackTimer = c.charged && def.charged ? def.charged.interval : cmd.interval;
        }
      }
      if (c.modeTime <= 0) return leave(ctx, c);
      break;
    }
    case "engage": {
      c.modeTime -= dt;
      const leash = def.attack.kind === "melee" ? def.attack.leash : Infinity;
      target = c.target >= 0 ? unitById(state, c.target) : undefined;
      if (!target || target.dead || c.modeTime <= 0 || Math.hypot(c.x - owner.x, c.z - owner.z) > leash) return leave(ctx, c);
      gx = target.x;
      gz = target.z;
      if (def.attack.kind === "melee") speed = def.attack.chaseSpeed;
      // (A target in its immaterial frames, ADR 0047, is not bitten: the bite waits for it.)
      if (fight && def.attack.kind === "melee" && c.attackTimer <= 0 && !blocked(c, "basic") && !isImmaterial(target) && Math.hypot(target.x - c.x, target.z - c.z) < c.radius + target.radius + rules.companion.bitePad) {
        const bit = hurt(ctx, target, def.attack.damage, c, { from: { x: c.x, z: c.z } });
        // Its bites count toward its owner's run of hits (CompanionDef.streak).
        if (bit && def.streak) countStreak(ctx, owner, target, streakOf(owner));
        ctx.events.push({ t: "companionAttack", unit: c.id, target: target.id, heavy: false, x: target.x, z: target.z });
        c.attackTimer = def.attack.interval;
      }
      break;
    }
    case "roll":
      roll(ctx, c, def, enemies);
      finish();
      return;
    case "cover":
      // Held on its owner's line, its time runs on but cannot end it (CompanionInteraction `fling`): that is up to the
      // swing, when it ends.
      c.modeTime = heldOnLine(state, c) ? Math.max(0, c.modeTime - dt) : c.modeTime - dt;
      if (c.modeTime <= 0 && !heldOnLine(state, c)) {
        // A jar's time runs out with its owner in it: out he climbs, as by his key (jar.ts).
        const hid = inJar(state, c);
        return hid ? climbOut(ctx, hid, c, "time") : leave(ctx, c);
      }
      // A post with an aura (PostCommand.aura: Grakk's Standard) holds it over its own side round it.
      if (fight && def.command.kind === "post" && def.command.aura && c.attackTimer <= 0) {
        hum(ctx, c, def.command.aura, owner);
        c.attackTimer = def.command.aura.interval;
      }
      pushOut(ctx, c, def.flying);
      finish();
      return;
    case "well":
      c.modeTime -= dt;
      well(ctx, c, def, owner, enemies);
      if (c.modeTime <= 0) return leave(ctx, c);
      finish();
      return;
    case "arm": {
      const cmd = def.command;
      if (cmd.kind !== "chase") return leave(ctx, c);
      c.modeTime -= dt;
      pushOut(ctx, c, false);
      if (c.modeTime <= 0) {
        c.mode = "chase";
        c.modeTime = cmd.fuse;
        ctx.events.push({ t: "companionArmed", unit: c.id, x: c.x, z: c.z, acquireRadius: cmd.acquireRadius, fuse: cmd.fuse });
      }
      finish();
      return;
    }
    case "chase": {
      const cmd = def.command;
      if (cmd.kind !== "chase") return leave(ctx, c);
      c.modeTime -= dt;
      // Out of time, or up against somebody: it goes off where it is.
      if (c.modeTime <= 0 || (fight && touched(c, enemies))) {
        blast(ctx, c, cmd);
        finish();
        return;
      }
      target = c.target >= 0 ? unitById(state, c.target) : undefined;
      if (target?.dead) target = undefined;
      if (!target && fight) {
        // Whoever is within its reach when it looks (centre to centre), the nearest first; once picked, it does not let go.
        const near = enemies.filter((e) => seemsChampion(state, e) && Math.hypot(e.x - c.x, e.z - c.z) <= cmd.acquireRadius);
        target = nearestEnemy(ctx, c, near, cmd.acquireRadius, false) ?? undefined;
        if (target) ctx.events.push({ t: "companionChase", unit: c.id, target: target.id });
      }
      c.target = target?.id ?? -1;
      if (target) {
        gx = target.x;
        gz = target.z;
      }
      break;
    }
    case "kicked":
      kicked(ctx, c, def, enemies);
      finish();
      return;
    case "toss":
      toss(ctx, c, def, enemies);
      finish();
      return;
    case "lantern": {
      const cmd = def.command;
      if (cmd.kind !== "lantern") return leave(ctx, c);
      // It hangs where it was sent (or flies there, blown on), its clock running down.
      gx = c.tx;
      gz = c.tz;
      speed = def.commandSpeed;
      c.modeTime -= dt;
      if (fight && c.attackTimer <= 0) {
        shine(ctx, c, cmd, owner);
        c.attackTimer = cmd.interval;
      }
      if (c.modeTime <= 0) return leave(ctx, c);
      break;
    }
    case "split": {
      // Stepping apart from its owner (the `double` command's `split`): the step its owner makes, the other way, for
      // as long, to (tx, tz); then it stands. Anything solid in the way ends it there, as it ends hers.
      const cmd = def.command;
      if (cmd.kind !== "double") return leave(ctx, c);
      const k = c.modeTime > dt ? dt / c.modeTime : 1;
      c.x += (c.tx - c.x) * k;
      c.z += (c.tz - c.z) * k;
      c.modeTime -= dt;
      if (hitsSolid(state, c.x, c.z, c.radius, { skipUnitId: c.id })) {
        const p = resolveSolid(state, c.x, c.z, c.radius, { skipUnitId: c.id });
        c.x = p.x;
        c.z = p.z;
        c.modeTime = 0;
      }
      if (c.modeTime <= 0) {
        c.tx = c.x;
        c.tz = c.z;
        c.mode = "double";
        c.modeTime = cmd.duration;
      }
      finish();
      return;
    }
    case "double": {
      // It stands where it is, turned to where its owner aims, until its time is up.
      c.modeTime -= dt;
      if (c.modeTime <= 0) return leave(ctx, c);
      const ax = owner.aim.x - c.x;
      const az = owner.aim.z - c.z;
      if (Math.hypot(ax, az) > 0.05) c.face += angleDiff(Math.atan2(ax, az), c.face) * Math.min(1, dt * state.tuning.turnRate);
      pushOut(ctx, c, false);
      finish();
      return;
    }
    case "circle":
      // It hangs over the middle of its circle (the circle's own clock runs above).
      gx = c.tx;
      gz = c.tz;
      speed = def.commandSpeed;
      break;
    case "gate": {
      // It hangs over its gate (shoved off it, it flies back), its clock running down; gone, the pair closes.
      gx = c.tx;
      gz = c.tz;
      speed = def.commandSpeed;
      c.modeTime -= dt;
      if (c.modeTime <= 0) return leave(ctx, c);
      break;
    }
    case "stand": {
      const cmd = def.command;
      if (cmd.kind === "magnet") {
        c.modeTime -= dt;
        if (c.modeTime <= 0) return returnCore(ctx, c, owner);
        if (fight && c.attackTimer <= 0 && !blocked(c, "basic")) {
          c.attackTimer = cmd.interval;
          for (const enemy of enemies) {
            const distance = Math.hypot(enemy.x - c.x, enemy.z - c.z);
            if (distance > cmd.radius || isImmaterial(enemy)) continue;
            const falloff = Math.max(0, distance - cmd.innerRadius) / (cmd.radius - cmd.innerRadius);
            const amount = cmd.innerSlow + (cmd.edgeSlow - cmd.innerSlow) * falloff;
            applyStatus(ctx, enemy, { id: "slow", amount, duration: cmd.interval + dt }, { source: owner, slot: "companion" });
          }
        }
        gx = c.tx;
        gz = c.tz;
        speed = def.commandSpeed;
        break;
      }
      if (cmd.kind !== "fork" && cmd.kind !== "sanctuary") return leave(ctx, c);
      // It stands where it landed, its clock running down, and hums.
      c.modeTime -= dt;
      if (cmd.kind === "fork" && fight && c.attackTimer <= 0) {
        hum(ctx, c, cmd.aura, owner);
        c.attackTimer = cmd.aura.interval;
      }
      if (c.modeTime <= 0) return leave(ctx, c);
      pushOut(ctx, c, false);
      finish();
      return;
    }
  }

  let stepLen = 0;
  let sx = 0;
  let sz = 0;
  if (!blocked(c, "move")) {
    const dx = gx - c.x;
    const dz = gz - c.z;
    const d = Math.hypot(dx, dz);
    const stop = target ? c.radius + target.radius + 0.1 : 0.05;
    if (d > stop) {
      stepLen = Math.min(d - stop, speed * state.tuning.moveSpeed * statusSpeedFactor(c) * dt);
      sx = dx / d;
      sz = dz / d;
      c.x += sx * stepLen;
      c.z += sz * stepLen;
    }
  }
  const n = pushOut(ctx, c, aloft);
  const nl = Math.hypot(n.x, n.z);
  if (stepLen > 0 && nl > 0) {
    // Head-on into an obstacle: slide around it on the side that leads toward the goal.
    const ux = n.x / nl;
    const uz = n.z / nl;
    if (-(sx * ux + sz * uz) > 0.5) {
      if (c.slideTime <= 0) c.slideDir = -uz * (gx - c.x) + ux * (gz - c.z) >= 0 ? 1 : -1;
      c.slideTime = SLIDE_TIME;
      c.x += -uz * c.slideDir * stepLen;
      c.z += ux * c.slideDir * stepLen;
      pushOut(ctx, c, aloft);
    }
  }
  if (c.slideTime > 0) c.slideTime -= dt;

  const mx = c.x - ox;
  const mz = c.z - oz;
  // On its way to the point: the meters count toward a pounce's run-up.
  if (c.mode === "go") c.run += Math.hypot(mx, mz);
  let ta: number | null = Math.hypot(mx, mz) > 0.01 * (dt * 60) ? Math.atan2(mx, mz) : null;
  if (target) ta = Math.atan2(target.x - c.x, target.z - c.z);
  if (ta !== null) c.face += angleDiff(ta, c.face) * Math.min(1, dt * TURN_RATE);
  finish();
}
