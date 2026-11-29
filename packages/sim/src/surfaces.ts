// What the floor is made of, and the interactive objects of a layout: the mechanics lab of the training range
// (GAME_DESIGN §2.6). Surfaces are per tile and never change during a match, so they are derived from content,
// not stored in the state; only "is the lab on" is (state.training.lab). Everything here is O(1) per query.

import { arena, lab, rules, surfaces, type JumpPadDef, type ObstacleDef, type PortalDef, type SurfaceDef, type SurfaceKind } from "@smash/content";
import { cancelCast, damageFloorTiles, knock, movable } from "./combat.ts";
import { applyStatus, hasStatus, removeStatus, statusOf } from "./status.ts";
import type { Ctx } from "./context.ts";
import { floorTiles, rimPenetration, tileAt } from "./floor.ts";
import { obstaclePenetration } from "./geometry.ts";
import { isAirborne, type MatchState, type Obstacle, type Projectile, type Unit } from "./state.ts";

const DEG = Math.PI / 180;
/** Glass wears in steps of this many seconds (fewer crack events than every tick; numerical, not balance). */
const WEAR_STEP = 0.25;
/** Bumpers kick a unit that comes this close to touching (numerical: the push-out keeps bodies exactly touching). */
const BUMPER_TOUCH = 0.05;

function insidePatch(p: (typeof lab.surfaces)[number], x: number, z: number): boolean {
  if (p.shape === "circle") return Math.hypot(x - p.x, z - p.z) < p.radius;
  const a = p.rotDeg * DEG;
  const dx = x - p.x;
  const dz = z - p.z;
  const lx = dx * Math.cos(a) + dz * Math.sin(a);
  const lz = -dx * Math.sin(a) + dz * Math.cos(a);
  return Math.abs(lx) < p.halfWidth && Math.abs(lz) < p.halfDepth;
}

/** Surface of every tile in the lab, and the direction a conveyor tile carries (radians; 0 elsewhere). */
const labSurface: SurfaceKind[] = floorTiles.map(() => "stone");
const labFlow: number[] = floorTiles.map(() => 0);
floorTiles.forEach((t, i) => {
  for (const p of lab.surfaces) {
    if (!insidePatch(p, t.x, t.z)) continue;
    labSurface[i] = p.surface;
    labFlow[i] = p.shape === "rect" && p.flowDeg !== undefined ? p.flowDeg * DEG : 0;
  }
});

const STONE = surfaces.stone;

export const labOn = (state: MatchState): boolean => state.training.lab;

/** What tile `i` is made of in this match. */
export const surfaceOfTile = (state: MatchState, i: number): SurfaceKind => (i >= 0 && labOn(state) ? labSurface[i]! : "stone");

/** Direction a conveyor tile carries (radians, 0 = +z); 0 for any other tile. */
export const tileFlow = (state: MatchState, i: number): number => (i >= 0 && labOn(state) ? labFlow[i]! : 0);

/** The surface under a point (stone beyond the edge: there is nothing there to change how one moves). */
export function surfaceAt(state: MatchState, x: number, z: number): SurfaceDef {
  if (!labOn(state)) return STONE;
  const i = tileAt(x, z);
  return i < 0 ? STONE : surfaces[labSurface[i]!];
}

/** Health of a tile at round start: arena.floor.hp scaled by its surface (a pit starts at 0, a hole). */
export const tileStartHp = (lab_: boolean, i: number): number => arena.floor.hp * surfaces[lab_ ? labSurface[i]! : "stone"].hp;
export const tileMaxHp = (state: MatchState, i: number): number => tileStartHp(labOn(state), i);

/** Ground strikes do not hurt this tile. */
export const tileIndestructible = (state: MatchState, i: number): boolean => !!surfaces[surfaceOfTile(state, i)].indestructible;

/** The layout's own obstacles: the lab's when it is on, otherwise the arena's. */
export const layoutObstacles = (lab_: boolean): readonly ObstacleDef[] => (lab_ ? lab.obstacles : arena.obstacles);

export const portalsOf = (state: MatchState): readonly PortalDef[] => (labOn(state) ? lab.portals : []);
export const padsOf = (state: MatchState): readonly JumpPadDef[] => (labOn(state) ? lab.pads : []);

/**
 * Champions standing on the floor feel it: water puts a burn out, hot stone sets one, glass wears under them,
 * conveyors carry units and crates. Runs after movement, before collisions.
 */
export function updateSurfaces(ctx: Ctx): void {
  const { state, dt } = ctx;
  if (!labOn(state) || state.phase !== "fight") return;
  const wearTick = Math.round(WEAR_STEP / dt);
  const wearNow = state.tick % wearTick === 0;
  const worn = new Map<number, number>();
  for (const u of state.units) {
    if (u.dead || isAirborne(state, u)) continue;
    const i = tileAt(u.x, u.z);
    if (i < 0) continue;
    const kind = labSurface[i]!;
    const s = surfaces[kind];
    if (u.kind === "champion") {
      if (s.douse && hasStatus(u, "burn")) removeStatus(ctx, u, "burn", "cleansed");
      if (s.burn) {
        const burning = statusOf(u, "burn");
        if (!burning) applyStatus(ctx, u, { id: "burn", duration: s.burn.duration, amount: s.burn.dps });
        else {
          // The floor takes the burn over: what it deals from now on is nobody's credit.
          burning.time = Math.max(burning.time, s.burn.duration);
          burning.total = Math.max(burning.total, burning.time);
          burning.amount = Math.max(burning.amount, s.burn.dps);
          burning.source = -1;
        }
      }
      if (s.wear && wearNow) worn.set(i, (worn.get(i) ?? 0) + s.wear * WEAR_STEP);
    }
    if (s.flow && !u.forced) {
      u.x += Math.sin(labFlow[i]!) * s.flow * dt;
      u.z += Math.cos(labFlow[i]!) * s.flow * dt;
    }
  }
  for (const [tile, damage] of worn) damageFloorTiles(ctx, [tile], damage);
  for (const o of state.obstacles) {
    if (o.kind !== "crate" || !o.alive || o.heldBy >= 0) continue;
    const i = tileAt(o.x, o.z);
    if (i < 0) continue;
    const s = surfaces[labSurface[i]!];
    if (!s.flow) continue;
    o.x += Math.sin(labFlow[i]!) * s.flow * dt;
    o.z += Math.cos(labFlow[i]!) * s.flow * dt;
    for (const q of state.obstacles) {
      if (q === o) continue;
      const pen = obstaclePenetration(q, o.x, o.z, o.radius);
      if (pen) {
        o.x += pen.nx * pen.depth;
        o.z += pen.nz * pen.depth;
      }
    }
    const wall = rimPenetration(state, o.x, o.z, rules.obstacles.crateWallMargin);
    if (wall) {
      o.x += wall.nx * wall.depth;
      o.z += wall.nz * wall.depth;
    }
  }
}

/** A unit that touches a bumper on its own (not thrown into it) is kicked away from it. */
export function updateBumpers(ctx: Ctx): void {
  const { state } = ctx;
  for (const o of state.obstacles) {
    if (o.kind !== "bumper" || !o.alive) continue;
    for (const u of state.units) {
      if (u.dead || u.forced || isAirborne(state, u) || !movable(u)) continue;
      const dx = u.x - o.x;
      const dz = u.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d > o.radius + u.radius + BUMPER_TOUCH) continue;
      const nx = d > 1e-4 ? dx / d : 1;
      const nz = d > 1e-4 ? dz / d : 0;
      knock(ctx, u, nx, nz, rules.bumper.kick, rules.bumper.duration, null);
      ctx.events.push({ t: "bumper", id: o.id, unit: u.id, x: o.x + nx * o.radius, z: o.z + nz * o.radius });
    }
  }
}

type Traveller = Pick<Unit | Obstacle | Projectile, "x" | "z" | "inPortal">;

/** Which end of a portal the point is in: 1 = a, 2 = b, 0 = neither. */
function portalEnd(p: PortalDef, x: number, z: number): 0 | 1 | 2 {
  if (Math.hypot(x - p.a.x, z - p.a.z) < p.radius) return 1;
  if (Math.hypot(x - p.b.x, z - p.b.z) < p.radius) return 2;
  return 0;
}

/**
 * Steps a traveller through a portal it has just entered: it comes out of the other ring with the same offset from
 * its centre, so whatever it was doing (walking, flying, being shoved) carries on. It has to leave the ring before
 * that portal takes it again, so nothing bounces back and forth. Returns the portal end it came out of, or 0.
 */
function travel(state: MatchState, e: Traveller, canEnter: boolean): { from: { x: number; z: number }; to: { x: number; z: number } } | null {
  let inside = false;
  for (const p of portalsOf(state)) {
    const end = portalEnd(p, e.x, e.z);
    if (!end) continue;
    inside = true;
    if (e.inPortal || !canEnter) break;
    const from = end === 1 ? p.a : p.b;
    const to = end === 1 ? p.b : p.a;
    e.x = to.x + (e.x - from.x);
    e.z = to.z + (e.z - from.z);
    e.inPortal = true;
    return { from, to };
  }
  e.inPortal = inside;
  return null;
}

/** Portals take units and crates through; jump pads throw champions. Runs after collisions. */
export function updatePortalsAndPads(ctx: Ctx): void {
  const { state } = ctx;
  if (!labOn(state)) return;
  for (const u of state.units) {
    if (u.dead) continue;
    const moved = travel(state, u, !isAirborne(state, u));
    if (moved) ctx.events.push({ t: "portal", unit: u.id, fromX: moved.from.x, fromZ: moved.from.z, toX: moved.to.x, toZ: moved.to.z });
  }
  for (const o of state.obstacles) {
    if (o.kind !== "crate" || !o.alive || o.heldBy >= 0) continue;
    const moved = travel(state, o, true);
    if (moved) ctx.events.push({ t: "portal", unit: -1, fromX: moved.from.x, fromZ: moved.from.z, toX: moved.to.x, toZ: moved.to.z });
  }
  if (state.phase !== "fight") return;
  for (const pad of padsOf(state)) {
    for (const u of state.units) {
      if (u.kind !== "champion" || u.dead || u.leap || u.forced || u.dash || u.scurry || u.brace || hasStatus(u, "hover")) continue;
      if (Math.hypot(u.x - pad.x, u.z - pad.z) >= pad.radius) continue;
      // Thrown off its feet: a wind-up is interrupted, a channel ends, as with any forced movement.
      cancelCast(ctx, u);
      if (u.channel) {
        u.channel = null;
        ctx.events.push({ t: "channelEnd", unit: u.id });
      }
      u.mvx = u.mvz = 0;
      u.leap = { slot: "mobility", x0: u.x, z0: u.z, x1: pad.to.x, z1: pad.to.z, t: 0, duration: pad.airTime, pad: true };
      ctx.events.push({ t: "pad", unit: u.id, x: pad.x, z: pad.z, toX: pad.to.x, toZ: pad.to.z });
    }
  }
}

/** Projectiles go through portals too: a shot into one ring flies on out of the other. */
export function portalProjectile(ctx: Ctx, p: Projectile): void {
  if (!labOn(ctx.state)) return;
  const moved = travel(ctx.state, p, true);
  if (moved) ctx.events.push({ t: "portal", unit: -1, fromX: moved.from.x, fromZ: moved.from.z, toX: moved.to.x, toZ: moved.to.z });
}
