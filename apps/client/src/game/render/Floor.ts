// The floor and the wall around it. On a round arena: a slab of paving cut into the sim's tiles (so the seams in the
// picture are where a layout's surfaces begin and end) and a ring of stone blocks. On a polygonal one (ADR 0018): one
// slab of the arena's shape with the tiles painted on it, and the blocks laid along its sides. A spiked wall bristles
// with icicles. An arena's look (arenaLook.ts) may lay a painting of the whole floor under the tiles and stand a fence
// on the wall instead of the blocks (Rim.ts). Neither changes during a match; the picture is repainted only when the
// layout does (the training range switching between the lab and the arena).

import * as THREE from "three";
import { arena, lab, playableChampions, rules, type ArenaShape, type SurfaceKind } from "@smash/content";
import { arenaOf, arenaOutline, floorTiles, layoutIdOf, spikedWall, surfaceOfTile, tileFlow, wallCorners, wallReach, type FloorTile, type LayoutId, type MatchState } from "@smash/sim";
import { arenaArtUrl, arenaTexture, hash, lookOf, pavingCrop, type ArenaArtId, type ArenaLook } from "./arenaLook.ts";
import { trackLoad } from "./loadTracker.ts";
import { G, TAU, basic, canvasTexture, rand } from "./gfx.ts";
import { ENV_INK, addInk, inkMaterial, toon } from "./toon.ts";
import { zonePatch } from "./zone.ts";
import { clockRadius, runeBand } from "./OrbClock.ts";
import { spikeRow } from "./kit/spikes.ts";
import { weld } from "./kit/StaticSet.ts";
import { buildFence } from "./Rim.ts";
import { IRON_PLATE_MEAN, STONE_BLOCK_MEAN, cylinderInMetres, fixtureFace, underDrawing } from "./kit/drawn.ts";
import { masonryBox } from "./ArenaWalls.ts";

/** How thick the slab is, and how far down the wall's foundation goes. */
export const FLOOR_DEPTH = 1.1;
/** The floor is painted in these units, whatever the canvas's own size: a line 2 wide is the same line on both. */
const TEXTURE_SIZE = 1024;
/** Canvas pixels per unit under painted paving, giving a 2048 px canvas. */
const PAVING_DETAIL = 2;
/** Arc segments are at most this wide, so tile edges follow the rings. */
const ARC_STEP = (6 * Math.PI) / 180;
/** Blocks the wall is built of, all the way round. */
const RIM_BLOCKS = 72;
/** The wall's stone: darker than the paving, so the edge of the arena reads at a glance. */
const RIM_STONE = 0x6a5848;
/** The same wall round an arena of ice: frozen grey-blue stone. */
const RIM_FROZEN = 0x56697a;
/** The same wall round a foundry: soot-dark basalt, iron teeth on it, taller. */
const RIM_FORGED = 0x554c4a;
const RIM_IRON = 0x3f3836;
/** The iron plate's drawing covers this many meters each way. */
const IRON_TILE = 1.2;
/** A wall's blocks are of two heights, turn about. */
const RIM_HEIGHTS = [0.85, 1.25] as const;
const RIM_FORGED_HEIGHTS = [0.95, 1.35] as const;
/** A pier stands this tall on each corner of a dressed wall, under its brazier or its crystal. */
const CORNER_PIER = 1.7;
const BRAZIER_GLOW = 0xff8a3a;
const CRYSTAL = 0xbfe6ff;
const CRYSTAL_GLOW = 0x4aa8ff;
/** A polygonal wall's blocks are about this long. */
const RIM_BLOCK = 1.6;
/** Icicles along a spiked wall: how far apart, how long and thick, and the two heights they jut out at. */
export const ICICLE_STEP = 0.5;
export const ICICLE_LENGTH = 0.42;
export const ICICLE_RADIUS = 0.1;
export const ICICLE_HEIGHTS = [0.3, 0.68] as const;
/** Tint of the slab's cut faces. */
const SIDE: [number, number, number] = [0.58, 0.5, 0.44];

interface Buffers {
  pos: number[];
  normal: number[];
  uv: number[];
  color: number[];
  index: number[];
}

/** Appends one tile (top, underside and the four sides) to the buffers. `ox, oz` are subtracted from positions. */
function addTile(b: Buffers, t: FloorTile, ox: number, oz: number, reach: number): void {
  const R2 = reach * 2;
  const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: readonly [number, number, number]): number => {
    b.pos.push(x - ox, y, z - oz);
    b.normal.push(nx, ny, nz);
    // The whole floor shares one texture, laid over the arena from above.
    b.uv.push(0.5 + x / R2, 0.5 + z / R2);
    b.color.push(c[0], c[1], c[2]);
    return b.pos.length / 3 - 1;
  };
  const quad = (a: number, c: number, d: number, e: number) => b.index.push(a, c, d, a, d, e);
  const steps = Math.max(1, Math.ceil(t.span / ARC_STEP));
  const top: [number, number, number] = [1, 1, 1];
  const disc = t.r0 === 0;
  for (let i = 0; i < steps; i++) {
    const a0 = t.a0 + (t.span * i) / steps;
    const a1 = t.a0 + (t.span * (i + 1)) / steps;
    const s0 = Math.sin(a0);
    const c0 = Math.cos(a0);
    const s1 = Math.sin(a1);
    const c1 = Math.cos(a1);
    for (const [y, ny] of [
      [0, 1],
      [-FLOOR_DEPTH, -1],
    ] as const) {
      const col = ny > 0 ? top : SIDE;
      const p = [
        vertex(s0 * t.r0, y, c0 * t.r0, 0, ny, 0, col),
        vertex(s0 * t.r1, y, c0 * t.r1, 0, ny, 0, col),
        vertex(s1 * t.r1, y, c1 * t.r1, 0, ny, 0, col),
        vertex(s1 * t.r0, y, c1 * t.r0, 0, ny, 0, col),
      ] as const;
      if (ny > 0) quad(p[0], p[1], p[2], p[3]);
      else quad(p[0], p[3], p[2], p[1]);
    }
    // Outer and inner faces of the ring.
    for (const [r, sign] of [
      [t.r1, 1],
      [t.r0, -1],
    ] as const) {
      if (r === 0) continue;
      const p = [
        vertex(s0 * r, 0, c0 * r, s0 * sign, 0, c0 * sign, SIDE),
        vertex(s0 * r, -FLOOR_DEPTH, c0 * r, s0 * sign, 0, c0 * sign, SIDE),
        vertex(s1 * r, -FLOOR_DEPTH, c1 * r, s1 * sign, 0, c1 * sign, SIDE),
        vertex(s1 * r, 0, c1 * r, s1 * sign, 0, c1 * sign, SIDE),
      ] as const;
      if (sign > 0) quad(p[0], p[1], p[2], p[3]);
      else quad(p[0], p[3], p[2], p[1]);
    }
  }
  if (disc) return;
  // The two straight ends.
  for (const [a, sign] of [
    [t.a0, -1],
    [t.a0 + t.span, 1],
  ] as const) {
    const s = Math.sin(a);
    const c = Math.cos(a);
    const nx = c * sign;
    const nz = -s * sign;
    const p = [
      vertex(s * t.r0, 0, c * t.r0, nx, 0, nz, SIDE),
      vertex(s * t.r0, -FLOOR_DEPTH, c * t.r0, nx, 0, nz, SIDE),
      vertex(s * t.r1, -FLOOR_DEPTH, c * t.r1, nx, 0, nz, SIDE),
      vertex(s * t.r1, 0, c * t.r1, nx, 0, nz, SIDE),
    ] as const;
    if (sign > 0) quad(p[0], p[3], p[2], p[1]);
    else quad(p[0], p[1], p[2], p[3]);
  }
}

/** A circle as the corners of a polygon fine enough that its edge reads round (a third of the tiles' arc step). */
function circleCorners(radius: number): { x: number; z: number }[] {
  const n = Math.ceil(TAU / (ARC_STEP / 3));
  return Array.from({ length: n }, (_, k) => ({ x: Math.sin((k * TAU) / n) * radius, z: Math.cos((k * TAU) / n) * radius }));
}

/** Appends a slab of a polygon's shape (top, underside and its sides), the texture laid over it from above. */
function addSlab(b: Buffers, corners: readonly { x: number; z: number }[], reach: number): void {
  const R2 = reach * 2;
  const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: readonly [number, number, number]): number => {
    b.pos.push(x, y, z);
    b.normal.push(nx, ny, nz);
    b.uv.push(0.5 + x / R2, 0.5 + z / R2);
    b.color.push(c[0], c[1], c[2]);
    return b.pos.length / 3 - 1;
  };
  const top: [number, number, number] = [1, 1, 1];
  const n = corners.length;
  for (const [y, ny] of [
    [0, 1],
    [-FLOOR_DEPTH, -1],
  ] as const) {
    const col = ny > 0 ? top : SIDE;
    const centre = vertex(0, y, 0, 0, ny, 0, col);
    const ring = corners.map((c) => vertex(c.x, y, c.z, 0, ny, 0, col));
    // Corners run from +z toward +x: (centre, corner, next corner) faces up.
    for (let i = 0; i < n; i++) {
      const a = ring[i]!;
      const c = ring[(i + 1) % n]!;
      if (ny > 0) b.index.push(centre, a, c);
      else b.index.push(centre, c, a);
    }
  }
  for (let i = 0; i < n; i++) {
    const p = corners[i]!;
    const q = corners[(i + 1) % n]!;
    const mx = (p.x + q.x) / 2;
    const mz = (p.z + q.z) / 2;
    const ml = Math.hypot(mx, mz) || 1;
    const nx = mx / ml;
    const nz = mz / ml;
    const v = [
      vertex(p.x, 0, p.z, nx, 0, nz, SIDE),
      vertex(p.x, -FLOOR_DEPTH, p.z, nx, 0, nz, SIDE),
      vertex(q.x, -FLOOR_DEPTH, q.z, nx, 0, nz, SIDE),
      vertex(q.x, 0, q.z, nx, 0, nz, SIDE),
    ] as const;
    b.index.push(v[0], v[1], v[2], v[0], v[2], v[3]);
  }
}

/** A place along the inside of the wall: a point on it, and the inward-facing angle there (0 = facing -z from +z). */
interface WallSpot {
  x: number;
  z: number;
  /** Angle of the wall's outward normal (0 = +z, PI/2 = +x). */
  out: number;
}

/**
 * The straight sides of a polygonal or rectangular wall: which way each faces (0 = +z, PI/2 = +x), how far out it
 * stands and half its length. Each side meets the next at `turn`, half the angle the wall turns there.
 */
function straightSides(shape: ArenaShape): { angle: number; out: number; half: number; turn: number }[] {
  if (shape.kind === "circle") return [];
  if (shape.kind === "rect") {
    return [0, 1, 2, 3].map((k) => ({ angle: (k * TAU) / 4, out: k % 2 ? shape.halfWidth : shape.halfDepth, half: k % 2 ? shape.halfDepth : shape.halfWidth, turn: Math.PI / 4 }));
  }
  const half = shape.apothem * Math.tan(Math.PI / shape.sides);
  return Array.from({ length: shape.sides }, (_, k) => ({ angle: (k * TAU) / shape.sides, out: shape.apothem, half, turn: Math.PI / shape.sides }));
}

/** Spots every `step` meters along the inner face of the wall, `inset` meters in from it. */
function wallSpots(shape: ArenaShape, step: number, inset: number): WallSpot[] {
  const spots: WallSpot[] = [];
  if (shape.kind === "circle") {
    const r = shape.radius - inset;
    const n = Math.round((TAU * shape.radius) / step);
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * TAU;
      spots.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, out: a });
    }
    return spots;
  }
  for (const side of straightSides(shape)) {
    const n = Math.max(1, Math.round((side.half * 2) / step));
    const sx = Math.sin(side.angle);
    const sz = Math.cos(side.angle);
    const r = side.out - inset;
    // Clear of the corners, where two sides' rows would cross.
    for (let i = 0; i < n; i++) {
      const t = -side.half + ((i + 0.5) * side.half * 2) / n;
      if (Math.abs(t) > side.half - step * 0.5) continue;
      spots.push({ x: sx * r + sz * t, z: sz * r - sx * t, out: side.angle });
    }
  }
  return spots;
}

function toGeometry(b: Buffers): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(b.normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(b.color, 3));
  g.setIndex(b.index);
  return g;
}

/** A soft round glow for a lantern's or a crystal's halo. */
export function glowTexture(): THREE.CanvasTexture {
  return canvasTexture(64, 64, (g, w) => {
    const m = w / 2;
    const grd = g.createRadialGradient(m, m, 0, m, m, m);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.35, "rgba(255,255,255,.35)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, w);
  });
}

const emptyBuffers = (): Buffers => ({ pos: [], normal: [], uv: [], color: [], index: [] });

/** Traces a tile's outline on the floor canvas. */
function tilePath(g: CanvasRenderingContext2D, t: FloorTile, k: number, m: number): void {
  g.beginPath();
  if (t.r0 === 0) {
    g.arc(m, m, t.r1 * k, 0, TAU);
    return;
  }
  // World angle a (0 = +z, toward +x) is canvas angle a − 90°: canvas y runs toward −z.
  const a0 = t.a0 - Math.PI / 2;
  const a1 = a0 + t.span;
  g.arc(m, m, t.r1 * k, a0, a1);
  g.arc(m, m, t.r0 * k, a1, a0, true);
  g.closePath();
}

/**
 * The paving, one slab per tile. Greyed stone in a
 * narrow range of values (ART_STYLE §8): the champions, telegraphs and cracks are what stands out on it, and the seams
 * are an ink line rather than a black grid.
 */
function paintBase(g: CanvasRenderingContext2D, S: number, reach: number): void {
  const m = S / 2;
  const k = m / reach;
  const grd = g.createRadialGradient(m, m, 0, m, m, m);
  grd.addColorStop(0, "#a08f77");
  grd.addColorStop(0.65, "#93826a");
  grd.addColorStop(1, "#776753");
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  g.lineWidth = 2.2;
  g.lineJoin = "round";
  for (const t of floorTiles) {
    tilePath(g, t, k, m);
    g.fillStyle = Math.random() < 0.5 ? `rgba(250,240,222,${rand(0.02, 0.06)})` : `rgba(60,46,34,${rand(0.02, 0.07)})`;
    g.fill();
    g.strokeStyle = "rgba(46,21,25,.42)";
    g.stroke();
  }
  // A little paper grain, not speckle.
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = Math.random() < 0.5 ? "rgba(250,240,222,.05)" : "rgba(46,30,22,.06)";
    g.fillRect(Math.random() * S, Math.random() * S, 2, 2);
  }
}

const pavings = new Map<ArenaArtId, HTMLImageElement>();

/**
 * Return cached art immediately. A pending image calls `ready` on load to invalidate the first paint. Its load is
 * counted (loadTracker.ts): the loading screen before a fight waits for it, so the floor is not repainted and its
 * texture not uploaded again in the middle of the fight.
 */
export function pavingImage(id: ArenaArtId, ready: () => void): HTMLImageElement {
  let img = pavings.get(id);
  if (!img) {
    img = new Image();
    const over = trackLoad(arenaArtUrl(id));
    img.addEventListener("load", over, { once: true });
    img.addEventListener("error", over, { once: true });
    img.src = arenaArtUrl(id);
    pavings.set(id, img);
  }
  if (!img.complete) img.addEventListener("load", ready, { once: true });
  return img;
}

/**
 * A painted paving: the look's drawing of the whole floor from above, laid from wall to wall, some of its colour
 * taken out (`pavingMute`) and darkened toward the wall like the plain slabs (`pavingEdge`), so the middle of the
 * floor is its lightest part and the champions, telegraphs and rifts still stand out on it (ART_STYLE §8).
 */
function paintPaving(g: CanvasRenderingContext2D, S: number, img: HTMLImageElement, look: ArenaLook, labActive: boolean): void {
  const m = S / 2;
  if (!look.paving) return;
  g.drawImage(img, ...pavingCrop(look.paving, labActive), 0, 0, S, S);
  g.save();
  if (look.pavingMute > 0) {
    g.globalCompositeOperation = "saturation";
    g.fillStyle = `rgba(128,128,128,${look.pavingMute})`;
    g.fillRect(0, 0, S, S);
  }
  if (look.pavingWash) {
    g.globalCompositeOperation = "source-over";
    g.fillStyle = look.pavingWash;
    g.fillRect(0, 0, S, S);
  }
  g.globalCompositeOperation = "multiply";
  const grd = g.createRadialGradient(m, m, 0, m, m, m);
  grd.addColorStop(0, "#ffffff");
  grd.addColorStop(0.46, "#f6f3ef");
  grd.addColorStop(1, look.pavingEdge);
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  g.restore();
}

/** Bake light from the rim into the paving, below every hazard and marking. */
function rimLight(g: CanvasRenderingContext2D, shape: ArenaShape, look: ArenaLook, reach: number): void {
  if (shape.kind !== "polygon" || (look.scene !== "forge" && look.scene !== "thunder")) return;
  const forge = look.scene === "forge";
  const half = TEXTURE_SIZE / 2;
  const step = shape.apothem * Math.tan(Math.PI / shape.sides) / 3.5;
  const lights = forge ? [0] : [-2 * step, 2 * step, 3.5 * step];
  const r = forge ? 7 : 3.6;
  g.save();
  g.translate(half, half);
  g.scale(half / reach, half / reach);
  g.globalCompositeOperation = "screen";
  for (let i = 0; i < shape.sides; i++) {
    for (const x of lights) {
      const z = shape.apothem;
      const pool = g.createRadialGradient(x, z, 0, x, z, r);
      pool.addColorStop(0, forge ? "rgba(255,96,20,.48)" : "rgba(255,173,80,.37)");
      pool.addColorStop(.45, forge ? "rgba(255,83,18,.17)" : "rgba(255,151,58,.11)");
      pool.addColorStop(1, "rgba(255,108,30,0)");
      g.fillStyle = pool;
      g.fillRect(x-r, z-r, 2*r, 2*r);
    }
    g.rotate(TAU / shape.sides);
  }
  g.restore();
}

/**
 * A trough's iron frame reaches as far each side of the crack as a champion standing beside it is burned: the frame
 * is the only mark of where the fire reaches (nothing else is drawn round a rift). `plate`: a band of iron plate from
 * edge to edge. `kerbs`: two thin iron kerbs with the paving left bare between them.
 */
const TROUGH_FRAME = rules.rifts.halfWidth + Math.max(...playableChampions.map((c) => c.stats.radius)) * rules.areaBodyFactor;
const TROUGH_STYLE: "plate" | "kerbs" = "plate";
/** The dark channel down the middle, where the crack opens (meters wide). */
const TROUGH_CHANNEL = 0.44;

/** Small folded leaves, one draw for the entire garden. Their fall uses the ivy clock in toon.ts. */
function gardenLeaves(state: MatchState): THREE.InstancedMesh {
  const hedges = arenaOf(state).obstacles.filter((o) => o.kind === "hedge");
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.16, -0.09, 0, 0, 0, 0.045, 0, 0.09, 0, 0, 0, 0, 0.12], 3));
  leaf.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3]);
  leaf.computeVertexNormals();
  const material = toon(0xffffff, null, "thing", true, "leaves");
  const leaves = new THREE.InstancedMesh(leaf, material, hedges.length * 8);
  const m = new THREE.Matrix4();
  const color = new THREE.Color();
  let i = 0;
  for (const h of hedges) {
    const a = (h.rotDeg * Math.PI) / 180;
    for (let j = 0; j < 8; j++, i++) {
      const u = (2 * hash(i + 12) - 1) * h.halfWidth;
      const v = (j % 2 ? -1 : 1) * (h.halfDepth + 0.36 + hash(i + 26) * 0.95);
      m.makeRotationY(hash(i + 8) * TAU);
      m.setPosition(h.x + u * Math.cos(a) - v * Math.sin(a), 0.018, h.z + u * Math.sin(a) + v * Math.cos(a));
      leaves.setMatrixAt(i, m);
      leaves.setColorAt(i, color.setHex(i % 3 ? 0x79984c : 0xd49940));
    }
  }
  return leaves;
}

/** Paint only permanent footprints, in the same coordinates as the paving. This runs on layout changes,
 * before the channels and surface markings, so dormant rifts stay dark. The Quay has its own ground. */
function paintFootprints(g: CanvasRenderingContext2D, state: MatchState, look: ArenaLook, k: number, m: number): void {
  if (layoutIdOf(state) === "lab" || layoutIdOf(state) === "test") return;
  const hot = look.walls === "anvil";
  const frozen = look.walls === "ice";
  for (const o of arenaOf(state).obstacles) {
    if (o.kind !== "stone" && o.kind !== "concrete" && o.kind !== "hedge") continue;
    const pillar = o.kind === "stone";
    const w = pillar ? o.radius : o.halfWidth;
    const d = pillar ? o.radius : o.halfDepth;
    g.save();
    g.translate(m + k * o.x, m - k * o.z);
    if (!pillar) g.rotate((-o.rotDeg * Math.PI) / 180);
    g.scale(k, k);
    if (hot || frozen) {
      g.save();
      const reach = pillar ? 2.65 : 1.45;
      g.scale(w + reach, d + reach);
      g.globalCompositeOperation = "screen";
      const light = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      light.addColorStop(0, hot ? "#ff9828" : "#75c8ffbb");
      light.addColorStop(0.32, hot ? "#ff6d05d8" : "#699dff88");
      light.addColorStop(0.65, hot ? "#ff4b055d" : "#597eff33");
      light.addColorStop(1, hot ? "#ff2e0000" : "#597eff00");
      g.fillStyle = light;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
    // The tight shadow at the foot anchors even the side facing the sun.
    g.fillStyle = "#1c102417";
    for (const out of [0.36, 0.21, 0.12]) {
      g.beginPath();
      if (pillar) g.arc(0, 0, w + out, 0, TAU);
      else g.roundRect(-w - out, -d - out, 2 * (w + out), 2 * (d + out), out);
      g.fill();
    }
    g.restore();
  }
}

/**
 * The troughs a look's rifts run in: iron along each one, with a paler worn lip and a row of rivets down both sides.
 * The crack and its fire are drawn over it (Hazards.ts); this is the floor round them, so a rift at rest reads as a
 * channel built into the foundry and not as a crack that happens to be there.
 */
function paintTroughs(g: CanvasRenderingContext2D, state: MatchState, k: number, m: number): void {
  const px = (p: { x: number; z: number }): [number, number] => [m + p.x * k, m - p.z * k];
  // Lip, rivets and their spacing keep their proportions on a narrower frame.
  const s = TROUGH_FRAME / 1.05;
  const plate = TROUGH_STYLE === "plate";
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const rift of state.rifts) {
    // A kerb runs straight from end to end, `side` meters off the line between the crack's ends: the crack wanders,
    // cut stone does not.
    const first = rift.points[0]!;
    const last = rift.points[rift.points.length - 1]!;
    const run = Math.hypot(last.x - first.x, last.z - first.z) || 1;
    const trace = (side = 0) => {
      g.beginPath();
      if (side === 0) rift.points.forEach((p, i) => (i ? g.lineTo(...px(p)) : g.moveTo(...px(p))));
      else {
        const ox = (-(last.z - first.z) / run) * side;
        const oz = ((last.x - first.x) / run) * side;
        g.moveTo(...px({ x: first.x + ox, z: first.z + oz }));
        g.lineTo(...px({ x: last.x + ox, z: last.z + oz }));
      }
    };
    const stroke = (style: string, width: number, side = 0) => {
      trace(side);
      g.strokeStyle = style;
      g.lineWidth = width * k;
      g.stroke();
    };
    if (plate) {
      stroke("rgba(34,26,24,.9)", TROUGH_FRAME * 2 + 0.16 * s);
      stroke("#5b524f", TROUGH_FRAME * 2);
      stroke("rgba(150,138,130,.5)", TROUGH_FRAME * 2 - 0.3 * s);
      stroke("#4a4240", TROUGH_FRAME * 2 - 0.42 * s);
    } else {
      for (const side of [-1, 1]) {
        g.lineCap = "butt";
        stroke("rgba(34,26,24,.9)", 0.26 * s, side * (TROUGH_FRAME - 0.13 * s));
        stroke("#6a605c", 0.16 * s, side * (TROUGH_FRAME - 0.13 * s));
        g.lineCap = "round";
      }
      stroke("rgba(30,22,20,.35)", TROUGH_CHANNEL + 0.5);
    }
    // The channel itself, dark where the crack will open.
    stroke("#2a2120", TROUGH_CHANNEL);
    if (!plate) continue;
    // Rivets down both sides.
    for (let i = 0; i + 1 < rift.points.length; i++) {
      const a = rift.points[i]!;
      const b = rift.points[i + 1]!;
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      const n = Math.max(1, Math.round(l / (0.9 * Math.sqrt(s))));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        for (const side of [-1, 1]) {
          const off = side * (TROUGH_FRAME - 0.3 * s);
          const [x, y] = px({ x: a.x + (b.x - a.x) * t + (-(b.z - a.z) / l) * off, z: a.z + (b.z - a.z) * t + ((b.x - a.x) / l) * off });
          const r = Math.max(0.045, 0.07 * s);
          g.fillStyle = "rgba(28,20,18,.85)";
          g.beginPath();
          g.arc(x + 0.6, y + 0.6, (r + 0.015) * k, 0, TAU);
          g.fill();
          g.fillStyle = "#8a7f79";
          g.beginPath();
          g.arc(x, y, r * k, 0, TAU);
          g.fill();
        }
      }
    }
  }
  g.restore();
}

/** Colour of each surface laid over the sandstone (stone is not painted). */
const SURFACE_FILL: Partial<Record<SurfaceKind, string>> = {
  ice: "rgba(232,246,255,.95)",
  water: "rgba(70,140,200,.8)",
  mud: "rgba(84,58,34,.9)",
  hot: "rgba(120,30,12,.92)",
  conveyor: "rgba(92,98,108,.95)",
  grass: "rgba(78,140,58,.92)",
};

/**
 * A floor of ice from wall to wall (a layout whose own floor is ice): one sheet, pale in the middle and bluer toward
 * the wall, with long skate-worn streaks and a few cracks, and no seams: it is not paved.
 */
function paintIceSheet(g: CanvasRenderingContext2D, S: number): void {
  const m = S / 2;
  const grd = g.createRadialGradient(m, m * 0.9, 0, m, m, m * 1.05);
  grd.addColorStop(0, "#c4e6f7");
  grd.addColorStop(0.6, "#a3d3ee");
  grd.addColorStop(1, "#78b4dc");
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  g.lineCap = "round";
  // Streaks: long faint curves, as skates and slides leave them.
  for (let i = 0; i < 70; i++) {
    const x = hash(i * 2.1) * S;
    const y = hash(i * 3.7) * S;
    const a = hash(i * 5.3) * TAU;
    const l = (0.08 + hash(i * 7.9) * 0.18) * S;
    g.strokeStyle = `rgba(255,255,255,${0.18 + hash(i * 1.7) * 0.25})`;
    g.lineWidth = 1.5 + hash(i * 9.1) * 2.5;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a + 0.4) * l * 0.6, y + Math.sin(a + 0.4) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  // Cracks: thin ink-blue lines that branch, few enough to stay quiet under the fight.
  g.lineJoin = "round";
  for (let i = 0; i < 26; i++) {
    let x = hash(i * 11.3) * S;
    let y = hash(i * 13.1) * S;
    let a = hash(i * 17.7) * TAU;
    g.strokeStyle = "rgba(40,90,140,.4)";
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 5; j++) {
      a += (hash(i * 19 + j) - 0.5) * 1.3;
      const l = 10 + hash(i * 23 + j) * 26;
      x += Math.cos(a) * l;
      y += Math.sin(a) * l;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // Glints.
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(255,255,255,${0.25 + hash(i * 3.3) * 0.4})`;
    g.fillRect(hash(i * 1.9) * S, hash(i * 2.7) * S, 2, 2);
  }
}

/** Stone under packed snow, where a floor of ice leaves paving bare of it: snow-white slabs with grey seams. */
const SNOW_FILL = "rgba(250,251,252,.98)";
/** The snow's drawing on the floor covers this many meters each way. */
const SNOW_TILE = 1.6;

const LAB_CELL: Partial<Record<SurfaceKind, number>> = { ice: 0, water: 1, mud: 2, hot: 3, conveyor: 4, grass: 5 };

/**
 * Paints the layout's surfaces over the floor: a fill per tile and a texture that says what it does. Tiles of the
 * layout's own floor are left as painted (`base`); on a floor of ice, stone is drawn as paving under packed snow.
 */
function paintSurfaces(g: CanvasRenderingContext2D, state: MatchState, k: number, m: number, base: SurfaceKind,
  snow: HTMLImageElement | null, art: HTMLImageElement | null): void {
  // Stone on a floor of ice is stone under snow: the snow's drawing (drifts from above) laid in meters, once it is in.
  let snowFill: string | CanvasPattern = SNOW_FILL;
  if (snow?.complete && snow.naturalWidth > 0) {
    const pattern = g.createPattern(snow, "repeat");
    if (pattern) {
      pattern.setTransform(new DOMMatrix().scaleSelf((SNOW_TILE * k) / snow.naturalWidth));
      snowFill = pattern;
    }
  }
  floorTiles.forEach((t, i) => {
    const kind = surfaceOfTile(state, i);
    if (kind === base) return;
    if (kind === "stone") {
      tilePath(g, t, k, m);
      g.fillStyle = snowFill;
      g.fill();
      g.strokeStyle = "rgba(120,140,155,.45)";
      g.lineWidth = 2;
      g.stroke();
      return;
    }
    const fill = SURFACE_FILL[kind];
    if (!fill) return;
    g.save();
    tilePath(g, t, k, m);
    g.fillStyle = fill;
    g.fill();
    g.clip();
    const cx = m + t.x * k;
    const cz = m - t.z * k;
    const s = 1.4 * k;
    // One continuous drawing per region. Clip it to the exact tiles the sim painted,
    // including the steps at the outer edge. Allow for the corners of the outer tiles.
    const patch = art && lab.surfaces.find(p => p.surface === kind);
    const cell = LAB_CELL[kind];
    if (patch && cell !== undefined && art.complete && art.naturalWidth > 0) {
      const size = art.naturalWidth / 3;
      const length = (patch.shape === "circle" ? patch.radius : patch.halfWidth) + 1.5;
      const width = (patch.shape === "circle" ? patch.radius : patch.halfDepth) + 1.5;
      g.save();
      g.translate(m + patch.x * k, m - patch.z * k);
      if (kind === "conveyor") g.rotate(tileFlow(state, i));
      const w = (kind === "conveyor" ? width : length) * k;
      const h = length * k;
      g.globalAlpha = kind === "hot" ? 0.84 : 0.94;
      g.drawImage(art, (cell % 3) * size + 3, Math.floor(cell / 3) * size + 3, size - 6, size - 6, -w, -h, 2 * w, 2 * h);
      g.restore();
    }
    if (kind === "hot") {
      // Keep the full damaging footprint legible even on the brightest paving.
      g.strokeStyle = "#fe7d2c";
      g.lineWidth = 0.07 * k;
      g.shadowColor = "#fc4c0c";
      g.shadowBlur = 0.14 * k;
      g.stroke();
    }
    if (kind === "conveyor") {
      // Chevrons pointing the way it carries. Canvas y runs toward -z.
      const a = tileFlow(state, i);
      const dx = Math.sin(a);
      const dz = -Math.cos(a);
      g.strokeStyle = "rgba(255,206,60,.95)";
      g.lineWidth = 4;
      for (const off of [-0.35, 0.35]) {
        const tx = cx + dx * off * s;
        const tz = cz + dz * off * s;
        g.beginPath();
        g.moveTo(tx - dx * s * 0.25 - dz * s * 0.3, tz - dz * s * 0.25 + dx * s * 0.3);
        g.lineTo(tx, tz);
        g.lineTo(tx - dx * s * 0.25 + dz * s * 0.3, tz - dz * s * 0.25 - dx * s * 0.3);
        g.stroke();
      }
    }
    g.restore();
  });
}

const DAIS_SANDSTONE = ["#c2b496", "#b3a486", "#a29275"] as const;
/** Centre of the carved socket surround within each 512 px cell of dais.webp. */
const INLAY_CENTRES = [
  [256.5, 254], [256, 255], [256.5, 254.5],
  [256.5, 255], [256, 255.5], [255, 255],
] as const;

/**
 * The orb's dais, where the layout has one: a single piece of paler, finer stone laid over the paving in the middle.
 * The carving stops at the clock's inner rail. Its outer band stays clear for the runes (OrbClock.ts).
 */
export function paintDais(g: CanvasRenderingContext2D, state: MatchState, k: number, m: number, inlays: HTMLImageElement): void {
  const look = lookOf(state);
  const tones = look.dais ?? DAIS_SANDSTONE;
  const R = clockRadius(state);
  if (R === null) return;
  const px = (r: number) => r * k;
  const ring = (r: number) => {
    g.beginPath();
    g.arc(m, m, px(r), 0, TAU);
  };
  g.save();
  ring(R);
  const grd = g.createRadialGradient(m, m, 0, m, m, px(R));
  grd.addColorStop(0, tones[0]);
  grd.addColorStop(0.7, tones[1]);
  grd.addColorStop(1, tones[2]);
  g.fillStyle = grd;
  g.fill();
  g.clip();
  // Fine grain: lighter flecks, so it reads as dressed stone rather than the rough paving.
  for (let i = 0; i < 1600; i++) {
    const a = hash(i * 3.1) * TAU;
    const r = Math.sqrt(hash(i * 7.7)) * R;
    g.fillStyle = hash(i * 1.3) < 0.5 ? "rgba(255,248,232,.10)" : "rgba(70,56,40,.08)";
    g.fillRect(m + Math.sin(a) * px(r), m - Math.cos(a) * px(r), 2, 2);
  }
  const band = runeBand(R);
  // Six 512 px carvings, baked into the paving so they cost no extra material or draw.
  // Allow for the hand-drawn offset and keep the grey backing outside the clipped circle.
  const inner = px(band.inner);
  ring(band.inner);
  if (inlays.complete && inlays.naturalWidth > 0) {
    g.save();
    g.clip();
    // Keep the carving one value step below the active clock. A busy engraving behind a fight
    // should still read as stone when the runes change hands.
    g.globalAlpha = 0.5;
    const [cx, cy] = INLAY_CENTRES[look.inlay];
    const x = (look.inlay % 3) * 512 + cx;
    const y = Math.floor(look.inlay / 3) * 512 + cy;
    const half = 248;
    g.drawImage(inlays, x - half, y - half, 2 * half, 2 * half, m - inner, m - inner, inner * 2, inner * 2);
    g.restore();
  }
  // Bake the shadow into the same canvas, before the bevel, rune lights or occupation ring.
  // The outer course is set a little deeper to separate the blue ticks from the stone.
  const shade = g.createRadialGradient(m, m, 0, m, m, px(R));
  shade.addColorStop(0, "#dedede");
  shade.addColorStop(band.inner / R, "#d7d7d7");
  shade.addColorStop(1, "#c6c6c6");
  g.save();
  g.globalCompositeOperation = "multiply";
  g.fillStyle = shade;
  g.fillRect(m - px(R), m - px(R), px(R) * 2, px(R) * 2);
  g.restore();
  g.strokeStyle = "rgba(60,40,30,.52)";
  g.lineWidth = 2;
  g.stroke();
  g.restore();
  // Its edge: a heavy ink line, a pale bevel just inside.
  g.strokeStyle = "rgba(255,244,220,.28)";
  g.lineWidth = 3;
  ring(R - 0.05);
  g.stroke();
  g.strokeStyle = "rgba(40,18,20,.75)";
  g.lineWidth = 4;
  ring(R);
  g.stroke();
}

/** What an arena stands on, whoever builds it: the painted floor and its wall here, or a scene of its own (sets/). */
export interface Ground {
  readonly group: THREE.Group;
  /** Where its braziers burn: the world lights their fires (it owns the particles). */
  readonly braziers: readonly { x: number; y: number; z: number }[];
  update(state: MatchState, time: number): void;
}

export class Floor implements Ground {
  readonly group = new THREE.Group();
  private readonly texture: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  /** The layout the picture shows (repainted when the training range switches between the lab and the arena). */
  private layout: LayoutId | null = null;

  /** The wall's furthest point from the centre: the texture is laid over a square this far out each way. */
  private readonly reach: number;
  /** The look's painting of the paving, where it has one (drawn once it has loaded; the plain slabs until then). */
  private readonly paving: HTMLImageElement | null;
  private readonly inlays: HTMLImageElement;
  private readonly labArt: HTMLImageElement | null;
  /** The snow's drawing, for stone on a floor of ice (null on any other floor). */
  private readonly snow: HTMLImageElement | null;
  private readonly look: ArenaLook;
  /** Where the wall's braziers burn: the world lights their fires (it owns the particles). */
  readonly braziers: { x: number; y: number; z: number }[] = [];

  constructor(state: MatchState) {
    // Built where the wall stands at the start of a round: the Press's moving walls are PressWalls.ts.
    const shape = arenaOutline(state);
    const look = lookOf(state);
    this.look = look;
    this.reach = wallReach(shape);
    const b = emptyBuffers();
    // The sim's grid of tiles reaches arena.radius: a round arena of that size is laid in its tiles, any other
    // (a wider circle, a polygon, a rectangle) is one slab of its shape with the painting laid over it.
    if (shape.kind === "circle" && shape.radius === arena.radius) for (const t of floorTiles) addTile(b, t, 0, 0, this.reach);
    else addSlab(b, shape.kind === "circle" ? circleCorners(shape.radius) : wallCorners(shape), this.reach);
    this.canvas = document.createElement("canvas");
    const detail = look.paving ? PAVING_DETAIL : 1;
    this.canvas.width = this.canvas.height = TEXTURE_SIZE * detail;
    this.canvas.getContext("2d")!.scale(detail, detail);
    // Repainted when the painting arrives.
    const repaint = () => { this.layout = null; };
    this.paving = look.paving ? pavingImage(look.paving.art, repaint) : null;
    this.inlays = pavingImage("dais", repaint);
    this.labArt = state.config.mode === "training" ? pavingImage("lab", repaint) : null;
    this.snow = arenaOf(state).floor === "ice" ? pavingImage("snow", repaint) : null;
    paintBase(this.canvas.getContext("2d")!, TEXTURE_SIZE, this.reach);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    // Cel-shaded, the picture laid over the top, vertex colours darkening the cut faces.
    // The ground: sudden death's void does not cut it, its floor lies over it (ZoneFloor.ts).
    const material = toon(0xffffff, this.texture, "ground", true, look.walls === "ivy" ? "clouds" : undefined);
    material.vertexColors = true;
    const mesh = new THREE.Mesh(toGeometry(b), material);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    if (look.walls === "ivy") this.group.add(gardenLeaves(state));

    const dummy = new THREE.Object3D();
    if (look.rim === "fence" && shape.kind === "circle") this.group.add(buildFence(shape.radius, look.walls === "ivy"));
    else if (look.rim !== "lanterns") this.addBlocks(state, shape, dummy);
    this.addIcicles(state, shape, dummy);
  }

  /**
   * The wall as blocks of two heights standing on a foundation that hangs on the side of the slab, in a ring or along
   * the polygon's sides.
   */
  private addBlocks(state: MatchState, shape: ArenaShape, dummy: THREE.Object3D): void {
    const blocks: { x: number; z: number; angle: number; width: number }[] = [];
    if (shape.kind === "circle") {
      const r = shape.radius + 0.45;
      const width = (TAU * r) / RIM_BLOCKS;
      for (let i = 0; i < RIM_BLOCKS; i++) {
        const angle = ((i + 0.5) / RIM_BLOCKS) * TAU;
        blocks.push({ x: Math.sin(angle) * r, z: Math.cos(angle) * r, angle, width });
      }
    } else {
      // Each side's row runs out to where its outer face meets the next side's, so the corners close.
      for (const side of straightSides(shape)) {
        const half = side.half + 0.9 * Math.tan(side.turn);
        const n = Math.max(1, Math.round((half * 2) / RIM_BLOCK));
        const r = side.out + 0.45;
        const sx = Math.sin(side.angle);
        const sz = Math.cos(side.angle);
        for (let i = 0; i < n; i++) {
          const t = -half + ((i + 0.5) * half * 2) / n;
          blocks.push({ x: sx * r + sz * t, z: sz * r - sx * t, angle: side.angle, width: (half * 2) / n });
        }
      }
    }
    const style = this.look.rim;
    // Without a look of its own, a wall round a floor of ice is frozen stone.
    const stone = style === "forged" ? RIM_FORGED : style === "frozen" || arenaOf(state).floor === "ice" ? RIM_FROZEN : RIM_STONE;
    const heights = style === "forged" ? RIM_FORGED_HEIGHTS : RIM_HEIGHTS;
    const ink = inkMaterial(ENV_INK);
    const dressed = new THREE.Group();
    // Every block carries the drawing of one dressed block on each face, tinted to the wall's stone.
    const blockStone = toon(underDrawing(stone, STONE_BLOCK_MEAN), arenaTexture("stone-block"));
    const rim = new THREE.InstancedMesh(G.box, blockStone, blocks.length);
    // The snow on a frozen wall's blocks and corners: its drawing (drifts seen from above), once on each.
    const snowMat = style === "frozen" ? toon(0xffffff, arenaTexture("snow", THREE.RepeatWrapping)) : null;
    rim.castShadow = rim.receiveShadow = true;
    blocks.forEach((p, i) => {
      const height = heights[i % 2]!;
      dummy.position.set(p.x, (height - FLOOR_DEPTH) / 2, p.z);
      dummy.rotation.set(0, p.angle, 0);
      dummy.scale.set(p.width * 1.02, height + FLOOR_DEPTH, 0.9);
      dummy.updateMatrix();
      rim.setMatrixAt(i, dummy.matrix);
    });
    rim.instanceMatrix.needsUpdate = true;
    dressed.add(rim);

    if (style === "forged") {
      // An iron tooth on every taller block: the wall of a foundry bristles.
      const tall = blocks.filter((_, i) => i % 2 === 1);
      const tooth = spikeRow(0.34, 0.75, "tooth");
      const teeth = new THREE.InstancedMesh(tooth.geometry, tooth.material, tall.length);
      tall.forEach((p, i) => {
        dummy.position.set(p.x, heights[1] + 0.37, p.z);
        dummy.rotation.set(0, p.angle + Math.PI / 4, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        teeth.setMatrixAt(i, dummy.matrix);
      });
      teeth.instanceMatrix.needsUpdate = true;
      teeth.castShadow = true;
      dressed.add(teeth);
    } else if (style === "frozen") {
      // Snow lying on every block.
      const snow = new THREE.InstancedMesh(G.box, snowMat!, blocks.length);
      blocks.forEach((p, i) => {
        const thick = 0.14 + hash(i * 3.3) * 0.12;
        dummy.position.set(p.x, heights[i % 2]! + thick / 2, p.z);
        dummy.rotation.set(0, p.angle, 0);
        dummy.scale.set(p.width * 0.98, thick, 1);
        dummy.updateMatrix();
        snow.setMatrixAt(i, dummy.matrix);
      });
      snow.instanceMatrix.needsUpdate = true;
      snow.receiveShadow = true;
      dressed.add(snow);
    }

    // Something stands on every corner of a dressed wall: a brazier on a forged one, an ice crystal on a frozen one.
    const corners = style === "forged" || style === "frozen" ? wallCorners(shape) : [];
    const glow = corners.length ? new THREE.SpriteMaterial({ map: glowTexture(), color: style === "forged" ? BRAZIER_GLOW : CRYSTAL_GLOW, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }) : null;
    // A forged wall's corner plate and brazier bowl: iron plate, one material for every corner so they weld.
    const forgedIron = style === "forged" ? toon(underDrawing(RIM_IRON, IRON_PLATE_MEAN), arenaTexture("iron-plate", THREE.RepeatWrapping)) : null!;
    // The corners' coals weld into one mesh round the arena: the void cuts them one by one (zone.ts), they keep their glow.
    const coals = style === "forged" ? zonePatch(Object.assign(basic(0xffffff), { map: arenaTexture("fixtures") }), "coals", false) : null;
    const crystal = style === "frozen" ? toon(CRYSTAL, arenaTexture("glacial-ice", THREE.RepeatWrapping)) : null;
    if (crystal) {
      crystal.emissive.set(CRYSTAL_GLOW);
      crystal.emissiveIntensity = 0.48;
    }
    for (const c of corners) {
      const out = Math.hypot(c.x, c.z);
      const x = (c.x / out) * (out + 0.55);
      const z = (c.z / out) * (out + 0.55);
      const corner = new THREE.Group();
      corner.position.set(x, 0, z);
      corner.rotation.y = Math.atan2(c.x, c.z);
      const part = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number, sx = 1, sy = 1, sz = 1) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.y = y;
        mesh.scale.set(sx, sy, sz);
        mesh.castShadow = true;
        corner.add(mesh);
        return mesh;
      };
      part(G.box, blockStone, (CORNER_PIER - FLOOR_DEPTH) / 2, 1.5, CORNER_PIER + FLOOR_DEPTH, 1.5);
      let lit = CORNER_PIER;
      if (style === "forged") {
        part(masonryBox(1.7, 0.16, 1.7, IRON_TILE), forgedIron, CORNER_PIER + 0.08);
        part(cylinderInMetres(new THREE.CylinderGeometry(0.72, 0.42, 0.5, 12), IRON_TILE), forgedIron, CORNER_PIER + 0.41);
        const coal = part(fixtureFace("coals"), coals!, CORNER_PIER + 0.67, 0.6, 1, 0.6);
        coal.castShadow = false;
        lit = CORNER_PIER + 0.7;
        this.braziers.push({ x, y: lit, z });
      } else {
        part(G.box, snowMat!, CORNER_PIER + 0.1, 1.6, 0.2, 1.6);
        // A fan of ice, sharing the glacier's veins and one material across all corners.
        part(G.oct, crystal!, CORNER_PIER + 0.95, 0.42, 0.85, 0.42);
        for (const side of [-1, 1]) {
          const shard = part(G.oct, crystal!, CORNER_PIER + 0.56, 0.25, 0.58, 0.29);
          shard.position.x = side * 0.36;
          shard.rotation.z = -side * 0.54;
        }
        lit = CORNER_PIER + 0.95;
      }
      const halo = new THREE.Sprite(glow!);
      halo.position.set(0, lit + 0.1, 0);
      halo.scale.setScalar(style === "forged" ? 3.2 : 3.6);
      corner.add(halo);
      dressed.add(corner);
    }
    weld(dressed);
    addInk(dressed, ink, true);
    this.group.add(dressed);
  }

  /**
   * A spiked wall: two staggered rows of icicles jutting in from its face (a slam into it hurts more); iron spikes on a
   * forged wall. Not on the Press's moving walls, which carry their own (PressWalls.ts).
   */
  private addIcicles(state: MatchState, shape: ArenaShape, dummy: THREE.Object3D): void {
    if (spikedWall(state)) {
      const moving = arenaOf(state).press?.axis;
      // A side faces x where the sine of its angle is ±1, z where it is 0.
      const spots = wallSpots(shape, ICICLE_STEP, ICICLE_LENGTH / 2 - 0.05).filter((p) => !moving || (moving === "x") !== Math.abs(Math.sin(p.out)) > 0.5);
      const spike = spikeRow(ICICLE_RADIUS, ICICLE_LENGTH, this.look.rim === "frozen" ? "ice" : "steel");
      const icicles = new THREE.InstancedMesh(spike.geometry, spike.material, spots.length * ICICLE_HEIGHTS.length);
      icicles.castShadow = true;
      let i = 0;
      spots.forEach((p, j) => {
        ICICLE_HEIGHTS.forEach((y, row) => {
          // The upper row sits between the lower one's spikes.
          const shift = row % 2 ? ICICLE_STEP / 2 : 0;
          const tx = Math.cos(p.out);
          const tz = -Math.sin(p.out);
          dummy.position.set(p.x + tx * shift, y + (j % 3) * 0.04, p.z + tz * shift);
          // The cone's tip (+y) turned to point in, away from the wall.
          dummy.rotation.set(-Math.PI / 2, p.out, 0, "YXZ");
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          icicles.setMatrixAt(i++, dummy.matrix);
        });
      });
      icicles.instanceMatrix.needsUpdate = true;
      addInk(icicles, inkMaterial(ENV_INK), true);
      this.group.add(icicles);
    }
  }

  /** The paving and what the layout lays over it. */
  private paintLayout(state: MatchState): void {
    this.layout = layoutIdOf(state);
    const g = this.canvas.getContext("2d")!;
    const base = surfaceOfTile(state, -1);
    if (this.paving?.complete && this.paving.naturalWidth > 0) paintPaving(g, TEXTURE_SIZE, this.paving, this.look, state.training.lab);
    else if (base === "ice") paintIceSheet(g, TEXTURE_SIZE);
    else paintBase(g, TEXTURE_SIZE, this.reach);
    if (!state.training.lab) rimLight(g, arenaOutline(state), this.look, this.reach);
    paintFootprints(g, state, this.look, TEXTURE_SIZE / 2 / this.reach, TEXTURE_SIZE / 2);
    if (this.look.troughs) paintTroughs(g, state, TEXTURE_SIZE / 2 / this.reach, TEXTURE_SIZE / 2);
    paintSurfaces(g, state, TEXTURE_SIZE / 2 / this.reach, TEXTURE_SIZE / 2, base, this.snow, state.training.lab ? this.labArt : null);
    paintDais(g, state, TEXTURE_SIZE / 2 / this.reach, TEXTURE_SIZE / 2, this.inlays);
    this.texture.needsUpdate = true;
  }

  update(state: MatchState): void {
    if (layoutIdOf(state) !== this.layout) this.paintLayout(state);
  }
}
