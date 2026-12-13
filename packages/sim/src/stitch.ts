// Pins and threads live on their owner. Only plain coordinates and ids survive between ticks.
import { rules, type AbilitySlot, type BlinkAbility, type GroundAoeAbility, type OnHit } from "@smash/content";
import { applyOnHit, damageObstacle, hittables, targetPos } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { hitsSolid, placeCircle, reach, segmentHitsObstacle } from "./geometry.ts";
import { add, clamp, distance, dot, normalize, scale, segmentDistance, sub, type Vec2 } from "./math.ts";
import { abilityOf, companionOf, kitAbility, liesAsCover, onField, unitById, type ChampionUnit, type MatchState, type Projectile } from "./state.ts";
import { rollCrateTo } from "./surfaces.ts";
import { canReceive, removeStatus, statusOf } from "./status.ts";

type Pin = Vec2 & { id: number; left: number };
type Window = { slot: AbilitySlot; left: number };
export interface Sewing {
  pins: Pin[];
  knot?: Window & { target: number; limit: number };
  trip?: Window & { from: Vec2; to: Vec2 };
  seam?: Window & { anchor: Vec2; bends: number[] };
  draw?: Vec2[];
  pattern?: Window & { points: Vec2[] };
  pull?: Window & { points: Vec2[]; to: Vec2; ordinary: number; returning: boolean };
}

const point = (p: Vec2): Vec2 => ({ x: p.x, z: p.z });
function post(state: MatchState, u: ChampionUnit) {
  const pet = companionOf(state, u);
  return pet && liesAsCover(pet) ? pet : undefined;
}

function plant(ctx: Ctx, u: ChampionUnit, p: Vec2) {
  const a = kitAbility(u, "primary");
  if (!u.sewing || a?.kind !== "projectile" || !a.needle || u.dead) return;
  const pins = u.sewing.pins;
  if (pins.length >= a.needle.limit) pins.shift();
  pins.push({ ...point(p), id: ctx.state.nextId++, left: a.needle.duration });
}

// Walk in steps smaller than the needle so a push cannot skip over a wall.
function beyond(state: MatchState, p: Projectile, start: Vec2, length: number) {
  const dir = normalize({ x: p.vx, z: p.vz });
  const count = Math.ceil(length / Math.max(0.05, p.radius));
  let end = point(start);
  for (let i = 1; i <= count; i++) {
    const q = add(start, scale(dir, length * i / count));
    if (hitsSolid(state, q.x, q.z, p.radius, { skipOrb: true })) break;
    end = q;
  }
  return end;
}

export function pinShot(ctx: Ctx, u: ChampionUnit, p: Projectile, victim?: Vec2) {
  const a = kitAbility(u, "primary");
  if (a?.kind !== "projectile" || !a.needle || a.id !== p.abilityId) return;
  const overshoot = Math.max(0, p.dist - p.range);
  const end = sub(p, scale({ x: p.vx, z: p.vz }, overshoot / p.speed));
  plant(ctx, u, victim ? beyond(ctx.state, p, victim, a.needle.distance) : reach(ctx.state, u, end, distance(u, end)));
}

export function pushPins(ctx: Ctx, u: ChampionUnit, p: Projectile, from: Vec2) {
  const a = kitAbility(u, "primary");
  if (a?.kind !== "projectile" || !a.needle || a.id !== p.abilityId) return;
  for (const pin of u.sewing!.pins) {
    // A projectile can catch up to a pin it just nudged. Record the contact only once.
    if (p.hits.includes(pin.id) || segmentDistance(pin, from, p) > a.needle.radius + p.radius) continue;
    p.hits.push(pin.id);
    Object.assign(pin, beyond(ctx.state, p, pin, a.needle.push));
  }
}

export function stepTarget(state: MatchState, u: ChampionUnit, spec: NonNullable<BlinkAbility["needleStep"]>) {
  const pet = spec.viaCompanion ? post(state, u) : undefined;
  const candidates = [...(u.sewing?.pins ?? []), ...(pet ? [pet] : [])];
  const pick = candidates.filter(p => distance(u, p) <= spec.range && distance(u.aim, p) <= spec.snap)
    .sort((a, b) => distance(u.aim, a) - distance(u.aim, b))[0];
  if (!pick) return;
  const dest = pick === pet ? add(pet, scale(normalize(sub(u, pet)), u.radius + pet.radius)) : pick;
  const p = placeCircle(state, dest, u.radius, undefined, q => distance(u, q) <= spec.range + 1e-4);
  if (p) return { ...point(p), folded: false, pin: pick === pet ? undefined : pick.id };
}

export function swapPin(u: ChampionUnit, to: Vec2, id: number, slot: AbilitySlot, duration: number) {
  const s = u.sewing;
  const pin = s?.pins.find(p => p.id === id);
  if (!s || !pin) return;
  Object.assign(pin, point(u));
  s.trip = { slot, left: duration, from: point(u), to: point(to) };
}

type Line = [Vec2, Vec2];
function chain(points: Vec2[], closed = false): Line[] {
  const lines: Line[] = [];
  for (let i = 1; i < points.length; i++) lines.push([points[i - 1]!, points[i]!]);
  if (closed && points.length) lines.push([points[points.length - 1]!, points[0]!]);
  return lines;
}

// Keep the bends on the live pins so moving or spending one immediately changes the same path the client sees.
export function seamPath(state: MatchState, u: ChampionUnit): Vec2[] {
  const s = u.sewing;
  if (!s?.seam) return [];
  const pet = post(state, u);
  const path: Vec2[] = [s.seam.anchor];
  for (const id of s.seam.bends) {
    const p = pet?.id === id ? pet : s.pins.find(p => p.id === id);
    if (p) path.push(p);
  }
  return [...path, u];
}

function catchPins(state: MatchState, u: ChampionUnit, a: GroundAoeAbility) {
  const s = u.sewing!;
  const seam = s.seam!;
  const pet = a.seam!.viaCompanion ? post(state, u) : undefined;
  const path = seamPath(state, u);
  seam.bends = seam.bends.filter(id => id === pet?.id || s.pins.some(p => p.id === id));
  let last = path[path.length - 2]!;
  const choices = [...s.pins, ...(pet ? [pet] : [])].sort((p, q) => distance(last, p) - distance(last, q));
  for (const pin of choices) {
    if (seam.bends.includes(pin.id) || segmentDistance(pin, last, u) > a.radius) continue;
    if (pin !== pet && seam.bends.filter(id => id !== pet?.id).length >= a.seam!.bends) continue;
    seam.bends.push(pin.id);
    last = pin;
  }
}

function nearest(p: Vec2, [a, b]: Line) {
  const ab = sub(b, a);
  const d = dot(ab, ab);
  return d ? add(a, scale(ab, clamp(dot(sub(p, a), ab) / d, 0, 1))) : a;
}

function closestPoint(p: Vec2, hits: Line[]) {
  let best = nearest(p, hits[0]!);
  for (let i = 1; i < hits.length; i++) {
    const q = nearest(p, hits[i]!);
    if (distance(q, p) < distance(best, p)) best = q;
  }
  return best;
}

// Resolve simultaneous crossings once per body. Only the outgoing pull can apply weaken.
function strike(ctx: Ctx, u: ChampionUnit, a: GroundAoeAbility, lines: Line[], returning = false) {
  const max = a.embroidery?.maxHits ?? (a.unravel ? lines.length : 1);
  const damage = returning ? a.unravel!.returnCompanion!.damage : a.onHit.damage;
  for (const t of hittables(ctx, u.team)) {
    const p = targetPos(ctx, t);
    const hits = lines.filter(([x, y]) => segmentDistance(p, x, y) <= a.radius + p.radius * rules.areaBodyFactor);
    if (!hits.length) continue;
    let origin = hits[0]![0];
    const hit: OnHit = { ...a.onHit, damage: damage * Math.min(max, hits.length) };
    if (a.embroidery) origin = closestPoint(p, hits);
    if (!returning && a.unravel && hits.length >= a.unravel.hits) hit.status = [a.unravel.status];
    const spend = a.seam && t !== "orb" && statusOf(t, "weaken") && canReceive(t, "silence");
    if (a.seam && spend) {
      origin = lines[0]![0];
      hit.status = [{ id: "silence", duration: a.seam.silence }];
      hit.pull = { stopDistance: Math.max(0, distance(p, origin) - a.seam.distance), duration: a.seam.pullDuration };
    }
    const landed = applyOnHit(ctx, t, hit, u, origin.x, origin.z, { ground: true, ability: a.id });
    if (landed && spend) removeStatus(ctx, t, "weaken", "consumed");
  }
  for (const o of ctx.state.obstacles) {
    if (!o.alive) continue;
    const hits = lines.filter(([x, y]) => segmentHitsObstacle(o, x, y, a.radius));
    if (!hits.length) continue;
    const origin = a.embroidery ? closestPoint(o, hits) : hits[0]![0];
    damageObstacle(ctx, o, damage * Math.min(max, hits.length), { by: u, x: origin.x, z: origin.z });
    if (a.onHit.pull && o.alive && o.kind === "crate") {
      rollCrateTo(ctx.state, o, origin, a.onHit.pull.stopDistance);
      o.pusher = u.id;
      o.pusherTeam = u.team;
    }
  }
}

export function closeSeam(ctx: Ctx, u: ChampionUnit, a: GroundAoeAbility) {
  catchPins(ctx.state, u, a);
  strike(ctx, u, a, chain(seamPath(ctx.state, u)));
  delete u.sewing!.seam;
}

export function startThreads(ctx: Ctx, u: ChampionUnit, a: GroundAoeAbility, slot: AbilitySlot, to: Vec2) {
  const s = u.sewing;
  if (!s) return false;
  const window = { slot, left: a.delay };
  if (a.unravel) {
    const points = s.pins.splice(0).map(point);
    const ordinary = points.length;
    if (a.unravel.extras) {
      const dir = normalize(sub(to, u));
      for (const side of [-1, 1]) {
        const aim = add(to, scale({ x: dir.z, z: -dir.x }, side * a.unravel.distance));
        points.push(reach(ctx.state, to, aim, a.unravel.distance));
      }
    }
    s.pull = { ...window, points, ordinary, to, returning: false };
  } else if (a.seam) {
    s.seam = { ...window, anchor: to, bends: [] };
    catchPins(ctx.state, u, a);
  } else if (a.embroidery) {
    const points = s.draw ?? [];
    while (points.length < a.embroidery.count) points.push(point(to));
    s.pattern = { ...window, points };
    delete s.draw;
  } else return false;
  return true;
}

export function updateStitches(ctx: Ctx) {
  const { state, dt } = ctx;
  for (const u of state.units) {
    if (u.kind !== "champion" || !u.sewing) continue;
    const s = u.sewing;
    if (u.dead) {
      if (s.pins.length || s.knot || s.trip || s.seam || s.pattern || s.pull || s.draw) u.sewing = { pins: [] };
      continue;
    }
    for (let i = s.pins.length - 1; i >= 0; i--) if ((s.pins[i]!.left -= dt) <= 0) s.pins.splice(i, 1);
    const c = u.cast;
    const cast = c && abilityOf(u, c.slot);
    if (c && cast?.kind === "groundAoe" && cast.embroidery) {
      const pts = s.draw ??= [];
      const count = cast.embroidery.count;
      while (pts.length < count - 1 && c.total - c.time + 1e-8 >= c.total * (pts.length + 1) / count)
        pts.push(reach(state, u, u.aim, cast.maxRange));
    } else delete s.draw;
    const { knot, trip, seam, pattern, pull } = s;
    if (knot) {
      const t = unitById(state, knot.target);
      const a = abilityOf(u, knot.slot);
      if (!t || !onField(t) || !onField(u) || (knot.left -= dt) < 0) delete s.knot;
      else if (a?.kind === "counter" && distance(u, t) >= knot.limit) {
        delete s.knot;
        if (applyOnHit(ctx, t, a.punish, u, u.x, u.z, { ground: true, ability: a.id })) plant(ctx, u, t);
      }
    }
    if (trip) {
      const a = abilityOf(u, trip.slot);
      if ((trip.left -= dt) <= 0 || a?.kind !== "blink" || !a.needleStep) delete s.trip;
      else for (const t of hittables(ctx, u.team)) {
        const p = targetPos(ctx, t);
        if (segmentDistance(p, trip.from, trip.to) > a.needleStep.radius + p.radius * rules.areaBodyFactor) continue;
        if (applyOnHit(ctx, t, a.needleStep.onHit, u, trip.from.x, trip.from.z, { ground: true, ability: a.id })) {
          delete s.trip;
          break;
        }
      }
    }
    if (pull) {
      const a = abilityOf(u, pull.slot);
      if (a?.kind !== "groundAoe" || !a.unravel || (pull.returning && !post(state, u))) delete s.pull;
      else if ((pull.left -= dt) <= 1e-8) {
        strike(ctx, u, a, pull.points.map(p => pull.returning ? [pull.to, p] : [p, pull.to]), pull.returning);
        if (!pull.returning && pull.ordinary && a.unravel.returnCompanion && post(state, u)) {
          pull.points.length = pull.ordinary;
          pull.returning = true;
          pull.left = a.unravel.returnCompanion.delay;
        } else {
          if (pull.returning) for (const p of pull.points) plant(ctx, u, p);
          delete s.pull;
        }
      }
    }
    if (seam) {
      const a = abilityOf(u, seam.slot);
      if (a?.kind !== "groundAoe" || !a.seam || !onField(u)) delete s.seam;
      else if ((seam.left -= dt) <= 1e-8) closeSeam(ctx, u, a);
      else catchPins(state, u, a);
    }
    if (pattern && (pattern.left -= dt) <= 1e-8) {
      const a = abilityOf(u, pattern.slot);
      if (a?.kind === "groundAoe") {
        strike(ctx, u, a, chain(pattern.points, true));
        for (const p of pattern.points) plant(ctx, u, p);
      }
      delete s.pattern;
    }
  }
}
