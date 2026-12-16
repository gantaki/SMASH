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
/** A single leg of a recall. A negative age is time left before the needle launches. */
export interface NeedleFlight {
  from: Vec2;
  to: Vec2;
  age: number;
  temporary: boolean;
  returning: boolean;
  touched: number[];
}

interface Recall {
  release: number;
  slot: AbilitySlot;
  ex: boolean;
  flights: NeedleFlight[];
  hits: Record<number, number>;
}

export interface Sewing {
  pins: Pin[];
  knot?: Window & { target: number; limit: number };
  trip?: Window & { from: number; to: number };
  seam?: Window & { anchor: Vec2; bends: number[] };
  draw?: Vec2[];
  pattern?: Window & { points: Vec2[] };
  recalls?: Recall[];
}

const point = (p: Vec2): Vec2 => ({ x: p.x, z: p.z });
function post(state: MatchState, u: ChampionUnit) {
  const pet = companionOf(state, u);
  return pet && liesAsCover(pet) ? pet : undefined;
}

export function plantPins(ctx: Ctx, u: ChampionUnit, centre: Vec2, radius: number, count: number) {
  if (count === 1) {
    plant(ctx, u, centre);
    return;
  }
  for (let i = 0; i < count; i++) {
    const angle = i * 2 * Math.PI / count;
    const aim = add(centre, scale({ x: Math.cos(angle), z: Math.sin(angle) }, radius));
    plant(ctx, u, reach(ctx.state, centre, aim, radius));
  }
}

function plant(ctx: Ctx, u: ChampionUnit, p: Vec2) {
  const a = kitAbility(u, "primary");
  if (!u.sewing || a?.kind !== "projectile" || !a.needle || u.dead) return;
  const pins = u.sewing.pins;
  if (pins.length >= a.needle.limit) pins.shift();
  const pin = { ...point(p), id: ctx.state.nextId++, left: a.needle.duration };
  pins.push(pin);
  return pin;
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

export function stepTarget(state: MatchState, u: ChampionUnit, a: BlinkAbility) {
  const spec = a.needleStep!;
  const pet = spec.viaCompanion ? post(state, u) : undefined;
  const candidates = [...(u.sewing?.pins ?? []), ...(pet ? [pet] : [])];
  const pick = candidates.filter(p => distance(u, p) <= a.maxRange && distance(u.aim, p) <= spec.snap)
    .sort((a, b) => distance(u.aim, a) - distance(u.aim, b))[0];
  if (!pick) return;
  const dest = pick === pet ? add(pet, scale(normalize(sub(u, pet)), u.radius + pet.radius)) : pick;
  const p = placeCircle(state, dest, u.radius, undefined, q => distance(u, q) <= a.maxRange + 1e-4);
  if (p) return { ...point(p), folded: false, pin: pick === pet ? undefined : pick.id };
}

/** Both ends count toward the normal pin cap. Refresh the destination first so an old pin
 * cannot be evicted by the new takeoff pin. A plain blink never arms a trip thread. */
export function pinBlink(ctx: Ctx, u: ChampionUnit, to: Vec2 & { pin?: number }, slot: AbilitySlot, duration: number) {
  const s = u.sewing;
  const primary = kitAbility(u, "primary");
  if (!s || primary?.kind !== "projectile" || !primary.needle || distance(u, to) < 1e-4) return;
  const spec = primary.needle;
  const endpoint = (p: Vec2, id?: number) => {
    const index = s.pins.findIndex(q => id !== undefined ? q.id === id : distance(p, q) < 1e-4);
    if (index < 0) return plant(ctx, u, p);
    const pin = s.pins.splice(index, 1)[0]!;
    // Cover may force the blink beside the original pin. Keep the thread on the landing.
    pin.x = p.x;
    pin.z = p.z;
    pin.left = spec.duration;
    s.pins.push(pin);
    return pin;
  };
  const dest = endpoint(to, to.pin);
  const start = endpoint(u);
  if (to.pin !== undefined && start && dest && start.id !== dest.id)
    s.trip = { slot, left: duration, from: start.id, to: dest.id };
}

export function tripPath(s: Sewing) {
  const trip = s.trip;
  if (!trip) return;
  const from = s.pins.find(p => p.id === trip.from);
  const to = s.pins.find(p => p.id === trip.to);
  if (from && to) return { from, to };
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

// A seam and a closed pattern resolve their simultaneous crossings once per body.
function strike(ctx: Ctx, u: ChampionUnit, a: GroundAoeAbility, lines: Line[]) {
  const max = a.embroidery?.maxHits ?? 1;
  const damage = a.onHit.damage;
  for (const t of hittables(ctx, u.team)) {
    const p = targetPos(ctx, t);
    const hits = lines.filter(([x, y]) => segmentDistance(p, x, y) <= a.radius + p.radius * rules.areaBodyFactor);
    if (!hits.length) continue;
    let origin = hits[0]![0];
    const hit: OnHit = { ...a.onHit, damage: damage * Math.min(max, hits.length) };
    if (a.embroidery) origin = closestPoint(p, hits);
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
  const path = seamPath(ctx.state, u);
  const anchor = u.sewing!.seam!.anchor;
  ctx.events.push({ t: "stitch", unit: u.id, phase: "close", x: anchor.x, z: anchor.z });
  strike(ctx, u, a, chain(path));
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
    const spec = a.unravel;
    const flights = points.map((from, i): NeedleFlight => ({
      from, to: reach(ctx.state, from, to, spec.range),
      age: -a.delay - i * spec.interval, temporary: i >= ordinary, returning: false, touched: [],
    }));
    (s.recalls ??= []).push({ slot, release: ctx.state.tick, ex: u.ex.includes(slot), flights, hits: {} });
  } else if (a.seam) {
    s.seam = { ...window, anchor: to, bends: [] };
    catchPins(ctx.state, u, a);
  } else if (a.embroidery) {
    const points = s.draw ?? [];
    while (points.length < a.embroidery.count) points.push(point(to));
    s.pattern = { ...window, points };
    ctx.events.push({ t: "stitch", unit: u.id, phase: "pin", x: to.x, z: to.z });
    delete s.draw;
  } else return false;
  return true;
}

/** Same position for the simulation and the client. The travel time stays constant so
 * the spacing between launches is also the spacing at the cursor. */
export function needlePosition(f: NeedleFlight, travel: number, age = f.age): Vec2 {
  return add(f.from, scale(sub(f.to, f.from), clamp(age / travel, 0, 1)));
}

// Sweep just the distance travelled this tick. A body can be hit once per needle per leg.
// Counting landed hits per cast also prevents a third hit reapplying WEAK after E spends it.
function advanceNeedle(ctx: Ctx, u: ChampionUnit, a: GroundAoeAbility, recall: Recall, f: NeedleFlight): boolean {
  const spec = a.unravel!;
  const back = spec.returnCompanion;
  if (f.returning && (!back || !post(ctx.state, u))) return false;
  const prev = f.age;
  f.age += ctx.dt;
  if (f.age < -1e-8) return true;
  if (prev < -1e-8) ctx.events.push({ t: "stitch", unit: u.id, phase: f.returning ? "back" : "out", x: f.from.x, z: f.from.z });
  const from = needlePosition(f, spec.travel, prev);
  const to = needlePosition(f, spec.travel);
  const damage = f.returning ? back!.damage : a.onHit.damage;
  for (const t of hittables(ctx, u.team)) {
    const id = t === "orb" ? -1 : t.id;
    if (f.touched.includes(id)) continue;
    const p = targetPos(ctx, t);
    if (segmentDistance(p, from, to) > a.radius + p.radius * rules.areaBodyFactor) continue;
    const hits = (recall.hits[id] ?? 0) + 1;
    const hit = !f.returning && hits === spec.hits ? { damage, status: [spec.status] } : { damage };
    if (!applyOnHit(ctx, t, hit, u, f.from.x, f.from.z, { ground: true, ability: a.id, release: recall.release })) continue;
    f.touched.push(id);
    if (!f.returning) {
      recall.hits[id] = hits;
      if (hits === spec.hits && t !== "orb" && t.kind === "champion")
        ctx.events.push({ t: "stitch", unit: u.id, phase: "second", target: id, x: p.x, z: p.z });
    }
  }
  for (const o of ctx.state.obstacles) {
    if (!o.alive || f.touched.includes(o.id) || !segmentHitsObstacle(o, from, to, a.radius)) continue;
    f.touched.push(o.id);
    damageObstacle(ctx, o, damage, { by: u, x: from.x, z: from.z });
  }
  if (f.age < spec.travel - 1e-8) return true;
  if (f.returning) {
    plant(ctx, u, f.to);
    return false;
  }
  if (!back || f.temporary || !post(ctx.state, u)) return false;
  // Retrace only this pin's actual (possibly clipped) route.
  [f.from, f.to] = [f.to, f.from];
  f.returning = true;
  f.age = -back.delay;
  f.touched = [];
  return true;
}

export function updateStitches(ctx: Ctx) {
  const { state, dt } = ctx;
  for (const u of state.units) {
    if (u.kind !== "champion" || !u.sewing) continue;
    const s = u.sewing;
    if (u.dead) {
      if (s.pins.length || s.knot || s.trip || s.seam || s.pattern || s.recalls || s.draw) u.sewing = { pins: [] };
      continue;
    }
    for (let i = s.pins.length - 1; i >= 0; i--) if ((s.pins[i]!.left -= dt) <= 0) s.pins.splice(i, 1);
    const c = u.cast;
    const cast = c && abilityOf(u, c.slot);
    if (c && cast?.kind === "groundAoe" && cast.embroidery) {
      const pts = s.draw ??= [];
      const count = cast.embroidery.count;
      while (pts.length < count - 1 && c.total - c.time + 1e-8 >= c.total * (pts.length + 1) / count) {
        const pin = reach(state, u, u.aim, cast.maxRange);
        pts.push(pin);
        ctx.events.push({ t: "stitch", unit: u.id, phase: "pin", x: pin.x, z: pin.z });
      }
    } else delete s.draw;
    const { knot, trip, seam, pattern, recalls } = s;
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
      const line = tripPath(s);
      if ((trip.left -= dt) <= 0 || a?.kind !== "blink" || !a.needleStep || !line ||
          distance(line.from, line.to) > a.needleStep.range + 1e-6) delete s.trip;
      else for (const t of hittables(ctx, u.team)) {
        const p = targetPos(ctx, t);
        if (segmentDistance(p, line.from, line.to) > a.needleStep.radius + p.radius * rules.areaBodyFactor) continue;
        if (applyOnHit(ctx, t, a.needleStep.onHit, u, line.from.x, line.from.z, { ground: true, ability: a.id })) {
          delete s.trip;
          break;
        }
      }
    }
    if (recalls) {
      for (let i = recalls.length - 1; i >= 0; i--) {
        const recall = recalls[i]!;
        const a = kitAbility(u, recall.slot, recall.ex);
        if (a?.kind === "groundAoe" && a.unravel) {
          recall.flights = recall.flights.filter(f => advanceNeedle(ctx, u, a, recall, f));
        }
        if (!recall.flights.length || a?.kind !== "groundAoe" || !a.unravel) recalls.splice(i, 1);
      }
      if (!recalls.length) delete s.recalls;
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
        const last = pattern.points[pattern.points.length - 1]!;
        ctx.events.push({ t: "stitch", unit: u.id, phase: "pull", x: last.x, z: last.z });
        strike(ctx, u, a, chain(pattern.points, true));
        for (const p of pattern.points) plant(ctx, u, p);
      }
      delete s.pattern;
    }
  }
}
