// Drawn surfaces (ART_STYLE §8 "Drawn detail is a drawing"): the arena's hand-inked drawings laid in meters on plain
// geometry, so a crate, a barrier, a pillar, a coping or a statue carries the same surface as the walls round it.
// Boards: `planks` (a barrier's face, a stall's counter); posts and beams: `timber`, its grain along their length;
// a crate: one face of `crate` on each side; a pillar's shaft: `cylinderInMetres` over a wall's drawing; any other
// shape: `laidInMetres`. Where a drawing replaces a flat tone, `underDrawing` tints it to keep that tone.

import * as THREE from "three";
import { arenaTexture, type ArenaArtId } from "../arenaLook.ts";
import { masonryBox } from "../ArenaWalls.ts";
import { toon } from "../toon.ts";

/** The boards' drawing: six planks to a tile, a tile this many meters: a barrier (1.3 m tall) shows the six. */
export const PLANK_TILE = 1.3;
/** The timber's drawing covers this many meters each way, its grain running along the drawing's height. */
const TIMBER_TILE = 1.1;

/** A box of boards: the planks run along x on its long faces and on its top. */
export const planksBox = (w: number, h: number, d: number): THREE.BoxGeometry => masonryBox(w, h, d, PLANK_TILE);

/**
 * A squared post or beam, the drawing laid in meters with the grain along its length: `y` for a post, `x` for a beam
 * (its ends show end grain the drawing does not have; they are small and seldom seen).
 */
export function timberBox(w: number, h: number, d: number, along: "x" | "y"): THREE.BoxGeometry {
  const g = masonryBox(w, h, d, TIMBER_TILE);
  if (along === "y") return g;
  // masonryBox lays u along x on the four faces that x runs across (+y, -y, +z, -z): swap u and v there, so the grain
  // (v) runs along x.
  const uv = g.getAttribute("uv");
  for (let i = 2 * 4; i < 6 * 4; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
  return g;
}

/**
 * Lays a cylinder's (or a cone's) UVs in meters: `tile` meters to one repeat up its side and, rounded to whole repeats
 * so the seam does not show, round it; its caps as a disc of the same scale.
 */
export function cylinderInMetres(g: THREE.CylinderGeometry, tile: number): THREE.CylinderGeometry {
  const { radiusTop, radiusBottom, height } = g.parameters;
  const round = Math.max(1, Math.round((Math.PI * (radiusTop + radiusBottom)) / tile));
  const uv = g.getAttribute("uv");
  const normal = g.getAttribute("normal");
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(normal.getY(i)) > 0.99) {
      // A cap: its UVs are the disc laid on 0..1, its middle at 0.5.
      const r = normal.getY(i) > 0 ? radiusTop : radiusBottom;
      uv.setXY(i, ((uv.getX(i) - 0.5) * 2 * r) / tile, ((uv.getY(i) - 0.5) * 2 * r) / tile);
    } else uv.setXY(i, uv.getX(i) * round, (uv.getY(i) * height) / tile);
  }
  return g;
}

/**
 * Lays any geometry's UVs in meters, `tile` meters to a repeat, each face projected along the axis it faces most
 * (a box projection, in the geometry's own frame): for shapes that are not a box (a statue's robe, an octagonal
 * step, a pyramid). `grain` is the axis a drawing's height (v) follows where a face lies along it: the grain of
 * timber along a beam (`x`), the stripes of an awning or the courses of masonry up a wall (`y`, the default: v up
 * every side, and along z on what faces up or down).
 */
export function laidInMetres<G extends THREE.BufferGeometry>(g: G, tile: number, grain: "x" | "y" | "z" = "y"): G {
  const position = g.getAttribute("position");
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  const normal = g.getAttribute("normal");
  const uv = new Float32Array(position.count * 2);
  const axes = ["x", "y", "z"] as const;
  for (let i = 0; i < position.count; i++) {
    const n = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))];
    const facing = axes[n[0]! >= n[1]! && n[0]! >= n[2]! ? 0 : n[1]! >= n[2]! ? 1 : 2]!;
    const p = { x: position.getX(i), y: position.getY(i), z: position.getZ(i) };
    // v along the grain where the face lies along it; else along z for a face up or down, along y for a side.
    const v = grain !== facing ? grain : facing === "y" ? "z" : "y";
    const u = axes.find((a) => a !== facing && a !== v)!;
    uv[i * 2] = p[u] / tile;
    uv[i * 2 + 1] = p[v] / tile;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/**
 * The tint that brings a drawing's average to a colour of the old flat palette: a part that was `color` keeps its
 * value and hue with the drawing laid on it. `mean` is the drawing's average colour (0..1 a channel, measured off it).
 */
export function underDrawing(color: THREE.ColorRepresentation, mean: readonly [number, number, number]): THREE.Color {
  // In sRGB, as the hex and the measured average are: the product of two colours there is near enough the product the
  // shader takes in linear light.
  const c = new THREE.Color(color).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  return new THREE.Color().setRGB(Math.min(1, c.r / mean[0]), Math.min(1, c.g / mean[1]), Math.min(1, c.b / mean[2]), THREE.SRGBColorSpace);
}

/** Averages of the drawings tinted with `underDrawing`, in sRGB (as `THREE.Color` takes a hex). */
export const STONE_BLOCK_MEAN = [0.649, 0.608, 0.583] as const;
export const MASONRY_MEAN = [0.528, 0.466, 0.41] as const;
export const IRON_PLATE_MEAN = [0.319, 0.243, 0.219] as const;
export const STEEL_MEAN = [0.55, 0.5, 0.481] as const;
export const TIMBER_MEAN = [0.382, 0.286, 0.228] as const;
export const STONE_GRAIN_MEAN = [0.65, 0.625, 0.562] as const;
export const HEDGE_MEAN = [0.328, 0.348, 0.175] as const;
export const COBBLES_MEAN = [0.564, 0.44, 0.343] as const;
export const ROOF_TILES_MEAN = [0.472, 0.291, 0.234] as const;

/**
 * A material for many parts of plain tones welded into one mesh (kit/StaticSet.ts), that a drawing is laid over:
 * each part passes its tone as its colour (`underDrawing` of its old flat colour), the drawing's grain is shared.
 */
export function drawnPaint(id: ArenaArtId, wrap: THREE.Wrapping = THREE.RepeatWrapping): THREE.MeshToonMaterial {
  const m = toon(0xffffff, arenaTexture(id, wrap));
  m.vertexColors = true;
  return m;
}

/** A drawing that parts of plain tones are laid under: its material (`drawnPaint`), its average, meters to a repeat. */
export interface Drawing {
  material: THREE.Material;
  mean: readonly [number, number, number];
  tile: number;
  /** Its grain (timber) runs along each part's longest side, not up it. */
  grain?: boolean;
}

/** A part of a plain tone under a drawing: `geometry` laid in meters (in place) and the tint that keeps its tone. */
export function underDrawingPart(d: Drawing, geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation): { geometry: THREE.BufferGeometry; color: THREE.Color } {
  let grain: "x" | "y" | "z" = "y";
  if (d.grain) {
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new THREE.Vector3());
    grain = size.x >= size.y && size.x >= size.z ? "x" : size.y >= size.z ? "y" : "z";
  }
  return { geometry: laidInMetres(geometry, d.tile, grain), color: underDrawing(color, d.mean) };
}

/** A material of boards, tinted (white: as drawn). */
export const planks = (tint: THREE.ColorRepresentation = 0xffffff): THREE.MeshToonMaterial => toon(tint, arenaTexture("planks", THREE.RepeatWrapping));
/** Dark timber for posts and beams; the drawing is mirrored across its grain, where its sides do not meet. */
export const timber = (tint: THREE.ColorRepresentation = 0xffffff): THREE.MeshToonMaterial => toon(tint, arenaTexture("timber", THREE.MirroredRepeatWrapping));
/** A crate's face, whole on each side of a box with 0..1 UVs on its faces (`crateGeometry`). */
export const crateFaces = (tint: THREE.ColorRepresentation = 0xffffff): THREE.MeshToonMaterial => toon(tint, arenaTexture("crate"));

/** The walls' masonry, laid in meters (`masonryBox`), in a part's old flat tone. */
export const dressedMasonry = (tone: THREE.ColorRepresentation): THREE.MeshToonMaterial => toon(underDrawing(tone, MASONRY_MEAN), arenaTexture("masonry", THREE.RepeatWrapping));
/** One dressed block drawn whole on each face of a box with 0..1 UVs (a coping stone, a cap), in a part's old tone. */
export const dressedBlock = (tone: THREE.ColorRepresentation): THREE.MeshToonMaterial => toon(underDrawing(tone, STONE_BLOCK_MEAN), arenaTexture("stone-block"));
/** The stone's plain grain, for shapes laid with `laidInMetres` or `cylinderInMetres`, in a part's old tone. */
export const dressedGrain = (tone: THREE.ColorRepresentation): THREE.MeshToonMaterial => toon(underDrawing(tone, STONE_GRAIN_MEAN), arenaTexture("stone-grain", THREE.RepeatWrapping));

/** A unit disc under one drawing in fixtures.webp. Leave a narrow margin for mip filtering.
 * The UVs belong to the disc, so every mechanism can share the same atlas unchanged. */
const FACE = { socket: [0.25, 0.75], pad: [0.75, 0.75], hide: [0.25, 0.25], coals: [0.75, 0.25] } as const;
export function fixtureFace(name: keyof typeof FACE): THREE.CircleGeometry {
  const [u, v] = FACE[name];
  const disc = new THREE.CircleGeometry(1, 48);
  const uv = disc.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + (uv.getX(i) - 0.5) * 0.49, v + (uv.getY(i) - 0.5) * 0.49);
  return disc.rotateX(-Math.PI / 2);
}
