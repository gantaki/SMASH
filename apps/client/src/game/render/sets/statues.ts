// Stone guardians for a scene (sets/Quay.ts): a figure twice a champion's height on a stepped plinth. Like the
// houses, they are simple geometry welded into the scene's meshes (kit/StaticSet.ts): a robe, a torso, shoulders,
// a head under a helm or a hood, a cloak down the back, and the one thing that says who it is: a great sword point
// down before a knight, a lantern held up by a miller with a millstone at his side. Some forty parts each, the
// weathered stone's drawing laid over every one in meters, in its tone.
//
// Built facing +z, standing on y = 0 with the plinth's axis on the origin: set `StaticSet.base` to stand it somewhere.

import * as THREE from "three";
import type { StaticSet } from "../kit/StaticSet.ts";
import { box } from "../kit/lowpoly.ts";
import { underDrawingPart, type Drawing } from "../kit/drawn.ts";

export type Guardian = "knight" | "miller";

/** Weathered grey-green stone, a good deal darker than the paving: a statue in full light must not go to white. */
const STONE_LIGHT = 0x8b897a;
const STONE = 0x747263;
const STONE_DARK = 0x5a584c;
const PLINTH = 0x6f6a5f;
/** The plinth's two steps: radius and height of each. The lower one is the obstacle's own radius. */
const STEPS = [0.42, 0.62] as const;
const UPPER = 0.78;

export interface StatueMaterials {
  /** The weathered stone's grain (`stone-grain`), each part tinted to its tone. */
  stone: Drawing;
  glass: THREE.Material;
}

/**
 * Adds a guardian on a plinth `radius` across at its foot. Returns where its lantern hangs (a miller's), for the
 * caller to put a glow there, in the statue's own frame.
 */
export function addGuardian(set: StaticSet, m: StatueMaterials, kind: Guardian, radius: number): { x: number; y: number; z: number } | null {
  const part = (geometry: THREE.BufferGeometry, color: number, at: { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }) => {
    const laid = underDrawingPart(m.stone, geometry, color);
    set.place(m.stone.material, laid.geometry, at, { ink: true, color: laid.color });
    geometry.dispose();
  };
  // The plinth: eight-sided, two steps, a pale band under the figure's feet.
  part(new THREE.CylinderGeometry(radius * 0.94, radius, STEPS[0], 8), PLINTH, { y: STEPS[0] / 2, ry: Math.PI / 8 });
  part(new THREE.CylinderGeometry(radius * UPPER * 0.94, radius * UPPER, STEPS[1], 8), STONE_DARK, { y: STEPS[0] + STEPS[1] / 2, ry: Math.PI / 8 });
  part(new THREE.CylinderGeometry(radius * UPPER, radius * UPPER, 0.1, 8), STONE_LIGHT, { y: STEPS[0] + STEPS[1] + 0.05, ry: Math.PI / 8 });
  const foot = STEPS[0] + STEPS[1] + 0.1;
  const y = (h: number) => foot + h;

  // The figure, the same under either: a robe to the ground, a torso, shoulders, a head, a cloak down the back.
  part(new THREE.CylinderGeometry(0.44, 0.66, 1.6, 8), STONE, { y: y(0.8) });
  part(new THREE.CylinderGeometry(0.56, 0.44, 0.95, 8), STONE_LIGHT, { y: y(2.05) });
  part(new THREE.CylinderGeometry(0.5, 0.5, 0.14, 8), STONE_DARK, { y: y(1.6) });
  part(new THREE.BoxGeometry(1.5, 0.3, 0.62), STONE, { y: y(2.55) });
  for (const side of [-1, 1]) part(new THREE.SphereGeometry(0.33, 7, 5), STONE_LIGHT, { x: side * 0.72, y: y(2.62) });
  part(new THREE.SphereGeometry(0.3, 8, 6), STONE_LIGHT, { y: y(3.0) });
  part(new THREE.BoxGeometry(1.3, 2.5, 0.16), STONE_DARK, { y: y(1.55), z: -0.5, rx: 0.1 });

  if (kind === "knight") {
    // A pointed helm with a crest, both hands on the hilt of a great sword that stands point down before him.
    part(new THREE.ConeGeometry(0.34, 0.5, 8), STONE, { y: y(3.4) });
    part(new THREE.BoxGeometry(0.08, 0.5, 0.5), STONE_DARK, { y: y(3.42), z: -0.05 });
    for (const side of [-1, 1]) part(new THREE.BoxGeometry(0.24, 1.0, 0.24), STONE, { x: side * 0.46, y: y(2.1), z: 0.34, rz: side * 0.55, rx: -0.75 });
    part(new THREE.BoxGeometry(0.2, 2.0, 0.07), STONE_LIGHT, { y: y(1.0), z: 0.72 });
    part(new THREE.BoxGeometry(0.86, 0.12, 0.16), STONE_DARK, { y: y(2.02), z: 0.72 });
    part(new THREE.BoxGeometry(0.11, 0.4, 0.11), STONE_DARK, { y: y(2.26), z: 0.72 });
    part(new THREE.SphereGeometry(0.11, 6, 4), STONE_LIGHT, { y: y(2.5), z: 0.72 });
    // A shield slung at his back.
    part(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 8), STONE, { y: y(1.9), z: -0.62, rx: Math.PI / 2 });
    return null;
  }
  // The miller: a deep hood, one arm up with a lantern, the other hand on a millstone stood on its edge.
  part(new THREE.ConeGeometry(0.46, 0.7, 8), STONE, { y: y(3.22), z: -0.08, rx: -0.25 });
  part(new THREE.BoxGeometry(0.24, 1.05, 0.24), STONE, { x: 0.82, y: y(2.9), z: 0.14, rz: -0.5, rx: -0.35 });
  part(new THREE.BoxGeometry(0.24, 1.0, 0.24), STONE, { x: -0.74, y: y(2.05), z: 0.12, rz: -0.25 });
  part(new THREE.CylinderGeometry(0.72, 0.72, 0.26, 12), STONE_LIGHT, { x: -0.98, y: y(0.72), z: 0.16, rz: Math.PI / 2 });
  part(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8), STONE_DARK, { x: -0.98, y: y(0.72), z: 0.16, rz: Math.PI / 2 });
  // The lantern: iron top and foot, lit glass between, hanging from his raised hand.
  const lantern = { x: 1.08, y: y(2.72), z: 0.34 };
  part(new THREE.BoxGeometry(0.06, 0.3, 0.06), STONE_DARK, { x: lantern.x, y: lantern.y + 0.42, z: lantern.z });
  part(new THREE.BoxGeometry(0.36, 0.08, 0.36), STONE_DARK, { x: lantern.x, y: lantern.y + 0.25, z: lantern.z });
  part(new THREE.BoxGeometry(0.36, 0.08, 0.36), STONE_DARK, { x: lantern.x, y: lantern.y - 0.25, z: lantern.z });
  set.place(m.glass, box(0.28, 0.42, 0.28, { skip: ["bottom", "top"] }), { x: lantern.x, y: lantern.y - 0.21, z: lantern.z }, { ink: true, cast: false });
  return lantern;
}
