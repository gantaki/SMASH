// Per-tick champion update: timers, movement, casting, channelling, collisions.

import { ABILITY_SLOTS, arena, getChampion, rules, type Ability, type AbilitySlot, type OnHit } from "@smash/content";
import { abilityOf, chargeOf, dashVector, fire, isReady, rewindOf, shoot } from "./abilities.ts";
import { applyOnHit, damageStructuresInArea, dropCarried, heal, hittables, knock, moveForced, pushCrates, shoveOrb, targetPos } from "./combat.ts";
import { feedCompanion, launchCompanion, pushCompanion, ringCompanion, ripCompanion } from "./companions.ts";
import { flingOf, updateYank } from "./fling.ts";
import { hidden, scurryIntoJar } from "./jar.ts";
import { updateBlood } from "./blood.ts";
import { updateVein } from "./vein.ts";
import { lunging, updatePossess } from "./possess.ts";
import { updateMelody } from "./melody.ts";
import { carried, mouthMoveFactor, unloadRiders, updateMouth } from "./mouth.ts";
import type { Ctx } from "./context.ts";
import { spawnZoneOf, wallPenetration } from "./floor.ts";
import { hitsSolid, obstaclePenetration, resolveSolid } from "./geometry.ts";
import { contactAt } from "./solids.ts";
import { TICK_DT } from "./tick.ts";
import { angleDiff } from "./math.ts";
import { landOnTop, touchDown, updatePerch } from "./perch.ts";
import { runHuntWindows } from "./hunt.ts";
import { lyingWeapon, spawnFan, spawnProjectile, spawnZone, takeWeapon } from "./projectiles.ts";
import { surfaceAt } from "./surfaces.ts";
import { chargeShareOf, spotlightBlink, champions, companionOf, enemiesOf, holdCharge, kitAbility, liesAsCover, magazineOf, onField, unitById, type ChampionUnit, type Forced, type Unit } from "./state.ts";
import { powerReady, abilityBlocked, applyStatus, applyStatuses, blocked, cooldownRate, drivenWalk, endRoll, endMeltStatuses, hasStatus, runDownStatuses, stanceAbility, statusSpeedFactor, tickPeriodicStatuses, veilOf } from "./status.ts";

const DEG = Math.PI / 180;

/** Extra reach when a charge catches someone (numerical: bodies touch a little before their circles do at 20 m/s). */
const DASH_PAD = 0.2;

/** A volley shot is due when its timer is this close to zero (numerical: intervals are not whole numbers of ticks). */
const BURST_EPS = 1e-9;
/** The same for the end of a hold overhead (HeaveAbility). */
const HOLD_EPS = 1e-9;

const dec = (v: number, dt: number): number => (v > dt ? v - dt : 0);

/** Everything that changes how fast a champion walks: its wind-up, slow and haste, its stance, its channel. */
function speedMultiplier(u: ChampionUnit): number {
  let m = 1;
  if (u.cast) {
    const a = abilityOf(u, u.cast.slot);
    const power = a?.kind === "smash" && powerReady(u) ? a.empoweredMoveMultiplier : undefined;
    m *= power ?? a?.castMoveMultiplier ?? 1;
  } else if (u.burst) m *= abilityOf(u, u.burst.slot)?.castMoveMultiplier ?? 1;
  m *= statusSpeedFactor(u);
  m *= stanceAbility(u, "counter")?.moveMultiplier ?? 1;
  if (u.channel) {
    const a = abilityOf(u, u.channel.slot);
    if (a?.kind === "channel") m *= a.moveMultiplier;
  }
  m *= stanceAbility(u, "hover")?.moveMultiplier ?? 1;
  m *= veilOf(u)?.moveMultiplier ?? 1;
  if (u.fakeOut) {
    const a = abilityOf(u, u.fakeOut.slot);
    if (a?.kind === "fakeOut") m *= a.moveMultiplier;
  }
  m *= stanceAbility(u, "bristle")?.moveMultiplier ?? 1;
  m *= stanceAbility(u, "block")?.moveMultiplier ?? 1;
  m *= mouthMoveFactor(u);
  if (u.melt) {
    const a = abilityOf(u, u.melt.slot);
    if (a?.kind === "melt") m *= a.moveMultiplier;
  }
  if (u.heave) {
    const a = abilityOf(u, u.heave.slot);
    if (a?.kind === "heave") m *= a.moveMultiplier;
  }
  if (u.yank) m *= flingOf(u, u.yank.slot, u.yank.ex)?.latchMoveMultiplier ?? 1;
  return m;
}

/** Moves the movement velocity toward the desired one. Near-instant by design: see rules.movement. */
function walk(ctx: Ctx, u: ChampionUnit): void {
  const { tuning } = ctx.state;
  const surface = surfaceAt(ctx.state, u.x, u.z);
  const top = rules.movement.speed * tuning.moveSpeed * surface.speed;
  const speed = top * speedMultiplier(u);
  // A status can walk the champion for its player (a fear: away from whoever caused it).
  const move = drivenWalk(ctx.state, u) ?? u.move;
  const tx = move.x * speed;
  const tz = move.z * speed;
  const dx = tx - u.mvx;
  const dz = tz - u.mvz;
  const delta = Math.hypot(dx, dz);
  const stopping = tx === 0 && tz === 0;
  // Ice: slow to get going and slow to stop.
  const time = (stopping ? tuning.decelTime : tuning.accelTime) * surface.traction;
  // A full reversal is twice the distance in velocity space but should not take twice as long.
  const reversing = tx * u.mvx + tz * u.mvz < 0;
  const maxDelta = time > 0 ? ((reversing ? 2 : 1) * top * ctx.dt) / time : Infinity;
  if (delta <= maxDelta) {
    u.mvx = tx;
    u.mvz = tz;
  } else {
    u.mvx += (dx / delta) * maxDelta;
    u.mvz += (dz / delta) * maxDelta;
  }
  u.x += u.mvx * ctx.dt;
  u.z += u.mvz * ctx.dt;
}

/** Holds a champion inside its team's spawn zone (rules.spawnZone): at its edge it slides along it. */
function keepInSpawnZone(ctx: Ctx, u: ChampionUnit): void {
  const zone = spawnZoneOf(ctx.state, u.team);
  if (!zone) return;
  const dx = u.x - zone.x;
  const dz = u.z - zone.z;
  const d = Math.hypot(dx, dz);
  const r = zone.radius - u.radius;
  if (d <= r || d < 1e-9) return;
  u.x = zone.x + (dx / d) * r;
  u.z = zone.z + (dz / d) * r;
  // What is left of its pace runs along the edge, not into it.
  const nx = dx / d;
  const nz = dz / d;
  const out = u.mvx * nx + u.mvz * nz;
  if (out > 0) {
    u.mvx -= out * nx;
    u.mvz -= out * nz;
  }
}

/**
 * Down off a jump pad (rules.jumpPad): the enemies and the orb close by are struck and shoved away from where it lands,
 * a slam or a bump if something stops them, and the crates and barrels there sent off.
 */
function padLanding(ctx: Ctx, u: ChampionUnit): void {
  const { radius, onHit, cratePush } = rules.jumpPad;
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - u.x, pos.z - u.z) < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, onHit, u, u.x, u.z, { ground: true });
  }
  pushCrates(ctx, u.x, u.z, radius, cratePush, u);
  ctx.events.push({ t: "padLand", unit: u.id, x: u.x, z: u.z, radius });
}

const mix = (from: number, to: number, k: number): number => from + (to - from) * k;

/** A blow `k` of the way from its middle's to its edge's (LeapAbility.landing.edge): its damage and its shove. */
function betweenHits(middle: OnHit, edge: OnHit, k: number): OnHit {
  const a = middle.knockback;
  const b = edge.knockback;
  return {
    ...middle,
    damage: mix(middle.damage, edge.damage, k),
    ...(a && b ? { knockback: { ...a, distance: mix(a.distance, b.distance, k), duration: mix(a.duration, b.duration, k) } } : {}),
  };
}

function land(ctx: Ctx, u: ChampionUnit, leap: NonNullable<ChampionUnit["leap"]>): void {
  // A jump pad sets one down with its shove; an ally thrown by an ability (pad, not jumpPad) without a blow.
  if (leap.pad) {
    if (leap.jumpPad && ctx.state.phase === "fight") padLanding(ctx, u);
    return;
  }
  const a = abilityOf(u, leap.slot);
  // A vault out of a struck counter (CounterAbility.vault) comes down without a blow, its strike empowered.
  if (a?.kind === "counter" && a.vault) return touchDown(ctx, u, true, a.id);
  if (a?.kind !== "leap") return;
  // Down on a stake's top (LeapAbility.ontoTop): he perches there, no blow; the landing is when he comes off it.
  if (landOnTop(ctx, u, leap, a)) return;
  // The second leap of a recast is a way out: no blow, unless the leap says so. It is a landing all the same, and gives
  // what the recast says it does (by default nothing: Atrax's way out does not arm his next strike).
  const landed = leap.second ? a.recast?.landed : a.landed;
  if (leap.second && !a.recast?.blow) return touchDown(ctx, u, landed, a.id);
  const { radius, cratePush } = a.landing;
  // Off a wall, the landing also leaves what the leap says (LeapAbility.offWall).
  const onHit = leap.offWall && a.offWall ? { ...a.landing.onHit, status: [...(a.landing.onHit.status ?? []), ...a.offWall.status] } : a.landing.onHit;
  // Thinner toward its edge, if it is (LeapAbility.landing.edge).
  const edge = a.landing.edge;
  const thinned = (d: number): number => (edge ? Math.max(0, Math.min(1, (d - edge.from) / (radius - edge.from))) : 0);
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    const d = Math.hypot(pos.x - u.x, pos.z - u.z);
    if (d < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, edge ? betweenHits(onHit, edge.onHit, thinned(d)) : onHit, u, u.x, u.z, { ground: true, metric: a.id });
  }
  damageStructuresInArea(ctx, u.x, u.z, radius, edge ? (d) => mix(onHit.damage, edge.onHit.damage, thinned(d)) : onHit.damage, u);
  if (cratePush) pushCrates(ctx, u.x, u.z, radius, cratePush, u);
  // What the landing carries for its side: the caster (an ally of its own) and every ally in the circle.
  if ((a.landing.allies || a.landing.heal) && ctx.state.phase === "fight") {
    const beside = ctx.state.units.filter((t) => t.kind === "champion" && t.team === u.team && t !== u && onField(t) && Math.hypot(t.x - u.x, t.z - u.z) < radius + t.radius * rules.areaBodyFactor);
    for (const t of beside) {
      if (a.landing.heal) heal(ctx, t, mix(a.landing.heal, edge?.heal ?? a.landing.heal, thinned(Math.hypot(t.x - u.x, t.z - u.z))), u, leap.slot);
    }
    for (const t of [u, ...beside]) applyStatuses(ctx, t, a.landing.allies, { source: u });
  }
  // Down beside its own standing fork: it rings (LeapAbility.ringsCompanion).
  if (a.ringsCompanion) {
    const pet = companionOf(ctx.state, u);
    if (pet && !pet.dead && Math.hypot(pet.x - u.x, pet.z - u.z) < a.ringsCompanion + pet.radius) ringCompanion(ctx, u);
  }
  ctx.events.push({ t: "leapLand", unit: u.id, x: u.x, z: u.z, radius, abilityId: a.id });
  if (a.landed) touchDown(ctx, u, landed, a.id);
}

/** Where a sample of a champion's history is kept to: the centimetre (it travels in every snapshot). */
const PAST_GRID = 100;

/**
 * A champion's short history (ChampionUnit.past), on a team with an undo (RewindAbility): a sample every
 * `sampleInterval` of it, no further back than its `seconds`. The oldest one kept is what the undo goes back to.
 */
function remember(ctx: Ctx, u: ChampionUnit): void {
  const a = rewindOf(ctx.state, u.team);
  if (!a) return;
  if (ctx.state.tick % Math.max(1, Math.round(a.sampleInterval / ctx.dt)) !== 0) return;
  u.past.push({ x: Math.round(u.x * PAST_GRID) / PAST_GRID, z: Math.round(u.z * PAST_GRID) / PAST_GRID, hp: u.hp, healCap: u.healCap });
  const keep = Math.round(a.seconds / a.sampleInterval) + 1;
  if (u.past.length > keep) u.past.splice(0, u.past.length - keep);
}

/** One tick of a charge: move, catch the first enemy in the way and carry it along, stop at anything solid. */
function charge(ctx: Ctx, u: ChampionUnit): void {
  const D = u.dash!;
  const a = abilityOf(u, D.slot);
  if (a?.kind !== "dash") {
    u.dash = null;
    return;
  }
  const { state } = ctx;
  // The last step is cut to what is left, so the charge ends exactly where it was aimed.
  const dt = Math.min(ctx.dt, D.time);
  u.x += D.vx * dt;
  u.z += D.vz * dt;
  D.time -= ctx.dt;
  const speed = Math.hypot(D.vx, D.vz);
  const dx = D.vx / speed;
  const dz = D.vz / speed;
  if (!D.hit) {
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      if (Math.hypot(pos.x - u.x, pos.z - u.z) >= u.radius + pos.radius + DASH_PAD) continue;
      // A charge that throws (DashAbility.onHit, `knockback.over`): it stops at the first body it meets, the orb
      // included, and the blow throws it over the charger.
      if (a.onHit.knockback?.over !== undefined) {
        D.hit = true;
        if (applyOnHit(ctx, t, a.onHit, u, u.x, u.z, { directed: true, pierces: true, ability: a.id }) && t !== "orb") {
          ctx.events.push({ t: "dashHit", unit: u.id, target: t.id, abilityId: a.id });
        }
        u.dash = null;
        return;
      }
      // Carried at the charge's own speed to where it ends, and a little further.
      const left = Math.max(0, D.time);
      const beyond = a.carry?.beyond ?? 0;
      const carry = speed * left + beyond;
      if (t === "orb") {
        // The orb is sent sliding as far, once; it is no catch: the charge goes on for the first body in its way.
        if (!D.orb && applyOnHit(ctx, t, a.onHit, u, u.x - dx, u.z - dz, { directed: true })) shoveOrb(ctx, dx, dz, carry * rules.orbPush.distanceFactor, u);
        D.orb = true;
        continue;
      }
      D.hit = true;
      if (applyOnHit(ctx, t, a.onHit, u, u.x - dx, u.z - dz, { directed: true, pierces: true, ability: a.id })) {
        knock(ctx, t, dx, dz, carry, left + beyond / speed, u, a.carry?.slamStun, a.carry?.slamDamage, true);
        ctx.events.push({ t: "dashHit", unit: u.id, target: t.id, abilityId: a.id });
      }
      break;
    }
  }
  // A counter may have stunned the charger just now.
  if (!u.dash) return;
  // Into his own companion lying as cover: it is sent rolling along the charge, and the charge ends there, like a
  // cue ball that has passed everything on.
  const pet = a.companionPush ? companionOf(state, u) : undefined;
  if (pet && liesAsCover(pet) && (pet.x - u.x) * dx + (pet.z - u.z) * dz > 0 && Math.hypot(pet.x - u.x, pet.z - u.z) < u.radius + pet.radius + DASH_PAD) {
    if (pushCompanion(ctx, u, dx, dz, a.companionPush!)) {
      u.dash = null;
      return;
    }
  }
  let blocked = !!wallPenetration(ctx.state, u.x, u.z, arena.wallMargin);
  for (const o of state.obstacles) {
    if (!obstaclePenetration(o, u.x, u.z, u.radius)) continue;
    if (o.kind === "crate" && a.cratePush) {
      o.vx = dx * a.cratePush;
      o.vz = dz * a.cratePush;
      o.pusher = u.id;
      o.pusherTeam = u.team;
    } else blocked = true;
  }
  if (D.time <= 0 || blocked) u.dash = null;
}

/** The orb's mark in a slide's list of what it shoved (ScurryAbility.shoves). */
const SHOVED_ORB = -1;

/**
 * A slide that shoves (ScurryAbility.shoves): whoever of the other side it reaches, and the orb, are thrown away from
 * its line, once a slide; a crate it runs into is sent off sideways. Someone right on the line goes to the slide's left.
 */
function shoveAside(ctx: Ctx, u: ChampionUnit, S: NonNullable<ChampionUnit["scurry"]>, shoves: { onHit: OnHit; cratePush: number }): void {
  if (ctx.state.phase !== "fight") return;
  const speed = Math.hypot(S.vx, S.vz);
  if (speed < 1e-6) return;
  const dx = S.vx / speed;
  const dz = S.vz / speed;
  // Away from the line: the part of (x, z) - u across the slide, or its left when there is none.
  const aside = (x: number, z: number) => {
    const rx = x - u.x;
    const rz = z - u.z;
    const along = rx * dx + rz * dz;
    let px = rx - along * dx;
    let pz = rz - along * dz;
    const pl = Math.hypot(px, pz);
    if (pl < 0.05) {
      px = -dz;
      pz = dx;
    } else {
      px /= pl;
      pz /= pl;
    }
    return { x: px, z: pz };
  };
  const shoved = (S.shoved ??= []);
  for (const t of hittables(ctx, u.team)) {
    const id = t === "orb" ? SHOVED_ORB : t.id;
    if (shoved.includes(id)) continue;
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - u.x, pos.z - u.z) >= u.radius + pos.radius + DASH_PAD) continue;
    shoved.push(id);
    const n = aside(pos.x, pos.z);
    applyOnHit(ctx, t, shoves.onHit, u, pos.x - n.x, pos.z - n.z, { directed: true });
  }
  for (const o of ctx.state.obstacles) {
    if (o.kind !== "crate" || !o.alive || !obstaclePenetration(o, u.x, u.z, u.radius + DASH_PAD)) continue;
    const n = aside(o.x, o.z);
    o.vx = n.x * shoves.cratePush;
    o.vz = n.z * shoves.cratePush;
    o.pusher = u.id;
    o.pusherTeam = u.team;
  }
}

/** What a dash through its caster's own weapon goes by in `gaveBack` and `passed` (a unit goes by its id). */
const WEAPON = -2;

/**
 * A dash that goes through bodies (ScurryAbility.through): each enemy, the orb and a companion of theirs takes the blow,
 * each ally (and its caster's own weapon lying) heals the two of them and gives the dash back; its caster's own
 * companion standing is only healed. Once a dash each.
 */
function passThrough(ctx: Ctx, u: ChampionUnit, S: NonNullable<ChampionUnit["scurry"]>, a: Extract<Ability, { kind: "scurry" }>): void {
  const spec = a.through;
  if (!spec || ctx.state.phase !== "fight") return;
  const passed = (S.passed ??= []);
  const touches = (x: number, z: number, radius: number): boolean => Math.hypot(x - u.x, z - u.z) < u.radius + radius + DASH_PAD;
  const speed = Math.hypot(S.vx, S.vz) || 1;
  for (const t of hittables(ctx, u.team)) {
    const id = t === "orb" ? SHOVED_ORB : t.id;
    const pos = targetPos(ctx, t);
    if (passed.includes(id) || !touches(pos.x, pos.z, pos.radius)) continue;
    passed.push(id);
    ctx.events.push({ t: "passThrough", unit: u.id, target: id, who: "foe", again: false, x: pos.x, z: pos.z, abilityId: a.id });
    applyOnHit(ctx, t, spec.onHit, u, pos.x - S.vx / speed, pos.z - S.vz / speed, { ability: a.id });
    if (spec.empowers) u.weapon.power = S.slot;
  }
  const pet = spec.companion ? companionOf(ctx.state, u) : undefined;
  const friends = champions(ctx.state).filter((t) => t !== u && t.team === u.team && onField(t));
  if (pet && onField(pet) && pet.mode === "stand" && !passed.includes(pet.id) && touches(pet.x, pet.z, pet.radius)) {
    passed.push(pet.id);
    heal(ctx, pet, spec.allies.heal, u);
    ctx.events.push({ t: "passThrough", unit: u.id, target: pet.id, who: "companion", again: false, x: pet.x, z: pet.z, abilityId: a.id });
  }
  const thrown = spec.weapon ? lyingWeapon(ctx.state, u) : undefined;
  const friendly: { id: number; x: number; z: number; radius: number; unit?: ChampionUnit }[] = friends.map((t) => ({ id: t.id, x: t.x, z: t.z, radius: t.radius, unit: t }));
  if (thrown) friendly.push({ id: WEAPON, x: thrown.x, z: thrown.z, radius: thrown.radius });
  for (const { unit: t, ...f } of friendly) {
    if (passed.includes(f.id) || !touches(f.x, f.z, f.radius)) continue;
    // Its caster is healed with the first of them only.
    const first = !passed.includes(u.id);
    passed.push(f.id, ...(first ? [u.id] : []));
    for (const who of [t, first ? u : undefined]) {
      if (!who) continue;
      heal(ctx, who, spec.allies.heal, u);
      applyStatuses(ctx, who, spec.allies.status, { source: u });
    }
    const lately = (u.gaveBack ??= []);
    const again = !lately.some((g) => g.id === f.id);
    if (again) {
      lately.push({ id: f.id, time: spec.again.wait });
      u.cooldowns[S.slot] = 0;
    }
    if (spec.empowers) u.weapon.power = S.slot;
    ctx.events.push({ t: "passThrough", unit: u.id, target: f.id, who: t ? "ally" : "weapon", again, x: f.x, z: f.z, abilityId: a.id });
    if (!t) takeWeapon(ctx, u);
  }
}

/** In the middle of a dash that goes through bodies (ScurryAbility.through): the orb and resting cover are not in its way. */
function passesBodies(u: ChampionUnit): boolean {
  const a = u.scurry ? abilityOf(u, u.scurry.slot) : undefined;
  return a?.kind === "scurry" && !!a.through;
}

/** What stops a slide that shoves: the wall, anything solid but a crate (it is shoved off), resting cover. Not the orb. */
function slideBlocked(ctx: Ctx, u: ChampionUnit): boolean {
  return !!contactAt(ctx.state, u.x, u.z, u.radius, { skipUnitId: u.id, skipMovable: true });
}

/**
 * One tick of an agile scurry: moves fast, slips past champions, leaves trail zones, stops at solid hits. The slide
 * back of a recoil (RecoilAbility) is the same motion without a trail.
 */
function scurry(ctx: Ctx, u: ChampionUnit): void {
  const S = u.scurry!;
  const a = abilityOf(u, S.slot);
  // (A split double's owner slides on its command's key: the same motion, without a trail.)
  if (a?.kind !== "scurry" && a?.kind !== "recoil" && a?.kind !== "companionCommand") {
    u.scurry = null;
    return;
  }
  const { state } = ctx;
  const dt = Math.min(ctx.dt, S.time);
  u.x += S.vx * dt;
  u.z += S.vz * dt;
  S.time -= ctx.dt;
  const shoves = a.kind === "scurry" ? a.shoves : undefined;
  if (shoves) shoveAside(ctx, u, S, shoves);
  if (a.kind === "scurry" && a.through) {
    passThrough(ctx, u, S, a);
    if (u.scurry !== S) return;
  }
  // Into its own jar standing in the way: in it goes, before the jar stops it as anything solid would (jar.ts).
  if (a.kind === "scurry" && a.hidesInCompanion && scurryIntoJar(ctx, u, S.slot)) return;
  // One that goes through bodies (ScurryAbility.through) goes through the orb and what lies as cover too.
  const skipBodies = passesBodies(u);
  if (shoves ? slideBlocked(ctx, u) : hitsSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id, skipBodies })) {
    const resolved = resolveSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id, skipBodies });
    u.x = resolved.x;
    u.z = resolved.z;
    u.scurry = null;
    return;
  }
  if (a.kind === "scurry" && a.trail && a.trail.count > 1 && S.total > 0) {
    const progress = (S.total - Math.max(0, S.time)) / S.total;
    const target = Math.min(a.trail.count, 1 + Math.floor(progress * (a.trail.count - 1) + 1e-6));
    while (S.dropped < target) {
      spawnZone(ctx, u.id, u.team, u.x, u.z, a.trail.zone, a.id);
      S.dropped++;
    }
  }
  // Through its own companion's well, carried on further, once.
  if (a.kind === "scurry" && a.companionCarry && !S.carried) {
    const pet = companionOf(state, u);
    const cmd = pet && !pet.dead && pet.mode === "well" ? getChampion(u.champion).companion?.command : undefined;
    if (pet && cmd?.kind === "well" && Math.hypot(u.x - pet.x, u.z - pet.z) < cmd.radius) {
      S.carried = true;
      const speed = Math.hypot(S.vx, S.vz);
      if (speed > 1e-6) S.time = Math.max(0, S.time) + a.companionCarry / speed;
      ctx.events.push({ t: "companionCarry", unit: u.id, x: u.x, z: u.z });
    }
  }
  // A slide held to go on ends when its key is let go of, once its shortest slide is over (ScurryAbility.held).
  if (S.least !== undefined && S.total - S.time >= S.least - 1e-9 && !u.held.includes(S.slot)) S.time = 0;
  if (S.time <= 0) u.scurry = null;
}

/**
 * One tick of a roll (RollAbility): the spin on the spot, then the run. The first enemy in the way is thrown on and
 * the roll ends there; so it does at anything solid (a crate is sent off), and where its distance is covered.
 */
function roll(ctx: Ctx, u: ChampionUnit): void {
  const R = u.roll!;
  const a = abilityOf(u, R.slot);
  if (a?.kind !== "roll") return endRoll(ctx, u);
  const { state } = ctx;
  if (R.phase === "spin") {
    R.time -= ctx.dt;
    if (R.time > 0) return;
    // Pinned while it spun up: it spins out where it is.
    if (blocked(u, "move")) return endRoll(ctx, u);
    const { vx, vz, total } = dashVector(ctx.state, u, a.minRange, a.maxRange, a.duration);
    // The same roll going on (presentation follows it as one action), now on its way.
    R.phase = "go";
    R.time = total;
    R.vx = vx;
    R.vz = vz;
    u.face = Math.atan2(vx, vz);
    ctx.events.push({ t: "rollGo", unit: u.id, x: u.x, z: u.z, toX: u.x + vx * total, toZ: u.z + vz * total, abilityId: a.id });
    return;
  }
  // The last step is cut to what is left, so the roll ends exactly where it was aimed.
  const dt = Math.min(ctx.dt, R.time);
  u.x += R.vx * dt;
  u.z += R.vz * dt;
  R.time -= ctx.dt;
  const speed = Math.hypot(R.vx, R.vz);
  const dx = R.vx / speed;
  const dz = R.vz / speed;
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - u.x, pos.z - u.z) >= u.radius + pos.radius + DASH_PAD) continue;
    // Thrown the way the ball rolls.
    if (applyOnHit(ctx, t, a.onHit, u, pos.x - dx, pos.z - dz, { directed: true }) && t !== "orb") ctx.events.push({ t: "rollHit", unit: u.id, target: t.id, abilityId: a.id });
    return endRoll(ctx, u);
  }
  // Into his own companion lying as cover: it goes off ahead of the roll, and the roll carries on behind it.
  const pet = a.launchCompanion ? companionOf(state, u) : undefined;
  if (pet && liesAsCover(pet) && (pet.x - u.x) * dx + (pet.z - u.z) * dz > 0 && Math.hypot(pet.x - u.x, pet.z - u.z) < u.radius + pet.radius + DASH_PAD) {
    launchCompanion(ctx, u, dx, dz);
  }
  if (hitsSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id })) {
    for (const o of state.obstacles) {
      if (o.kind !== "crate" || !o.alive || !a.cratePush || !obstaclePenetration(o, u.x, u.z, u.radius)) continue;
      o.vx = dx * a.cratePush;
      o.vz = dz * a.cratePush;
      o.pusher = u.id;
      o.pusherTeam = u.team;
    }
    const resolved = resolveSolid(state, u.x, u.z, u.radius, { skipUnitId: u.id });
    u.x = resolved.x;
    u.z = resolved.z;
    return endRoll(ctx, u);
  }
  if (R.time <= 0) endRoll(ctx, u);
}

/** A bristling champion answers a hit in its guarded arc (combat.ts sets `pending`) with a volley along its facing. */
function retaliate(ctx: Ctx, u: ChampionUnit): void {
  const a = stanceAbility(u, "bristle");
  if (!a) {
    u.retaliate.pending = false;
    u.retaliate.timer = 0;
    return;
  }
  u.retaliate.timer = dec(u.retaliate.timer, ctx.dt);
  if (!u.retaliate.pending || u.retaliate.timer > 0 || ctx.state.phase !== "fight") return;
  u.retaliate.pending = false;
  u.retaliate.timer = a.retaliate.interval;
  const dx = Math.sin(u.face);
  const dz = Math.cos(u.face);
  const opts = { offset: rules.projectile.muzzleOffset, abilityId: a.id };
  if (a.retaliate.fan) spawnFan(ctx, u, a.retaliate.projectile, a.retaliate.fan, dx, dz, opts);
  else spawnProjectile(ctx, u, a.retaliate.projectile, dx, dz, opts);
  ctx.events.push({ t: "retaliate", unit: u.id, x: u.x, z: u.z, aimX: u.x + dx, aimZ: u.z + dz, abilityId: a.id });
}

/** Braced: the time runs down, then everything around is thrown back. */
function brace(ctx: Ctx, u: ChampionUnit): void {
  const b = u.brace!;
  const a = abilityOf(u, b.slot);
  b.time -= ctx.dt;
  if (a?.kind !== "brace") u.brace = null;
  if (b.time > 0 || a?.kind !== "brace") return;
  u.brace = null;
  if (a.empowerOnBreak) return;
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - u.x, pos.z - u.z) < a.radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, a.onHit, u, u.x, u.z);
  }
  damageStructuresInArea(ctx, u.x, u.z, a.radius, a.onHit.damage, u);
  if (a.cratePush) pushCrates(ctx, u.x, u.z, a.radius, a.cratePush, u);
  ctx.events.push({ t: "nova", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
}

/**
 * Melted (MeltAbility): the time runs down, then she rises: beside her companion if it is out and near enough
 * (`companionRise`), else where she crawled to; whoever of the other side stands within reach takes the rise's touch.
 */
function melt(ctx: Ctx, u: ChampionUnit): void {
  const m = u.melt!;
  const a = abilityOf(u, m.slot);
  m.time -= ctx.dt;
  if (a?.kind !== "melt") u.melt = null;
  // (Half a tick of slack: 0.9 s is not a whole number of ticks in floating point.)
  if (m.time > TICK_DT / 2 || a?.kind !== "melt") return;
  u.melt = null;
  // What going under put on her lasts as long as the melt: re-formed early (MeltAbility.recastAfter), it comes off too.
  endMeltStatuses(ctx, u, m.slot, "expired");
  if (ctx.state.phase !== "fight") return;
  const pet = a.companionRise !== undefined ? companionOf(ctx.state, u) : undefined;
  const atCompanion = !!pet && !pet.dead && Math.hypot(pet.x - u.x, pet.z - u.z) <= a.companionRise!;
  if (pet && atCompanion) {
    const p = resolveSolid(ctx.state, pet.x, pet.z, u.radius, { skipUnitId: u.id });
    ctx.events.push({ t: "blink", unit: u.id, fromX: u.x, fromZ: u.z, toX: p.x, toZ: p.z });
    u.x = p.x;
    u.z = p.z;
    u.mvx = u.mvz = 0;
  }
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - u.x, pos.z - u.z) < a.radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, a.onRise, u, u.x, u.z, { ground: true });
  }
  if (a.onRise.damage > 0) damageStructuresInArea(ctx, u.x, u.z, a.radius, a.onRise.damage, u);
  ctx.events.push({ t: "rise", unit: u.id, x: u.x, z: u.z, radius: a.radius, atCompanion, abilityId: a.id });
}

/**
 * One tick of a catch held overhead (HeaveAbility): it rides where he is, and when the hold is over it is thrown along
 * his aim as it is at that moment. A catch that died, or is no longer in his hands, ends the hold without a throw.
 */
function heave(ctx: Ctx, u: ChampionUnit): void {
  const H = u.heave!;
  const a = abilityOf(u, H.slot);
  const t = unitById(ctx.state, H.target);
  if (a?.kind !== "heave" || !t || t.dead || t.forced?.kind !== "carry" || t.forced.source !== u.id) return dropCarried(ctx, u);
  t.x = u.x;
  t.z = u.z;
  H.time -= ctx.dt;
  if (H.time > HOLD_EPS) return;
  u.heave = null;
  t.forced = null;
  // Where he aims now (his facing when the cursor is on top of him).
  const ax = u.aim.x - u.x;
  const az = u.aim.z - u.z;
  const ad = Math.hypot(ax, az);
  const dx = ad > 0.05 ? ax / ad : Math.sin(u.face);
  const dz = ad > 0.05 ? az / ad : Math.cos(u.face);
  u.face = Math.atan2(dx, dz);
  ctx.events.push({ t: "heaveThrow", unit: u.id, target: t.id, x: u.x, z: u.z, dx, dz, abilityId: a.id });
  // Thrown out of his hands: it leaves from where he stands, and does not push him back as it goes.
  if (!applyOnHit(ctx, t, a.onHit, u, t.x - dx, t.z - dz, { directed: true, metric: a.id })) return;
  const thrown: Forced | null = (t as { forced: Forced | null }).forced;
  if (thrown) thrown.through = u.id;
}

/**
 * The rest of a volley (ProjectileAbility.burst). A stun or forced movement cuts it short, as it cancels a wind-up; a
 * weak shove does not (rules.impact.minShove).
 */
function volley(ctx: Ctx, u: ChampionUnit): void {
  const b = u.burst!;
  const a = abilityOf(u, b.slot);
  if (a?.kind !== "projectile" || !a.burst || abilityBlocked(u, b.slot, a) || (u.forced && !u.forced.weak) || ctx.state.phase !== "fight") {
    u.burst = null;
    return;
  }
  b.timer -= ctx.dt;
  while (b.left > 0 && b.timer <= BURST_EPS) {
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    if (Math.hypot(dx, dz) > 0.01) u.face = Math.atan2(dx, dz);
    // The last one out may land a blow of its own (three to pin, the fourth throws).
    shoot(ctx, u, a, b.left === 1 ? a.burst.last : undefined);
    ctx.events.push({ t: "burstShot", shot: a.burst.count - b.left + 1, unit: u.id, slot: b.slot, abilityId: a.id, aimX: u.aim.x, aimZ: u.aim.z });
    b.left--;
    b.timer += a.burst.interval;
  }
  if (b.left <= 0) u.burst = null;
}

/**
 * The drum of the basic attack (ProjectileAbility.magazine): full again when its reload is over, and topped up when
 * it has been left alone for a while with rounds missing.
 */
function magazine(ctx: Ctx, u: ChampionUnit): void {
  const mag = magazineOf(u.champion);
  if (!mag || u.ammo >= mag.rounds) return;
  if (u.ammo <= 0) {
    if (!hasStatus(u, "reload")) {
      u.ammo = mag.rounds;
      ctx.events.push({ t: "magazineFull", unit: u.id, idle: false });
    }
    return;
  }
  // A wind-up of the basic attack is a shot on its way, not a pause.
  if (u.cast?.slot === "primary") return;
  u.ammoIdle += ctx.dt;
  if (u.ammoIdle >= mag.idle) {
    u.ammo = mag.rounds;
    ctx.events.push({ t: "magazineFull", unit: u.id, idle: true });
  }
}

/**
 * The basic attack's own rhythm (ChampionUnit.weapon): a chain left alone for longer than its window starts over; a
 * strike that charges by itself (SmashAbility.charges) charges while it is not charged.
 */
function weapon(ctx: Ctx, u: ChampionUnit): void {
  const a = abilityOf(u, "primary");
  const w = u.weapon;
  // (Not during a swing's own wind-up: a swing started inside the window lands the chain's blow, as its weapon showed.)
  if (a?.kind === "cone" && a.combo && w.chain > 0 && u.cast?.slot !== "primary" && (w.idle += ctx.dt) > a.combo.window) w.chain = 0;
  // (Not during its own wind-up: a blow started plain lands plain, and what its telegraph showed.)
  if (a?.kind !== "smash" || !a.charges || powerReady(u) || u.cast?.slot === "primary") return;
  w.charge = Math.min(a.charges.every, w.charge + ctx.dt);
  if (w.charge >= a.charges.every - 1e-9) {
    w.power = "primary";
    w.charge = 0;
  }
}

/**
 * A button with charges (AbilityCommon.uses) whose clock has run out gets one back, and the clock starts again for
 * the next one while any is still spent. Whatever ran the clock out (its own time, a Note, a button given back) gives
 * back one charge.
 */
function recharge(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): void {
  u.spent[slot] -= 1;
  const a = kitAbility(u, slot);
  if (u.spent[slot] > 0 && a) u.cooldowns[slot] = a.cooldown * ctx.state.tuning.cooldown;
}

export function updateChampion(ctx: Ctx, u: ChampionUnit): void {
  const { state, dt } = ctx;
  // What changes how fast its cooldowns run (tempo, lento) changes all of them, an EX's own as well.
  for (const s of ABILITY_SLOTS) {
    const pace = dt * cooldownRate(u, s);
    u.cooldowns[s] = dec(u.cooldowns[s], pace);
    u.exCooldowns[s] = dec(u.exCooldowns[s], pace);
    if (u.chargeLocks?.[s]) u.chargeLocks[s] = dec(u.chargeLocks[s]!, pace);
    if (u.spent[s] > 0 && u.cooldowns[s] <= 0) recharge(ctx, u, s);
  }
  if (u.gaveBack) u.gaveBack = u.gaveBack.filter((g) => (g.time -= dt) > 1e-9);
  u.recovery = dec(u.recovery, dt);
  u.cancelLock = dec(u.cancelLock, dt);
  u.mirrors = dec(u.mirrors, dt);
  // A fake-out that nothing struck runs out.
  if (u.fakeOut && (u.fakeOut.time -= dt) <= 0) u.fakeOut = null;
  // Back in full after a way out with frames after it (ImmaterialSpec.after). (Half a tick of slack: 0.3 s is not a
  // whole number of ticks in floating point.)
  if (u.reappear && (u.reappear.time -= dt) <= TICK_DT / 2) u.reappear = null;
  runDownStatuses(ctx, u);
  // A line on its own companion: let go of, or swung round at the end of the latch (CompanionInteraction `fling`).
  updateYank(ctx, u, (owner, pet, spec, slot, ex) => ripCompanion(ctx, owner, pet, spec, slot, ex));
  if (!u.dead && state.phase === "fight") magazine(ctx, u);
  if (!u.dead && state.phase === "fight") weapon(ctx, u);
  if (!u.dead && state.phase === "fight") updateMelody(ctx, u);
  if (!u.dead && state.phase === "fight") updateBlood(ctx, u);
  updateVein(ctx, u);
  if (u.dead) {
    u.burst = null;
    u.weapon.chain = 0;
    u.melody.hits = 0;
    u.deadTime += dt;
    u.mvx = u.mvz = 0;
    return;
  }
  const fight = state.phase === "fight";
  if (fight) {
    // Before anything this tick does to it: where it stands and what it has, for an undo to go back to.
    remember(ctx, u);
    tickPeriodicStatuses(ctx, u);
    if (u.dead) return;
  }
  // Inside another unit (swallowed, or hidden in its own jar): it goes where its holder goes and does nothing of its own.
  if (u.inside >= 0) {
    if (u.hide) hidden(ctx, u);
    else if (u.possess) updatePossess(ctx, u);
    else carried(ctx, u);
    return;
  }

  if (u.forced) {
    u.mvx = u.mvz = 0;
    moveForced(ctx, u);
    if (u.dead) return;
  } else if (u.leap) {
    const L = u.leap;
    L.t += dt;
    const k = Math.min(1, L.t / L.duration);
    u.x = L.x0 + (L.x1 - L.x0) * k;
    u.z = L.z0 + (L.z1 - L.z0) * k;
    if (k >= 1) {
      u.leap = null;
      land(ctx, u, L);
      // Whoever rode the leap in its mouth steps out beside it (LeapAbility.hitch).
      unloadRiders(ctx, u, L, true);
    }
  } else if (u.dash) {
    charge(ctx, u);
  } else if (u.scurry) {
    scurry(ctx, u);
  } else if (u.possess) {
    updatePossess(ctx, u);
    // It went in, and does nothing more of its own this tick.
    if (u.inside >= 0) return;
  } else if (u.roll) {
    u.mvx = u.mvz = 0;
    roll(ctx, u);
  } else if (spotlightBlink(u)) {
    u.mvx = u.mvz = 0;
  } else if (!blocked(u, "move") && fight && !u.brace) {
    walk(ctx, u);
  } else if (state.phase === "countdown") {
    // The countdown: walking (and aiming) is free inside the team's spawn zone, nothing else is.
    walk(ctx, u);
    keepInSpawnZone(ctx, u);
  } else {
    u.mvx = u.mvz = 0;
  }
  if (u.dead) return;
  // A line that has reeled it in, a perch that is over, a recast window (perch.ts).
  updatePerch(ctx, u);
  // A whistle (hunt.ts).
  runHuntWindows(ctx, u);
  if (u.brace) brace(ctx, u);
  if (u.melt) melt(ctx, u);
  if (u.heave) heave(ctx, u);
  retaliate(ctx, u);
  if (u.maw || u.mouth) updateMouth(ctx, u);
  if (u.dead) return;

  if (u.burst) volley(ctx, u);

  if (u.cast) {
    const c = u.cast;
    const blink = spotlightBlink(u);
    const elapsed = c.total - c.time;
    c.time -= dt;
    if (blink?.spotlight) {
      const fade = c.total - blink.spotlight.hidden;
      if ((elapsed === 0 || elapsed < fade - 1e-9) && elapsed + dt >= fade - 1e-9)
        spawnZone(ctx, u.id, u.team, u.x, u.z, blink.spotlight, blink.id);
      if (c.time < 1e-9) c.time = 0;
    }
    // Held to charge (ChargeSpec): the hold grows while the key is down; the wind-up goes on while it does, to the
    // full charge, and it is over once both are.
    const spec = c.charge ? chargeOf(abilityOf(u, c.slot)!) : undefined;
    // (Not scaled by the range's wind-up slider: at 0% every tap would go its whole length.)
    const time = spec?.time ?? 0;
    const charging = !!c.charge && holdCharge(c.charge, u.held.includes(c.slot), time, dt);
    // Under a weak shove (the only forced movement a wind-up lives through) it goes off once the shove is over, held
    // at its end meanwhile.
    if (u.forced && !c.charge) c.time = Math.max(0, c.time);
    if (c.time <= 0 && !charging && !u.forced) {
      const slot = c.slot;
      u.chargeShare = c.charge ? chargeShareOf(c.charge, time) : 1;
      if (c.heavy) u.weapon.power = "primary";
      u.cast = null;
      fire(ctx, u, slot);
      // A valid press in the last quarter-second of a wind-up survives its mandatory recovery.
      // No extension for another active phase (flight, volley, channel) or an unpaid button.
      if (u.buffer.length && u.recovery > 0 && !u.burst && !u.channel && !u.leap && !u.dash && !u.scurry && !u.heave) {
        const readyTick = state.tick + 1 + Math.ceil(u.recovery / dt - 1e-9);
        for (const b of u.buffer) {
          if (b.until > state.tick && isReady(u, b.slot, b.ex)) b.until = Math.max(b.until, readyTick);
        }
      }
    }
  }

  if (u.channel) {
    const c = u.channel;
    const a = abilityOf(u, c.slot);
    if (a?.kind !== "channel") u.channel = null;
    else {
      c.time -= dt;
      c.tick -= dt;
      if (c.tick <= 0) {
        c.tick += a.tickInterval;
        for (const t of hittables(ctx, u.team)) {
          const pos = targetPos(ctx, t);
          if (Math.hypot(pos.x - u.x, pos.z - u.z) < a.radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, a.onTick, u, u.x, u.z, { metric: a.id });
        }
        damageStructuresInArea(ctx, u.x, u.z, a.radius, a.onTick.damage, u, false);
        // Its own side inside the circle, the caster included: what each tick leaves on allies.
        if (a.allyTick) {
          for (const t of state.units) {
            if (t.kind !== "champion" || t.team !== u.team || t.dead) continue;
            if (Math.hypot(t.x - u.x, t.z - u.z) < a.radius + t.radius * rules.areaBodyFactor) applyStatuses(ctx, t, a.allyTick, { source: u, slot: c.slot });
          }
        }
        // Its lantern inside the circle is fed by every tick.
        if (a.feedsCompanion) {
          const pet = companionOf(state, u);
          if (pet && !pet.dead && Math.hypot(pet.x - u.x, pet.z - u.z) < a.radius + pet.radius) feedCompanion(ctx, u);
        }
        ctx.events.push({ t: "channelTick", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
      }
      if (c.time <= 0) {
        // Run its whole length: what is still inside takes its end (ChannelAbility.finale).
        if (a.finale) {
          for (const t of hittables(ctx, u.team)) {
            const pos = targetPos(ctx, t);
            if (Math.hypot(pos.x - u.x, pos.z - u.z) < a.radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, a.finale, u, u.x, u.z, { metric: a.id });
          }
          damageStructuresInArea(ctx, u.x, u.z, a.radius, a.finale.damage, u);
          ctx.events.push({ t: "nova", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
        }
        u.channel = null;
        ctx.events.push({ t: "channelEnd", unit: u.id });
      }
    }
  }

  const driven = u.forced || u.dead ? null : drivenWalk(state, u);
  if (driven && (driven.x !== 0 || driven.z !== 0)) {
    // Walked by a status, it looks where it is going, not where its player aims.
    u.face += angleDiff(Math.atan2(driven.x, driven.z), u.face) * Math.min(1, dt * state.tuning.turnRate);
  } else if (!blocked(u, "turn")) {
    const ax = u.aim.x - u.x;
    const az = u.aim.z - u.z;
    if (Math.hypot(ax, az) > 0.05) {
      const want = angleDiff(Math.atan2(ax, az), u.face);
      const stance = stanceAbility(u, "bristle") ?? stanceAbility(u, "block");
      if (stance) {
        // Bristling or behind a shield, it turns at a steady, slow rate: the guarded side can be walked round.
        const max = stance.turnRateDeg * DEG * dt;
        u.face += Math.max(-max, Math.min(max, want));
      } else {
        const rate = u.cast ? state.tuning.castTurnRate : state.tuning.turnRate;
        u.face += want * Math.min(1, dt * rate);
      }
    }
  }
}

/** Pushes a unit out of obstacles, the orb, resting cover companions, and the arena wall. */
export function pushOut(ctx: Ctx, t: Unit): void {
  // A flying champion passes over crates and low barriers; what is tall enough to block sight still stops it.
  const skipLow = hasStatus(t, "hover");
  const slide = t.kind === "champion" && t.scurry ? abilityOf(t, t.scurry.slot) : undefined;
  const shoving = slide?.kind === "scurry" && !!slide.shoves;
  const p = resolveSolid(ctx.state, t.x, t.z, t.radius, { skipLow, skipUnitId: t.id, shoving, skipBodies: t.kind === "champion" && passesBodies(t) });
  t.x = p.x;
  t.z = p.z;
}

/** Champions push each other apart and everybody is kept out of solid things. Airborne champions are skipped. */
export function collide(ctx: Ctx): void {
  // (Nor one up on a perch, which stays where its line took it.)
  const list = ctx.state.units.filter((u): u is ChampionUnit => u.kind === "champion" && !u.dead && u.inside < 0 && !u.leap && !u.perch && !spotlightBlink(u));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!;
      const b = list[j]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const m = a.radius + b.radius;
      // A body thrown over another passes it.
      const over = a.forced?.through === b.id || b.forced?.through === a.id;
      // (A melted champion is a puddle on the floor: it slips past the others as a scurry does.)
      if (!a.scurry && !b.scurry && !lunging(a) && !lunging(b) && !a.melt && !b.melt && !over && d < m && d > 1e-4) {
        // Each gives way by half; a braced champion does not give way at all.
        const fixed = (a.brace ? 1 : 0) + (b.brace ? 1 : 0);
        const ka = a.brace ? 0 : fixed ? 1 : 0.5;
        const kb = b.brace ? 0 : fixed ? 1 : 0.5;
        a.x -= (dx / d) * (m - d) * ka;
        a.z -= (dz / d) * (m - d) * ka;
        b.x += (dx / d) * (m - d) * kb;
        b.z += (dz / d) * (m - d) * kb;
      }
    }
  }
  for (const u of list) pushOut(ctx, u);
}
