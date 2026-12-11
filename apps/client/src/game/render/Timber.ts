// Wood and dressed stone as the arenas draw them (arenaLook.ts, ART_STYLE §8): drawings laid in meters on plain
// geometry, so a crate, a barrier, a stall or a pillar carries the same hand-inked surface as the walls round it.
// Boards: `planks` (a barrier's face, a stall's counter); posts and beams: `timber`, its grain along their length;
// a crate: one face of `crate` on each side; a pillar's shaft: `cylinderInMetres` over a wall's drawing.

import * as THREE from "three";
import { arenaTexture } from "./arenaLook.ts";
import { masonryBox } from "./ArenaWalls.ts";
import { toon } from "./toon.ts";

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

/** A material of boards, tinted (white: as drawn). */
export const planks = (tint: THREE.ColorRepresentation = 0xffffff): THREE.MeshToonMaterial => toon(tint, arenaTexture("planks", THREE.RepeatWrapping));
/** Dark timber for posts and beams; the drawing is mirrored across its grain, where its sides do not meet. */
export const timber = (tint: THREE.ColorRepresentation = 0xffffff): THREE.MeshToonMaterial => toon(tint, arenaTexture("timber", THREE.MirroredRepeatWrapping));
/** A crate's face, whole on each side of a box with 0..1 UVs on its faces (`G.box`). */
export const crateFaces = (tint: THREE.ColorRepresentation = 0xffffff): THREE.MeshToonMaterial => toon(tint, arenaTexture("crate"));
