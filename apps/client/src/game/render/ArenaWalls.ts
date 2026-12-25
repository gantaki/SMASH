// A wall that cuts sight, as the Forge and the Frost Gates draw it (arenaLook.ts; the Stone Arena's is IvyWall.ts).
// An anvil wall: basalt bound in iron on an iron footing, a row of iron teeth along its steel cap, and a line of
// embers along its foot. An ice wall: sawn blocks of ice out of a snow bank, snow lying on top, icicles under the snow's
// edge. Both are built along x, `width` long and `depth` thick, standing on y = 0.

import * as THREE from "three";
import { arenaTexture, hash } from "./arenaLook.ts";
import { spikeRow } from "./kit/spikes.ts";
import { G, basic } from "./gfx.ts";
import { IRON_PLATE_MEAN, underDrawing } from "./kit/drawn.ts";
import { toon } from "./toon.ts";

/** A wall's drawing covers this many meters each way: five courses of blocks, each a little under half a meter. */
export const MASONRY_TILE = 2.4;

/** A box whose faces carry a texture laid in meters: `tile` meters to one repeat, courses level on every face. */
export function masonryBox(w: number, h: number, d: number, tile = MASONRY_TILE): THREE.BoxGeometry {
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

/** Adds a solid, shadowed part to `g` at height `y`. */
function solid(g: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, y: number): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.y = y;
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}

const IRON = 0x3d3735;
/** The cap is worn steel plate (its drawing as drawn), lighter than the floor: a dark top on a floor reads as a hole (ART_STYLE §8). */
const STEEL_TILE = 2.4;
const EMBER = 0xff7a2b;
/** A tooth is this wide at its foot and this tall; one stands about every this many meters. */
const TOOTH_SIZE = [0.3, 0.52] as const;
const TOOTH_STEP = 0.72;

/** Builds an anvil wall into `g` and returns the material of its stone. */
export function buildAnvilWall(g: THREE.Group, width: number, depth: number, height: number): THREE.MeshToonMaterial {
  // The footing is riveted iron (its drawing tinted to the iron's tone), laid in meters like the stone over it.
  const iron = toon(underDrawing(IRON, IRON_PLATE_MEAN), arenaTexture("iron-plate", THREE.RepeatWrapping));
  const stone = toon(0xffffff, arenaTexture("basalt", THREE.RepeatWrapping));
  stone.emissive.set(0xff6810);
  stone.emissiveIntensity = 0.07;
  solid(g, masonryBox(width + 0.34, 0.3, depth + 0.34), iron, 0.15);
  solid(g, masonryBox(width, height, depth), stone, height / 2);
  solid(g, masonryBox(width + 0.24, 0.18, depth + 0.26, STEEL_TILE), toon(0xffffff, arenaTexture("steel", THREE.RepeatWrapping)), height + 0.09);
  // Teeth along the cap: square pyramids, their edges to the wall's faces.
  const count = Math.max(3, Math.round(width / TOOTH_STEP));
  const tooth = spikeRow(...TOOTH_SIZE, "tooth");
  const teeth = new THREE.InstancedMesh(tooth.geometry, tooth.material, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    dummy.position.set(-width / 2 + ((i + 0.5) * width) / count, height + 0.18 + TOOTH_SIZE[1] / 2, 0);
    dummy.rotation.y = Math.PI / 4;
    dummy.updateMatrix();
    teeth.setMatrixAt(i, dummy.matrix);
  }
  teeth.instanceMatrix.needsUpdate = true;
  teeth.castShadow = true;
  g.add(teeth);
  // A seam of embers along the foot of each face: the wall is lit from under, as if the floor beneath it were hot.
  const ember = basic(EMBER);
  for (const side of [1, -1]) {
    const seam = new THREE.Mesh(G.box, ember);
    seam.scale.set(width * 0.94, 0.07, 0.05);
    seam.position.set(0, 0.36, side * (depth / 2 + 0.02));
    g.add(seam);
  }
  return stone;
}

/** The snow's drawing (drifts seen from above) covers this many meters each way. */
const SNOW_TILE = 1.6;
/** Ice takes a little light of its own, so a wall of it does not go grey in the shade. */
const ICE_GLOW = 0x418fff;
const ICICLE_STEP = 0.42;

/** Builds an ice wall into `g` and returns the material of its ice. `seed` decides how its snow lies. */
export function buildIceWall(g: THREE.Group, width: number, depth: number, height: number, seed: number): THREE.MeshToonMaterial {
  const rnd = (i: number): number => hash(seed * 9.1 + i * 1.7);
  const snow = toon(0xffffff, arenaTexture("snow", THREE.RepeatWrapping));
  const ice = toon(0xffffff, arenaTexture("ice-wall", THREE.RepeatWrapping));
  ice.emissive.set(ICE_GLOW);
  ice.emissiveIntensity = 0.38;
  // A bank of snow blown against its foot.
  solid(g, masonryBox(width + 0.5, 0.2, depth + 0.7, SNOW_TILE), snow, 0.1);
  solid(g, masonryBox(width, height, depth), ice, height / 2);
  // Snow on top, in slabs of uneven thickness.
  const slabs = Math.max(2, Math.round(width / 1.5));
  const length = (width + 0.2) / slabs;
  for (let i = 0; i < slabs; i++) {
    const h = 0.18 + rnd(i) * 0.16;
    const slab = solid(g, masonryBox(length - 0.02, h, depth + 0.22 + rnd(i + 20) * 0.1, SNOW_TILE), snow, height + h / 2);
    slab.position.x = -width / 2 - 0.1 + (i + 0.5) * length;
  }
  // Icicles under the snow's edge on both faces, long and short.
  const count = Math.max(2, Math.round(width / ICICLE_STEP));
  const shard = spikeRow(0.07, 1, "ice");
  const icicles = new THREE.InstancedMesh(shard.geometry, shard.material, count * 2);
  const dummy = new THREE.Object3D();
  let n = 0;
  for (const side of [1, -1]) {
    for (let i = 0; i < count; i++) {
      const len = 0.22 + rnd(40 + n) * 0.5;
      dummy.position.set(-width / 2 + ((i + 0.5) * width) / count + (rnd(80 + n) - 0.5) * 0.2, height - len / 2, side * (depth / 2 + 0.07));
      // The cone's tip turned down.
      dummy.rotation.set(Math.PI, 0, 0);
      dummy.scale.set(1, len, 1);
      dummy.updateMatrix();
      icicles.setMatrixAt(n++, dummy.matrix);
    }
  }
  icicles.instanceMatrix.needsUpdate = true;
  icicles.castShadow = true;
  g.add(icicles);
  return ice;
}
