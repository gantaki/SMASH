// Projectiles, delayed ground effects and lingering hazard zones.

import { abilityById, BODY_IMPACT, COOLDOWN_SLOTS, type ChainSpec, getChampion, rules, type AbilitySlot, type OnHit, type CompanionInteraction, type FanSpec, type ProjectileSpec, type StatusSpec, type TetherSpec, type ZoneSpec } from "@smash/content";
import { applyOnHit, damageObstacle, damageStructuresInArea, dragOrb, heal, hittables, movable, nudgeBarrel, pull, pushCrates, shoveOrb, targetPos, type Target } from "./combat.ts";
import { setDownImpact } from "./impact.ts";
import { contactAt } from "./solids.ts";
import type { Ctx } from "./context.ts";
import { wallPenetration } from "./floor.ts";
import { hitsSolid, obstaclePenetration, resolveSolid } from "./geometry.ts";
import { pinShot, pushPins, plantPins } from "./stitch.ts";
import { segmentDistance } from "./math.ts";
import { gateOf, portalProjectile, rollCrateTo } from "./surfaces.ts";
import { detonateCompanion, feedCompanion, kickCompanion, ringCompanion, spillCompanion, stampCompanion } from "./companions.ts";
import { slotOfAbility, startYank } from "./fling.ts";
import { breakFlask, glassShells, throughGlass } from "./glass.ts";
import { mouthProjectile } from "./mouth.ts";
import { addTone, endTone } from "./melody.ts";
import { reelToTarget, stickLine } from "./perch.ts";
import { countStreak, streakOfAbility } from "./streak.ts";
import { feedSpirit, spiritEnemyHost, spiritHolds } from "./spirit.ts";
import { applyStatuses, dragFactor, hasStatus, inBlockArc, statusOf } from "./status.ts";
import { abilityOf, champions, companionOf, lanternCharges, creditOf, enemiesOf, isAirborne, liesAsCover, offGround, onField, passesShots, seemsChampion, unitById, type ChampionUnit, type CompanionUnit, type Firewall, type GravityWell, type HazardZone, type Cloud, type GroundEffect, type MatchState, type Obstacle, type Projectile, type Unit } from "./state.ts";
import type { ProjectileEndReason } from "./events.ts";

const DEG = Math.PI / 180;
/** Things dragged toward a point stop this close to it (numerical: they do not pile onto one spot). */
const DRAG_STOP = 0.3;
/** Seconds: a cloud's clock is a sum of fixed ticks, so its end is allowed this much early. */
const CLOUD_CLOCK_SLACK = 1e-6;

export interface ProjectileOptions {
  release?: number;
  /** Distance from the shooter's centre at which the projectile appears. */
  offset: number;
  hook?: boolean;
  throughCompanion?: CompanionInteraction;
  /** Statuses it puts on an allied champion it passes through (ProjectileAbility.throughAlly). */
  throughAlly?: readonly StatusSpec[];
  abilityId?: string;
  /** Spawn point, if not the shooter's position. */
  from?: { x: number; z: number };
  /** The volley it shares its targets with (Projectile.volley). */
  volley?: number;
  /** The fan it was fired in (Projectile.salvo). */
  salvo?: number;
  /** The press it shares its shove with (Projectile.shove). */
  shove?: number;
  /** The shot is a line that reels its owner in (ProjectileAbility.tether). */
  tether?: TetherSpec;
  /** Seconds an allied champion's cooldowns jump forward when it passes through (ProjectileAbility.allyCooldown). */
  allyCooldown?: number;
  /** Health an allied champion gets at once when it passes through (ProjectileAbility.allyHeal). */
  allyHeal?: number;
  /** It ends on the first allied champion it gives something to (ProjectileAbility.stopsOnAlly). */
  stopsOnAlly?: boolean;
  /** Meters it jumps to a champion of the other side where it lands (ProjectileAbility.jump). */
  jump?: number;
  /** It goes on jumping from there (ProjectileAbility.jump.chain). */
  chain?: ChainSpec;
  /** A shot only allies catch (Projectile.encore). */
  encore?: { slot: AbilitySlot; emptyCooldown: number; enemyCooldown?: number };
}

export function spawnProjectile(ctx: Ctx, owner: Unit, spec: ProjectileSpec, dirX: number, dirZ: number, opts: ProjectileOptions): Projectile {
  const { state } = ctx;
  let d = Math.hypot(dirX, dirZ);
  if (d < 0.01) {
    dirX = Math.sin(owner.face);
    dirZ = Math.cos(owner.face);
    d = 1;
  }
  dirX /= d;
  dirZ /= d;
  const from = opts.from ?? owner;
  const speed = spec.speed * state.tuning.projectileSpeed;
  const { thrown } = spec;
  if (thrown && owner.kind === "champion") owner.unarmed = true;
  const p: Projectile = {
    id: state.nextId++,
    ...(opts.release !== undefined && { release: opts.release }),
    ...(spec.magneticReturn ? { disc: { phase: "out" as const, time: 0, spec: spec.magneticReturn } } : {}),
    ...(thrown ? { disc: { phase: "out" as const, time: 0, spec: { pause: thrown.lies, warning: 0, onHit: thrown.onHit }, weapon: { speed: thrown.speed * state.tuning.projectileSpeed } } } : {}),
    owner: owner.id,
    credit: creditOf(state, owner)?.id ?? -1,
    team: owner.team,
    x: from.x + dirX * opts.offset,
    z: from.z + dirZ * opts.offset,
    vx: dirX * speed,
    vz: dirZ * speed,
    speed,
    range: spec.range,
    dist: 0,
    age: 0,
    radius: spec.radius,
    onHit: spec.onHit,
    visual: spec.visual,
    cratePush: spec.cratePush ?? 0,
    hook: !!opts.hook,
    throughCompanion: opts.throughCompanion ?? null,
    abilityId: opts.abilityId ?? null,
    hits: [],
    volley: opts.volley ?? -1,
    salvo: opts.salvo ?? -1,
    barbed: [],
    ox: from.x,
    oz: from.z,
    gate: null,
    inPortal: false,
    pierce: spec.pierce ?? null,
    pierced: 0,
    passed: [],
    throughAlly: opts.throughAlly ?? null,
    helped: [],
    kindle: spec.kindled ?? null,
    kindled: false,
    splash: spec.splash?.radius ?? 0,
    shove: opts.shove ?? -1,
    shoved: [],
    tether: opts.tether ?? null,
    allyCooldown: opts.allyCooldown ?? 0,
    allyHeal: opts.allyHeal ?? 0,
    stopsOnAlly: !!opts.stopsOnAlly,
    jump: opts.jump ?? 0,
    ...(opts.chain ? { chain: opts.chain } : {}),
    encore: opts.encore ?? null,
  };
  // Fired from up on a wall (status `perch`): it starts over that wall, not in it.
  if (from === owner && owner.kind === "champion" && owner.perch?.kind === "obstacle") p.passed.push(owner.perch.id);
  state.projectiles.push(p);
  ctx.events.push({ t: "projectileSpawn", id: p.id, owner: owner.id, abilityId: p.abilityId, x: p.x, z: p.z });
  return p;
}

/**
 * A fan of projectiles around the direction (dirX, dirZ): FanSpec. One flies along it, the rest `spreadDeg` apart on
 * both sides. With `onePerTarget` they are one volley: a unit is hit by one of them at most.
 */
export function spawnFan(ctx: Ctx, owner: Unit, spec: ProjectileSpec, fan: FanSpec, dirX: number, dirZ: number, opts: ProjectileOptions): void {
  const base = Math.hypot(dirX, dirZ) < 0.01 ? owner.face : Math.atan2(dirX, dirZ);
  const volley = fan.onePerTarget ? ctx.state.nextId++ : -1;
  const salvo = ctx.state.nextId++;
  const first = -Math.floor(fan.count / 2);
  for (let k = 0; k < fan.count; k++) {
    const a = base + (first + k) * fan.spreadDeg * DEG;
    spawnProjectile(ctx, owner, spec, Math.sin(a), Math.cos(a), { ...opts, volley, salvo });
  }
}

/** What a shot is hit for now: its own damage, less what it lost on everything it has gone through. */
const damageNow = (p: Projectile): number => (p.pierce ? Math.max(0, p.onHit.damage - p.pierced * p.pierce.damageLoss) : p.onHit.damage);

/** A piercing shot has room to go through one more thing. */
const pierces = (p: Projectile): boolean => !!p.pierce && p.pierced < p.pierce.count;

/**
 * A champion up on `o` (status `perch`) that the shot is headed for: he sits on top of it, so the wall does not stop a
 * shot on its way to him, from any side and at any angle; one aimed beside him is stopped as ever, and so is one that
 * has passed him or gone through him (a piercing shot, a shot past an ally). An enemy counts if the shot can hit it
 * (`hittables`); an ally only if the shot does something to allies (what it leaves on them, a tongue's tip, a rider's
 * landing): any other shot flies on through an ally, and must not carry on through the wall with him. Never its own
 * shooter.
 */
function perchedOn(ctx: Ctx, o: Obstacle, p: Projectile): boolean {
  const ux = p.vx / p.speed;
  const uz = p.vz / p.speed;
  const forAllies = !!p.throughAlly || p.allyHeal > 0 || p.allyCooldown > 0 || p.stopsOnAlly || !!p.encore || !!p.tongue || !!p.rider;
  const up = ctx.state.units.filter((u) => {
    if (u.kind !== "champion" || u.perch?.kind !== "obstacle" || u.perch.id !== o.id || u.id === p.owner || !onField(u)) return false;
    if (p.hits.includes(u.id) || p.passed.includes(u.id) || p.helped.includes(u.id)) return false;
    if (u.team === p.team && !forAllies) return false;
    const reach = p.radius + u.radius;
    const dx = u.x - p.x;
    const dz = u.z - p.z;
    // Still ahead of the shot (or touching it), and on its line.
    return dx * ux + dz * uz > -reach && Math.abs(dx * uz - dz * ux) < reach;
  });
  if (up.length === 0) return false;
  const targets = hittables(ctx, p.team);
  return up.some((u) => u.team === p.team || targets.includes(u));
}

/** The shot went through `id` (a unit, an obstacle; -1 the orb): it is not hit again, and the next thing is hit for less. */
function passThrough(ctx: Ctx, p: Projectile, id: number, obstacle?: Obstacle["kind"]): void {
  p.passed.push(id);
  p.pierced++;
  ctx.events.push({ t: "projectilePierce", id: p.id, ...(obstacle ? { obstacle } : {}), x: p.x, z: p.z, owner: p.owner, abilityId: p.abilityId, team: p.team });
}

/**
 * Its burst where it stopped (ProjectileSpec.splash): every enemy within the radius of that point but the one it
 * struck (`struck`: its id, -1 the orb) and those it went through on the way (`passed`) takes what the shot carries, as a
 * blast from there: no shove, no pull.
 */
function burst(ctx: Ctx, p: Projectile, struck: number | null): void {
  if (p.splash <= 0) return;
  const source = unitById(ctx.state, p.owner) ?? unitById(ctx.state, p.credit) ?? null;
  const { knockback: _shove, pull: _pull, ...onHit } = p.pierced > 0 ? { ...p.onHit, damage: damageNow(p) } : p.onHit;
  for (const t of hittables(ctx, p.team)) {
    const key = t === "orb" ? -1 : t.id;
    if (key === struck || p.passed.includes(key)) continue;
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - p.x, pos.z - p.z) >= p.splash + pos.radius * rules.areaBodyFactor) continue;
    applyOnHit(ctx, t, onHit, source, p.x, p.z, { ground: true, ...(p.abilityId ? { ability: p.abilityId, release: p.release } : {}) });
  }
}

function endProjectile(ctx: Ctx, index: number, reason: ProjectileEndReason | { well: number }, obstacle?: Obstacle["kind"], quillTarget?: number, shielded = false): void {
  const p = ctx.state.projectiles[index]!;
  if (reason === "expired" || reason === "blocked") {
    const owner = unitById(ctx.state, p.owner);
    if (owner?.kind === "champion" && owner.sewing) pinShot(ctx, owner, p);
  }
  endTone(ctx, p);
  ctx.state.projectiles.splice(index, 1);
  const quillHit = quillTarget === undefined ? {} : { quillHit: { salvo: p.salvo, target: quillTarget } };
  ctx.events.push({ t: "projectileEnd", id: p.id, ...quillHit, ...(shielded ? { shielded } : {}), ...(obstacle ? { obstacle } : {}), x: p.x, z: p.z, ...(typeof reason === "string" ? { reason } : { reason: "swallowed" as const, well: reason.well }), heavy: !!p.visual.heavy, owner: p.owner, abilityId: p.abilityId, team: p.team });
}

/**
 * A hook that throws over its caster (a hook with `knockback.over`: Keelhaul) cannot throw a crate or the orb over
 * him: it hauls them past his side instead, to come to rest `over` meters behind him. The way to send a thing at
 * (x, z), and how far it slides.
 */
function haulPast(owner: Unit, x: number, z: number, radius: number, over: number): { nx: number; nz: number; slide: number } {
  const dx = owner.x - x;
  const dz = owner.z - z;
  const d = Math.hypot(dx, dz) || 1;
  // A point beside him, clear of his body, on his right as the thing comes in.
  const side = owner.radius + radius + rules.projectile.hookCrateStop;
  const ex = owner.x + (dz / d) * side - x;
  const ez = owner.z - (dx / d) * side - z;
  const ed = Math.hypot(ex, ez) || 1;
  return { nx: ex / ed, nz: ez / ed, slide: ed + over };
}

/**
 * A hook that would drag its caster to its companion finds him standing at it already (CompanionInteraction
 * `pullCaster` with `passesWhenThere`), or would hook it to swing it round (`fling`) where he stands: there is nowhere to
 * drag him and nothing to rip, and the hook flies on over it.
 */
export function casterIsThere(owner: Unit, pet: Unit, inter: CompanionInteraction): boolean {
  const passes = (inter.kind === "pullCaster" && !!inter.passesWhenThere) || inter.kind === "fling";
  return passes && Math.hypot(owner.x - pet.x, owner.z - pet.z) <= inter.stopDistance + rules.projectile.companionTouchPad;
}

/**
 * Whether a shot can take hold of its caster's companion as its interaction would: a fling only hooks it lying as cover,
 * on a free line (fling.ts); otherwise the shot flies on past it (one still being thrown, or swung).
 */
function canHook(owner: Unit, pet: Unit, inter: CompanionInteraction): boolean {
  if (inter.kind === "split" && owner.kind === "champion" && petCommand(owner)?.kind === "post") return liesAsCover(pet);
  if (inter.kind !== "fling") return true;
  return pet.kind === "companion" && liesAsCover(pet) && !(owner.kind === "champion" && owner.yank);
}

/** What a champion's companion is commanded to do. */
const petCommand = (owner: { champion: string }) => getChampion(owner.champion).companion?.command;

/** How far (x, z) is from a firewall's line, end to end. */
export function firewallDistance(w: Firewall, x: number, z: number): number {
  return segmentDistance({ x, z }, { x: w.x - w.ux * w.halfLength, z: w.z - w.uz * w.halfLength }, { x: w.x + w.ux * w.halfLength, z: w.z + w.uz * w.halfLength });
}

/** A move from (x0, z0) to (x1, z1) crosses the firewall's line from one side to the other, within its length. */
function crossesFirewall(w: Firewall, x0: number, z0: number, x1: number, z1: number, r: number): boolean {
  // The line's normal is (−uz, ux): the side a point is on is the sign of its offset along it.
  const s0 = -(x0 - w.x) * w.uz + (z0 - w.z) * w.ux;
  const s1 = -(x1 - w.x) * w.uz + (z1 - w.z) * w.ux;
  if (s0 * s1 > 0) return false;
  const along = (x1 - w.x) * w.ux + (z1 - w.z) * w.uz;
  return Math.abs(along) <= w.halfLength + r;
}

/** The shot crossed its owner's firewall (or split from one that had): it lands what its `kindled` says from now on. */
function kindle(ctx: Ctx, p: Projectile, announce = true): void {
  if (!p.kindle || p.kindled) return;
  p.kindled = true;
  p.onHit = p.kindle.onHit;
  if (p.kindle.radius !== undefined) p.radius = p.kindle.radius;
  if (announce) ctx.events.push({ t: "kindle", id: p.id, x: p.x, z: p.z });
}

/** The share of its speed a projectile flies at where it is: less inside a dome of the other team (the slowest counts). */
export function domePace(state: MatchState, p: Projectile): number {
  let pace = 1;
  for (const d of state.domes) if (d.team !== p.team && Math.hypot(p.x - d.x, p.z - d.z) < d.radius) pace = Math.min(pace, d.shotSpeed);
  return pace;
}

/**
 * A shot only allies catch was caught (EncoreAbility) at (x, z), for `receiver`: of its cooldown buttons that are
 * still on cooldown, the one it used last is ready again (never the button the shot itself was thrown from, when the
 * receiver is the thrower). With nothing to give back, the thrower's button goes on its shorter cooldown.
 */
function giveBack(ctx: Ctx, p: Projectile, thrower: ChampionUnit | null, receiver: ChampionUnit, x: number, z: number): void {
  const encore = p.encore;
  if (!encore) return;
  const slot = receiver.recent.find((s) => receiver.cooldowns[s] > 0 && !(receiver === thrower && s === encore.slot)) ?? null;
  if (slot) receiver.cooldowns[slot] = 0;
  else if (thrower) thrower.cooldowns[encore.slot] = Math.min(thrower.cooldowns[encore.slot], encore.emptyCooldown * ctx.state.tuning.cooldown);
  ctx.events.push({ t: "encore", unit: receiver.id, by: thrower?.id ?? -1, slot, x, z, abilityId: p.abilityId });
}

/** Domes that slow shots (SlowDomeAbility) run down, and put what they carry on the enemy champions inside, on their own clock. */
export function updateDomes(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.domes.length - 1; i >= 0; i--) {
    const d = state.domes[i]!;
    d.time -= dt;
    if (d.time <= 0) {
      state.domes.splice(i, 1);
      continue;
    }
    if (state.phase !== "fight") continue;
    d.tick -= dt;
    if (d.tick > 0) continue;
    d.tick += d.tickInterval;
    const owner = unitById(state, d.owner) ?? null;
    for (const u of state.units) {
      // Not a hit: nothing to counter, nobody given away; what it leaves on them is all it does.
      if (u.kind !== "champion" || u.team === d.team || !onField(u)) continue;
      if (Math.hypot(u.x - d.x, u.z - d.z) < d.radius + u.radius * rules.areaBodyFactor) applyStatuses(ctx, u, d.status, { source: owner });
    }
  }
}

/** Keep the first captor in overlapping fields. */
function enemyOrbit(state: MatchState, p: Projectile) {
  let first: CompanionUnit | undefined;
  for (const pet of state.units) {
    if (pet.kind !== "companion" || pet.dead || pet.mode !== "well" || pet.team === p.team) continue;
    const owner = unitById(state, pet.owner);
    const cmd = owner?.kind === "champion" && petCommand(owner);
    if (!cmd || cmd.kind !== "well" || !cmd.orbit?.trapEnemies) continue;
    if (Math.hypot(p.x - pet.x, p.z - pet.z) > cmd.radius) continue;
    if (pet.id === p.orbit?.around) return pet;
    first ??= pet;
  }
  return first;
}

function captureOrbit(ctx: Ctx, p: Projectile, pet: CompanionUnit) {
  if (p.orbit?.around !== pet.id) {
    const tangent = p.vx * (p.z - pet.z) - p.vz * (p.x - pet.x);
    p.orbit = { around: pet.id, dir: tangent >= 0 ? 1 : -1 };
    ctx.events.push({ t: "projectileOrbit", id: p.id, unit: pet.id });
  }
  return p.orbit;
}

/** Hold range while circling. Release at the shot's own speed along its last heading. */
function orbitStep(ctx: Ctx, p: Projectile, pace: number): "trapped" | "circling" | undefined {
  const { state, dt } = ctx;
  const trap = enemyOrbit(state, p);
  const credit = unitById(state, trap?.owner ?? p.credit);
  const pet = trap ?? (credit?.kind === "champion" ? companionOf(state, credit) : undefined);
  const cmd = pet && !pet.dead && pet.mode === "well" && credit?.kind === "champion" ? petCommand(credit) : undefined;
  const orbit = cmd?.kind === "well" ? cmd.orbit : undefined;
  if (!pet || credit?.kind !== "champion" || cmd?.kind !== "well" || !orbit) {
    p.orbit = undefined;
    return;
  }
  const rx = p.x - pet.x;
  const rz = p.z - pet.z;
  const r = Math.hypot(rx, rz);
  if (p.orbit && (p.orbit.around !== pet.id || r >= cmd.radius + p.radius)) p.orbit = undefined;
  if (!p.orbit && !trap) {
    // Caught: one of the button's own shots, fired by its owner (not one turned to her side), inside the pull and
    // heading in (one she fires out of it from inside goes out), room left.
    if (p.owner !== credit.id || p.abilityId == null || r >= cmd.radius || r < 1e-6 || p.vx * rx + p.vz * rz >= 0) return;
    const button = getChampion(credit.champion).abilities[orbit.slot];
    if (!button || (p.abilityId !== button.id && p.abilityId !== button.ex?.id)) return;
    let held = 0;
    for (const q of state.projectiles) if (q.orbit?.around === pet.id && q.team === pet.team) held++;
    if (held >= orbit.maxShots) return;
  }
  const heldOrbit = captureOrbit(ctx, p, pet);
  // In (or out) to the orbit's radius at up to its speed, and round at its speed.
  const step = orbit.speed * dt * pace;
  const r1 = r + Math.max(-step, Math.min(step, orbit.radius - r));
  const a = Math.atan2(rx, rz) + (heldOrbit.dir * step) / Math.max(r1, orbit.radius);
  const nx = pet.x + Math.sin(a) * r1;
  const nz = pet.z + Math.cos(a) * r1;
  const mx = nx - p.x;
  const mz = nz - p.z;
  const m = Math.hypot(mx, mz);
  // Heading where it went (what it is let go along, what a shove it carries goes along), at its own speed.
  if (m > 1e-9) {
    p.vx = (mx / m) * p.speed;
    p.vz = (mz / m) * p.speed;
  }
  p.x = nx;
  p.z = nz;
  return trap ? "trapped" : "circling";
}

/** Stop at the first wall or the chosen distance. The outward pass and the
 * return share one projectile id but have independent lists of victims. */
function suspendDisc(ctx: Ctx, p: Projectile): boolean {
  const disc = p.disc;
  if (disc?.phase !== "out") return false;
  disc.phase = "pause";
  // The whole fan locks together even if one disc met a wall early.
  disc.time = disc.spec.pause + (disc.spec.repeatDamage !== undefined ? Math.max(0, p.range - p.dist) / p.speed : 0);
  if (disc.weapon && p.abilityId) ctx.events.push({ t: "discPhase", phase: "lie", owner: p.owner, abilityId: p.abilityId, x: p.x, z: p.z });
  return true;
}

/** The enemy under `magnet` (STATUSES.magnet) nearest to a disc that is about to turn back, if any is on the field. */
function magnetFor(state: MatchState, p: Projectile): Unit | undefined {
  let best: Unit | undefined;
  let bestD = Infinity;
  for (const e of enemiesOf(state, p.team)) {
    if (!hasStatus(e, "magnet")) continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

function holdingDisc(ctx: Ctx, p: Projectile): boolean {
  const disc = p.disc;
  if (!disc || disc.phase === "out" || disc.phase === "back") return false;
  disc.time -= ctx.dt;
  if (disc.time > 1e-8) return true;
  if (disc.weapon) {
    turnBack(ctx, p, disc);
    p.speed = disc.weapon.speed;
    return false;
  }
  if (disc.phase === "pause") {
    const owner = unitById(ctx.state, p.owner);
    const pet = owner?.kind === "champion" ? companionOf(ctx.state, owner) : null;
    // A magnetised enemy pulls it first, then his Core, then he himself.
    const magnet = magnetFor(ctx.state, p);
    const target = magnet ?? (pet && onField(pet) ? pet : owner);
    disc.address = target ? { x: target.x, z: target.z } : { x: p.ox, z: p.oz };
    disc.personal = target === owner;
    disc.magnet = !!magnet;
    disc.phase = "locked";
    disc.time = disc.spec.warning;
    if (disc.time > 0) {
      if (p.abilityId) ctx.events.push({ t: "discPhase", ...(p.salvo >= 0 ? { salvo: p.salvo } : {}), phase: "lock", owner: p.owner, abilityId: p.abilityId, x: p.x, z: p.z });
      return true;
    }
  }
  const dx = disc.address!.x - p.x, dz = disc.address!.z - p.z;
  turnBack(ctx, p, disc);
  p.range = Math.hypot(dx, dz);
  p.vx = p.speed * dx / (p.range || 1);
  p.vz = p.speed * dz / (p.range || 1);
  return false;
}

/** The way back starts: its own blow, and whoever it met on the way out can be met again. */
function turnBack(ctx: Ctx, p: Projectile, disc: NonNullable<Projectile["disc"]>): void {
  disc.phase = "back";
  if (p.abilityId) ctx.events.push({ t: "discPhase", ...(p.salvo >= 0 ? { salvo: p.salvo } : {}), phase: "return", owner: p.owner, abilityId: p.abilityId, x: p.x, z: p.z });
  p.dist = p.pierced = 0;
  p.passed = [];
  p.onHit = disc.spec.onHit;
  const push = p.onHit.knockback;
  if (push) p.cratePush = push.distance / push.duration;
}

/** The index of `u`'s own weapon among the shots, where it lies or flies (ProjectileSpec.thrown); -1 in hand. */
const weaponIndex = (state: MatchState, u: ChampionUnit): number => state.projectiles.findIndex((p) => p.owner === u.id && !!p.disc?.weapon);

/** `u`'s own weapon lying on the floor where it threw it, before it flies back. */
export function lyingWeapon(state: MatchState, u: ChampionUnit): Projectile | undefined {
  const p = state.projectiles[weaponIndex(state, u)];
  return p?.disc?.phase === "pause" ? p : undefined;
}

/** `u`'s thrown weapon is back in hand at once, from wherever it is. */
export function takeWeapon(ctx: Ctx, u: ChampionUnit): void {
  const i = weaponIndex(ctx.state, u);
  if (i >= 0) catchWeapon(ctx, i, u);
}

function catchWeapon(ctx: Ctx, index: number, u: ChampionUnit): void {
  const p = ctx.state.projectiles[index]!;
  if (p.abilityId) ctx.events.push({ t: "discPhase", phase: "catch", owner: u.id, abilityId: p.abilityId, x: u.x, z: u.z });
  endProjectile(ctx, index, "expired");
  delete u.unarmed;
}

/** A weapon on its way back flies to its owner wherever they are now. */
function homeIn(p: Projectile, u: ChampionUnit): void {
  const dx = u.x - p.x, dz = u.z - p.z;
  const d = Math.hypot(dx, dz);
  p.range = p.dist + Math.max(0, d - u.radius);
  if (d < 1e-6) return;
  p.vx = p.speed * dx / d;
  p.vz = p.speed * dz / d;
}

function catchDisc(ctx: Ctx, p: Projectile): void {
  const u = unitById(ctx.state, p.owner);
  if (!u || u.kind !== "champion" || !onField(u) || p.disc?.magnet) return;
  const receiver = p.disc?.personal ? u : companionOf(ctx.state, u);
  if (!receiver || !onField(receiver) || Math.hypot(p.x - receiver.x, p.z - receiver.z) > receiver.radius + p.radius) return;
  if (p.abilityId) ctx.events.push({ t: "discPhase", ...(p.salvo >= 0 ? { salvo: p.salvo } : {}), phase: "catch", owner: p.owner, abilityId: p.abilityId, x: p.x, z: p.z });
  if (receiver.kind === "companion") {
    receiver.caughtDiscs = (receiver.caughtDiscs ?? 0) + 1;
    return;
  }
  const q = abilityOf(u, "q");
  const shield = statusOf(u, "shield");
  if (!shield || shield.source !== u.id || q?.kind !== "buff" || !q.reinforce || (shield.catches ?? 0) >= q.reinforce.limit) return;
  shield.catches = (shield.catches ?? 0) + 1;
  shield.amount += q.reinforce.amount;
  ctx.events.push({ t: "buff", unit: u.id, x: u.x, z: u.z, radius: 0, abilityId: q.id });
}

export function updateProjectiles(ctx: Ctx): void {
  const { state, dt } = ctx;
  const cfg = rules.projectile;
  // Nothing in this pass moves a dome.
  const shells = glassShells(state);
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i]!;
    const fresh = p.age === 0;
    p.age += dt;
    // In the middle of a jump it is over everything: nothing on the way stops it, turns it or takes it in.
    if (p.hop) {
      flyHop(ctx, p, i);
      continue;
    }
    // Its caster's own weapon: gone back to a hand that is off the field, else after its owner once it has turned.
    const wielder = p.disc?.weapon ? unitById(state, p.owner) : undefined;
    if (p.disc?.weapon && (wielder?.kind !== "champion" || !onField(wielder))) {
      endProjectile(ctx, i, "expired");
      continue;
    }
    const suspended = holdingDisc(ctx, p);
    const homing = wielder?.kind === "champion" && p.disc?.phase === "back";
    if (homing) homeIn(p, wielder);
    // Where it was before this tick's move: a firewall is crossed between there and here.
    const x0 = p.x;
    const z0 = p.z;
    // Inside a dome of the other team it flies slower (SlowDomeAbility): it covers less ground, and ages as ever.
    const pace = p.disc
      ? Math.min(domePace(state, p), Math.max(0, p.range - p.dist) / (dt * p.speed))
      : domePace(state, p);
    const orbit = suspended ? undefined : orbitStep(ctx, p, pace);
    let trapped = orbit === "trapped";
    if (!suspended && !orbit) {
      // Advance by the difference of offsets so a portal or a slow field never resets the arc.
      const cross = p.disc?.phase === "out" && p.disc.spec.cross;
      if (cross && p.disc?.arcSide) {
        const progress = p.dist / p.range;
        const next = Math.min(1, progress + p.speed * dt * pace / p.range);
        const width = Math.min(cross.width, p.range * cross.widthRatio);
        const offset = p.disc.arcSide * width * (Math.sin(Math.PI * next) - Math.sin(Math.PI * progress));
        p.x -= offset * p.vz / p.speed;
        p.z += offset * p.vx / p.speed;
      }
      p.x += p.vx * dt * pace;
      p.z += p.vz * dt * pace;
      p.dist += p.speed * dt * pace;
    }
    // Catch on the entry tick, before a hit or portal at the inner edge of the field.
    if (!suspended && !trapped && p.dist < p.range) {
      const trap = enemyOrbit(state, p);
      if (trap) {
        captureOrbit(ctx, p, trap);
        trapped = true;
      }
    }
    const xm = p.x;
    const zm = p.z;
    // Trapped shots cannot escape through portals, but still resolve normal hits.
    if (!suspended && !trapped && !homing) portalProjectile(ctx, p);
    // A portal that took it elsewhere this tick: no line was crossed on the way.
    const jumped = Math.hypot(p.x - xm, p.z - zm) > 1e-6;
    // Glass of its owner's on the way boosts it, the other team's stops it (glass.ts). A shot just fired comes from its
    // shooter, not from its muzzle: one who stands against the glass does not shoot through it. What a gate put down
    // inside crossed nothing, and a weapon on its way back to its owner's hand is stopped by nothing.
    if (shells.length && !suspended && !orbit && !jumped && !homing && (p.disc || p.tongue || p.dist <= p.range) &&
        throughGlass(ctx, p, shells, fresh ? p.ox : x0, fresh ? p.oz : z0, damageNow(p))) {
      if (suspendDisc(ctx, p)) continue;
      burst(ctx, p, null);
      endProjectile(ctx, i, "blocked");
      continue;
    }
    // A mouth (mouth.ts): a tongue swallows what it has reached, a rider lands on a friend, an enemy's open maw
    // swallows the shot. Asked first: a tongue's tip does its work on the last step of its flight.
    const mouth = mouthProjectile(ctx, p);
    if (mouth) {
      endProjectile(ctx, i, mouth);
      continue;
    }
    if (!p.disc && p.dist > p.range) {
      endProjectile(ctx, i, "expired");
      continue;
    }
    // The arena wall stops it (a line sticks to it), where it meets it: a fast shot's last step may have taken it past.
    // (A weapon that lies there or flies back to its owner is past being stopped by one.)
    const wall = p.disc?.weapon && p.disc.phase !== "out" ? null : wallPenetration(ctx.state, p.x, p.z, cfg.wallMargin);
    if (wall) {
      if (suspendDisc(ctx, p)) { p.x = x0; p.z = z0; continue; }
      p.x += wall.nx * wall.depth;
      p.z += wall.nz * wall.depth;
      if (p.tether) stickLine(ctx, p, { kind: "wall", id: -1 });
      burst(ctx, p, null);
      endProjectile(ctx, i, "blocked");
      continue;
    }
    // A gravity well of the other team swallows it.
    const well = state.wells.find((w) => w.team !== p.team && Math.hypot(p.x - w.x, p.z - w.z) < w.radius + p.radius);
    if (well) {
      // One that gives back what it swallows keeps the shot as it went in.
      if (well.returns) well.kept.push({ ...p });
      else if (well.throughGate) passThroughGate(ctx, well, p);
      endProjectile(ctx, i, { well: well.id });
      continue;
    }
    // Stationary discs can still be swallowed by a maw or well. Directional
    // deflection and damage require motion, so wait until the return starts.
    if (suspended) continue;
    // An enemy's push for shots around its owner turns it away, thrown outward, and makes it theirs (stolenBy).
    for (const d of state.deflectors) {
      if (d.team === p.team) continue;
      const by = unitById(state, d.owner);
      if (!by || by.dead) continue;
      const dx = p.x - by.x;
      const dz = p.z - by.z;
      const dd = Math.hypot(dx, dz);
      if (dd >= d.radius + p.radius || dd < 1e-6) continue;
      const nx = dx / dd;
      const nz = dz / dd;
      const vn = p.vx * nx + p.vz * nz;
      if (vn >= 0) continue;
      p.vx -= 2 * vn * nx;
      p.vz -= 2 * vn * nz;
      stolenBy(ctx, p, by);
      ctx.events.push({ t: "deflect", id: p.id, unit: by.id, x: p.x, z: p.z });
    }
    const owner = unitById(state, p.owner);
    const credit = unitById(state, p.credit);
    // Inside its owner's companion's well, the shot curves toward its middle (the `well` command's bendDeg).
    if (!p.orbit && credit?.kind === "champion" && owner?.kind === "champion") {
      const pet = companionOf(state, credit);
      const cmd = pet && !pet.dead && pet.mode === "well" ? petCommand(credit) : undefined;
      if (pet && cmd?.kind === "well" && cmd.bendDeg) {
        const dx = pet.x - p.x;
        const dz = pet.z - p.z;
        if (Math.hypot(dx, dz) < cmd.radius) {
          const heading = Math.atan2(p.vx, p.vz);
          let turn = Math.atan2(dx, dz) - heading;
          while (turn > Math.PI) turn -= 2 * Math.PI;
          while (turn < -Math.PI) turn += 2 * Math.PI;
          const max = cmd.bendDeg * DEG * dt;
          const h = heading + Math.max(-max, Math.min(max, turn));
          p.vx = Math.sin(h) * p.speed;
          p.vz = Math.cos(h) * p.speed;
        }
      }
    }

    // Through its owner's firewall: kindled, once (her shots and her companion's).
    // Only a shot that crosses the stripe this tick, from one side to the other: the wall has to stand between her and
    // the target, not under her feet.
    if (p.kindle && !p.kindled && !jumped && state.firewalls.some((w) => w.owner === p.credit && crossesFirewall(w, x0, z0, p.x, p.z, p.radius))) kindle(ctx, p);
    // Through its owner's field that boosts shots (FirewallAbility.shotBoost): boosted, once, for the rest of its flight.
    if (!p.boost && !jumped) {
      const gate = state.firewalls.find((w) => w.shotBoost && w.owner === p.credit && crossesFirewall(w, x0, z0, p.x, p.z, p.radius));
      if (gate) {
        p.boost = gate.shotBoost!;
        ctx.events.push({ t: "shotBoost", id: p.id, x: p.x, z: p.z, abilityId: gate.abilityId });
      }
    }

    // Its thrower's flask lying in its way: broken, and the shot with it.
    if (state.flasks.length && breakFlask(ctx, p)) {
      endProjectile(ctx, i, "hit");
      continue;
    }

    if (owner?.kind === "champion" && owner.sewing?.pins.length && !jumped) pushPins(ctx, owner, p, { x: x0, z: z0 });
    // The caster's own companion: split or hook-to-companion.
    if (p.throughCompanion && owner?.kind === "champion" && p.dist > cfg.companionArmDistance) {
      const pet = companionOf(state, owner);
      const inter = p.throughCompanion;
      const flyOn = inter.kind === "nudge" || inter.kind === "detonate" || inter.kind === "feed" || inter.kind === "spill" || inter.kind === "ring";
      if (pet && !pet.dead && inter.kind === "feed" && !p.hits.includes(pet.id) && Math.hypot(p.x - pet.x, p.z - pet.z) < p.radius + pet.radius + cfg.companionTouchPad) {
        // Her lantern: every shot that passes through feeds it, each shot of a fan on its own, and flies on.
        feedCompanion(ctx, owner, false);
        p.hits.push(pet.id);
      } else if (pet && !pet.dead && flyOn && inter.kind !== "feed" && !p.hits.includes(pet.id) && Math.hypot(p.x - pet.x, p.z - pet.z) < p.radius + pet.radius + cfg.companionTouchPad) {
        // Her own mine: knocked on along the shot, or set off; either way the shot flies on, and it (with the rest of
        // its volley) does this once.
        if (inter.kind === "ring") p.sounded = true;
        const went =
          inter.kind === "nudge"
            ? kickCompanion(ctx, owner, p.vx / p.speed, p.vz / p.speed, { distance: inter.distance, speed: inter.speed, wake: false })
            : inter.kind === "spill"
              ? spillCompanion(ctx, owner)
              : inter.kind === "ring"
                ? ringCompanion(ctx, owner)
                : detonateCompanion(ctx, owner);
        // (A spill announces itself: companionSpill; so does a fork's pulse: companionPulse.)
        if (went && inter.kind !== "spill" && inter.kind !== "ring") ctx.events.push({ t: "companionInteract", kind: inter.kind, unit: pet.id, x: pet.x, z: pet.z });
        for (const q of state.projectiles) if (q === p || (p.volley >= 0 && q.volley === p.volley)) q.hits.push(pet.id);
      } else if (inter.kind === "stamp") {
        // Her companion over its circle: the shot ends on it, stamped on every enemy champion the circle holds. One
        // that has drawn no circle (on its way) is flown through.
        if (pet && !pet.dead && Math.hypot(p.x - pet.x, p.z - pet.z) < p.radius + pet.radius + cfg.companionTouchPad && stampCompanion(ctx, owner, p.onHit, p.abilityId, p.release)) {
          ctx.events.push({ t: "companionInteract", kind: inter.kind, unit: pet.id, x: pet.x, z: pet.z });
          endProjectile(ctx, i, "hit");
          continue;
        }
      } else if (pet && !pet.dead && !flyOn && !casterIsThere(owner, pet, inter) && canHook(owner, pet, inter) && Math.hypot(p.x - pet.x, p.z - pet.z) < p.radius + pet.radius + cfg.companionTouchPad) {
        ctx.events.push({ t: "companionInteract", kind: inter.kind, unit: pet.id, x: pet.x, z: pet.z });
        if (inter.kind === "split") {
          const base = Math.atan2(p.vx, p.vz);
          const abilityId = p.abilityId ?? undefined;
          endProjectile(ctx, i, "split");
          for (let k = 0; k < inter.count; k++) {
            const a = base + (k - (inter.count - 1) / 2) * inter.spreadDeg * DEG;
            const shard = spawnProjectile(ctx, owner, inter.projectile, Math.sin(a), Math.cos(a), { offset: cfg.companionMuzzleOffset, from: pet, abilityId, release: p.release });
            // A kindled shot splits into kindled shards.
            if (p.kindled && shard.kindle) kindle(ctx, shard, false);
          }
        } else if (inter.kind === "pullCaster") {
          // To the companion the way the shot went: through the gates it went through.
          pull(ctx, owner, pet.x, pet.z, inter.stopDistance, cfg.pullCasterDuration, -1, -1, p.gate ? { enter: p.gate.in, exit: p.gate.out } : undefined);
          endProjectile(ctx, i, "hook");
        } else if (inter.kind === "fling") {
          // Hooked where it lies: the line holds it, and he swings it round when it has held long enough (fling.ts).
          const by = slotOfAbility(owner, p.abilityId);
          if (by) startYank(ctx, owner, pet, by.slot, by.ex, inter);
          endProjectile(ctx, i, "hook");
        }
        continue;
      }
    }

    // A shot only allies catch, caught by its thrower's own fork on the field: the button given back is the thrower's.
    if (p.encore && owner?.kind === "champion") {
      const pet = companionOf(state, owner);
      if (pet && !pet.dead && petCommand(owner)?.kind === "fork" && Math.hypot(p.x - pet.x, p.z - pet.z) < p.radius + pet.radius + cfg.companionTouchPad) {
        giveBack(ctx, p, owner, owner, pet.x, pet.z);
        endProjectile(ctx, i, "hit");
        continue;
      }
    }

    let blocked: Obstacle | undefined;
    for (const o of state.obstacles) {
      // A furrow is a crack in the floor: shots fly over it; a hedge's leaves let them through (a line catches in them).
      if (p.passed.includes(o.id) || passesShots(o, !!p.tether)) continue;
      const pen = obstaclePenetration(o, p.x, p.z, p.radius);
      if (!pen) continue;
      // Where a champion sits up on it (status `perch`), what reaches it reaches him first (below), not the wall.
      if (perchedOn(ctx, o, p)) continue;
      // (A shot only allies catch is stopped by what is solid, and does nothing to it.)
      // A crate is sent off first, then struck: a barrel's nudge (rules.barrel.nudge) is the least it is sent at, not
      // more on top of the shot's own push.
      if (o.kind === "crate" && o.alive && !p.encore) {
        o.hookFold = undefined;
        if (p.hook && owner) {
          let target = { x: owner.x, z: owner.z };
          let stop = owner.radius + o.radius + cfg.hookCrateStop;
          if (p.onHit.knockback?.over !== undefined) {
            const from = p.gate?.in ?? o;
            const haul = haulPast(owner, from.x, from.z, o.radius, p.onHit.knockback.over);
            target = { x: from.x + haul.nx * haul.slide, z: from.z + haul.nz * haul.slide };
            stop = 0;
          }
          if (p.gate) {
            o.hookFold = { enter: p.gate.out, exit: p.gate.in, target, stop };
            rollCrateTo(state, o, p.gate.out, 0);
          } else rollCrateTo(state, o, target, stop);
        } else {
          // Sent on along the flight; by a shot that tugs, back the way it came.
          const way = p.onHit.knockback?.toward ? -1 : 1;
          o.vx += way * (p.vx / p.speed) * p.cratePush;
          o.vz += way * (p.vz / p.speed) * p.cratePush;
          nudgeBarrel(o, way * p.vx, way * p.vz);
        }
        o.pusher = p.credit;
        o.pusherTeam = p.team;
      }
      if (!p.encore) damageObstacle(ctx, o, damageNow(p), { by: unitById(state, p.credit) ?? null });
      // A piercing shot goes on through a crate or a wood barrier; anything else solid stops it.
      if ((pierces(p) || p.disc) && (o.kind === "crate" || o.kind === "wood")) {
        passThrough(ctx, p, o.id, o.kind);
        continue;
      }
      if (homing) {
        p.passed.push(o.id);
        continue;
      }
      blocked = o;
      // A line sticks to what stopped it.
      if (p.tether) stickLine(ctx, p, { kind: "obstacle", id: o.id });
      break;
    }
    if (blocked) {
      if (suspendDisc(ctx, p)) { p.x = x0; p.z = z0; continue; }
      burst(ctx, p, null);
      endProjectile(ctx, i, "blocked", blocked.kind);
      continue;
    }

    // An allied champion in its way: the shot leaves what it carries for allies on it, once, and flies on through
    // (or ends there: Projectile.stopsOnAlly).
    let stopped = false;
    if (p.throughAlly || p.allyCooldown > 0 || p.allyHeal > 0) {
      for (const a of state.units) {
        if (a.kind !== "champion" || a.team !== p.team || a.dead || a.inside >= 0 || a.id === p.owner || a.id === p.credit || p.helped.includes(a.id)) continue;
        if (Math.hypot(p.x - a.x, p.z - a.z) >= p.radius + a.radius) continue;
        if (p.throughAlly) applyStatuses(ctx, a, p.throughAlly, { source: credit ?? owner ?? null });
        if (p.allyHeal > 0 && state.phase === "fight") heal(ctx, a, p.allyHeal, credit ?? owner ?? null);
        // What the ally is waiting for comes that much sooner (ProjectileAbility.allyCooldown).
        if (p.allyCooldown > 0) for (const s of COOLDOWN_SLOTS) a.cooldowns[s] = Math.max(0, a.cooldowns[s] - p.allyCooldown);
        ctx.events.push({ t: "throughAlly", unit: a.id, x: a.x, z: a.z, abilityId: p.abilityId });
        addTone(ctx, p, a.id, a.x, a.z);
        for (const q of state.projectiles) if (q === p || (p.volley >= 0 && q.volley === p.volley)) q.helped.push(a.id);
        if (p.stopsOnAlly) {
          // On to the nearest enemy (ProjectileAbility.jump).
          if (p.chain) chainOn(ctx, p, a);
          else if (p.jump > 0) jumpToEnemy(ctx, p, a, owner ?? credit ?? null);
          stopped = true;
          break;
        }
      }
    }
    if (stopped) {
      endProjectile(ctx, i, "hit");
      continue;
    }

    // A shot only allies catch: the first allied champion it reaches takes it, and it touches nobody else.
    if (p.encore) {
      const thrower = owner?.kind === "champion" ? owner : null;
      const catcher = state.units.find(
        (a): a is ChampionUnit => a.kind === "champion" && a.team === p.team && onField(a) && a.id !== p.owner && Math.hypot(p.x - a.x, p.z - a.z) < p.radius + a.radius,
      );
      if (catcher) {
        giveBack(ctx, p, thrower, catcher, catcher.x, catcher.z);
        endProjectile(ctx, i, "hit");
        continue;
      }
      // One that hits enemies too goes on to them as any shot does (EncoreAbility.onEnemy).
      if (p.encore.enemyCooldown === undefined) continue;
    }

    const atEnd = p.disc && p.dist >= p.range - 1e-7;
    if (p.disc?.phase === "out" && p.disc.spec.repeatDamage !== undefined) {
      if (atEnd) suspendDisc(ctx, p);
      continue;
    }
    let hit = false;
    let stoppedByShield = false;
    let quillTarget: number | undefined;
    let struck: number | null = null;
    let dropped = false;
    for (const t of hittables(ctx, p.team)) {
      const key = t === "orb" ? -1 : t.id;
      // Already hit by another shot of its volley, or gone through by this one.
      if ((p.volley >= 0 && p.hits.includes(key)) || p.passed.includes(key)) continue;
      const pos = targetPos(ctx, t);
      if (Math.hypot(p.x - pos.x, p.z - pos.z) >= p.radius + pos.radius) continue;
      // Pulls drag the target to the caster, knockbacks push along the flight direction. Whichever shot of a volley
      // that shares its targets gets there first, the target is thrown straight away from where the volley was fired.
      // So is a shot whose shove fades with distance (a `falloff`), volley or not: its distance is measured from where it
      // was fired, or turned (stolenBy), and a turned one has no volley left.
      const fromMuzzle = p.volley >= 0 || !!p.onHit.knockback?.falloff;
      // A pull drags to the caster the way the shot came: back through the gates it went through (`via`).
      const origin = p.onHit.pull && owner ? owner : fromMuzzle ? { x: p.ox, z: p.oz } : { x: p.x - p.vx, z: p.z - p.vz };
      const via = p.gate ? { enter: p.gate.out, exit: p.gate.in } : undefined;
      // One quill a target from a whole spray: the first shot of the fan to land leaves it, for all of them.
      const noBarbs = p.barbed.includes(key);
      let onHit = p.pierced > 0 ? { ...p.onHit, damage: damageNow(p) } : p.onHit;
      // Of the shots of one press (a champion's and its doubles'), the first to arrive shoves; the rest only hit.
      // (Marked once the blow has landed: a shot that a parry turned shoved nobody, and leaves the shove to the next.)
      if (onHit.knockback && credit?.kind === "champion" && spiritHolds(state, credit, t, p.abilityId)) onHit = { ...onHit, knockback: undefined };
      const shoves = p.shove >= 0 && !!onHit.knockback && !p.shoved.includes(key);
      if (p.shove >= 0 && onHit.knockback && !shoves) {
        const { knockback: _spent, ...rest } = onHit;
        onHit = rest;
      }
      // A hook that throws over its caster hauls the orb past his side (as it does a crate): only a body is thrown.
      const over = p.hook && owner && t === "orb" ? p.onHit.knockback?.over : undefined;
      const repeat = p.disc?.spec.repeatDamage;
      if (repeat !== undefined && p.hits.includes(key)) onHit = { damage: repeat };
      if (p.boost) onHit = { ...onHit, damage: onHit.damage + p.boost.damage, ...(p.boost.status ? { status: [...(onHit.status ?? []), ...p.boost.status] } : {}) };
      const landed = applyOnHit(ctx, t, over === undefined ? onHit : { damage: onHit.damage }, owner ?? credit ?? null, origin.x, origin.z, { noBarbs, shot: true, directed: true, via, ...(p.abilityId ? { ability: p.abilityId, release: p.release } : {}) });
      if (landed && p.salvo >= 0 && p.volley < 0 && p.onHit.barbs) quillTarget = key;
      if (landed && owner?.kind === "champion" && owner.sewing) pinShot(ctx, owner, p, pos);
      if (landed && repeat !== undefined && p.salvo >= 0) {
        for (const q of state.projectiles) if (q.salvo === p.salvo && !q.hits.includes(key)) q.hits.push(key);
      }
      if (landed && shoves) for (const q of state.projectiles) if (q.shove === p.shove) q.shoved.push(key);
      // A tone of a tune (ProjectileAbility.melody).
      if (landed) addTone(ctx, p, key, pos.x, pos.z);
      // A run of hits on one enemy (ProjectileAbility.streak): this one counts.
      if (landed && t !== "orb" && credit?.kind === "champion") countStreak(ctx, credit, t, streakOfAbility(p.abilityId));
      // It keeps its champion's spirit out longer (the `spirit` command's `feed`).
      if (landed && credit?.kind === "champion") feedSpirit(state, credit, t, p.abilityId);
      // An encore that landed on an enemy: its button goes on that cooldown instead of its own.
      if (landed && p.encore?.enemyCooldown !== undefined && owner?.kind === "champion") {
        owner.cooldowns[p.encore.slot] = Math.min(owner.cooldowns[p.encore.slot], p.encore.enemyCooldown * state.tuning.cooldown);
      }
      if (landed && p.onHit.barbs && p.salvo >= 0 && !noBarbs) {
        for (const q of state.projectiles) if (q.salvo === p.salvo) q.barbed.push(key);
      }
      if (landed && over !== undefined && owner) {
        const haul = haulPast(owner, pos.x, pos.z, pos.radius, over);
        shoveOrb(ctx, haul.nx, haul.nz, haul.slide, credit ?? owner);
      }
      // The rest of its volley flies through whoever this one hit.
      if (p.volley >= 0) for (const q of state.projectiles) if (q.volley === p.volley && q !== p) q.hits.push(key);
      // A line that hit somebody reels its caster in to them.
      if (landed && p.tether) reelToTarget(ctx, p, t);
      // On to the most hurt ally (ProjectileAbility.jump): off an enemy champion (or what passes for one, a double) or the orb.
      if (landed && p.chain) chainOn(ctx, p, t);
      else if (landed && p.jump > 0 && (t === "orb" || seemsChampion(state, t))) jumpToAlly(ctx, p, t, credit ?? owner ?? null);
      // A piercing shot goes on through them; the next in its way is hit for less. A raised shield stops it.
      const shielded = !landed && t !== "orb" && t.kind === "champion" && inBlockArc(t, { from: origin });
      if ((pierces(p) || p.disc) && (!shielded || homing)) {
        passThrough(ctx, p, key);
        continue;
      }
      // Its owner's weapon falls before the shield: it is not spent on it.
      if (p.disc?.weapon && suspendDisc(ctx, p)) {
        dropped = true;
        break;
      }
      hit = true;
      stoppedByShield = shielded;
      struck = key;
      break;
    }
    if (dropped) continue;
    if (hit) {
      burst(ctx, p, struck);
      endProjectile(ctx, i, "hit", undefined, quillTarget, stoppedByShield);
    } else if (atEnd && homing) catchWeapon(ctx, i, wielder);
    else if (atEnd && !suspendDisc(ctx, p)) {
      catchDisc(ctx, p);
      endProjectile(ctx, i, "expired");
    }
  }
  // A thrown weapon that is gone (swallowed, turned by an enemy, its owner off the field) is in its owner's hand again.
  for (const u of state.units) if (u.kind === "champion" && u.unarmed && weaponIndex(state, u) < 0) delete u.unarmed;
}

/** The key a target goes by in a shot's lists and its events: a unit's id, or -1 for the orb (which belongs to no side). */
const targetKey = (t: Target): number => (t === "orb" ? -1 : t.id);

/**
 * A shot that jumps (ProjectileAbility.jump) landed on an enemy champion `from`, or on the orb (everyone's enemy,
 * docs/ARENAS.md): the allied champion within its jump of it who has lost the most of their health, its caster too,
 * gets what it gives allies.
 */
function jumpToAlly(ctx: Ctx, p: Projectile, from: Target, source: Unit | null): void {
  const { state } = ctx;
  // Only in a fight, its statuses as its heal.
  if (state.phase !== "fight") return;
  const at = targetPos(ctx, from);
  const lost = (u: ChampionUnit) => 1 - u.hp / u.maxHp;
  let to: ChampionUnit | null = null;
  for (const a of champions(state)) {
    if (a.team !== p.team || !onField(a) || Math.hypot(a.x - at.x, a.z - at.z) >= p.jump + a.radius) continue;
    if (!to || lost(a) > lost(to) || (lost(a) === lost(to) && Math.hypot(a.x - at.x, a.z - at.z) < Math.hypot(to.x - at.x, to.z - at.z))) to = a;
  }
  if (!to) return;
  if (p.throughAlly) applyStatuses(ctx, to, p.throughAlly, { source });
  if (p.allyHeal > 0) heal(ctx, to, p.allyHeal, source);
  ctx.events.push({ t: "shotJump", from: targetKey(from), to: to.id, ally: true, abilityId: p.abilityId ?? "" });
}

/**
 * A shot that jumps (ProjectileAbility.jump) stopped on ally `from`: the nearest enemy champion within its jump, or the
 * orb if it is nearer (everyone's enemy), takes its on-hit. A double passes for a champion here too (seemsChampion).
 */
function jumpToEnemy(ctx: Ctx, p: Projectile, from: ChampionUnit, source: Unit | null): void {
  let to: Target | null = null;
  let best = Infinity;
  for (const t of hittables(ctx, p.team)) {
    if (t !== "orb" && !seemsChampion(ctx.state, t)) continue;
    const pos = targetPos(ctx, t);
    const d = Math.hypot(pos.x - from.x, pos.z - from.z);
    if (d < p.jump + pos.radius && d < best) {
      to = t;
      best = d;
    }
  }
  if (!to) return;
  // (A shot still: a maw or a shield that answers a blow struck on it does not answer him.)
  if (applyOnHit(ctx, to, p.onHit, source, from.x, from.z, { shot: true, ...(p.abilityId ? { ability: p.abilityId, release: p.release } : {}) })) ctx.events.push({ t: "shotJump", from: from.id, to: targetKey(to), ally: false, abilityId: p.abilityId ?? "" });
}

/**
 * What such a shot takes for a friend of its own: a champion of its side. A companion never is one, not even its side's
 * effigy, which `hittables` holds as something to strike: what lands on it is done to the enemy it stands for (ADR 0033).
 */
const chainFriend = (p: Projectile, t: Target): t is ChampionUnit => t !== "orb" && t.kind === "champion" && t.team === p.team;

/**
 * A shot that goes on jumping (ChainSpec) has landed on `from`: on it goes, weaker, unless that was its last landing or
 * nobody is within its jump. To a champion of the other side if it can, one it has not struck yet before one it has;
 * else to the orb or a companion of the other side, else to somebody of the same side, those only once. Of friends the
 * one who has lost the most health, of enemies the nearest.
 */
function chainOn(ctx: Ctx, p: Projectile, from: Target): void {
  const { state } = ctx;
  const chain = p.chain!;
  const at = targetPos(ctx, from);
  const key = targetKey(from);
  const friend = chainFriend(p, from);
  const hit = p.hop?.hit ?? 1;
  ctx.events.push({ t: "chainHit", unit: p.credit, target: key, hit, ally: friend, x: at.x, z: at.z, abilityId: p.abilityId ?? "" });
  if (hit >= chain.hits || state.phase !== "fight") return;
  const struck = [...(p.hop?.struck ?? []), key];
  const far = (t: Target) => Math.hypot(targetPos(ctx, t).x - at.x, targetPos(ctx, t).z - at.z);
  const rankOf = (t: Target): number => {
    const k = targetKey(t);
    const across = chainFriend(p, t) !== friend;
    const fighter = t !== "orb" && seemsChampion(state, t);
    if (across && fighter) return struck.includes(k) ? 1 : 0;
    if (struck.includes(k)) return Infinity;
    return (across ? 2 : 3) + (fighter ? 0 : 0.5);
  };
  // The orb has no side: it is struck as an enemy is, and jumped to as one.
  const all: Target[] = [...hittables(ctx, p.team), ...champions(state).filter((a) => a.team === p.team && onField(a))];
  const near = all
    .filter((t) => targetKey(t) !== key && far(t) < p.jump + targetPos(ctx, t).radius)
    .map((t) => ({ t, rank: rankOf(t), by: chainFriend(p, t) ? t.hp / t.maxHp - 1 : far(t) }))
    .filter((c) => c.rank < Infinity)
    .sort((a, b) => a.rank - b.rank || a.by - b.by || targetKey(a.t) - targetKey(b.t));
  const to = near[0]?.t;
  if (!to) return;
  const aim = targetPos(ctx, to);
  const next: Projectile = {
    ...p,
    id: state.nextId++,
    x: at.x,
    z: at.z,
    vx: (aim.x - at.x) / chain.time,
    vz: (aim.z - at.z) / chain.time,
    dist: 0,
    age: 0,
    hits: [],
    helped: [],
    passed: [],
    onHit: { ...p.onHit, damage: Math.max(0, p.onHit.damage - chain.damageLoss) },
    allyHeal: Math.max(0, p.allyHeal - chain.healLoss),
    hop: { to: targetKey(to), left: chain.time, hit: hit + 1, struck },
  };
  state.projectiles.push(next);
  ctx.events.push({ t: "projectileSpawn", id: next.id, owner: next.owner, abilityId: next.abilityId, x: next.x, z: next.z });
  ctx.events.push({ t: "shotJump", from: key, to: targetKey(to), ally: chainFriend(p, to), abilityId: p.abilityId ?? "" });
}

/** One tick of a jump of such a shot: it follows whom it jumped to, and lands on them when its time is up, if they are there to be hit. */
function flyHop(ctx: Ctx, p: Projectile, index: number): void {
  const { state, dt } = ctx;
  const hop = p.hop!;
  const unit = hop.to === -1 ? null : unitById(state, hop.to);
  const to: Target | null = hop.to === -1 ? (state.orb.alive ? "orb" : null) : unit && onField(unit) ? unit : null;
  if (!to || state.phase !== "fight") return endProjectile(ctx, index, "expired");
  const at = targetPos(ctx, to);
  const k = Math.min(1, dt / hop.left);
  const dx = at.x - p.x;
  const dz = at.z - p.z;
  p.x += dx * k;
  p.z += dz * k;
  p.dist += Math.hypot(dx, dz) * k;
  // (Where it points while it flies; standing on the spot it keeps the way it had.)
  if (Math.hypot(dx, dz) > 1e-6) {
    p.vx = dx / hop.left;
    p.vz = dz / hop.left;
  }
  hop.left -= dt;
  // (Half a tick of slack: the time is a sum of ticks.)
  if (hop.left > dt / 2) return;
  p.x = at.x;
  p.z = at.z;
  const source = unitById(state, p.owner) ?? unitById(state, p.credit) ?? null;
  // (In the air or in immaterial frames too: help of its own side still lands, ADR 0047.)
  if (chainFriend(p, to)) {
    if (p.throughAlly) applyStatuses(ctx, to, p.throughAlly, { source });
    if (p.allyHeal > 0) heal(ctx, to, p.allyHeal, source);
    ctx.events.push({ t: "throughAlly", unit: to.id, x: to.x, z: to.z, abilityId: p.abilityId });
    chainOn(ctx, p, to);
    return endProjectile(ctx, index, "hit");
  }
  const last = hop.struck[hop.struck.length - 1]!;
  const from = last === -1 ? state.orb : (unitById(state, last) ?? p);
  // Out of reach by now (a leap, a blink): it is gone past them.
  if (!hittables(ctx, p.team).includes(to)) return endProjectile(ctx, index, "expired");
  if (applyOnHit(ctx, to, p.onHit, source, from.x, from.z, { shot: true, ...(p.abilityId ? { ability: p.abilityId, release: p.release } : {}) })) chainOn(ctx, p, to);
  endProjectile(ctx, index, "hit");
}

/**
 * A shot turned away by an enemy's deflect (NovaAbility.deflect) is theirs from then on, as if they had fired it from
 * where it turned: it flies on with what it carries (damage, shove, statuses) and hits their foes and what can be
 * broken, credited to them. What belonged to the shooter's side is dropped: what its companion or its firewall made
 * of it, what it would give the shooter's allies, the volley it shared targets with, whom it had already hit.
 */
export function stolenBy(ctx: Ctx, p: Projectile, by: Unit): void {
  p.disc = undefined;
  p.team = by.team;
  p.owner = by.id;
  p.release = -1; // A stolen shot belongs to neither player’s original attack.
  p.credit = creditOf(ctx.state, by)?.id ?? by.id;
  p.ox = p.x;
  p.oz = p.z;
  p.gate = null;
  p.hook = false;
  p.throughCompanion = null;
  p.kindle = null;
  p.boost = null;
  p.tether = null;
  p.throughAlly = null;
  p.allyCooldown = 0;
  p.allyHeal = 0;
  p.stopsOnAlly = false;
  p.jump = 0;
  p.chain = undefined;
  p.encore = null;
  p.volley = -1;
  p.salvo = -1;
  p.shove = -1;
  p.shoved = [];
  p.hits = [];
  p.barbed = [];
  p.passed = [];
  p.helped = [];
  p.tongue = undefined;
  p.rider = undefined;
}

/**
 * A well that is a gate of its owner's (GravityWellAbility.throughGate) swallows `p` while the owner's companion holds
 * its gate pair open: the shot comes out of the ring under the companion at once, flying on the way it flew, as the
 * owner's, with the range it had left. It is taken as having just come through, so that ring does not take it back.
 */
function passThroughGate(ctx: Ctx, w: GravityWell, p: Projectile): void {
  const { state } = ctx;
  const by = unitById(state, w.owner);
  const g = gateOf(state, w.owner);
  if (!by || by.dead || !g?.open) return;
  const out: Projectile = { ...p, id: state.nextId++, x: g.a.x, z: g.a.z, inPortal: true, passed: [], helped: [] };
  stolenBy(ctx, out, by);
  state.projectiles.push(out);
  ctx.events.push({ t: "projectileSpawn", id: out.id, owner: by.id, abilityId: out.abilityId, x: out.x, z: out.z });
  const speed = Math.hypot(out.vx, out.vz) || 1;
  ctx.events.push({ t: "wellPass", id: w.id, unit: by.id, x: out.x, z: out.z, dx: out.vx / speed, dz: out.vz / speed });
}

/**
 * A gravity well that gives back (GravityWellAbility.returns) closes: every shot it swallowed flies back out from
 * where it went in, the way it came, as its owner's (stolenBy), with its whole range before it again.
 */
export function returnShots(ctx: Ctx, w: GravityWell): void {
  const { state } = ctx;
  const by = unitById(state, w.owner);
  if (!by || w.kept.length === 0) return;
  for (const kept of w.kept) {
    const p: Projectile = { ...kept, id: state.nextId++, vx: -kept.vx, vz: -kept.vz, dist: 0, age: 0, inPortal: false };
    stolenBy(ctx, p, by);
    state.projectiles.push(p);
    ctx.events.push({ t: "projectileSpawn", id: p.id, owner: by.id, abilityId: p.abilityId, x: p.x, z: p.z });
  }
  ctx.events.push({ t: "wellReturn", id: w.id, unit: by.id, x: w.x, z: w.z, count: w.kept.length });
  w.kept = [];
}

/**
 * Creases waiting out their delay (FoldOverAbility), then folding over: every enemy champion on the ground beyond
 * the line, within its depth and its length, takes the fold's onHit and is put at its mirror image across the line.
 * A mirror place inside something solid: the nearest free place, and a slam on top. Who cannot be moved (unstoppable)
 * stays where it is; who leaps or floats is over it.
 */
function updateFolds(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.folds.length - 1; i >= 0; i--) {
    const f = state.folds[i]!;
    f.t += dt;
    if (f.t < f.delay) continue;
    state.folds.splice(i, 1);
    const owner = unitById(state, f.owner) ?? null;
    for (const t of state.units) {
      if (t.kind !== "champion" || t.team === f.team || t.dead || offGround(t)) continue;
      const along = (t.x - f.x) * f.ux + (t.z - f.z) * f.uz;
      const beyond = (t.x - f.x) * f.nx + (t.z - f.z) * f.nz;
      const pad = t.radius * rules.areaBodyFactor;
      if (Math.abs(along) >= f.halfLength + pad || beyond <= 0 || beyond >= f.depth + pad) continue;
      // The floor folds under it: a ground strike, from the nearest point of the crease.
      if (!applyOnHit(ctx, t, f.onHit, owner, t.x - f.nx * beyond, t.z - f.nz * beyond, { ground: true, metric: f.abilityId })) continue;
      if (t.dead || !movable(t)) continue;
      const from = { x: t.x, z: t.z };
      const mx = t.x - 2 * beyond * f.nx;
      const mz = t.z - 2 * beyond * f.nz;
      const solid = hitsSolid(state, mx, mz, t.radius, { skipUnitId: t.id });
      // What it would stand inside decides the landing as it decides the end of a shove (ADR 0029): stone slams, wood
      // gives; something hard wins over wood beside it. (The orb is solid, and is neither.)
      const inside = solid ? contactAt(state, mx, mz, t.radius, { skipUnitId: t.id, pick: "hardest" }) : null;
      const to = solid ? resolveSolid(state, mx, mz, t.radius, { skipUnitId: t.id }) : { x: mx, z: mz };
      t.x = to.x;
      t.z = to.z;
      t.mvx = t.mvz = 0;
      ctx.events.push({ t: "foldMove", unit: t.id, fromX: from.x, fromZ: from.z, toX: to.x, toZ: to.z, slam: !!inside && BODY_IMPACT[inside.body] === "slam" });
      if (inside) setDownImpact(ctx, t, inside, owner);
    }
    foldOrb(ctx, f, owner);
    ctx.events.push({ t: "foldBurst", id: f.id, unit: f.owner, x: f.x, z: f.z, ux: f.ux, uz: f.uz, nx: f.nx, nz: f.nz, halfLength: f.halfLength, depth: f.depth, abilityId: f.abilityId });
  }
}

/** The orb beyond a crease that folds over is struck as an enemy is and put at its mirror image, beside whatever stands there. */
function foldOrb(ctx: Ctx, f: MatchState["folds"][number], owner: Unit | null): void {
  const { state } = ctx;
  const orb = state.orb;
  if (!orb.alive) return;
  const along = (orb.x - f.x) * f.ux + (orb.z - f.z) * f.uz;
  const beyond = (orb.x - f.x) * f.nx + (orb.z - f.z) * f.nz;
  const pad = orb.radius * rules.areaBodyFactor;
  if (Math.abs(along) >= f.halfLength + pad || beyond <= 0 || beyond >= f.depth + pad) return;
  if (!applyOnHit(ctx, "orb", f.onHit, owner, orb.x - f.nx * beyond, orb.z - f.nz * beyond, { ground: true }) || !orb.alive) return;
  const to = resolveSolid(state, orb.x - 2 * beyond * f.nx, orb.z - 2 * beyond * f.nz, orb.radius, { skipOrb: true });
  orb.x = to.x;
  orb.z = to.z;
  orb.vx = orb.vz = 0;
}

/**
 * Traps on the floor (TrapAbility): each one ages; worn out, it is gone. Armed, the first enemy on the ground that steps
 * on it (a champion, a companion or the orb; not what flies or leaps, nor a body in its immaterial frames) takes its
 * onHit, from below, and it is gone.
 */
export function updateTraps(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.traps.length - 1; i >= 0; i--) {
    const t = state.traps[i]!;
    t.age += dt;
    if (t.age > t.armTime + t.duration) {
      state.traps.splice(i, 1);
      ctx.events.push({ t: "trapEnd", id: t.id, x: t.x, z: t.z, sprung: false, abilityId: t.abilityId });
      continue;
    }
    if (t.age < t.armTime || state.phase !== "fight") continue;
    // What can be struck (hittables: the orb too, not a body in its immaterial frames), and of it what is on the ground.
    const victim = hittables(ctx, t.team).find((h) => {
      const at = targetPos(ctx, h);
      return (h === "orb" || !isAirborne(state, h)) && Math.hypot(at.x - t.x, at.z - t.z) < t.radius + at.radius * rules.areaBodyFactor;
    });
    if (victim === undefined) continue;
    state.traps.splice(i, 1);
    ctx.events.push({ t: "trapEnd", id: t.id, x: t.x, z: t.z, sprung: true, abilityId: t.abilityId });
    applyOnHit(ctx, victim, t.onHit, unitById(state, t.owner) ?? null, t.x, t.z, { ground: true, ability: t.abilityId });
  }
}

export function updateGrounds(ctx: Ctx): void {
  const { state, dt } = ctx;
  updateFolds(ctx);
  for (let i = state.grounds.length - 1; i >= 0; i--) {
    const g = state.grounds[i]!;
    g.t += dt;
    if (g.t < g.delay) {
      // A whirl: enemies inside are dragged toward the middle until it goes off.
      if (g.drag > 0) {
        for (const t of state.units) {
          if (t.team === g.team || t.dead || !movable(t) || isAirborne(state, t)) continue;
          const dx = g.x - t.x;
          const dz = g.z - t.z;
          const d = Math.hypot(dx, dz);
          if (d >= g.radius + t.radius * rules.areaBodyFactor || d < DRAG_STOP) continue;
          // A light or adrift body is dragged in faster (rules.displacement).
          const move = Math.min(d - DRAG_STOP, g.drag * dragFactor(t) * dt);
          t.x += (dx / d) * move;
          t.z += (dz / d) * move;
        }
        // The orb belongs to no side: it is dragged in too.
        dragOrb(ctx, g.x, g.z, g.radius, g.drag, DRAG_STOP, unitById(state, g.owner) ?? null);
      }
      continue;
    }
    const owner = unitById(state, g.owner) ?? null;
    // Snapshot the bonus once, at detonation. Even a miss spends the light, never the lamp's health or duration.
    const ability = abilityById(g.abilityId);
    const pinCount = ability?.kind === "groundAoe" ? ability.plantPins : undefined;
    if (pinCount && owner?.kind === "champion") {
      plantPins(ctx, owner, g, g.radius, pinCount);
      ctx.events.push({ t: "stitch", unit: owner.id, phase: "pin", x: g.x, z: g.z });
    }
    const spendsLight = ability?.kind === "groundAoe" ? ability.spendsLight : undefined;
    let hit = g.onHit;
    if (spendsLight && owner?.kind === "champion" && state.phase === "fight") {
      const pet = companionOf(state, owner);
      const cmd = getChampion(owner.champion).companion?.command;
      if (pet && cmd?.kind === "lantern") {
        const charges = lanternCharges(pet, cmd, g);
        if (charges > 0) {
          hit = { ...hit, damage: hit.damage + charges * spendsLight };
          pet.light = cmd.light.base;
        }
      }
    }
    // Those it gave something to: a cloud it leaves gives the rest of them only (GroundAoeAbility.cloud).
    const touched: number[] = [];
    for (const t of hittables(ctx, g.team)) {
      const pos = targetPos(ctx, t);
      if (Math.hypot(pos.x - g.x, pos.z - g.z) >= g.radius + pos.radius * rules.areaBodyFactor) continue;
      // Exactly on the epicentre there is no radial vector. Throw along the cast instead.
      const origin = (spendsLight || (pinCount && hit.knockback)) && owner && pos.x === g.x && pos.z === g.z ? owner : g;
      if (applyOnHit(ctx, t, hit, owner, origin.x, origin.z, { ground: true, metric: g.abilityId, release: g.release })) touched.push(targetKey(t));
    }
    let resonant = false;
    if (ability?.kind === "groundAoe" && ability.spiritResonance && owner?.kind === "champion" && state.phase === "fight") {
      const host = spiritEnemyHost(state, owner);
      if (host && touched.includes(host.id)) {
        resonant = true;
        for (const slot of ability.spiritResonance.slots) {
          owner.cooldowns[slot] = Math.max(0, owner.cooldowns[slot] - ability.spiritResonance.cutCooldown);
        }
        if (ability.spiritResonance.energy) {
          owner.energy = Math.min(rules.energy.max, owner.energy + ability.spiritResonance.energy);
        }
      }
    }
    // Its own side inside, its caster too, gets what it carries for them (GroundAoeAbility.allies).
    if (g.allies && state.phase === "fight") {
      for (const t of champions(state)) {
        if (t.team !== g.team || !onField(t) || Math.hypot(t.x - g.x, t.z - g.z) >= g.radius + t.radius * rules.areaBodyFactor) continue;
        giveAllies(ctx, t, g.allies, owner);
        touched.push(t.id);
      }
      // Its caster's lantern hanging inside is fed (GroundAoeAbility.allies.feedsCompanion).
      const feeds = g.allies.feedsCompanion ?? 0;
      if (feeds > 0 && owner?.kind === "champion") {
        const pet = companionOf(state, owner);
        if (pet && !pet.dead && Math.hypot(pet.x - g.x, pet.z - g.z) < g.radius + pet.radius) for (let k = 0; k < feeds; k++) feedCompanion(ctx, owner);
      }
    }
    if (g.cloud > 0) spawnCloud(ctx, g, touched);
    damageStructuresInArea(ctx, g.x, g.z, g.radius, hit.damage, owner);
    if (g.cratePush && owner) pushCrates(ctx, g.x, g.z, g.radius, g.cratePush, owner);
    ctx.events.push({ t: "groundBurst", owner: g.owner, id: g.id, x: g.x, z: g.z, radius: g.radius, abilityId: g.abilityId, falling: g.falling, ...(resonant ? { resonant: true } : {}) });
    if (g.leaveZone) spawnZone(ctx, g.owner, g.team, g.x, g.z, g.leaveZone, g.abilityId);
    state.grounds.splice(i, 1);
  }
}

/** What a ground effect gives an allied champion (GroundAoeAbility.allies): its heal (the heal cap holds it) and its statuses. */
function giveAllies(ctx: Ctx, t: ChampionUnit, allies: NonNullable<GroundEffect["allies"]>, owner: Unit | null): void {
  if (allies.heal > 0) heal(ctx, t, allies.heal, owner);
  applyStatuses(ctx, t, allies.status, { source: owner });
}

/** The cloud a ground effect leaves where it went off (GroundAoeAbility.cloud); `touched`: those it gave to as it went off. */
function spawnCloud(ctx: Ctx, g: GroundEffect, touched: number[]): void {
  const cloud: Cloud = {
    id: ctx.state.nextId++,
    owner: g.owner,
    release: g.release,
    team: g.team,
    x: g.x,
    z: g.z,
    radius: g.radius,
    time: g.cloud,
    duration: g.cloud,
    onHit: g.onHit,
    allies: g.allies,
    touched,
    abilityId: g.abilityId,
  };
  ctx.state.clouds.push(cloud);
  // Those inside as it went off got theirs with the blast (the orb, -1, is no ally).
  for (const id of touched) {
    const u = id < 0 ? undefined : unitById(ctx.state, id);
    ctx.events.push({ t: "cloudTouch", id: cloud.id, unit: id, ally: !!u && u.team === g.team, x: g.x, z: g.z, radius: g.radius, abilityId: g.abilityId });
  }
}

/**
 * Clouds: whoever has come into one gets what it gives, once (an enemy its on-hit, an allied champion its gift for
 * allies), and keeps it when they step out; each goes when its time is up.
 */
export function updateClouds(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.clouds.length - 1; i >= 0; i--) {
    const c = state.clouds[i]!;
    c.time -= dt;
    // (A tolerance: the clock is a sum of fixed ticks.)
    if (c.time <= CLOUD_CLOCK_SLACK) {
      state.clouds.splice(i, 1);
      continue;
    }
    const owner = unitById(state, c.owner) ?? null;
    // The orb too (everyone's enemy): it takes what an enemy takes, once.
    for (const t of hittables(ctx, c.team)) {
      const key = targetKey(t);
      if (c.touched.includes(key)) continue;
      const pos = targetPos(ctx, t);
      if (Math.hypot(pos.x - c.x, pos.z - c.z) >= c.radius + pos.radius * rules.areaBodyFactor) continue;
      if (!applyOnHit(ctx, t, c.onHit, owner, c.x, c.z, { ground: true, metric: c.abilityId, release: c.release })) continue;
      c.touched.push(key);
      ctx.events.push({ t: "cloudTouch", id: c.id, unit: key, ally: false, x: c.x, z: c.z, radius: c.radius, abilityId: c.abilityId });
    }
    if (!c.allies || state.phase !== "fight") continue;
    for (const t of champions(state)) {
      if (t.team !== c.team || !onField(t) || c.touched.includes(t.id) || Math.hypot(t.x - c.x, t.z - c.z) >= c.radius + t.radius * rules.areaBodyFactor) continue;
      giveAllies(ctx, t, c.allies, owner);
      c.touched.push(t.id);
      ctx.events.push({ t: "cloudTouch", id: c.id, unit: t.id, ally: true, x: c.x, z: c.z, radius: c.radius, abilityId: c.abilityId });
    }
  }
}

export function spawnZone(ctx: Ctx, ownerId: number, team: 0 | 1, x: number, z: number, spec: ZoneSpec, abilityId: string): void {
  const id = ctx.state.nextId++;
  ctx.state.zones.push({
    id,
    owner: ownerId,
    team,
    x,
    z,
    radius: spec.radius,
    time: spec.duration,
    duration: spec.duration,
    tickInterval: spec.tickInterval,
    onTick: spec.onTick,
    color: spec.color,
    abilityId,
    ...(spec.independent ? { nextContact: {} } : {}),
    sink: spec.sink ?? null,
    inside: [],
    sunk: [],
  });
  ctx.events.push({ t: "zoneSpawn", id, x, z, radius: spec.radius, abilityId });
}

export function updateZones(ctx: Ctx): void {
  const { state, dt } = ctx;
  for (let i = state.zones.length - 1; i >= 0; i--) {
    const z = state.zones[i]!;
    z.time -= dt;
    if (z.time <= 0) state.zones.splice(i, 1);
    else if (z.sink) sinkInZone(ctx, z, z.sink);
  }
  for (const u of state.units) {
    if (u.dead || isAirborne(state, u)) continue;
    // One contact per target and field, independent of the fire damage timer. A field that gives its own side something
    // (FirewallAbility.allies) does it once for each allied champion too.
    for (const w of state.firewalls) {
      if (!w.touched || w.touched.includes(u.id)) continue;
      const ally = w.team === u.team;
      if (ally && (!w.allies || u.kind !== "champion" || !onField(u))) continue;
      if (firewallDistance(w, u.x, u.z) >= w.halfWidth + u.radius * rules.areaBodyFactor) continue;
      w.touched.push(u.id);
      if (ally) {
        applyStatuses(ctx, u, w.allies!, { source: unitById(state, w.owner) ?? null });
        continue;
      }
      applyOnHit(ctx, u, w.onTick, unitById(state, w.owner) ?? null, w.x, w.z, { ground: true, ability: w.abilityId });
    }
    // A firewall's stripe burns on its own clock, beside whatever zone the unit stands in.
    u.fireTick = Math.max(0, u.fireTick - dt);
    if (u.fireTick <= 0) {
      const fire = state.firewalls.find((w) => !w.touched && w.team !== u.team && firewallDistance(w, u.x, u.z) < w.halfWidth + u.radius * rules.areaBodyFactor);
      if (fire) {
        applyOnHit(ctx, u, fire.onTick, unitById(state, fire.owner) ?? null, fire.x, fire.z, { dot: true });
        u.fireTick = fire.tickInterval;
      }
    }
    u.hazardTick = Math.max(0, u.hazardTick - dt);

    // The worst zone the unit stands in ticks.
    let best: (typeof state.zones)[number] | null = null;
    for (const z of state.zones) {
      if (z.team === u.team) continue;
      if (Math.hypot(u.x - z.x, u.z - z.z) >= z.radius + u.radius * rules.areaBodyFactor) continue;
      if (z.nextContact) {
        if (u.kind === "champion" && z.time <= (z.nextContact[u.id] ?? z.duration) + 1e-9 &&
            applyOnHit(ctx, u, z.onTick, unitById(state, z.owner) ?? null, z.x, z.z, { ground: true, ability: z.abilityId }))
          z.nextContact[u.id] = z.time - z.tickInterval;
      } else if (u.hazardTick <= 0 && (!best || z.onTick.damage > best.onTick.damage)) best = z;
    }
    if (best) {
      applyOnHit(ctx, u, best.onTick, unitById(state, best.owner) ?? null, best.x, best.z, { dot: true, metric: best.abilityId });
      u.hazardTick = best.tickInterval;
    }
  }
  tickOrbInZones(ctx);
}

/**
 * A zone that sinks (ZoneSpec.sink): every unit of the other side standing in it on the ground counts its time in it
 * on end; stepping out (or leaping, or being swallowed) starts it over. At `after` seconds it sinks, once a zone.
 */
function sinkInZone(ctx: Ctx, z: HazardZone, sink: NonNullable<HazardZone["sink"]>): void {
  const { state, dt } = ctx;
  const now: HazardZone["inside"] = [];
  for (const u of state.units) {
    if (u.team === z.team || !onField(u) || isAirborne(state, u) || z.sunk.includes(u.id)) continue;
    if (Math.hypot(u.x - z.x, u.z - z.z) >= z.radius + u.radius * rules.areaBodyFactor) continue;
    const time = (z.inside.find((e) => e.unit === u.id)?.time ?? 0) + dt;
    if (time + 1e-9 < sink.after) {
      now.push({ unit: u.id, time });
      continue;
    }
    z.sunk.push(u.id);
    applyStatuses(ctx, u, sink.status, { source: unitById(state, z.owner) ?? null });
  }
  z.inside = now;
}

/** The orb belongs to no side: a firewall or a zone of either team burns it, on the orb's own clocks, as it does an enemy. */
function tickOrbInZones(ctx: Ctx): void {
  const { state, dt } = ctx;
  const orb = state.orb;
  if (!orb.alive) return;
  const pad = orb.radius * rules.areaBodyFactor;
  orb.fireTick = Math.max(0, orb.fireTick - dt);
  if (orb.fireTick <= 0) {
    const fire = state.firewalls.find((w) => !w.touched && firewallDistance(w, orb.x, orb.z) < w.halfWidth + pad);
    if (fire) {
      applyOnHit(ctx, "orb", fire.onTick, unitById(state, fire.owner) ?? null, fire.x, fire.z, { dot: true });
      orb.fireTick = fire.tickInterval;
    }
  }
  orb.hazardTick = Math.max(0, orb.hazardTick - dt);
  if (orb.hazardTick > 0 || !orb.alive) return;
  let best: (typeof state.zones)[number] | null = null;
  for (const z of state.zones) {
    if (z.nextContact || Math.hypot(orb.x - z.x, orb.z - z.z) >= z.radius + pad) continue;
    if (!best || z.onTick.damage > best.onTick.damage) best = z;
  }
  if (best) {
    applyOnHit(ctx, "orb", best.onTick, unitById(state, best.owner) ?? null, best.x, best.z, { dot: true, metric: best.abilityId });
    orb.hazardTick = best.tickInterval;
  }
}
