// A wall that cuts sight, as an overgrown arena draws it (arenaLook.ts): old dressed masonry on a footing, coping
// stones along the top, and ivy over it: a curtain down part of each face, single drapes, clumps lying on the coping.
// The wall is built along x, `width` long and `depth` thick, standing on y = 0.

import * as THREE from "three";
import { arenaTexture, hash } from "./arenaLook.ts";
import { ivyClump, ivyCurtain, ivyDrape, ivyTuft } from "./Ivy.ts";
import { toon } from "./toon.ts";

/** The masonry drawing covers this many meters each way: five courses of blocks, each a little under half a meter. */
const MASONRY_TILE = 2.4;
const MASONRY_TINT = 0xf2ece2;
const FOOTING = 0x6b655d;
const COPING = 0x9a9387;
/** A coping stone is about this long, this thick, and overhangs the wall by this much each side. */
const COPING_LENGTH = 1.05;
const COPING_HEIGHT = 0.2;
const COPING_OVERHANG = 0.11;
const FOOTING_HEIGHT = 0.35;
/** Ivy hangs this far off the wall's face: clear of the coping's overhang. */
const IVY_OFFSET = COPING_OVERHANG + 0.03;

/** A box whose faces carry a texture laid in meters: `tile` meters to one repeat, courses level on every face. */
function masonryBox(w: number, h: number, d: number, tile: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute("uv");
  // BoxGeometry's faces come in the order +x, -x, +y, -y, +z, -z, four vertices each.
  const size: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < 6; face++) {
    const [fw, fh] = size[face]!;
    for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, (uv.getX(i) * fw) / tile, (uv.getY(i) * fh) / tile);
  }
  return g;
}

/**
 * Builds the wall into `g` and returns the material of its stone. `seed` (the wall's place in the layout) decides
 * where its ivy grows, so every wall of an arena is overgrown its own way and the same way every match.
 */
export function buildIvyWall(g: THREE.Group, width: number, depth: number, height: number, seed: number): THREE.MeshToonMaterial {
  const add = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const solid = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number): THREE.Mesh => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = m.receiveShadow = true;
    return add(m, 0, y, 0);
  };
  const rnd = (i: number): number => hash(seed * 13.7 + i * 1.31);

  const stone = toon(MASONRY_TINT, arenaTexture("masonry", THREE.RepeatWrapping));
  solid(new THREE.BoxGeometry(width + 0.3, FOOTING_HEIGHT, depth + 0.3), toon(FOOTING), FOOTING_HEIGHT / 2);
  solid(masonryBox(width, height, depth, MASONRY_TILE), stone, height / 2);
  // Coping stones of slightly different thickness: the lit top a cel drawing shows brightest, and a broken line
  // against the floor instead of a ruled one.
  const stones = Math.max(2, Math.round(width / COPING_LENGTH));
  const coping = toon(COPING);
  const length = (width + COPING_OVERHANG * 2) / stones;
  for (let i = 0; i < stones; i++) {
    const h = COPING_HEIGHT * (0.8 + rnd(40 + i) * 0.5);
    const block = solid(new THREE.BoxGeometry(length - 0.03, h, depth + COPING_OVERHANG * 2), coping, height + h / 2);
    block.position.x = -width / 2 - COPING_OVERHANG + (i + 0.5) * length;
  }

  // Ivy. On each face a curtain grows in from one end and stops part of the way along, its loose end under a tuft;
  // a single drape hangs further on. Clumps lie along the coping above whatever hangs below.
  const top = height + COPING_HEIGHT;
  const face = depth / 2 + IVY_OFFSET;
  const covered: [number, number][] = [];
  const startEnd = rnd(0) < 0.5 ? 1 : -1;
  for (const side of [1, -1] as const) {
    // The two faces start from opposite ends, so from above the ivy runs the length of the wall.
    const end = side * startEnd;
    const reach = width * (side > 0 ? 0.45 + rnd(1) * 0.3 : 0.3 + rnd(2) * 0.25);
    const middle = end * (width / 2 - reach / 2);
    const curtain = add(ivyCurtain(reach, seed * 3 + side), middle, top, side * face);
    if (side < 0) curtain.rotation.y = Math.PI;
    const loose = end * (width / 2 - reach);
    const tuft = add(ivyTuft(seed * 5 + side, 0.85), loose, top - 0.75, side * (face + 0.02));
    if (side < 0) tuft.rotation.y = Math.PI;
    covered.push([Math.min(end * (width / 2), loose), Math.max(end * (width / 2), loose)]);
    // A drape on the bare stretch, where there is room for one.
    const bare = width - reach;
    if (bare > 1.6) {
      const x = loose - end * (0.9 + rnd(6 + side) * (bare - 1.8));
      const drape = add(ivyDrape(seed * 7 + side, 0.9), x, top, side * (face + 0.01));
      if (side < 0) drape.rotation.y = Math.PI;
      covered.push([x - 0.5, x + 0.5]);
    }
  }
  let n = 0;
  for (const [from, to] of covered) {
    for (let x = from + 0.45; x < to + 0.2; x += 1.05) {
      const clump = ivyClump(seed * 11 + n, 0.78);
      // Staggered a hair in height, so overlapping clumps do not flicker through each other.
      add(clump, Math.max(-width / 2 + 0.2, Math.min(width / 2 - 0.2, x)), top + 0.03 + (n % 5) * 0.012, (rnd(20 + n) - 0.5) * 0.3);
      n++;
    }
  }
  return stone;
}
