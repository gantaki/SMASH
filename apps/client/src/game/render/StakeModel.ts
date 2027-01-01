// Atrax's Grapple Stake (the `stake` obstacle, and the stake in flight), drawn for a camera that looks down on the
// arena: what shows from above is its flat hexagonal top, wide enough to crouch on, with eight spider eyes engraved on
// it, and the iron cone it is driven in by, a ring on the floor. Between them a black lacquered shaft banded with iron,
// a wrap of silk line under the top and bone hooks curling down from its rim. A man's tool, his palette: blackened iron,
// charcoal, bone. Presentation only (the post the sim knows is a circle of `stake.command.radius`).

import * as THREE from "three";
import { toon } from "./toon.ts";
import { characterModel } from "./characters.ts";

/** The top's height over the floor: where he crouches when perched on it. */
export const STAKE_TOP = 1.95;
/** Its middle, for turning it end over end in flight. */
export const STAKE_MIDDLE = STAKE_TOP / 2;

const IRON = 0x34343a;
const STEEL = 0x8c8a86;
const LACQUER = 0x2a211d;
const BONE = 0xe8dcc0;
const SILK = 0xf0e6cc;
const EYE = 0x121014;

export interface StakeView {
  group: THREE.Group;
  /** Its iron, darkened as it is battered. */
  iron: THREE.MeshToonMaterial;
}

/** The stake standing, its foot at the origin, the top `STAKE_TOP` up. Its parts are toon meshes, to be inked by the caller. */
export function buildStake(): StakeView {
  const group = new THREE.Group();
  // Same textured rigid model in both the thrown companion and the planted obstacle.
  const fitted = characterModel("stake");
  if (fitted) {
    let mat: THREE.MeshToonMaterial | undefined;
    fitted.model.traverse(o => {
      const m = (o as THREE.Mesh).material;
      if (m instanceof THREE.MeshToonMaterial) mat = m;
    });
    if (mat) {
      group.add(fitted.model);
      return { group, iron: mat };
    }
  }
  const iron = toon(IRON, null, "thing", false);
  const steel = toon(STEEL, null, "thing", false);
  const lacquer = toon(LACQUER, null, "thing", false);
  const bone = toon(BONE, null, "thing", false);
  const silk = toon(SILK, null, "thing", false);
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.castShadow = true;
    group.add(m);
    return m;
  };
  // The foot: a faceted iron cone driven into the stone, and a collar where the shaft goes in.
  part(new THREE.CylinderGeometry(0.17, 0.44, 0.5, 6), iron, 0.25);
  part(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 12), iron, 0.52);
  // The shaft, black lacquered wood, and its iron bands.
  part(new THREE.CylinderGeometry(0.115, 0.13, 1.28, 10), lacquer, 1.14);
  for (const y of [0.86, 1.24, 1.66]) part(new THREE.CylinderGeometry(0.145, 0.145, 0.07, 12), iron, y);
  // A wrap of his silk line between the upper bands.
  part(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 12), silk, 1.45);
  // The flare up to the top, and the top: a flat hexagon of grey steel, light enough that the eyes on it read.
  part(new THREE.CylinderGeometry(0.42, 0.15, 0.18, 6), iron, 1.81);
  part(new THREE.CylinderGeometry(0.48, 0.48, 0.09, 6), steel, STAKE_TOP - 0.045);
  // Bone hooks curling down from its corners, out and down like a spider's legs.
  const hook = new THREE.ConeGeometry(0.04, 0.24, 5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const h = new THREE.Mesh(hook, bone);
    h.position.set(Math.sin(a) * 0.47, STAKE_TOP - 0.16, Math.cos(a) * 0.47);
    // Point down, leaning out from the shaft.
    h.rotation.set(Math.PI + Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45);
    h.userData.noInk = true;
    group.add(h);
  }
  // The spider's eyes engraved on the top: two large, four small, two smallest. Seen from the camera, they say whose it is.
  const eye = toon(EYE, null, "thing", false);
  const disc = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2);
  const eyes: [number, number, number][] = [
    [-0.1, 0.05, 0.085],
    [0.1, 0.05, 0.085],
    [-0.22, -0.02, 0.045],
    [0.22, -0.02, 0.045],
    [-0.07, -0.13, 0.04],
    [0.07, -0.13, 0.04],
    [-0.15, 0.19, 0.03],
    [0.15, 0.19, 0.03],
  ];
  for (const [x, z, r] of eyes) {
    const e = new THREE.Mesh(disc, eye);
    e.scale.setScalar(r);
    e.position.set(x, STAKE_TOP + 0.003, z);
    e.userData.noInk = true;
    group.add(e);
  }
  return { group, iron };
}
