// Read-only forecasts for the interface: where a shove would take a unit as things stand. Nothing here changes the
// state; the rules it mirrors are knock() and moveForced() in combat.ts. The client draws the slam cue from it.

import { ABILITY_SLOTS, arena, getChampion, rules, type Ability, type AbilitySlot } from "@smash/content";
import { abilityOf, dashVector, isReady } from "./abilities.ts";
import { movable } from "./combat.ts";
import { wallPenetration } from "./floor.ts";
import { blocker, obstaclePenetration, reach } from "./geometry.ts";
import { angleDiff, segmentDistance } from "./math.ts";
import { champions, companionOf, offGround, type ChampionUnit, type MatchState, type Unit } from "./state.ts";
import { abilityBlocked } from "./status.ts";
import { surfaceAt } from "./surfaces.ts";
import { visibleTo } from "./vision.ts";

const DEG = Math.PI / 180;
/** The path of a shove is walked in steps this long (numerical: well under a body's radius). */
const STEP = 0.1;
/** Extra reach when a charge or a roll catches someone (as DASH_PAD in units.ts). */
const CATCH_PAD = 0.2;

export interface ShoveOutcome {
  /** Where the body ends up. */
  x: number;
  z: number;
  /** It runs into something solid on the way: an obstacle, a companion lying as cover, the arena wall. */
  slam: boolean;
}

/**
 * Where a shove of `distance` meters along (nx, nz) would take `t` as things stand. As in knock(): the distance is
 * divided by a champion's weight and scaled by the floor it starts on, unless it is `carried` (a charge). A bumper
 * ends the path without a slam: it throws the body back out instead.
 */
export function shoveOutcome(state: MatchState, t: Unit, nx: number, nz: number, distance: number, carried = false): ShoveOutcome {
  const weight = t.kind === "champion" && !carried ? getChampion(t.champion).stats.weight : 1;
  const total = carried ? distance : (distance / weight) * surfaceAt(state, t.x, t.z).knockback;
  let x = t.x;
  let z = t.z;
  for (let done = 0; done < total - 1e-9; ) {
    const step = Math.min(STEP, total - done);
    done += step;
    x += nx * step;
    z += nz * step;
    for (const o of state.obstacles) {
      const pen = obstaclePenetration(o, x, z, t.radius);
      if (pen) return { x: x + pen.nx * pen.depth, z: z + pen.nz * pen.depth, slam: o.kind !== "bumper" };
    }
    for (const c of state.units) {
      if (c.kind !== "companion" || c.dead || c.mode !== "cover" || c === t) continue;
      if (Math.hypot(x - c.x, z - c.z) < t.radius + c.radius) return { x, z, slam: true };
    }
    const wall = wallPenetration(x, z, arena.wallMargin);
    if (wall) return { x: x + wall.nx * wall.depth, z: z + wall.nz * wall.depth, slam: true };
  }
  return { x, z, slam: false };
}

interface Shove {
  nx: number;
  nz: number;
  distance: number;
  carried: boolean;
}

/**
 * Something else would take a shot fired from `u` at `t` before it gets there: an obstacle, the orb, or another
 * enemy unit standing nearer on the line (a projectile stops at the first thing it hits).
 */
function shotBlocked(state: MatchState, u: ChampionUnit, t: Unit, radius: number): boolean {
  if (blocker(state, u, t)) return true;
  const reachT = Math.hypot(t.x - u.x, t.z - u.z);
  const nearer = (o: { x: number; z: number; radius: number }): boolean =>
    Math.hypot(o.x - u.x, o.z - u.z) < reachT && segmentDistance(o, u, t) < radius + o.radius;
  if (state.orb.alive && nearer(state.orb)) return true;
  return state.units.some((o) => o !== t && o.team !== u.team && !o.dead && nearer(o));
}

/**
 * A charge or a roll from `u` along (nx, nz) would be stopped before it has covered `distance`: by the arena wall, an
 * obstacle, a companion lying as cover, or another enemy it would catch first. As in charge() and roll() (units.ts):
 * a charge that pushes crates goes through them, a roll that launches its own companion carries on behind it.
 */
function runBlocked(state: MatchState, u: ChampionUnit, a: Extract<Ability, { kind: "dash" | "roll" }>, t: Unit, nx: number, nz: number, distance: number): boolean {
  const own = companionOf(state, u);
  for (let done = STEP; done < distance; done += STEP) {
    const x = u.x + nx * done;
    const z = u.z + nz * done;
    if (wallPenetration(x, z, arena.wallMargin)) return true;
    for (const o of state.obstacles) {
      if (a.kind === "dash" && o.kind === "crate" && a.cratePush) continue;
      if (obstaclePenetration(o, x, z, u.radius)) return true;
    }
    if (a.kind === "roll" && state.orb.alive && Math.hypot(x - state.orb.x, z - state.orb.z) < state.orb.radius + u.radius) return true;
    for (const o of state.units) {
      if (o === u || o === t || o.dead) continue;
      const gap = Math.hypot(x - o.x, z - o.z);
      if (o.kind === "companion" && o.mode === "cover") {
        // Its own companion: a roll that launches it follows it; anything else ends there (a charge knocks it on).
        if (o === own && a.kind === "roll" && a.launchCompanion) continue;
        if (gap < u.radius + o.radius + (o === own ? CATCH_PAD : 0)) return true;
      } else if (o.team !== u.team && !(o.kind === "champion" && o.leap) && gap < u.radius + o.radius + CATCH_PAD) return true;
    }
  }
  return false;
}

/** Unit vector from the caster toward its aim point (its facing when the cursor is on top of it). */
function aimOf(u: ChampionUnit): { x: number; z: number } {
  const dx = u.aim.x - u.x;
  const dz = u.aim.z - u.z;
  const d = Math.hypot(dx, dz);
  return d > 0.05 ? { x: dx / d, z: dz / d } : { x: Math.sin(u.face), z: Math.cos(u.face) };
}

/**
 * The shove `a` would give `t` if `u` let it go right now, aimed where `u` is aiming: its direction and distance, or
 * null when the ability does not shove or would not reach `t` as it is aimed.
 */
function shoveOf(state: MatchState, u: ChampionUnit, a: Ability, t: Unit): Shove | null {
  const dx = t.x - u.x;
  const dz = t.z - u.z;
  const d = Math.hypot(dx, dz) || 1;
  const away = { nx: dx / d, nz: dz / d };
  const aim = aimOf(u);
  switch (a.kind) {
    case "cone": {
      const kb = a.onHit.knockback;
      if (!kb || d > a.range + t.radius) return null;
      if (d > 0.3 && Math.abs(angleDiff(Math.atan2(dx, dz), Math.atan2(aim.x, aim.z))) > a.halfAngleDeg * DEG + Math.atan2(t.radius, d)) return null;
      return { ...away, distance: kb.distance, carried: false };
    }
    case "nova":
    case "brace": {
      const kb = a.onHit.knockback;
      if (!kb || d >= a.radius + t.radius * rules.areaBodyFactor) return null;
      return { ...away, distance: kb.distance, carried: false };
    }
    case "smash": {
      const kb = a.onHit.knockback;
      if (!kb || Math.hypot(t.x - (u.x + aim.x * a.distance), t.z - (u.z + aim.z * a.distance)) >= a.radius + t.radius * rules.areaBodyFactor) return null;
      return { ...away, distance: kb.distance, carried: false };
    }
    case "projectile": {
      const kb = a.onHit.knockback;
      if (!kb || d > a.range || shotBlocked(state, u, t, a.radius)) return null;
      // A ring that shares its targets throws whoever it reaches straight away from the caster.
      if (a.fan?.onePerTarget) return { ...away, distance: kb.distance, carried: false };
      if (a.fan) return null;
      const end = { x: u.x + aim.x * a.range, z: u.z + aim.z * a.range };
      if (segmentDistance(t, u, end) >= a.radius + t.radius) return null;
      return { nx: aim.x, nz: aim.z, distance: kb.distance, carried: false };
    }
    case "leap": {
      const kb = a.landing.onHit.knockback;
      if (!kb) return null;
      const p = reach(u, u.aim, a.maxRange);
      const lx = t.x - p.x;
      const lz = t.z - p.z;
      const l = Math.hypot(lx, lz);
      if (l >= a.landing.radius + t.radius * rules.areaBodyFactor) return null;
      return l > 0.05 ? { nx: lx / l, nz: lz / l, distance: kb.distance, carried: false } : { ...away, distance: kb.distance, carried: false };
    }
    case "dash":
    case "roll": {
      const { vx, vz, total } = dashVector(u, a.minRange, a.maxRange, a.duration);
      const speed = Math.hypot(vx, vz);
      const dir = { nx: vx / speed, nz: vz / speed };
      const length = speed * total;
      // How far along the path the runner is when the two bodies touch.
      const along = dx * dir.nx + dz * dir.nz;
      const touch = u.radius + t.radius + CATCH_PAD;
      const side = Math.abs(dx * dir.nz - dz * dir.nx);
      if (along < 0 || side >= touch) return null;
      const at = along - Math.sqrt(touch * touch - side * side);
      if (at > length || runBlocked(state, u, a, t, dir.nx, dir.nz, at)) return null;
      if (a.kind === "roll") return a.onHit.knockback ? { ...dir, distance: a.onHit.knockback.distance, carried: false } : null;
      // Carried at the charge's own speed to where it ends, and a little further.
      return { ...dir, distance: length - Math.max(0, at) + a.carry.beyond, carried: true };
    }
    default:
      return null;
  }
}

export interface SlamCue {
  /** The ability that would do it. */
  slot: AbilitySlot;
  /** The enemy champion that would be thrown. */
  target: number;
  /** Where its body would hit, and the way it would be flying. */
  x: number;
  z: number;
  nx: number;
  nz: number;
}

/**
 * The slams `u` has in hand right now: for every enemy champion it can see, the first of its abilities that would
 * throw that enemy into something solid if it went off as it is aimed. An ability counts while it is being wound up
 * (then only that one is looked at), or when it is ready to be pressed. One cue per enemy at most.
 */
export function slamCues(state: MatchState, u: ChampionUnit): SlamCue[] {
  if (state.phase !== "fight" || u.dead) return [];
  const slots = u.cast ? [u.cast.slot] : ABILITY_SLOTS.filter((s) => isReady(u, s) && !abilityBlocked(u, s, abilityOf(u, s)!));
  const cues: SlamCue[] = [];
  for (const t of champions(state)) {
    if (t.team === u.team || t.dead || !movable(t) || offGround(t) || !visibleTo(state, u.team, t)) continue;
    for (const slot of slots) {
      const a = abilityOf(u, slot);
      const shove = a ? shoveOf(state, u, a, t) : null;
      if (!shove) continue;
      const out = shoveOutcome(state, t, shove.nx, shove.nz, shove.distance, shove.carried);
      if (!out.slam) continue;
      cues.push({ slot, target: t.id, x: out.x, z: out.z, nx: shove.nx, nz: shove.nz });
      break;
    }
  }
  return cues;
}
