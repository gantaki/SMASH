// The destructible floor and the wall around it, drawn from sim state: cracked tiles, tiles shaking before they drop,
// tiles tumbling into the abyss, wall sections wearing down and going. Driven by state rather than by events, so a
// rewind (kill cam) or a snapshot that skips ahead always ends up showing what the sim has.

import * as THREE from "three";
import { arena } from "@smash/content";
import { floorTiles, layoutIdOf, rimArc, surfaceOfTile, tileFlow, tileMaxHp, type FloorTile, type LayoutId, type MatchState } from "@smash/sim";
import type { SurfaceKind } from "@smash/content";
import { G, TAU, rand } from "./gfx.ts";
import { ENV_INK, addInk, inkMaterial, toon } from "./toon.ts";

/** How thick the slabs are (thick enough to read as a slab from above when a neighbour is gone), and how far down the rim's foundation goes. */
export const FLOOR_DEPTH = 1.1;
const TEXTURE_SIZE = 1024;
/** Arc segments are at most this wide, so tile edges follow the rings. */
const ARC_STEP = (6 * Math.PI) / 180;
const GRAVITY = 26;
/** Dropped tiles are removed once they are this deep: far out of sight. */
const GONE_BELOW = -70;
/** Where a broken wall block is parked. */
const OUT_OF_SIGHT = -1000;
const RIM_BLOCKS = 2;
const RIM_FRESH = new THREE.Color(0xffffff);
const RIM_WORN = new THREE.Color(0x5a4334);
/** The wall's stone: darker than the paving, so the edge of the arena reads at a glance. */
const RIM_STONE = 0x6a5848;
/** Tint of a slab's cut faces: lighter than the abyss below, so the thickness shows at the edge of a hole. */
const SIDE: [number, number, number] = [0.58, 0.5, 0.44];
const HOT = new THREE.Color(0xff5a1f);

/** What a tile looks like right now: 0–3 = standing, more cracked as health goes; then about to drop; then gone. */
const CRUMBLING = 4;
const GONE = 5;

/** Small deterministic hash so a tile's cracks are the same every time they are redrawn. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

interface Buffers {
  pos: number[];
  normal: number[];
  uv: number[];
  color: number[];
  index: number[];
}

/** Appends one tile (top, underside and the four sides) to the buffers. `ox, oz` are subtracted from positions. */
function addTile(b: Buffers, t: FloorTile, ox: number, oz: number): void {
  const R2 = arena.radius * 2;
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

function toGeometry(b: Buffers): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(b.normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(b.color, 3));
  g.setIndex(b.index);
  return g;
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
 * The paving, one slab per tile, so the seams in the picture are where the floor comes apart. Greyed stone in a
 * narrow range of values (ART_STYLE §8): the champions, telegraphs and cracks are what stands out on it, and the seams
 * are an ink line rather than a black grid.
 */
function paintBase(g: CanvasRenderingContext2D, S: number): void {
  const m = S / 2;
  const k = m / arena.radius;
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

/** Colour of each lab surface laid over the sandstone (stone and pits are not painted). */
const SURFACE_FILL: Partial<Record<SurfaceKind, string>> = {
  ice: "rgba(232,246,255,.95)",
  water: "rgba(70,140,200,.8)",
  mud: "rgba(84,58,34,.9)",
  glass: "rgba(64,170,205,.62)",
  tempered: "rgba(22,52,74,.94)",
  grate: "rgba(58,64,72,.95)",
  hot: "rgba(120,30,12,.92)",
  conveyor: "rgba(92,98,108,.95)",
  grass: "rgba(78,140,58,.92)",
};

/** Paints the lab's surfaces over the paving: a fill per tile and a texture that says what it does. */
function paintSurfaces(g: CanvasRenderingContext2D, state: MatchState, k: number, m: number): void {
  floorTiles.forEach((t, i) => {
    const kind = surfaceOfTile(state, i);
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
    if (kind === "tempered") {
      // Glass over the abyss: dark, with the deep showing through, a pale bevel round each pane, a glint or two.
      const deep = g.createRadialGradient(cx, cz, 0, cx, cz, s * 1.3);
      deep.addColorStop(0, "rgba(70,140,170,.35)");
      deep.addColorStop(1, "rgba(10,24,40,.25)");
      g.fillStyle = deep;
      g.fill();
      g.save();
      tilePath(g, t, k, m);
      g.lineWidth = 4;
      g.strokeStyle = "rgba(190,236,255,.38)";
      g.stroke();
      g.restore();
      g.strokeStyle = "rgba(225,248,255,.55)";
      g.lineWidth = 1.6;
      const n = hash(i) < 0.5 ? 1 : 2;
      for (let j = 0; j < n; j++) {
        const off = (hash(i * 3 + j) - 0.5) * s;
        g.beginPath();
        g.moveTo(cx - s * 0.5 + off, cz + s * 0.35);
        g.lineTo(cx + s * 0.1 + off, cz - s * 0.45);
        g.stroke();
      }
    } else if (kind === "ice" || kind === "glass") {
      // Ice: soft frosty streaks. Glass: sharp glints and a dark frame, so the two never read alike.
      g.strokeStyle = kind === "ice" ? "rgba(150,200,230,.55)" : "rgba(235,252,255,.95)";
      g.lineWidth = kind === "ice" ? 3 : 1.5;
      if (kind === "glass") {
        g.save();
        tilePath(g, t, k, m);
        g.lineWidth = 5;
        g.strokeStyle = "rgba(10,60,80,.7)";
        g.stroke();
        g.restore();
      }
      for (let j = -1; j <= 1; j++) {
        g.beginPath();
        g.moveTo(cx - s + j * s * 0.6, cz + s);
        g.lineTo(cx + s + j * s * 0.6, cz - s);
        g.stroke();
      }
    } else if (kind === "water") {
      g.strokeStyle = "rgba(200,235,255,.6)";
      g.lineWidth = 2;
      for (let j = -1; j <= 1; j++) {
        g.beginPath();
        g.arc(cx + hash(i + j) * 6, cz + j * s * 0.45, s * 0.35, Math.PI * 0.15, Math.PI * 0.85);
        g.stroke();
      }
    } else if (kind === "mud") {
      g.fillStyle = "rgba(40,24,10,.6)";
      for (let j = 0; j < 4; j++) {
        g.beginPath();
        g.ellipse(cx + (hash(i * 3 + j) - 0.5) * s, cz + (hash(i * 5 + j) - 0.5) * s, s * 0.22, s * 0.14, hash(i + j) * TAU, 0, TAU);
        g.fill();
      }
    } else if (kind === "grate") {
      g.strokeStyle = "rgba(150,160,170,.9)";
      g.lineWidth = 2;
      for (let j = -3; j <= 3; j++) {
        g.beginPath();
        g.moveTo(cx + j * s * 0.3, cz - s);
        g.lineTo(cx + j * s * 0.3, cz + s);
        g.moveTo(cx - s, cz + j * s * 0.3);
        g.lineTo(cx + s, cz + j * s * 0.3);
        g.stroke();
      }
    } else if (kind === "hot") {
      g.strokeStyle = "rgba(255,140,40,.85)";
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(cx - s * 0.6, cz - s * 0.3);
      g.lineTo(cx, cz + s * 0.1);
      g.lineTo(cx + s * 0.5, cz - s * 0.4);
      g.moveTo(cx, cz + s * 0.1);
      g.lineTo(cx + s * 0.1, cz + s * 0.6);
      g.stroke();
    } else if (kind === "conveyor") {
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
    } else if (kind === "grass") {
      g.strokeStyle = "rgba(170,220,110,.8)";
      g.lineWidth = 2;
      for (let j = 0; j < 9; j++) {
        const x = cx + (hash(i * 7 + j) - 0.5) * s * 1.4;
        const z = cz + (hash(i * 11 + j) - 0.5) * s * 1.4;
        g.beginPath();
        g.moveTo(x, z + 4);
        g.lineTo(x + (hash(i + j * 13) - 0.5) * 6, z - 7);
        g.stroke();
      }
    }
    g.restore();
  });
}

/**
 * The orb's dais, where the layout has one: a single piece of paler, finer stone laid over the tiles under it (they
 * never break, so their seams would only lie). Big flagstones round a centre slab, a ring of carved runes, the sunk
 * groove the orb's clock (OrbClock.ts) burns in, and a heavy edge: past it the floor can go.
 */
function paintDais(g: CanvasRenderingContext2D, state: MatchState, k: number, m: number): void {
  let R = 0;
  floorTiles.forEach((t, i) => {
    if (surfaceOfTile(state, i) === "dais") R = Math.max(R, t.r1);
  });
  if (R <= 0) return;
  const px = (r: number) => r * k;
  const ring = (r: number) => {
    g.beginPath();
    g.arc(m, m, px(r), 0, TAU);
  };
  g.save();
  ring(R);
  const grd = g.createRadialGradient(m, m, 0, m, m, px(R));
  grd.addColorStop(0, "#c2b496");
  grd.addColorStop(0.7, "#b3a486");
  grd.addColorStop(1, "#a29275");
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
  const groove0 = R - 0.7;
  const groove1 = R - 0.08;
  g.lineCap = "round";
  // Flagstones: a centre slab and eight wedges round it, out to the groove.
  g.strokeStyle = "rgba(60,40,30,.5)";
  g.lineWidth = 2;
  ring(1.5);
  g.stroke();
  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * TAU + TAU / 16;
    g.beginPath();
    g.moveTo(m + Math.sin(a) * px(1.5), m - Math.cos(a) * px(1.5));
    g.lineTo(m + Math.sin(a) * px(groove0), m - Math.cos(a) * px(groove0));
    g.stroke();
  }
  // A band of carved runes between two fine circles.
  const rune0 = 2.5;
  const rune1 = 3.5;
  g.strokeStyle = "rgba(70,52,38,.45)";
  g.lineWidth = 1.4;
  ring(rune0);
  g.stroke();
  ring(rune1);
  g.stroke();
  g.strokeStyle = "rgba(60,44,32,.55)";
  g.lineWidth = 2;
  const runes = 24;
  for (let j = 0; j < runes; j++) {
    const a = ((j + 0.5) / runes) * TAU;
    const c = (rune0 + rune1) / 2;
    const cx = m + Math.sin(a) * px(c);
    const cz = m - Math.cos(a) * px(c);
    const s = px(0.3);
    g.save();
    g.translate(cx, cz);
    g.rotate(a);
    g.beginPath();
    // Three strokes from a small alphabet of marks, the same every time.
    for (let n = 0; n < 3; n++) {
      const h = hash(j * 13 + n * 5);
      const x0 = (hash(j * 3 + n) - 0.5) * s;
      if (h < 0.33) {
        g.moveTo(x0, -s);
        g.lineTo(x0, s);
      } else if (h < 0.66) {
        g.moveTo(-s * 0.6, x0);
        g.lineTo(s * 0.6, x0 + (hash(j + n) - 0.5) * s);
      } else {
        g.moveTo(x0 + s * 0.35, -s * 0.2);
        g.arc(x0, -s * 0.2, s * 0.35, 0, Math.PI);
      }
    }
    g.stroke();
    g.restore();
  }
  // The clock's groove: sunk, darker, with a light lip on its inner edge.
  g.beginPath();
  g.arc(m, m, px(groove1), 0, TAU);
  g.arc(m, m, px(groove0), TAU, 0, true);
  g.fillStyle = "rgba(40,28,24,.38)";
  g.fill();
  g.strokeStyle = "rgba(255,246,226,.35)";
  g.lineWidth = 2;
  ring(groove0 - 0.04);
  g.stroke();
  g.restore();
  // The edge of safe ground: a heavy ink line, a pale bevel just inside.
  g.strokeStyle = "rgba(255,244,220,.28)";
  g.lineWidth = 3;
  ring(R - 0.05);
  g.stroke();
  g.strokeStyle = "rgba(40,18,20,.75)";
  g.lineWidth = 4;
  ring(R);
  g.stroke();
}

/** Cracks over one tile: more and darker as `level` (1–3) goes up. On glass they are white, as cracked glass is. */
function paintCracks(g: CanvasRenderingContext2D, t: FloorTile, index: number, level: number, k: number, m: number, glass = false): void {
  g.save();
  tilePath(g, t, k, m);
  g.clip();
  g.fillStyle = glass ? `rgba(200,240,255,${0.04 + 0.05 * level})` : `rgba(38,18,8,${0.1 + 0.11 * level})`;
  g.fill();
  const cx = m + t.x * k;
  const cz = m - t.z * k;
  const reach = Math.max(t.r1 - t.r0, t.r0 === 0 ? t.r1 : ((t.r0 + t.r1) / 2) * t.span) * k;
  const lines = 2 + level * 2;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (let i = 0; i < lines; i++) {
    let a = hash(index * 13 + i) * TAU;
    let x = cx + (hash(index * 7 + i * 3) - 0.5) * reach * 0.3;
    let z = cz + (hash(index * 5 + i * 11) - 0.5) * reach * 0.3;
    g.beginPath();
    g.moveTo(x, z);
    for (let s = 0; s < 5; s++) {
      a += (hash(index * 17 + i * 29 + s) - 0.5) * 1.5;
      x += Math.cos(a) * reach * 0.22;
      z += Math.sin(a) * reach * 0.22;
      g.lineTo(x, z);
    }
    g.strokeStyle = glass ? "rgba(235,252,255,.9)" : "rgba(20,8,3,.85)";
    g.lineWidth = 0.9 + level * 0.45;
    g.stroke();
    if (level >= 3) {
      // About to give: the abyss glows through.
      g.strokeStyle = "rgba(255,120,40,.45)";
      g.lineWidth = 0.7;
      g.stroke();
    }
  }
  g.restore();
}

interface LooseTile {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>;
  falling: boolean;
  vy: number;
  spin: THREE.Vector3;
}

export class Floor {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>;
  private readonly material: THREE.MeshToonMaterial;
  private readonly texture: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  private readonly base: HTMLCanvasElement;
  /** Vertex range of each tile in the merged mesh, and the positions to put back when it stands again. */
  private readonly ranges: { start: number; count: number }[] = [];
  private readonly home: Float32Array;
  /** What each tile is drawn as (0–3 cracks, CRUMBLING, GONE). */
  private readonly shown: number[] = floorTiles.map(() => 0);
  private readonly loose = new Map<number, LooseTile>();
  private readonly rim: THREE.InstancedMesh;
  private readonly rimShown: number[] = [];
  private readonly dummy = new THREE.Object3D();
  /** The layout the base picture shows (repainted when the training range switches between the lab and the arena). */
  private layout: LayoutId | null = null;
  /** Tiles drawn with white cracks. */
  private glassy: boolean[] = floorTiles.map(() => false);
  private readonly color = new THREE.Color();

  constructor() {
    const b = emptyBuffers();
    for (const t of floorTiles) {
      const start = b.pos.length / 3;
      addTile(b, t, 0, 0);
      this.ranges.push({ start, count: b.pos.length / 3 - start });
    }
    const geometry = toGeometry(b);
    this.home = Float32Array.from(b.pos);

    const make = () => {
      const c = document.createElement("canvas");
      c.width = c.height = TEXTURE_SIZE;
      return c;
    };
    this.base = make();
    paintBase(this.base.getContext("2d")!, TEXTURE_SIZE);
    this.canvas = make();
    this.canvas.getContext("2d")!.drawImage(this.base, 0, 0);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.material = Floor.paving(this.texture);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);

    // The wall: two blocks per section, standing on a foundation that hangs on the side of the outer tiles.
    const n = arena.rim.segments * RIM_BLOCKS;
    this.rim = new THREE.InstancedMesh(G.box, toon(RIM_STONE), n);
    this.rim.castShadow = this.rim.receiveShadow = true;
    for (let s = 0; s < arena.rim.segments; s++) {
      this.rimShown.push(-1);
      for (let k = 0; k < RIM_BLOCKS; k++) this.rim.setColorAt(s * RIM_BLOCKS + k, RIM_FRESH);
    }
    addInk(this.rim, inkMaterial(ENV_INK), true);
    this.group.add(this.rim);
  }

  /** The slabs' material: cel-shaded, the picture laid over the top, vertex colours darkening the cut faces. */
  private static paving(map: THREE.Texture): THREE.MeshToonMaterial {
    const m = toon(0xffffff, map);
    m.vertexColors = true;
    return m;
  }

  /** Top of wall block `k` of a section, for effects. */
  static rimBlock(segment: number, k: number): { x: number; z: number; angle: number; height: number } {
    const { a0, span } = rimArc(segment);
    const angle = a0 + (span * (k + 0.5)) / RIM_BLOCKS;
    const r = arena.radius + 0.45;
    return { x: Math.sin(angle) * r, z: Math.cos(angle) * r, angle, height: (segment * RIM_BLOCKS + k) % 2 ? 1.25 : 0.85 };
  }

  private setRim(segment: number, hp: number): void {
    const worn = 1 - hp / arena.rim.hp;
    for (let k = 0; k < RIM_BLOCKS; k++) {
      const i = segment * RIM_BLOCKS + k;
      const blk = Floor.rimBlock(segment, k);
      // A worn section sags and darkens; a broken one is gone.
      const h = blk.height * (1 - 0.3 * worn);
      const d = this.dummy;
      // A broken block also drops far out of sight: collapsed to a point, its outline would still leave a dot.
      d.position.set(blk.x, hp > 0 ? (h - FLOOR_DEPTH) / 2 : OUT_OF_SIGHT, blk.z);
      d.rotation.set(0, blk.angle, 0);
      const w = (TAU * (arena.radius + 0.45)) / (arena.rim.segments * RIM_BLOCKS);
      d.scale.set(hp > 0 ? w * 1.02 : 0, hp > 0 ? h + FLOOR_DEPTH : 0, hp > 0 ? 0.9 : 0);
      d.updateMatrix();
      this.rim.setMatrixAt(i, d.matrix);
      this.rim.setColorAt(i, this.color.copy(RIM_FRESH).lerp(RIM_WORN, worn));
    }
    this.rim.instanceMatrix.needsUpdate = true;
    if (this.rim.instanceColor) this.rim.instanceColor.needsUpdate = true;
  }

  /** Shows or hides a tile in the merged mesh (a hidden tile is collapsed to a point). */
  private setStanding(tile: number, standing: boolean): void {
    const { start, count } = this.ranges[tile]!;
    const pos = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = start * 3; i < (start + count) * 3; i++) arr[i] = standing ? this.home[i]! : 0;
    pos.needsUpdate = true;
  }

  private addLoose(tile: number): LooseTile {
    const t = floorTiles[tile]!;
    const b = emptyBuffers();
    addTile(b, t, t.x, t.z);
    // A fresh material rather than a clone: a clone drops the toon shader hooks.
    const material = Floor.paving(this.texture);
    material.emissive.copy(HOT);
    material.emissiveIntensity = 0;
    const mesh = new THREE.Mesh(toGeometry(b), material);
    mesh.position.set(t.x, 0, t.z);
    this.group.add(mesh);
    const loose: LooseTile = { mesh, falling: false, vy: 0, spin: new THREE.Vector3() };
    this.loose.set(tile, loose);
    return loose;
  }

  private removeLoose(tile: number): void {
    const l = this.loose.get(tile);
    if (!l) return;
    this.group.remove(l.mesh);
    l.mesh.geometry.dispose();
    l.mesh.material.dispose();
    this.loose.delete(tile);
  }

  private dirtyBase = false;

  /** The paving and what the layout lays over it. */
  private paintLayout(state: MatchState): void {
    this.layout = layoutIdOf(state);
    const g = this.base.getContext("2d")!;
    paintBase(g, TEXTURE_SIZE);
    paintSurfaces(g, state, TEXTURE_SIZE / 2 / arena.radius, TEXTURE_SIZE / 2);
    paintDais(g, state, TEXTURE_SIZE / 2 / arena.radius, TEXTURE_SIZE / 2);
    this.glassy = floorTiles.map((_, i) => {
      const s = surfaceOfTile(state, i);
      return s === "tempered" || s === "glass";
    });
    this.dirtyBase = true;
  }

  private repaint(): void {
    const g = this.canvas.getContext("2d")!;
    g.drawImage(this.base, 0, 0);
    const m = TEXTURE_SIZE / 2;
    const k = m / arena.radius;
    this.shown.forEach((level, i) => {
      // A tile on its way out wears the heaviest cracks.
      const cracks = level >= CRUMBLING ? 3 : level;
      if (cracks > 0) paintCracks(g, floorTiles[i]!, i, cracks, k, m, this.glassy[i]);
    });
    this.texture.needsUpdate = true;
  }

  update(state: MatchState, time: number, dt: number): void {
    const { hp, crumbling } = state.floor;
    const left = new Map<number, number>();
    for (const c of crumbling) left.set(c.tile, c.time);
    let dirty = false;
    if (layoutIdOf(state) !== this.layout) this.paintLayout(state);
    if (this.dirtyBase) {
      this.dirtyBase = false;
      dirty = true;
    }
    for (let i = 0; i < floorTiles.length; i++) {
      const h = hp[i]!;
      const max = tileMaxHp(state, i);
      if (max <= 0) {
        // A pit by design: no tile there from the start, so nothing to watch fall.
        if (this.shown[i] !== GONE) {
          this.shown[i] = GONE;
          this.setStanding(i, false);
          this.removeLoose(i);
          dirty = true;
        }
        continue;
      }
      const want = h > 0 ? Math.min(3, Math.floor((1 - h / max) * 3 + 0.999)) : left.has(i) ? CRUMBLING : GONE;
      const was = this.shown[i]!;
      if (want === was) continue;
      this.shown[i] = want;
      dirty = true;
      if (want < CRUMBLING) {
        // Standing (again): back into the merged mesh.
        if (was >= CRUMBLING) {
          this.setStanding(i, true);
          this.removeLoose(i);
        }
        continue;
      }
      if (was < CRUMBLING) this.setStanding(i, false);
      const loose = this.loose.get(i) ?? this.addLoose(i);
      loose.falling = want === GONE;
      if (loose.falling) {
        loose.vy = rand(-1.5, 0);
        loose.spin.set(rand(-1.6, 1.6), rand(-0.6, 0.6), rand(-1.6, 1.6));
      } else {
        // Rewound to before the drop: back in place, shaking.
        loose.mesh.position.y = 0;
        loose.mesh.rotation.set(0, 0, 0);
      }
    }
    if (dirty) this.repaint();

    for (const [tile, l] of this.loose) {
      const t = floorTiles[tile]!;
      if (l.falling) {
        l.vy -= GRAVITY * dt;
        l.mesh.position.y += l.vy * dt;
        l.mesh.rotation.x += l.spin.x * dt;
        l.mesh.rotation.y += l.spin.y * dt;
        l.mesh.rotation.z += l.spin.z * dt;
        l.mesh.material.emissiveIntensity = Math.max(0, l.mesh.material.emissiveIntensity - dt * 2);
        if (l.mesh.position.y < GONE_BELOW) this.removeLoose(tile);
        continue;
      }
      // The telegraph: the tile sags, shakes and flashes faster and brighter until it goes.
      const k = 1 - Math.min(1, (left.get(tile) ?? 0) / arena.floor.crumbleTime);
      const shake = dt > 0 ? 0.02 + 0.05 * k : 0;
      l.mesh.position.set(t.x + rand(-shake, shake), -0.05 - 0.12 * k, t.z + rand(-shake, shake));
      l.mesh.material.emissiveIntensity = 0.35 + 0.7 * k + (0.3 + 0.3 * k) * Math.sin(time * (10 + 26 * k));
    }

    for (let s = 0; s < state.rim.length; s++) {
      const h = state.rim[s]!;
      if (this.rimShown[s] === h) continue;
      this.rimShown[s] = h;
      this.setRim(s, h);
    }
  }
}
