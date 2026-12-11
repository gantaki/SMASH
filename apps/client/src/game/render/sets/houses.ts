// Old-town houses for a scene (sets/Quay.ts): half-timbered, two storeys, modelled as far as their shape goes and
// drawn for the rest. The shape is simple geometry: an upper storey that juts out over the lower one on a beam and
// brackets, corner posts, a stone footing, sills and shutters at the windows, an awning, a hanging sign or a lantern
// by the door, a pitched roof with a fascia, a dormer or barge boards, a chimney. The surface is a drawing: the
// plaster, the beams between the posts, the leaded glass and the planks of a door are a front out of the atlas.
// A house is some forty boxes and quads, welded with every other one into the scene's few meshes (kit/StaticSet.ts).

import * as THREE from "three";
import { hash } from "../arenaLook.ts";
import type { StaticSet } from "../kit/StaticSet.ts";
import { underDrawingPart, type Drawing } from "../kit/drawn.ts";
import { box, gableEnd, pyramid, roofSlopes, wallQuad, type UvRect } from "../kit/lowpoly.ts";

export interface HouseMaterials {
  /** The fronts, the gable and plain plaster, out of one atlas; tinted by vertex colour. */
  atlas: THREE.Material;
  roof: THREE.Material;
  masonry: THREE.Material;
  /** Plain colours (paintToon): what is too small for a drawing (iron, a sign's paint, the shutters). */
  paint: THREE.Material;
  /**
   * The drawings laid over parts of a plain tone, which keep their tone (`underDrawingPart`): beams, brackets and a
   * tree's trunk in timber, stone and plaster in the stone's grain, a tree's leaves in the hedge's.
   */
  wood: Drawing;
  stone: Drawing;
  leaves: Drawing;
  /** Lit glass: a dormer's window, a lantern. */
  glass: THREE.Material;
  awning: THREE.Material;
}

/** A window of a drawn front, as shares of the front: its middle from the left and from the top, its width and height. */
type Window = readonly [u: number, v: number, w: number, h: number];

/** What stands out of one of the drawn fronts: where its windows are, and what hangs on its ground floor. */
export interface FrontRelief {
  windows: readonly Window[];
  shutters?: number;
  flowerBoxes?: boolean;
  /** An awning over a shop window: from, to (shares of the width) and how high its top hangs (share of the height from the top). */
  awning?: readonly [number, number, number];
  /** A sign on a bracket, or a lantern: where (shares from the left and from the top). */
  sign?: readonly [number, number];
  lantern?: readonly [number, number];
}

export interface HouseSpec {
  /** Middle of the front along the street, the height its foot stands at, and where its ground-floor front stands. */
  x: number;
  foot: number;
  z: number;
  width: number;
  /** Height of the eaves above y = 0. */
  eaves: number;
  depth: number;
  /** Its gable to the street, or its eaves. */
  gable: boolean;
  front: UvRect;
  /** The front is drawn mirrored: what stands out of it is mirrored with it. */
  mirrored: boolean;
  relief: FrontRelief;
  gableArt: UvRect;
  plaster: UvRect;
  roofTint: number;
  seed: number;
}

/** How far the upper storey juts out over the lower one. */
const JETTY = 0.45;
const ROOF_TILE = 3.2;
const BEAM = 0x4a3626;
const WOOD = 0x7a5a3c;
const IRON = 0x3a302a;
const BRICK = 0x8a5a48;
const STONE_PALE = 0xb5aa98;
const PLASTER = 0xa89a80;
const LEAVES = 0x5c7a44;
const LEAF_TONES = [0x5c7a44, 0x6d8a4c, 0x4b6a3c] as const;

/** Which drawing a plain tone is laid under, if any. */
function drawingOf(m: HouseMaterials, color: THREE.ColorRepresentation | undefined): Drawing | null {
  if (color === BEAM || color === WOOD) return m.wood;
  if (color === BRICK || color === STONE_PALE || color === PLASTER) return m.stone;
  if (color === LEAVES || LEAF_TONES.includes(color as (typeof LEAF_TONES)[number])) return m.leaves;
  return null;
}

type At = Parameters<StaticSet["place"]>[2];
type Options = NonNullable<Parameters<StaticSet["place"]>[3]>;

/** Places a part of a plain tone: under its drawing where it has one (its tone kept), plain where not. */
export function placePainted(set: StaticSet, m: HouseMaterials, geometry: THREE.BufferGeometry, at: At, options: Options): void {
  const drawing = drawingOf(m, options.color);
  if (!drawing) {
    set.place(m.paint, geometry, at, options);
    return;
  }
  const part = underDrawingPart(drawing, geometry, options.color!);
  set.place(drawing.material, part.geometry, at, { ...options, color: part.color });
}

export function addHouse(set: StaticSet, m: HouseMaterials, s: HouseSpec): void {
  const height = s.eaves - s.foot;
  const ground = height * 0.5;
  const upper = height - ground;
  const w = s.width;
  const [u0, v0, u1, v1] = s.front;
  const mid = (v0 + v1) / 2;
  // Places a part in the house's own frame: x across its front from the middle, y up from its foot, z out toward
  // the street from its ground-floor front.
  const put = (material: THREE.Material, geometry: THREE.BufferGeometry, x: number, y: number, z: number, options: { ink?: boolean; cast?: boolean; color?: THREE.ColorRepresentation } = { ink: true }, turn: { rx?: number; rz?: number } = {}) =>
    material === m.paint ? placePainted(set, m, geometry, { x: s.x + x, y: s.foot + y, z: s.z + z, ...turn }, options) : set.place(material, geometry, { x: s.x + x, y: s.foot + y, z: s.z + z, ...turn }, options);
  const across = (share: number) => (s.mirrored ? 0.5 - share : share - 0.5) * w;
  const up = (share: number) => height * (1 - share);

  // The two storeys, the upper one out over the lower on a beam and brackets, and the stone the house stands on.
  put(m.atlas, box(w - 0.12, ground, s.depth, { front: [u0, v0, u1, mid], left: s.plaster, right: s.plaster, skip: ["back", "bottom", "top"] }), 0, 0, -s.depth / 2);
  put(m.atlas, box(w, upper, s.depth + JETTY, { front: [u0, mid, u1, v1], left: s.plaster, right: s.plaster, skip: ["back", "top"] }), 0, ground, (JETTY - s.depth) / 2);
  put(m.masonry, box(w + 0.06, height * 0.125, 0.36, { tile: 2.4, skip: ["back", "bottom"] }), 0, 0, 0.02);
  put(m.paint, box(w + 0.08, 0.2, 0.22), 0, ground - 0.2, JETTY - 0.09, { ink: true, color: BEAM });
  const brackets = Math.max(2, Math.round(w / 1.7)) + 1;
  for (let i = 0; i < brackets; i++) put(m.paint, box(0.15, 0.36, JETTY), -w / 2 + 0.2 + (i * (w - 0.4)) / (brackets - 1), ground - 0.56, JETTY / 2, { ink: true, color: BEAM });
  for (const side of [-1, 1]) put(m.paint, box(0.22, upper, 0.22), side * (w / 2 - 0.08), ground, JETTY - 0.07, { ink: true, color: BEAM });

  // At every window of the drawing: a sill, shutters either side, a box of flowers.
  for (const [wu, wv, ww, wh] of s.relief.windows) {
    const x = across(wu);
    const y = up(wv);
    const wide = ww * w;
    const tall = wh * height;
    const z = wv < 0.5 ? JETTY : 0;
    put(m.paint, box(wide + 0.3, 0.1, 0.22), x, y - tall / 2 - 0.1, z, { ink: true, color: BEAM });
    if (s.relief.shutters !== undefined) for (const side of [-1, 1]) put(m.paint, box(wide * 0.46, tall, 0.07), x + side * wide * 0.74, y - tall / 2, z, { ink: true, color: s.relief.shutters });
    if (s.relief.flowerBoxes) {
      put(m.paint, box(wide + 0.1, 0.2, 0.28), x, y - tall / 2 - 0.3, z + 0.02, { ink: true, color: WOOD });
      put(m.paint, box(wide, 0.14, 0.24), x, y - tall / 2 - 0.12, z + 0.04, { ink: false, color: LEAVES });
    }
  }
  // On the ground floor: an awning over the shop, a sign on its bracket, a lantern.
  if (s.relief.awning) {
    const [from, to, top] = s.relief.awning;
    const wide = Math.abs(to - from) * w;
    put(m.awning, roofSlopes(wide, 1.9, 0.5, "x", 1.1, "front"), across((from + to) / 2), up(top) - 0.5, 0, { ink: false, cast: true });
    for (const side of [-1, 1]) put(m.paint, box(0.07, 0.07, 0.95), across((from + to) / 2) + side * (wide / 2 - 0.04), up(top) - 0.52, 0.475, { ink: false, color: IRON });
  }
  if (s.relief.sign) {
    const [su, sv] = s.relief.sign;
    put(m.paint, box(0.07, 0.07, 0.85), across(su), up(sv), 0.42, { ink: false, color: IRON });
    put(m.paint, box(0.09, 0.62, 0.66), across(su), up(sv) - 0.7, 0.48, { ink: true, color: WOOD });
  }
  if (s.relief.lantern) {
    const [lu, lv] = s.relief.lantern;
    put(m.paint, box(0.06, 0.06, 0.4), across(lu), up(lv), 0.2, { ink: false, color: IRON });
    put(m.glass, box(0.24, 0.32, 0.24, { skip: ["bottom"] }), across(lu), up(lv) - 0.36, 0.28, { ink: true, cast: false });
    put(m.paint, pyramid(0.34, 0.16), across(lu), up(lv) - 0.04, 0.28, { ink: true, color: IRON });
  }

  // The roof.
  if (s.gable) {
    const rise = w * 0.5;
    put(m.atlas, gableEnd(w, rise, s.gableArt), 0, height, JETTY + 0.005, { ink: false, cast: false });
    put(m.roof, roofSlopes(w + 0.8, s.depth + JETTY + 0.7, rise + 0.22, "z", ROOF_TILE), 0, height - 0.2, (JETTY - s.depth) / 2 + 0.1, { ink: false, color: s.roofTint });
    // Barge boards down both edges of the roof at the front.
    const run = w / 2 + 0.4;
    const pitch = Math.atan2(rise + 0.22, run);
    for (const side of [-1, 1]) put(m.paint, box(Math.hypot(run, rise + 0.22), 0.2, 0.16), (side * run) / 2, height - 0.2 + (rise + 0.22) / 2 - 0.1, JETTY + 0.42, { ink: true, color: BEAM }, { rz: -side * pitch });
    put(m.paint, box(0.7, 1.7, 0.7), w * 0.26, height + rise * 0.3, -s.depth * 0.55, { ink: true, color: BRICK });
    put(m.paint, box(0.86, 0.12, 0.86), w * 0.26, height + rise * 0.3 + 1.7, -s.depth * 0.55, { ink: true, color: STONE_PALE });
  } else {
    const rise = 2.5;
    const eave = JETTY + 0.4;
    const ridge = -s.depth * 0.45;
    put(m.roof, roofSlopes(w + 0.3, (eave - ridge) * 2, rise, "x", ROOF_TILE, "front"), 0, height - 0.14, ridge, { ink: false, color: s.roofTint });
    put(m.paint, box(w + 0.34, 0.16, 0.18), 0, height - 0.2, eave - 0.1, { ink: true, color: BEAM });
    // A dormer or two: a little house of its own on the slope, its window lit.
    const dormers = w > 6.3 ? [-0.24, 0.24] : [hash(s.seed) < 0.5 ? -0.18 : 0.18];
    const slope = rise / (eave - ridge);
    for (const share of dormers) {
      const dz = ridge + (eave - ridge) * 0.52;
      const dy = height - 0.14 + rise - (dz - ridge) * slope;
      put(m.paint, box(1.25, 1.3, 1.5, { skip: ["back", "bottom"] }), share * w, dy - 0.55, dz - 0.4, { ink: true, color: PLASTER });
      put(m.roof, roofSlopes(1.6, 1.8, 0.62, "z", ROOF_TILE), share * w, dy + 0.7, dz - 0.42, { ink: false, color: s.roofTint });
      put(m.paint, wallQuad(0.92, 0.84), share * w, dy - 0.14, dz + 0.355, { ink: false, cast: false, color: BEAM });
      put(m.glass, wallQuad(0.7, 0.62), share * w, dy - 0.03, dz + 0.36, { ink: false, cast: false });
    }
    put(m.paint, box(0.7, 1.6, 0.7), -w * 0.3, height + rise * 0.55, ridge + 0.5, { ink: true, color: BRICK });
    put(m.paint, box(0.86, 0.12, 0.86), -w * 0.3, height + rise * 0.55 + 1.6, ridge + 0.5, { ink: true, color: STONE_PALE });
  }
}

export interface RoofHouseSpec {
  /** Middle along the street, the edge nearest the arena, and its size on the ground. */
  x: number;
  z: number;
  width: number;
  depth: number;
  /** The height its walls stand on, the height of its eaves, and how far its ridge rises above them. */
  ground: number;
  eaves: number;
  rise: number;
  /** A slice of a drawn front for the wall that faces the camera (+z); plain plaster on the others. */
  front: UvRect;
  plaster: UvRect;
  roofTint: number;
  /** Tints the walls: a row further from the fight is darker. */
  wallTint: number;
  /** Outlined, with a chimney and a dormer: the row next to the arena. The rows behind are plain. */
  detail: boolean;
  seed: number;
}

/**
 * A house seen from above and behind: the lower town on the near side of a street, whose roofs the camera looks down
 * on. Four walls, both slopes of a roof with its ridge along the street, the gable ends, a chimney and a dormer.
 */
export function addRoofHouse(set: StaticSet, m: HouseMaterials, s: RoofHouseSpec): void {
  const height = s.eaves - s.ground;
  const mid = s.z + s.depth / 2;
  const ink = s.detail;
  set.place(m.atlas, box(s.width, height, s.depth, { front: s.front, left: s.plaster, right: s.plaster, skip: ["back", "bottom", "top"] }), { x: s.x, y: s.ground, z: mid }, { ink, color: s.wallTint, cast: false });
  set.place(m.roof, roofSlopes(s.width + 0.16, s.depth + 0.8, s.rise, "x", ROOF_TILE), { x: s.x, y: s.eaves - 0.12, z: mid }, { ink: false, color: s.roofTint });
  for (const side of [-1, 1]) set.place(m.atlas, gableEnd(s.depth, s.rise - 0.12, s.plaster), { x: s.x + side * (s.width / 2), y: s.eaves, z: mid, ry: (side * Math.PI) / 2 }, { ink: false, cast: false, color: s.wallTint });
  if (!s.detail) return;
  const slope = s.rise / (s.depth / 2 + 0.4);
  // A chimney on the slope toward the arena, a dormer on the one toward the camera.
  const cz = mid - s.depth * 0.22;
  placePainted(set, m, box(0.7, 1.3, 0.7), { x: s.x + (hash(s.seed) - 0.5) * s.width * 0.5, y: s.eaves + s.rise - (mid - cz) * slope - 0.5, z: cz }, { ink: true, color: BRICK });
  const dz = mid + s.depth * 0.2;
  const dy = s.eaves - 0.12 + s.rise - (dz - mid) * slope;
  const dx = s.x + (hash(s.seed + 3) - 0.5) * s.width * 0.4;
  placePainted(set, m, box(1.2, 1.1, 1.4, { skip: ["back", "bottom"] }), { x: dx, y: dy - 0.45, z: dz - 0.3 }, { ink: true, color: PLASTER });
  set.place(m.roof, roofSlopes(1.5, 1.7, 0.55, "z", ROOF_TILE), { x: dx, y: dy + 0.6, z: dz - 0.32 }, { ink: false, color: s.roofTint });
  placePainted(set, m, wallQuad(0.86, 0.74), { x: dx, y: dy - 0.2, z: dz + 0.405 }, { ink: false, cast: false, color: BEAM });
  set.place(m.glass, wallQuad(0.64, 0.54), { x: dx, y: dy - 0.1, z: dz + 0.41 }, { ink: false, cast: false });
}

/** A tree with a shape of its own: a trunk and three lumps of leaves, some two hundred and fifty triangles. */
export function addTree(set: StaticSet, m: HouseMaterials, x: number, ground: number, z: number, size: number, seed: number): void {
  placePainted(set, m, box(0.3 * size, 1.5 * size, 0.3 * size), { x, y: ground, z }, { ink: true, color: WOOD });
  const lump = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + hash(seed + i) * 2;
    const r = (i === 0 ? 0 : 0.55) * size;
    const s = (i === 0 ? 1.15 : 0.8 + hash(seed + i * 7) * 0.2) * size;
    placePainted(set, m, lump, { x: x + Math.cos(a) * r, y: ground + (i === 0 ? 2.2 : 1.7) * size, z: z + Math.sin(a) * r, ry: a, sx: s, sy: s * 0.85, sz: s }, { ink: true, color: LEAF_TONES[i]! });
  }
  lump.dispose();
}
