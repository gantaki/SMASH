// A column, as an overgrown arena draws it (arenaLook.ts `walls: "ivy"`, ART_STYLE §8): the walls' own dressed
// masonry laid in courses round a stout shaft, on a stepped octagonal plinth, under a plain capital and a lit abacus;
// on top a stone urn gone wild, its ivy spilling over the abacus and down the shaft. No brazier: a garden column holds
// a planting, not a fire. Built round the y axis, standing on y = 0, for a column of the sim's `radius`.

import * as THREE from "three";
import { arenaTexture, hash } from "./arenaLook.ts";
import { MASONRY_TILE } from "./ArenaWalls.ts";
import { ivyClump, ivyDrape, ivyTuft } from "./Ivy.ts";
import { cylinderInMetres, dressedGrain, laidInMetres } from "./kit/drawn.ts";
import { toon } from "./toon.ts";

const MASONRY_TINT = 0xf2ece2;
const FOOTING = 0x6b655d;
/** The plinth's steps and the urn: the tone of the walls' buttresses. */
const STEP = 0x8f887c;
/** The mouldings and the abacus: the walls' coping, the lit top a cel drawing shows brightest. */
const COPING = 0x9a9387;
/** Eight sides: the plinth and the abacus are cut as octagons, which stay inside the sim's circle better than squares. */
const OCTAGON = 8;
/** The stone's grain on the steps, the mouldings and the urn covers this many meters each way. */
const GRAIN_TILE = 1.4;
/**
 * The column's parts, from the floor up, in fractions of the sim's radius across and in meters up. The shaft stands
 * close to the radius, so a champion stopped by the column stands against its stone; the steps below it are low
 * enough to be stood over.
 */
const PLINTH = [
  { radius: 1.12, from: 0, height: 0.18, tone: FOOTING },
  { radius: 1.06, from: 0.18, height: 0.2, tone: STEP },
  { radius: 0.98, from: 0.38, height: 0.16, tone: COPING },
] as const;
const SHAFT = { bottom: 0.86, top: 0.78, from: 0.54, to: 2.86 } as const;
const CAPITAL = { neck: 0.8, bell: 0.98, from: 2.86, height: 0.26 } as const;
const ABACUS = { radius: 1.08, height: 0.22 } as const;
/** The urn on top: its foot, its bowl, its rim. */
const URN = { foot: 0.3, footHeight: 0.18, bottom: 0.38, top: 0.66, height: 0.46 } as const;

/**
 * Builds the column into `g` and returns the material of its stone. `seed` (its place in the layout) decides which way
 * its ivy hangs, so two columns of an arena are overgrown their own way and the same way every match.
 */
export function buildGardenColumn(g: THREE.Group, radius: number, seed: number): THREE.MeshToonMaterial {
  const rnd = (i: number): number => hash(seed * 13.7 + i * 1.31);
  const solid = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number): THREE.Mesh => {
    const m = new THREE.Mesh(geometry, material);
    m.position.y = y;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const r = (f: number): number => f * radius;
  // Octagons turned so a flat side faces each axis.
  const octagon = (rad: number, height: number): THREE.CylinderGeometry => {
    const geo = new THREE.CylinderGeometry(rad, rad, height, OCTAGON);
    geo.rotateY(Math.PI / OCTAGON);
    return geo;
  };
  const ring = (rad: number, tube: number): THREE.TorusGeometry => {
    const geo = new THREE.TorusGeometry(rad, tube, 6, 28);
    geo.rotateX(Math.PI / 2);
    return laidInMetres(geo, GRAIN_TILE);
  };

  // The plinth's steps, the mouldings and the urn: the stone's grain laid in meters, each in its tone.
  for (const step of PLINTH) solid(laidInMetres(octagon(r(step.radius), step.height), GRAIN_TILE), dressedGrain(step.tone), step.from + step.height / 2);
  const coping = dressedGrain(COPING);
  // A round moulding where the shaft meets the plinth.
  solid(ring(r(SHAFT.bottom) + 0.02, 0.09), coping, SHAFT.from + 0.06);

  // The shaft: courses of the walls' masonry, the drawing laid in meters round it.
  const stone = toon(MASONRY_TINT, arenaTexture("masonry", THREE.RepeatWrapping));
  const height = SHAFT.to - SHAFT.from;
  const shaft = new THREE.CylinderGeometry(r(SHAFT.top), r(SHAFT.bottom), height, 24, 1, true);
  const uv = shaft.getAttribute("uv");
  const around = (Math.PI * (r(SHAFT.top) + r(SHAFT.bottom))) / MASONRY_TILE;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(around), (uv.getY(i) * height) / MASONRY_TILE);
  solid(shaft, stone, SHAFT.from + height / 2);

  // The capital: a necking ring, a bell flaring out to the abacus, the abacus a lit octagon.
  solid(ring(r(CAPITAL.neck), 0.06), coping, CAPITAL.from - 0.1);
  solid(cylinderInMetres(new THREE.CylinderGeometry(r(CAPITAL.bell), r(CAPITAL.neck), CAPITAL.height, 24), GRAIN_TILE), coping, CAPITAL.from + CAPITAL.height / 2);
  const abacusFrom = CAPITAL.from + CAPITAL.height;
  solid(laidInMetres(octagon(r(ABACUS.radius), ABACUS.height), GRAIN_TILE), coping, abacusFrom + ABACUS.height / 2);
  const top = abacusFrom + ABACUS.height;

  // The urn.
  const urnStone = dressedGrain(STEP);
  solid(cylinderInMetres(new THREE.CylinderGeometry(URN.foot * 0.8, URN.foot, URN.footHeight, 14), GRAIN_TILE), urnStone, top + URN.footHeight / 2);
  const bowlFrom = top + URN.footHeight;
  solid(cylinderInMetres(new THREE.CylinderGeometry(URN.top, URN.bottom, URN.height, 18), GRAIN_TILE), urnStone, bowlFrom + URN.height / 2);
  const rim = bowlFrom + URN.height;
  solid(ring(URN.top, 0.06), coping, rim);

  // Its planting: clumps heaped in the urn and two tufts standing crossed in it, so it has a crown from any side.
  const add = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, turn?: number): T => {
    o.position.set(x, y, z);
    // A clump keeps the turn it was given; a card that hangs or stands is turned to face out.
    if (turn !== undefined) o.rotation.y = turn;
    g.add(o);
    return o;
  };
  for (let i = 0; i < 3; i++) {
    const a = rnd(10 + i) * Math.PI * 2;
    add(ivyClump(seed * 11 + i, 0.62), Math.sin(a) * 0.18, rim + 0.04 + i * 0.012, Math.cos(a) * 0.18);
  }
  const turn = rnd(20) * Math.PI;
  add(ivyTuft(seed * 5, 0.75), 0, rim + 0.24, 0, turn);
  add(ivyTuft(seed * 5 + 1, 0.7), 0, rim + 0.22, 0, turn + Math.PI / 2);

  // Spilled over the abacus: clumps lying round the urn's foot on one side, drapes hanging from its edge below them
  // and down the shaft; a tuft grown up at the foot of the plinth on the other side.
  const side = rnd(30) * Math.PI * 2;
  const edge = r(ABACUS.radius) + 0.03;
  for (let i = 0; i < 3; i++) {
    const a = side + (i - 1) * 0.7;
    add(ivyClump(seed * 17 + i, 0.7), Math.sin(a) * (edge - 0.35), top + 0.03 + i * 0.012, Math.cos(a) * (edge - 0.35));
  }
  for (let i = 0; i < 2; i++) {
    const a = side + (i === 0 ? -0.45 : 0.4);
    add(ivyDrape(seed * 7 + i, i === 0 ? 1.15 : 0.85), Math.sin(a) * edge, top, Math.cos(a) * edge, a);
  }
  const foot = side + Math.PI + (rnd(40) - 0.5);
  const plinthEdge = r(PLINTH[0].radius) + 0.02;
  add(ivyTuft(seed * 19, 0.8), Math.sin(foot) * plinthEdge, 0.32, Math.cos(foot) * plinthEdge, foot);
  return stone;
}
