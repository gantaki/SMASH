// The fence round an overgrown arena (arenaLook.ts): a low stone plinth on the arena wall, stone piers along it with a
// lantern on every third, panels of wrought iron between them, and ivy grown over some of the panels. Round arenas
// only; the wall it stands on is the sim's and is as solid as a ring of blocks.

import * as THREE from "three";
import { arenaTexture, hash } from "./arenaLook.ts";
import { FLOOR_DEPTH, glowTexture } from "./Floor.ts";
import { ivyClump, ivyDrape, ivyTuft } from "./Ivy.ts";
import { masonryBox } from "./ArenaWalls.ts";
import { G, TAU } from "./gfx.ts";
import { IRON_PLATE_MEAN, MASONRY_MEAN, STONE_BLOCK_MEAN, dressedBlock, dressedGrain, laidInMetres, underDrawing } from "./kit/drawn.ts";
import { weld } from "./kit/StaticSet.ts";
import { ENV_INK, addInk, inkMaterial, toon } from "./toon.ts";

/** Panels of fence all the way round; a pier stands between each two. */
const SECTIONS = 36;
/** The plinth: darker than the paving, so the edge of the arena reads at a glance (ART_STYLE §8). */
const PLINTH = 0x6a5848;
const PLINTH_COPING = 0x85725c;
const PLINTH_HEIGHT = 0.5;
const PLINTH_DEPTH = 0.8;
const PLINTH_BLOCKS = SECTIONS * 2;
const PIER = 0x7d6a56;
const PIER_CAP = 0x96826a;
const PIER_WIDTH = 0.8;
/** Low enough that, from the game camera, a pier on the near side never stands in front of a champion at the wall. */
const PIER_HEIGHT = 1.45;
const IRON = 0x3a302a;
/** The iron's drawing, tinted a little lighter than drawn so it does not go to black in the shade. */
const IRON_TINT = 0xfff4e6;
const PANEL_HEIGHT = 0.9;
/** How many times the fence drawing (one section of scrollwork) repeats along a panel. */
const PANEL_REPEATS = 3;
/** A lantern on every this-many-th pier. */
const LANTERN_EVERY = 3;
const LANTERN_GLASS = 0xffc66e;
const LANTERN_GLOW = 0xff9a3c;
/**
 * The panels grown over with ivy, counted round half the arena from +z toward +x: in ones and twos with bare fence
 * between them. The other half repeats them, so the fence is point-symmetric like the layout and neither team's
 * side is busier to look at.
 */
const OVERGROWN: ReadonlySet<number> = new Set([1, 4, 5, 9, 12, 13, 16]);
const overgrown = (i: number): boolean => OVERGROWN.has(i % (SECTIONS / 2));

export function buildFence(radius: number, ivy: boolean): THREE.Group {
  const group = new THREE.Group();
  const ink = inkMaterial(ENV_INK);
  const dummy = new THREE.Object3D();
  /** Lays `count` copies of a part round the arena: `at(i)` gives each one's angle, distance out, height and size. */
  const ring = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number, at: (i: number) => { a: number; r: number; y: number; sx: number; sy: number; sz: number; turn?: number }): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let i = 0; i < count; i++) {
      const p = at(i);
      dummy.position.set(Math.sin(p.a) * p.r, p.y, Math.cos(p.a) * p.r);
      dummy.rotation.set(0, p.a + (p.turn ?? 0), 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // The plinth stands on a foundation that hangs on the side of the slab, like the ring of blocks it replaces.
  const plinthR = radius + PLINTH_DEPTH / 2;
  const blockWidth = (TAU * (plinthR + PLINTH_DEPTH / 2)) / PLINTH_BLOCKS;
  // Each plinth block carries the drawing of one dressed block; the piers are the garden walls' masonry, laid in meters.
  ring(G.box, toon(underDrawing(PLINTH, STONE_BLOCK_MEAN), arenaTexture("stone-block")), PLINTH_BLOCKS, (i) => ({ a: ((i + 0.5) / PLINTH_BLOCKS) * TAU, r: plinthR, y: (PLINTH_HEIGHT - FLOOR_DEPTH) / 2, sx: blockWidth * 1.01, sy: PLINTH_HEIGHT + FLOOR_DEPTH, sz: PLINTH_DEPTH }));
  ring(G.box, dressedBlock(PLINTH_COPING), PLINTH_BLOCKS, (i) => ({ a: ((i + 0.5) / PLINTH_BLOCKS) * TAU, r: plinthR, y: PLINTH_HEIGHT + 0.05, sx: blockWidth * 1.01, sy: 0.1, sz: PLINTH_DEPTH + 0.1 }));

  // Piers, their inner face flush with the wall's.
  const pierR = radius + PIER_WIDTH / 2;
  const pierAngle = (i: number): number => (i / SECTIONS) * TAU;
  const pier = toon(underDrawing(PIER, MASONRY_MEAN), arenaTexture("masonry", THREE.RepeatWrapping));
  // The caps: one dressed block each (a box with its faces 0..1); the pyramids on them in the stone's grain.
  const cap = dressedBlock(PIER_CAP);
  const capStone = dressedGrain(PIER_CAP);
  ring(masonryBox(PIER_WIDTH, PIER_HEIGHT + FLOOR_DEPTH, PIER_WIDTH), pier, SECTIONS, (i) => ({ a: pierAngle(i), r: pierR, y: (PIER_HEIGHT - FLOOR_DEPTH) / 2, sx: 1, sy: 1, sz: 1 }));
  ring(masonryBox(PIER_WIDTH + 0.16, 0.32, PIER_WIDTH + 0.16), pier, SECTIONS, (i) => ({ a: pierAngle(i), r: pierR, y: 0.16, sx: 1, sy: 1, sz: 1 }));
  ring(G.box, cap, SECTIONS, (i) => ({ a: pierAngle(i), r: pierR, y: PIER_HEIGHT + 0.07, sx: PIER_WIDTH + 0.2, sy: 0.14, sz: PIER_WIDTH + 0.2 }));
  const capTop = PIER_HEIGHT + 0.14;
  // A pyramid on the plain piers, a lantern on the others.
  const plain = Array.from({ length: SECTIONS }, (_, i) => i).filter((i) => i % LANTERN_EVERY !== 0);
  const lit = Array.from({ length: SECTIONS }, (_, i) => i).filter((i) => i % LANTERN_EVERY === 0);
  const pyramid = laidInMetres(new THREE.ConeGeometry(0.62, 0.36, 4), 1.4);
  ring(pyramid, capStone, plain.length, (k) => ({ a: pierAngle(plain[k]!), r: pierR, y: capTop + 0.18, sx: 1, sy: 1, sz: 1, turn: Math.PI / 4 }));
  // A lantern is glass under a glass roof, so that from the game camera, which looks down on it, it is a lit square
  // and not a dark lid.
  const iron = toon(underDrawing(IRON, IRON_PLATE_MEAN), arenaTexture("iron-plate", THREE.RepeatWrapping));
  const glass = toon(LANTERN_GLASS);
  glass.emissive.set(LANTERN_GLOW);
  glass.emissiveIntensity = 1.1;
  ring(G.box, iron, lit.length, (k) => ({ a: pierAngle(lit[k]!), r: pierR, y: capTop + 0.05, sx: 0.5, sy: 0.1, sz: 0.5 }));
  ring(G.box, glass, lit.length, (k) => ({ a: pierAngle(lit[k]!), r: pierR, y: capTop + 0.3, sx: 0.36, sy: 0.4, sz: 0.36 }));
  ring(new THREE.ConeGeometry(0.36, 0.26, 4), glass, lit.length, (k) => ({ a: pierAngle(lit[k]!), r: pierR, y: capTop + 0.63, sx: 1, sy: 1, sz: 1, turn: Math.PI / 4 }));
  ring(G.box, iron, lit.length, (k) => ({ a: pierAngle(lit[k]!), r: pierR, y: capTop + 0.79, sx: 0.1, sy: 0.12, sz: 0.1 }));
  // A soft glow round each lantern: no light of its own (the braziers light the arena), only the look of one.
  const glow = new THREE.SpriteMaterial({ map: glowTexture(), color: LANTERN_GLOW, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  for (const i of lit) {
    const s = new THREE.Sprite(glow);
    s.position.set(Math.sin(pierAngle(i)) * pierR, capTop + 0.34, Math.cos(pierAngle(i)) * pierR);
    s.scale.setScalar(2.8);
    group.add(s);
  }
  // Iron panels from pier to pier, their ends inside the stone. The drawing has its own ink line: no outline hull.
  const half = Math.PI / SECTIONS;
  const chord = 2 * pierR * Math.sin(half);
  const panelGeometry = new THREE.PlaneGeometry(1, 1);
  const uv = panelGeometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * PANEL_REPEATS);
  const ironwork = toon(IRON_TINT, arenaTexture("fence-iron", THREE.MirroredRepeatWrapping));
  ironwork.alphaTest = 0.45;
  ironwork.side = THREE.DoubleSide;
  const panelR = pierR * Math.cos(half);
  const sectionAngle = (i: number): number => ((i + 0.5) / SECTIONS) * TAU;
  ring(panelGeometry, ironwork, SECTIONS, (i) => ({ a: sectionAngle(i), r: panelR, y: PLINTH_HEIGHT + 0.08 + PANEL_HEIGHT / 2, sx: chord, sy: PANEL_HEIGHT, sz: 1 })).userData.noInk = true;

  if (ivy) {
    for (let i = 0; i < SECTIONS; i++) {
      if (!overgrown(i)) continue;
      // A frame at the middle of the panel: x along the fence, z out of the arena.
      const spot = new THREE.Group();
      const a = sectionAngle(i);
      spot.position.set(Math.sin(a) * panelR, 0, Math.cos(a) * panelR);
      spot.rotation.y = a;
      const seed = (i % (SECTIONS / 2)) * 3.1 + 5;
      const fenceTop = PLINTH_HEIGHT + 0.08 + PANEL_HEIGHT;
      // Drapes hung over the top rail, leaning in over the plinth so their vines trail down its face to the floor.
      const lean = 0.34;
      for (const [k, x] of [[0, -0.72], [1, 0.62]] as const) {
        const drape = ivyDrape(seed + k * 2.7, 0.78);
        drape.position.set(x + (hash(seed + k) - 0.5) * 0.4, fenceTop + 0.12, -0.1 - k * 0.03);
        drape.rotation.x = lean;
        spot.add(drape);
      }
      // A tuft over the rail between them, and a clump on the plinth behind the panel.
      const tuft = ivyTuft(seed + 9, 0.8);
      tuft.position.set((hash(seed + 4) - 0.5) * 0.8, fenceTop - 0.2, -0.16);
      tuft.rotation.x = lean * 0.5;
      spot.add(tuft);
      const clump = ivyClump(seed + 13, 0.7);
      clump.position.set((hash(seed + 6) - 0.5) * 1.2, PLINTH_HEIGHT + 0.13, 0.12);
      spot.add(clump);
      // Their shadows would fall on the plinth and outside the arena, where nobody looks: not worth drawing.
      for (const leafy of spot.children) leafy.castShadow = false;
      group.add(spot);
    }
  }
  // The whole fence stands still: welded, it is a mesh a material (stone, glass, iron, three of ivy) instead of a
  // dozen instanced parts and fifty cards.
  weld(group);
  addInk(group, ink, true);
  return group;
}
