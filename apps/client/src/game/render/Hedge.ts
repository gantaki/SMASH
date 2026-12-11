// A clipped hedge, as the Stone Arena's garden draws it (arenaLook.ts, ART_STYLE §8): a waist-high planter of the
// walls' own masonry with a lit coping, and in it a hedge of box clipped square, its top edges cut back so the clipped
// shoulders read from the game camera. Cover that hides like a wall, slams like one (the stone is what a body meets) and
// lets shots through its leaves (OBSTACLES `hedge`): the planter comes up to where a shot flies, so what stops a body
// and what a shot passes are both seen. It looks like neither a wall nor a barrier, and it is lower than a wall.
// The hedge is built along x, `width` long and `depth` thick, standing on y = 0.

import * as THREE from "three";
import { arenaTexture } from "./arenaLook.ts";
import { masonryBox } from "./ArenaWalls.ts";
import { dressedGrain, dressedMasonry } from "./kit/drawn.ts";
import { toon } from "./toon.ts";

/** From the floor to the hedge's clipped top: a head taller than a champion, a step lower than a wall. */
export const HEDGE_HEIGHT = 2.5;
/**
 * The planter: this tall (its coping just under a shot's flight, about 1.15 m: the shot is seen go through the leaves
 * over the stone), standing this far out of the hedge's footprint each way, its coping this thick.
 */
const PLANTER = { height: 0.85, out: 0.06, coping: 0.12 } as const;
/** The hedge stands this far in from its footprint: the planter's lip shows round it. */
const HEDGE_INSET = 0.08;
/** The clipped shoulders: the top edges cut back this far, so the hedge reads as clipped and not as a box. */
const SHOULDER = 0.26;
/** The leaves' drawing covers this many meters each way: leaves big enough to read from the game camera. */
const LEAF_TILE = 2.6;
const MASONRY_TINT = 0xf2ece2;
const FOOTING = 0x6b655d;
const COPING = 0x9a9387;
/** The coping runs the planter's length in one piece: the stone's grain laid over it, this many meters to a repeat. */
const COPING_TILE = 1.4;
/**
 * The leaves: the sides a shade quieter than the drawing, as ivy is (darker and greyer than Krom's moss); the clipped
 * top lighter, the face a cel drawing shows brightest (a dark top on a light floor reads as a hole).
 */
const LEAF_SIDE = 0xa8a898;
const LEAF_TOP = 0xd6d4c2;

/** Builds the hedge into `g` and returns the material of its leaves. */
export function buildHedge(g: THREE.Group, width: number, depth: number): THREE.MeshToonMaterial {
  const solid = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], y: number): THREE.Mesh => {
    const m = new THREE.Mesh(geometry, material);
    m.position.y = y;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const pw = width + PLANTER.out * 2;
  const pd = depth + PLANTER.out * 2;
  solid(masonryBox(pw + 0.16, 0.16, pd + 0.16), dressedMasonry(FOOTING), 0.08);
  solid(masonryBox(pw, PLANTER.height, pd), toon(MASONRY_TINT, arenaTexture("masonry", THREE.RepeatWrapping)), PLANTER.height / 2);
  solid(masonryBox(pw + 0.1, PLANTER.coping, pd + 0.1, COPING_TILE), dressedGrain(COPING), PLANTER.height + PLANTER.coping / 2);

  const leaves = toon(0xffffff, arenaTexture("hedge", THREE.RepeatWrapping));
  leaves.vertexColors = true;
  solid(clippedHedge(width - HEDGE_INSET * 2, depth - HEDGE_INSET * 2, PLANTER.height + PLANTER.coping, HEDGE_HEIGHT), leaves, 0);
  return leaves;
}

/**
 * The hedge itself: its cross-section a rectangle with the two top corners cut back (the clipped shoulders), drawn
 * out along x. The drawing is laid in meters on every face; what faces up is the lighter tone, what faces the side the
 * quieter one, through vertex colours (one material, one draw).
 */
function clippedHedge(width: number, depth: number, base: number, top: number): THREE.BufferGeometry {
  const d = depth / 2;
  const c = Math.min(SHOULDER, d * 0.6);
  const profile = new THREE.Shape([
    new THREE.Vector2(-d, base),
    new THREE.Vector2(d, base),
    new THREE.Vector2(d, top - c),
    new THREE.Vector2(d - c, top),
    new THREE.Vector2(-d + c, top),
    new THREE.Vector2(-d, top - c),
  ]);
  // The profile lies in the extrusion's XY plane (x across the hedge, y up) and is drawn out along z: turned so that
  // z runs along the hedge (x) and the profile's x across it (z).
  const g = new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: false });
  g.translate(0, 0, -width / 2);
  g.rotateY(Math.PI / 2);
  // ExtrudeGeometry lays its UVs in the shape's own units: meters. One repeat of the drawing per LEAF_TILE.
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / LEAF_TILE, uv.getY(i) / LEAF_TILE);
  const normal = g.getAttribute("normal");
  const side = new THREE.Color(LEAF_SIDE);
  const lit = new THREE.Color(LEAF_TOP);
  const colour = new THREE.Color();
  const colours = new Float32Array(normal.count * 3);
  for (let i = 0; i < normal.count; i++) {
    colour.copy(side).lerp(lit, Math.max(0, normal.getY(i)));
    colours.set([colour.r, colour.g, colour.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return g;
}
