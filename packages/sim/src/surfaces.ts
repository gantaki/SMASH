// What the floor is made of, and the interactive objects of a layout: an arena's own (docs/ARENAS.md "Arenas") or the
// mechanics lab of the training range (docs/ARENAS.md "Mechanics lab"). Surfaces never change during a match, so they are derived from content,
// not stored in the state; only which layout is on is (state.config.arena, state.training.lab). A layout is painted in
// tiles (a query is O(1)), or, with `exactSurfaces`, its patches are their own shapes (a query walks its few patches).

import { arenas, lab, rules, surfaces, testGround, type ArenaId, type JumpPadDef, type LayoutConfig, type ObstacleDef, type PortalDef, type RiftDef, type ShardDef, type SurfaceDef, type SurfaceKind, type SurfacePatch } from "@smash/content";
import { cancelCast, endMovement, knock, movable } from "./combat.ts";
import { applyStatus, hasStatus, removeStatus } from "./status.ts";
import { letGo } from "./fling.ts";
import type { Ctx } from "./context.ts";
import { floorTiles, groundIdOf, tileAt, wallPenetration } from "./floor.ts";
import { obstaclePenetration, placeCircle } from "./geometry.ts";
import type { Vec2 } from "./math.ts";
import { championById, type CompanionUnit, type Orb, companionOf, isAirborne, type ChampionUnit, type Gate, type MatchState, type Obstacle, type Projectile, type Unit } from "./state.ts";

const DEG = Math.PI / 180;
/** Bumpers kick a unit that comes this close to touching (numerical: the push-out keeps bodies exactly touching). */
const BUMPER_TOUCH = 0.05;

function insidePatch(p: SurfacePatch, x: number, z: number): boolean {
  if (p.shape === "circle") return Math.hypot(x - p.x, z - p.z) < p.radius;
  const a = p.rotDeg * DEG;
  const dx = x - p.x;
  const dz = z - p.z;
  const lx = dx * Math.cos(a) + dz * Math.sin(a);
  const lz = -dx * Math.sin(a) + dz * Math.cos(a);
  return Math.abs(lx) < p.halfWidth && Math.abs(lz) < p.halfDepth;
}

/** Which layout is on: the lab, or one of the arenas. */
/** An arena, the training range's lab, or the tests' frozen ground (MatchConfig.testGround). */
export type LayoutId = ArenaId | "lab" | "test";

interface PaintedLayout {
  config: LayoutConfig;
  /** What the floor is made of where no patch says otherwise, and beyond the grid of tiles. */
  base: SurfaceKind;
  /** Surface of every tile, and the direction a conveyor tile carries (radians; 0 elsewhere). */
  surface: SurfaceKind[];
  flow: number[];
  /** Any surface but stone: the per-tick surface rules have something to do. */
  painted: boolean;
  /** The patches as their own shapes, last laid first, where the layout is not painted in tiles (`exactSurfaces`). */
  exact: readonly SurfacePatch[] | null;
}

function paint(config: LayoutConfig): PaintedLayout {
  const base = config.floor ?? "stone";
  const surface: SurfaceKind[] = floorTiles.map(() => base);
  const flow: number[] = floorTiles.map(() => 0);
  floorTiles.forEach((t, i) => {
    for (const p of config.surfaces) {
      if (!insidePatch(p, t.x, t.z)) continue;
      surface[i] = p.surface;
      flow[i] = p.shape === "rect" && p.flowDeg !== undefined ? p.flowDeg * DEG : 0;
    }
  });
  const painted = base !== "stone" || config.surfaces.some((p) => p.surface !== "stone");
  return { config, base, surface, flow, painted, exact: config.exactSurfaces ? [...config.surfaces].reverse() : null };
}

const layouts = new Map<LayoutId, PaintedLayout>([["lab", paint(lab)], ["test", paint(testGround)], ...Object.entries(arenas).map(([id, a]) => [id as ArenaId, paint(a)] as const)]);

const STONE = surfaces.stone;

export const labOn = (state: MatchState): boolean => state.training.lab;

/** The layout on in this match: the lab while the training range has it on, otherwise the match's arena. */
export const layoutIdOf = (state: MatchState): LayoutId => (state.training.lab ? "lab" : groundIdOf(state.config));
const layoutOf = (state: MatchState): PaintedLayout => layouts.get(layoutIdOf(state))!;

/** What tile `i` is made of in this match; for -1 (beyond the grid of tiles), the layout's own floor. */
export const surfaceOfTile = (state: MatchState, i: number): SurfaceKind => (i >= 0 ? layoutOf(state).surface[i]! : layoutOf(state).base);

/** Direction a conveyor tile carries (radians, 0 = +z); 0 for any other tile. */
export const tileFlow = (state: MatchState, i: number): number => (i >= 0 ? layoutOf(state).flow[i]! : 0);

/** What a point of a layout stands on, and which way that carries (radians, 0 = +z; 0 where nothing does). */
function locate(l: PaintedLayout, x: number, z: number): { kind: SurfaceKind; flow: number } {
  if (l.exact) {
    for (const p of l.exact) if (insidePatch(p, x, z)) return { kind: p.surface, flow: p.shape === "rect" && p.flowDeg !== undefined ? p.flowDeg * DEG : 0 };
    return { kind: l.base, flow: 0 };
  }
  const i = tileAt(x, z);
  return i < 0 ? { kind: l.base, flow: 0 } : { kind: l.surface[i]!, flow: l.flow[i]! };
}

/** The surface under a point. Beyond the grid of tiles (an arena wider than it) the layout's own floor goes on. */
export function surfaceAt(state: MatchState, x: number, z: number): SurfaceDef {
  const l = layoutOf(state);
  if (!l.painted) return STONE;
  return surfaces[locate(l, x, z).kind];
}

/** How fast a sliding crate slows (m/s²) where it is: by the floor under it, and a barrel rolls (rules.barrel.roll). */
export function crateFriction(state: MatchState, o: Obstacle): number {
  return rules.obstacles.crateFriction * surfaceAt(state, o.x, o.z).crateFriction * (o.explosive ? rules.barrel.roll : 1);
}

/** Impulse whose rolling friction stops the crate `stop` metres short of the target. */
export function rollCrateTo(state: MatchState, o: Obstacle, target: Vec2, stop: number): void {
  const dx = target.x - o.x;
  const dz = target.z - o.z;
  const distance = Math.hypot(dx, dz);
  const speed = Math.sqrt(2 * crateFriction(state, o) * Math.max(0, distance - stop));
  o.vx = dx / (distance || 1) * speed;
  o.vz = dz / (distance || 1) * speed;
}

/** Where the floor under a point carries what stands on it: a velocity in m/s, zero where it carries nothing. */
export function flowAt(state: MatchState, x: number, z: number): { x: number; z: number } {
  const l = layoutOf(state);
  if (!l.painted) return { x: 0, z: 0 };
  const at = locate(l, x, z);
  const speed = surfaces[at.kind].flow ?? 0;
  return { x: Math.sin(at.flow) * speed, z: Math.cos(at.flow) * speed };
}

/** The layout's own obstacles. */
export const layoutObstacles = (layout: LayoutId): readonly ObstacleDef[] => layouts.get(layout)!.config.obstacles;

/** The layout's rifts. */
export const layoutRifts = (layout: LayoutId): readonly RiftDef[] => layouts.get(layout)!.config.rifts;

/** The layout's shards. */
export const layoutShards = (layout: LayoutId): readonly ShardDef[] => layouts.get(layout)!.config.shards;

/** Radius of the dais in the middle, the ground energy is charged on (rules.energy.center); 0 on a layout without one. */
export const daisRadius = (state: MatchState): number => layoutOf(state).config.orbDais ?? 0;

export const portalsOf = (state: MatchState): readonly PortalDef[] => layoutOf(state).config.portals;
export const padsOf = (state: MatchState): readonly JumpPadDef[] => layoutOf(state).config.pads;

/**
 * Champions standing on the floor feel it: water puts a burn out, hot stone sets one, conveyors carry units and
 * crates. Runs after movement, before collisions.
 */
export function updateSurfaces(ctx: Ctx): void {
  const { state, dt } = ctx;
  const layout = layoutOf(state);
  if (!layout.painted || state.phase !== "fight") return;
  for (const u of state.units) {
    if (u.dead || isAirborne(state, u)) continue;
    const at = locate(layout, u.x, u.z);
    const s = surfaces[at.kind];
    if (u.kind === "champion") {
      if (s.douse && hasStatus(u, "burn")) removeStatus(ctx, u, "burn", "cleansed");
      if (s.burn) {
        // Put on afresh every tick it is stood on. A burn's own stacking rule (statuses.ts, "most") does the rest: a
        // heavier burn an enemy left stays that enemy's until the floor's has more left to deal, and from then on the
        // damage is nobody's credit. The clock of the ticks is not reset.
        applyStatus(ctx, u, { id: "burn", duration: s.burn.duration, amount: s.burn.dps });
      }
    }
    if (s.flow && !u.forced) {
      u.x += Math.sin(at.flow) * s.flow * dt;
      u.z += Math.cos(at.flow) * s.flow * dt;
    }
  }
  for (const o of state.obstacles) {
    if (o.kind !== "crate" || !o.alive || o.padFlight) continue;
    const at = locate(layout, o.x, o.z);
    const s = surfaces[at.kind];
    if (!s.flow) continue;
    o.x += Math.sin(at.flow) * s.flow * dt;
    o.z += Math.cos(at.flow) * s.flow * dt;
    for (const q of state.obstacles) {
      if (q === o) continue;
      const pen = obstaclePenetration(q, o.x, o.z, o.radius);
      if (pen) {
        o.x += pen.nx * pen.depth;
        o.z += pen.nz * pen.depth;
      }
    }
    const wall = wallPenetration(state, o.x, o.z, rules.obstacles.crateWallMargin);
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

/** Room kept between the two rings of a gate pair when one is laid next to the other (numerical: they never overlap). */
const GATE_GAP = 0.2;

/**
 * Every pair that takes travellers now: the layout's own portals, and the gate pairs champions' companions hold open
 * (MatchState.gates). The layout's come first, so a layout with no gate on it is walked exactly as before.
 */
export function openPortals(state: MatchState): readonly PortalDef[] {
  const own = portalsOf(state);
  return state.gates.some((g) => g.open) ? [...own, ...state.gates.filter((g) => g.open)] : own;
}

/**
 * A companion with the `gate` command is sent to `target`: where its gate will lie, clear of everything solid by the
 * ring's whole radius (the nearest free place) and of the pair's other ring. Sent for the first time, the pair's other
 * ring is laid where its owner stands; sent again while out, only its own ring moves, and the pair is shut until it
 * hangs over the new place. Returns where the companion is to fly.
 */
export function aimGate(ctx: Ctx, owner: ChampionUnit, target: Vec2, radius: number): Vec2 | null {
  const { state } = ctx;
  const old = state.gates.find((g) => g.owner === owner.id);
  const b = old?.b ?? placeCircle(state, owner, radius, radius);
  if (!b) return null;
  let dx = target.x - b.x;
  let dz = target.z - b.z;
  let d = Math.hypot(dx, dz);
  if (d < 1e-4) {
    dx = Math.sin(owner.face);
    dz = Math.cos(owner.face);
    d = 1;
  }
  const apart = Math.max(d, radius * 2 + GATE_GAP);
  const a = placeCircle(state, { x: b.x + (dx / d) * apart, z: b.z + (dz / d) * apart }, radius, radius,
    (p) => Math.hypot(p.x - b.x, p.z - b.z) >= 2 * radius + GATE_GAP - 1e-6);
  if (!a) return null;
  if (old) {
    if (old.open) ctx.events.push({ t: "gateClose", id: old.id, ax: old.a.x, az: old.a.z, bx: old.b.x, bz: old.b.z });
    old.a = a;
    old.open = false;
  } else state.gates.push({ id: state.nextId++, owner: owner.id, team: owner.team, a, b, radius, open: false });
  return a;
}

/**
 * Gate pairs follow their companions: a pair opens when its companion hangs over its ring, is shut while it is on its
 * way to another place, and is gone with it (killed, or its time up). What stands in a ring as the pair opens stays
 * where it is: like anything else, it has to leave the ring before a gate takes it.
 */
function updateGates(ctx: Ctx): void {
  const { state } = ctx;
  for (let i = state.gates.length - 1; i >= 0; i--) {
    const g = state.gates[i]!;
    const owner = championById(state, g.owner);
    const pet = owner ? companionOf(state, owner) : undefined;
    if (!pet || pet.dead) {
      state.gates.splice(i, 1);
      ctx.events.push({ t: "gateClose", id: g.id, ax: g.a.x, az: g.a.z, bx: g.b.x, bz: g.b.z });
      continue;
    }
    const hangs = pet.mode === "gate";
    if (hangs && !g.open) {
      g.open = true;
      const inside = (e: Traveller) => {
        if (portalEnd(g, e.x, e.z)) e.inPortal = true;
      };
      state.units.forEach(inside);
      state.obstacles.forEach(inside);
      state.projectiles.forEach(inside);
      ctx.events.push({ t: "gateOpen", id: g.id, ax: g.a.x, az: g.a.z, bx: g.b.x, bz: g.b.z, radius: g.radius });
    } else if (!hangs) g.open = false;
  }
}

/** The gate pair `owner`'s companion holds, if it has one out. */
export const gateOf = (state: MatchState, owner: number): Gate | undefined => state.gates.find((g) => g.owner === owner);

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
  for (const p of openPortals(state)) {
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

/** A pull through a gate pair (Forced.fold) that a portal has just taken: aimed on at where it is going, at its pace. */
function foldOn(u: Unit): void {
  const f = u.forced;
  if (f?.kind !== "pull" || !f.fold) return;
  const { x, z, stop, speed } = f.fold;
  f.fold = undefined;
  const dx = x - u.x;
  const dz = z - u.z;
  const d = Math.hypot(dx, dz) || 1;
  const time = Math.max(0, d - stop) / speed;
  f.vx = (dx / d) * speed;
  f.vz = (dz / d) * speed;
  f.time = f.total = time;
}

/** Portals take units and crates through; jump pads launch their occupants. Runs after collisions. */
export function updatePortalsAndPads(ctx: Ctx): void {
  const { state } = ctx;
  if (state.gates.length > 0) updateGates(ctx);
  if (openPortals(state).length === 0 && padsOf(state).length === 0) return;
  for (const u of state.units) {
    if (u.dead) continue;
    // A companion swung round on its owner's line keeps to its swing (fling.ts).
    const moved = travel(state, u, !isAirborne(state, u) && !(u.kind === "companion" && u.mode === "fling"));
    if (!moved) continue;
    ctx.events.push({ t: "portal", unit: u.id, fromX: moved.from.x, fromZ: moved.from.z, toX: moved.to.x, toZ: moved.to.z });
    // Pulled through the pair (Forced.fold): on from here to where the pull is going.
    foldOn(u);
    // Taken through, a champion lets go of a line it held its companion on.
    if (u.kind === "champion") letGo(ctx, u);
  }
  for (const o of state.obstacles) {
    if (o.kind !== "crate" || !o.alive || o.padFlight) continue;
    const moved = travel(state, o, true);
    if (!moved) continue;
    ctx.events.push({ t: "portal", unit: -1, fromX: moved.from.x, fromZ: moved.from.z, toX: moved.to.x, toZ: moved.to.z });
    const fold = o.hookFold;
    if (fold && moved.from.x === fold.enter.x && moved.from.z === fold.enter.z && moved.to.x === fold.exit.x && moved.to.z === fold.exit.z) {
      rollCrateTo(state, o, fold.target, fold.stop);
    }
    o.hookFold = undefined;
  }
  if (state.phase !== "fight") return;
  updatePads(ctx);
}

function updatePads(ctx: Ctx): void {
  const { state } = ctx;
  const pads = padsOf(state);
  if (!pads.length) return;
  const { orb } = state;
  // Champions already have leap physics. Other bodies fly over cover on the same clock.
  const advance = (body: CompanionUnit | Obstacle | Orb, alive: boolean) => {
    const flight = body.padFlight;
    if (!flight) return;
    const pad = pads[flight.pad]!;
    flight.progress += ctx.dt / pad.airTime;
    const t = flight.progress;
    body.vx = body.vz = 0;
    if (!alive || t >= 1 - 1e-9) {
      if (alive) Object.assign(body, placeCircle(state, pad.to, body.radius) ?? pad.to);
      delete body.padFlight;
      return;
    }
    body.x = flight.x + (pad.to.x - flight.x) * t;
    body.z = flight.z + (pad.to.z - flight.z) * t;
  };
  advance(orb, orb.alive);
  for (const o of state.obstacles) if (o.padFlight) advance(o, o.alive);
  for (const u of state.units) if (u.kind === "companion" && u.padFlight) advance(u, !u.dead);

  pads.forEach((pad, i) => {
    const touches = (b: Vec2 & { radius: number }) => Math.hypot(b.x - pad.x, b.z - pad.z) <= pad.radius + b.radius;
    const aboard = (u: Unit) => !u.dead && !isAirborne(state, u) && touches(u)
      && (u.kind === "champion" || (u.mode !== "fling" && movable(u)));
    const cargo = (o: Obstacle) => o.kind === "crate" && o.alive && !o.padFlight && touches(o);
    const hasOrb = orb.alive && !orb.padFlight && touches(orb);
    const timer = state.padTimers[i];
    if (!timer || timer.fired) {
      if (hasOrb || state.units.some(aboard) || state.obstacles.some(cargo)) {
        state.padTimers[i] = { fireAt: state.roundTime + rules.jumpPad.delay, fired: false };
      }
      return;
    }
    if (state.roundTime < timer.fireAt - 1e-9) return;
    // Check contact again at release. Leaving never cancels or restarts the timer.
    timer.fired = true;
    const launch = (body: CompanionUnit | Obstacle | Orb) => {
      body.padFlight = { x: body.x, z: body.z, pad: i, progress: 0 };
      body.vx = body.vz = 0;
    };
    if (hasOrb) launch(orb);
    for (const o of state.obstacles) if (cargo(o)) launch(o);
    const riders = state.units.filter(aboard);
    for (const u of riders) {
      if (u.kind === "companion") {
        u.forced = null;
        launch(u);
        continue;
      }
      endMovement(ctx, u);
      u.brace = null;
      cancelCast(ctx, u);
      if (u.channel) {
        u.channel = null;
        ctx.events.push({ t: "channelEnd", unit: u.id });
      }
      // Keep a group spread around the landing point instead of stacking their centres.
      const x1 = pad.to.x + (riders.length > 1 ? u.x - pad.x : 0);
      const z1 = pad.to.z + (riders.length > 1 ? u.z - pad.z : 0);
      u.leap = { slot: "mobility", x0: u.x, z0: u.z, x1, z1, t: 0, duration: pad.airTime, pad: true, jumpPad: true };
      ctx.events.push({ t: "pad", unit: u.id, x: pad.x, z: pad.z, toX: x1, toZ: z1 });
    }
  });
}

/**
 * Projectiles go through portals too: a shot into one ring flies on out of the other. Where it was fired from moves
 * with it (`ox`): seen through the gate, the shot is still on the line it was fired along. The rings it went through
 * are kept (`gate`): what it drags back to its shooter, or its shooter to it, goes back the same way.
 */
export function portalProjectile(ctx: Ctx, p: Projectile): void {
  if (openPortals(ctx.state).length === 0) return;
  const moved = travel(ctx.state, p, true);
  if (!moved) return;
  const dx = moved.to.x - moved.from.x;
  const dz = moved.to.z - moved.from.z;
  p.ox += dx;
  p.oz += dz;
  p.gate = { in: p.gate?.in ?? { ...moved.from }, out: { ...moved.to } };
  ctx.events.push({ t: "portal", unit: -1, fromX: moved.from.x, fromZ: moved.from.z, toX: moved.to.x, toZ: moved.to.z });
}
