// The cue (CueStrikeAbility, the Carom table's basic attack): held to charge, struck when let go, along one line or a
// fan of them. What a strike would hit is a pure question (strikeLines), so the client's aim lines draw exactly what
// the strike then does.

import type { CueStrikeAbility } from "@smash/content";
import { applyOnHit } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { wallPenetration } from "./floor.ts";
import { obstaclePenetration } from "./geometry.ts";
import type { ChampionUnit, MatchState } from "./state.ts";

const DEG = Math.PI / 180;
/** A line is walked in steps this long to find what solid stops it (numerical: under a body's radius). */
const STEP = 0.1;

/** How charged a cue held for `held` seconds is: 0 up to `charge.min`, 1 from `charge.full`, in proportion between. */
export function chargeLevel(a: CueStrikeAbility, held: number): number {
  return Math.max(0, Math.min(1, (held - a.charge.min) / (a.charge.full - a.charge.min)));
}

const lerp = (r: { min: number; max: number }, k: number): number => r.min + (r.max - r.min) * k;

/** What a strike at charge `k` reaches and does: how far its lines go, how far it shoves, how fast it sends a ball. */
export function strikeNumbers(a: CueStrikeAbility, k: number): { reach: number; knockback: number; ballSpeed: number } {
  return { reach: lerp(a.reach, k), knockback: lerp(a.knockback, k), ballSpeed: lerp(a.ballSpeed, k) };
}

export interface StrikeLine {
  /** Along the line (a unit vector), and where it ends: its reach, or what stopped it. */
  dx: number;
  dz: number;
  x: number;
  z: number;
  /** The first thing in its way: an enemy unit, a ball (by id), or nothing. */
  hit: { kind: "unit" | "ball"; id: number } | null;
}

/**
 * The lines a strike at charge `k` would strike from `u` toward its aim, as things stand: each to its reach or to
 * the first solid thing, and the first enemy or ball within its width on the way. A thing two lines of a fan reach
 * is hit by the first of them only.
 */
export function strikeLines(state: MatchState, u: ChampionUnit, a: CueStrikeAbility, k: number): StrikeLine[] {
  const { reach } = strikeNumbers(a, k);
  let ax = u.aim.x - u.x;
  let az = u.aim.z - u.z;
  const al = Math.hypot(ax, az);
  if (al < 0.05) {
    ax = Math.sin(u.face);
    az = Math.cos(u.face);
  } else {
    ax /= al;
    az /= al;
  }
  const taken = new Set<number>();
  const out: StrikeLine[] = [];
  for (let i = 0; i < a.lines; i++) {
    const turn = (i - (a.lines - 1) / 2) * a.spreadDeg * DEG;
    const dx = ax * Math.cos(turn) + az * Math.sin(turn);
    const dz = -ax * Math.sin(turn) + az * Math.cos(turn);
    // How far it goes before something solid (not a ball: that it hits) or the arena wall stops it.
    let length = reach;
    for (let d = u.radius; d < reach; d += STEP) {
      const x = u.x + dx * d;
      const z = u.z + dz * d;
      const solid = !!wallPenetration(state, x, z, 0) || state.obstacles.some((o) => o.kind !== "ball" && o.kind !== "crate" && !!obstaclePenetration(o, x, z, 0));
      if (solid) {
        length = d;
        break;
      }
    }
    // The nearest thing along it within its width.
    let best: { kind: "unit" | "ball"; id: number; along: number } | null = null;
    const consider = (kind: "unit" | "ball", id: number, x: number, z: number, radius: number) => {
      if (taken.has(id)) return;
      const rx = x - u.x;
      const rz = z - u.z;
      const along = rx * dx + rz * dz;
      if (along < 0 || along - radius > length) return;
      if (Math.abs(rx * dz - rz * dx) > a.width + radius) return;
      if (!best || along < best.along) best = { kind, id, along };
    };
    for (const t of state.units) if (!t.dead && t.team !== u.team) consider("unit", t.id, t.x, t.z, t.radius);
    for (const o of state.obstacles) if (o.kind === "ball" && o.alive) consider("ball", o.id, o.x, o.z, o.radius);
    const found = best as { kind: "unit" | "ball"; id: number; along: number } | null;
    if (found) taken.add(found.id);
    const end = found ? Math.min(length, Math.max(u.radius, found.along)) : length;
    out.push({ dx, dz, x: u.x + dx * end, z: u.z + dz * end, hit: found ? { kind: found.kind, id: found.id } : null });
  }
  return out;
}

/** The strike itself, at charge `k`: each line's enemy shoved along it, each line's ball sent along it. */
export function strike(ctx: Ctx, u: ChampionUnit, a: CueStrikeAbility, k: number): void {
  const { state } = ctx;
  const n = strikeNumbers(a, k);
  const lines = strikeLines(state, u, a, k);
  for (const l of lines) {
    if (!l.hit) continue;
    if (l.hit.kind === "unit") {
      const t = state.units.find((q) => q.id === l.hit!.id);
      // Thrown along the line: the blow comes from behind it, on the line.
      if (t) applyOnHit(ctx, t, { damage: 0, knockback: { distance: n.knockback, duration: a.knockback.duration } }, u, t.x - l.dx, t.z - l.dz);
    } else {
      const o = state.obstacles.find((q) => q.id === l.hit!.id);
      if (!o) continue;
      o.vx = l.dx * n.ballSpeed;
      o.vz = l.dz * n.ballSpeed;
      o.pusher = u.id;
      o.pusherTeam = u.team;
    }
  }
  ctx.events.push({ t: "cueStrike", unit: u.id, level: k, lines: lines.map((l) => ({ x0: u.x, z0: u.z, x1: l.x, z1: l.z, hit: !!l.hit })), abilityId: a.id });
}
