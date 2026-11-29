// The floor and the wall around it: a slab of paving cut into the sim's tiles (so the seams in the picture are where
// a layout's surfaces begin and end), and a ring of stone blocks. Neither changes during a match; the picture is
// repainted only when the layout does (the training range switching between the lab and the arena).

import * as THREE from "three";
import { arena } from "@smash/content";
import { floorTiles, layoutIdOf, surfaceOfTile, tileFlow, type FloorTile, type LayoutId, type MatchState } from "@smash/sim";
import type { SurfaceKind } from "@smash/content";
import { G, TAU, rand } from "./gfx.ts";
import { ENV_INK, addInk, inkMaterial, toon } from "./toon.ts";
import { clockRadius, runeBand } from "./OrbClock.ts";

/** How thick the slab is, and how far down the wall's foundation goes. */
export const FLOOR_DEPTH = 1.1;
const TEXTURE_SIZE = 1024;
/** Arc segments are at most this wide, so tile edges follow the rings. */
const ARC_STEP = (6 * Math.PI) / 180;
/** Blocks the wall is built of, all the way round. */
const RIM_BLOCKS = 72;
/** The wall's stone: darker than the paving, so the edge of the arena reads at a glance. */
const RIM_STONE = 0x6a5848;
/** Tint of the slab's cut faces. */
const SIDE: [number, number, number] = [0.58, 0.5, 0.44];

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
 * The paving, one slab per tile. Greyed stone in a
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

/** Colour of each surface laid over the sandstone (stone is not painted). */
const SURFACE_FILL: Partial<Record<SurfaceKind, string>> = {
  ice: "rgba(232,246,255,.95)",
  water: "rgba(70,140,200,.8)",
  mud: "rgba(84,58,34,.9)",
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
    if (kind === "ice") {
      // Soft frosty streaks.
      g.strokeStyle = "rgba(150,200,230,.55)";
      g.lineWidth = 3;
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
 * The orb's dais, where the layout has one: a single piece of paler, finer stone laid over the paving in the middle.
 * Big flagstones round a centre slab, a plain band near the edge where the orb's clock carves its runes
 * (OrbClock.ts), and a heavy edge.
 */
function paintDais(g: CanvasRenderingContext2D, state: MatchState, k: number, m: number): void {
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
  const band = runeBand(R);
  g.lineCap = "round";
  // Flagstones: a centre slab and eight wedges round it, out to the rune band.
  g.strokeStyle = "rgba(60,40,30,.5)";
  g.lineWidth = 2;
  ring(1.5);
  g.stroke();
  ring(band.inner);
  g.stroke();
  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * TAU + TAU / 16;
    g.beginPath();
    g.moveTo(m + Math.sin(a) * px(1.5), m - Math.cos(a) * px(1.5));
    g.lineTo(m + Math.sin(a) * px(band.inner), m - Math.cos(a) * px(band.inner));
    g.stroke();
  }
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

export class Floor {
  readonly group = new THREE.Group();
  private readonly texture: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  /** The layout the picture shows (repainted when the training range switches between the lab and the arena). */
  private layout: LayoutId | null = null;

  constructor() {
    const b = emptyBuffers();
    for (const t of floorTiles) addTile(b, t, 0, 0);
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.canvas.height = TEXTURE_SIZE;
    paintBase(this.canvas.getContext("2d")!, TEXTURE_SIZE);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    // Cel-shaded, the picture laid over the top, vertex colours darkening the cut faces.
    const material = toon(0xffffff, this.texture);
    material.vertexColors = true;
    const mesh = new THREE.Mesh(toGeometry(b), material);
    mesh.receiveShadow = true;
    this.group.add(mesh);

    // The wall: a ring of blocks of two heights, standing on a foundation that hangs on the side of the slab.
    const rim = new THREE.InstancedMesh(G.box, toon(RIM_STONE), RIM_BLOCKS);
    rim.castShadow = rim.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const r = arena.radius + 0.45;
    const width = (TAU * r) / RIM_BLOCKS;
    for (let i = 0; i < RIM_BLOCKS; i++) {
      const angle = ((i + 0.5) / RIM_BLOCKS) * TAU;
      const height = i % 2 ? 1.25 : 0.85;
      dummy.position.set(Math.sin(angle) * r, (height - FLOOR_DEPTH) / 2, Math.cos(angle) * r);
      dummy.rotation.set(0, angle, 0);
      dummy.scale.set(width * 1.02, height + FLOOR_DEPTH, 0.9);
      dummy.updateMatrix();
      rim.setMatrixAt(i, dummy.matrix);
    }
    rim.instanceMatrix.needsUpdate = true;
    addInk(rim, inkMaterial(ENV_INK), true);
    this.group.add(rim);
  }

  /** The paving and what the layout lays over it. */
  private paintLayout(state: MatchState): void {
    this.layout = layoutIdOf(state);
    const g = this.canvas.getContext("2d")!;
    paintBase(g, TEXTURE_SIZE);
    paintSurfaces(g, state, TEXTURE_SIZE / 2 / arena.radius, TEXTURE_SIZE / 2);
    paintDais(g, state, TEXTURE_SIZE / 2 / arena.radius, TEXTURE_SIZE / 2);
    this.texture.needsUpdate = true;
  }

  update(state: MatchState): void {
    if (layoutIdOf(state) !== this.layout) this.paintLayout(state);
  }
}
