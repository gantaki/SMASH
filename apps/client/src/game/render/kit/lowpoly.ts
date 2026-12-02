// The few shapes scenery is built of, each with texture coordinates made for the way it is textured: a picture
// stretched over a face (a house front out of an atlas), or a pattern laid in meters (roof tiles, masonry, cobbles).
// The detail is in the drawing: a house is a box and a roof, a dozen triangles, not a model of its beams.

import * as THREE from "three";

/** A rectangle of a texture: left, bottom, right, top, each 0..1 (v up, as three.js has it). */
export type UvRect = readonly [number, number, number, number];

export const WHOLE: UvRect = [0, 0, 1, 1];

/** A cell of an atlas laid out in pixels, measured from its top-left corner as an image editor shows it. */
export const atlasRect = (width: number, height: number, x: number, y: number, w: number, h: number): UvRect => [x / width, 1 - (y + h) / height, (x + w) / width, 1 - y / height];

/** The same rectangle seen in a mirror: a second house from one drawing. */
export const mirrored = (r: UvRect): UvRect => [r[2], r[1], r[0], r[3]];

function build(positions: number[], uvs: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

type P = readonly [number, number, number];

/** Appends the quad a-b-c-d (counter-clockwise seen from its front), `rect` over it with a at its bottom-left. */
function pushQuad(positions: number[], uvs: number[], a: P, b: P, c: P, d: P, rect: UvRect): void {
  positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  const [u0, v0, u1, v1] = rect;
  uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
}

/** A flat quad standing in the XY plane, facing +z, its bottom edge on y = 0 and centred on x. */
export function wallQuad(width: number, height: number, rect: UvRect = WHOLE): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const w = width / 2;
  pushQuad(positions, uvs, [-w, 0, 0], [w, 0, 0], [w, height, 0], [-w, height, 0], rect);
  return build(positions, uvs);
}

/** A flat quad lying on y = 0, facing up, centred, `rect` laid with its top toward -z. */
export function floorQuad(width: number, depth: number, rect: UvRect = WHOLE): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const w = width / 2;
  const d = depth / 2;
  pushQuad(positions, uvs, [-w, 0, d], [w, 0, d], [w, 0, -d], [-w, 0, -d], rect);
  return build(positions, uvs);
}

/** The pattern's coordinates of a quad `width` by `height` meters, `tile` meters to one repeat. */
export const tiled = (width: number, height: number, tile: number, u = 0, v = 0): UvRect => [u, v, u + width / tile, v + height / tile];

export interface BoxFaces {
  /** The pattern repeats every this many meters on every face not given a rectangle of its own. */
  tile?: number;
  /** A picture for the face toward +z (the front), -z, +x, -x and the top. */
  front?: UvRect;
  back?: UvRect;
  right?: UvRect;
  left?: UvRect;
  top?: UvRect;
  /** Faces left out altogether: what is never seen costs nothing. */
  skip?: readonly ("front" | "back" | "right" | "left" | "top" | "bottom")[];
}

/**
 * A box standing on y = 0, centred on x and z. Its faces are textured in meters (`tile`), or with a rectangle of a
 * picture each; a face that is never seen is left out. A box seen only from the game camera needs no bottom, and
 * one against a wall needs no back.
 */
export function box(width: number, height: number, depth: number, faces: BoxFaces = {}): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const w = width / 2;
  const d = depth / 2;
  const tile = faces.tile ?? 1;
  const skip = new Set(faces.skip ?? ["bottom"]);
  if (!skip.has("front")) pushQuad(positions, uvs, [-w, 0, d], [w, 0, d], [w, height, d], [-w, height, d], faces.front ?? tiled(width, height, tile));
  if (!skip.has("back")) pushQuad(positions, uvs, [w, 0, -d], [-w, 0, -d], [-w, height, -d], [w, height, -d], faces.back ?? tiled(width, height, tile));
  if (!skip.has("right")) pushQuad(positions, uvs, [w, 0, d], [w, 0, -d], [w, height, -d], [w, height, d], faces.right ?? tiled(depth, height, tile));
  if (!skip.has("left")) pushQuad(positions, uvs, [-w, 0, -d], [-w, 0, d], [-w, height, d], [-w, height, -d], faces.left ?? tiled(depth, height, tile));
  if (!skip.has("top")) pushQuad(positions, uvs, [-w, height, d], [w, height, d], [w, height, -d], [-w, height, -d], faces.top ?? tiled(width, depth, tile));
  if (!skip.has("bottom")) pushQuad(positions, uvs, [-w, 0, -d], [w, 0, -d], [w, 0, d], [-w, 0, d], tiled(width, depth, tile));
  return build(positions, uvs);
}

/**
 * The two slopes of a pitched roof over a footprint `width` by `depth`, its eaves on y = 0 and its ridge `rise`
 * meters up. The ridge runs along x (`ridge: "x"`: the slopes face +z and -z, the long side of a house whose eaves
 * are to the street) or along z (the slopes face +x and -x: a house with its gable to the street). The pattern is
 * laid in meters down each slope, `tile` meters to a repeat, its rows level. The gable ends are `gableEnds`.
 */
export function roofSlopes(width: number, depth: number, rise: number, ridge: "x" | "z", tile: number, only?: "front"): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const w = width / 2;
  const d = depth / 2;
  if (ridge === "x") {
    const slope = Math.hypot(d, rise);
    pushQuad(positions, uvs, [-w, 0, d], [w, 0, d], [w, rise, 0], [-w, rise, 0], tiled(width, slope, tile));
    if (only !== "front") pushQuad(positions, uvs, [w, 0, -d], [-w, 0, -d], [-w, rise, 0], [w, rise, 0], tiled(width, slope, tile));
  } else {
    const slope = Math.hypot(w, rise);
    pushQuad(positions, uvs, [w, 0, d], [w, 0, -d], [0, rise, -d], [0, rise, d], tiled(depth, slope, tile));
    pushQuad(positions, uvs, [-w, 0, -d], [-w, 0, d], [0, rise, d], [0, rise, -d], tiled(depth, slope, tile));
  }
  return build(positions, uvs);
}

/** The triangle under a roof's ridge at the front of a house (facing +z, on z = 0, its base on y = 0), `rect` over its bounding box. */
export function gableEnd(width: number, rise: number, rect: UvRect = WHOLE): THREE.BufferGeometry {
  const w = width / 2;
  const [u0, v0, u1, v1] = rect;
  return build([-w, 0, 0, w, 0, 0, 0, rise, 0], [u0, v0, u1, v0, (u0 + u1) / 2, v1]);
}

/** A square pyramid on y = 0: a pier's cap, a turret's roof. Four triangles. */
export function pyramid(width: number, rise: number): THREE.BufferGeometry {
  const w = width / 2;
  const top: P = [0, rise, 0];
  const base: P[] = [[-w, 0, w], [w, 0, w], [w, 0, -w], [-w, 0, -w]];
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < 4; i++) {
    positions.push(...base[i]!, ...base[(i + 1) % 4]!, ...top);
    uvs.push(0, 0, 1, 0, 0.5, 1);
  }
  return build(positions, uvs);
}
