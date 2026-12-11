// A wall that cuts sight, as an overgrown arena draws it (arenaLook.ts): old dressed masonry on a footing, coping
// stones along the top, and ivy over it: a curtain down part of each face, single drapes, clumps lying on the coping.
// The wall is built along x, `width` long and `depth` thick, standing on y = 0.

import * as THREE from "three";
import { arenaTexture, hash } from "./arenaLook.ts";
import { masonryBox } from "./ArenaWalls.ts";
import { ivyClump, ivyCurtain, ivyDrape, ivyTuft } from "./Ivy.ts";
import { dressedBlock, dressedMasonry } from "./kit/drawn.ts";
import { toon } from "./toon.ts";

const MASONRY_TINT = 0xf2ece2;
const FOOTING = 0x6b655d;
const COPING = 0x9a9387;
/** A coping stone is about this long, this thick, and overhangs the wall by this much each side. */
const COPING_LENGTH = 1.05;
const COPING_HEIGHT = 0.2;
const COPING_OVERHANG = 0.11;
const FOOTING_HEIGHT = 0.35;
/** A buttress and the stones that stand proud of a face: the masonry's own tone, and how far a buttress stands out. */
const BUTTRESS = 0x8f887c;
const BUTTRESS_DEPTH = 0.2;
/** Ivy hangs this far off the wall's face: clear of the coping's overhang. */
const IVY_OFFSET = COPING_OVERHANG + 0.03;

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
  solid(masonryBox(width + 0.3, FOOTING_HEIGHT, depth + 0.3), dressedMasonry(FOOTING), FOOTING_HEIGHT / 2);
  solid(masonryBox(width, height, depth), stone, height / 2);
  // Coping stones of slightly different thickness: the lit top a cel drawing shows brightest, and a broken line
  // against the floor instead of a ruled one.
  const stones = Math.max(2, Math.round(width / COPING_LENGTH));
  // Each coping stone carries the drawing of one dressed block, in the coping's tone.
  const coping = dressedBlock(COPING);
  const length = (width + COPING_OVERHANG * 2) / stones;
  for (let i = 0; i < stones; i++) {
    const h = COPING_HEIGHT * (0.8 + rnd(40 + i) * 0.5);
    const block = solid(new THREE.BoxGeometry(length - 0.03, h, depth + COPING_OVERHANG * 2), coping, height + h / 2);
    block.position.x = -width / 2 - COPING_OVERHANG + (i + 0.5) * length;
  }

  // Buttresses against both faces and a few stones standing proud of them: the wall has a shape of its own under
  // the drawing of its blocks, and throws the shadows of one.
  const buttress = dressedMasonry(BUTTRESS);
  const proud = dressedBlock(BUTTRESS);
  for (const side of [1, -1]) {
    for (const along of [-0.3, 0.3]) {
      const b = solid(masonryBox(0.6, height * 0.72, BUTTRESS_DEPTH), buttress, (height * 0.72) / 2);
      b.position.set(along * width, (height * 0.72) / 2, side * (depth / 2 + BUTTRESS_DEPTH / 2));
      const cap = solid(new THREE.BoxGeometry(0.7, 0.12, BUTTRESS_DEPTH + 0.08), coping, height * 0.72 + 0.06);
      cap.position.set(along * width, height * 0.72 + 0.06, side * (depth / 2 + BUTTRESS_DEPTH / 2));
    }
    for (let i = 0; i < 5; i++) {
      const block = solid(new THREE.BoxGeometry(0.5 + rnd(60 + i) * 0.4, 0.34, 0.07), proud, 0);
      block.position.set((rnd(70 + i + side) - 0.5) * (width - 1), 0.6 + rnd(80 + i) * (height - 1.4), side * (depth / 2 + 0.035));
    }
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
