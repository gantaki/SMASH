// Champion and companion models: primitive placeholders until glTF characters arrive (M3).
// Views read sim state and animate; they never write to it.

import * as THREE from "three";
import { STATUSES, getChampion, lanternMoth, moon, snuffer, type Ability, type Champion } from "@smash/content";
import { abilityOf, hasStatus, stanceAbility, statusOf, statusStrength, statusTime, type ChampionUnit, type CompanionUnit } from "@smash/sim";
import { ALLY, FOE, G, TAU, basic, rand, rgb, share, type RGB } from "./gfx.ts";
import { emitStatusMotes } from "./statusMotes.ts";
import { abilityClip, characterModel, modelAnim, modelSwingAxis, type ModelAnim } from "./characters.ts";
import { Animator } from "./animator.ts";
import { addInk, inkMaterial, toon } from "./toon.ts";
import type { Particles } from "./Particles.ts";
import { BoneRagdoll, humanoidBones } from "./BoneRagdoll.ts";
import { Ragdoll, collapse, type DeadBody, type Impulse, type RagdollWorld } from "./Ragdoll.ts";
import { installShedMask, type ShedMask } from "./quillShed.ts";
import { codeOn } from "./vfx/codeEffects.ts";
import { WispBody } from "./vfx/Wisp.ts";

export interface Pose {
  x: number;
  z: number;
  face: number;
}

const FLASH_TIME = 0.12;
/** How high a floating champion hangs above the ground. */
const HOVER_HEIGHT = 0.9;
/** How high a perched champion sits (status `perch`): about the top of a wall. */
const PERCH_HEIGHT = 1.5;
/** A champion held overhead by another (a grab): how high it is lifted, how fast it comes up, how fast it turns. */
const CARRY_HEIGHT = 2.5;
const CARRY_RATE = 16;
const CARRY_SPIN = 11;
/** Size of the team ring under a champion. */
const RING_SCALE = 1.08;
/** How much bigger than its geometry a champion's model is drawn. */
const BODY_SCALE = 1.22;
/**
 * A mouth (Champion.mouth): how far its jaw drops while it is open, how much its cheeks puff while it is full, and
 * where what it holds is shown over its head (a small token in the thing's colour, its size).
 */
const JAW_OPEN = 0.7;
const CHEEK_SIZE = 0.2;
const CHEEK_PUFF = 1.9;
const HELD_HEIGHT = 2.75;
const HELD_SIZE = 0.2;
const HELD_COLOR = { crate: 0xb5803c, ally: 0xffffff, companion: 0xaeeaff } as const;
const SWING_TIME = 0.22;
/** A roll tumbles the body about this height (the middle of it), and how fast: slower while it spins up, then with the ground. */
const TUMBLE_HEIGHT = 0.95;
const TUMBLE_SPIN = 14;
const TUMBLE_ROLL = 26;
/**
 * A ring of quills thrown off the body (Quillburst): through the wind-up he curls into a ball about his middle,
 * sinks, and spins faster and faster while a crown of quills stands out of the ball; when they fly they are gone from
 * him, and his coat takes this long to grow back.
 */
const CURL_TILT = 1.15;
const CURL_DROP = 0.3;
const CURL_SPIN = 26;
const CURL_RATE = 14;
const SHED_REGROW = 3;
/** The crown of quills that stands out of the curled ball: how many, from how far out of the middle, how long. */
const CROWN_COUNT = 44;
const CROWN_CORE = 0.42;
const CROWN_LENGTH = 0.8;
/** How fast a champion turns its back for a bristle stance, and comes round again (smoothing rate). */
const ABOUT_TURN_RATE = 16;
/**
 * Animated models: where the blow falls in an ability clip (a fraction of it; the clips are cut so it lands a little
 * before the middle), how long a clip lasts when the ability has no wind-up, and the shortest and longest a clip is
 * stretched to.
 */
const CLIP_STRIKE = 0.42;
const CLIP_INSTANT = 0.55;
const CLIP_MIN = 0.4;
const CLIP_MAX = 1.3;
/**
 * A slide (scurry) goes on with the clip its own wind-up started instead of starting it again: when the wind-up led
 * straight into it (`fromWindup`), the clip is still the one playing and it still drives the whole body.
 */
export function slideCarriesOn(clip: string | undefined, fromWindup: boolean, animator: { current: string | null; full: boolean }): boolean {
  return !!clip && fromWindup && animator.current === clip && animator.full;
}
/** The Tadpole: how high it drifts, its own bubble, and the bubble closed round its host while it rides. */
const TADPOLE_HEIGHT = 1.25;
const TADPOLE_BUBBLE = 0.5;
const TADPOLE_RIDE_BUBBLE = 1.5;
/** Where a champion's head is, for what circles it (moonlight, status motes). */
const HEAD_HEIGHT = 2.1;
/** The same for a companion: one that walks, and one that flies (its body hangs at 1.8 m). */
const COMPANION_HEAD = 1.2;
const COMPANION_HEAD_FLYING = 2.2;
const SLOW_A = rgb("#80ccff");
const SLOW_B = rgb("#1a3380");
const DUST_A = rgb("#cbb89a");
const DUST_B = rgb("#5a4a35");
const MARK_A = rgb("#f1ecff");
const MARK_B = rgb("#8f73ff");
/** A doom's candle over the head: where it stands, how tall it is when new and when burnt down, its flame and what a feed adds to it. */
const CANDLE = { y: 2.72, tall: 0.5, stub: 0.1, flame: 0.09, fed: 0.035 };
/** A candle of unit height standing on its base (scaled to what is left of it). */
const CANDLE_GEO = share(new THREE.CylinderGeometry(0.085, 0.1, 1, 8).translate(0, 0.5, 0));
/** How fast a champion sinks into a puddle and rises out of it (MeltAbility), and how flat and wide the puddle is. */
const MELT_RATE = 16;
const MELT_FLAT = 0.9;
const MELT_SPREAD = 0.55;

type Mats = THREE.MeshToonMaterial[];

function builder(body: THREE.Object3D, mats: Mats) {
  const M = (color: number) => {
    const m = toon(color);
    mats.push(m);
    return m;
  };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, s?: [number, number, number], parent?: THREE.Object3D) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (s) m.scale.set(...s);
    m.castShadow = true;
    (parent ?? body).add(m);
    return m;
  };
  return { M, add };
}

interface Rig {
  /** Weapon arm: swings on attacks. */
  arm: THREE.Object3D;
  /** Where cast charge-up glows. Local to `arm`. */
  focus: THREE.Vector3;
  shield?: THREE.Object3D;
  gem?: THREE.Object3D;
  /** Walking legs, each pivoting at its hip: they skitter while the champion moves. */
  legs?: THREE.Object3D[];
  swingAxis: "x" | "y";
  /** Quills that stand up while their owner bristles. */
  quills?: THREE.Object3D;
  /** The chambers of a drum (ProjectileAbility.magazine), one light each: lit while it holds a round. */
  rounds?: THREE.Mesh[];
  /** A winding key that turns while its owner is alive. */
  key?: THREE.Object3D;
  /** A mouth (Champion.mouth): the jaw that drops while it is open, and the cheeks that puff while it is full. */
  jaw?: THREE.Object3D;
  cheeks?: THREE.Object3D[];
  /** An animated model: its skeleton root, clips and setup. The pivots above are then not driven. */
  anim?: { root: THREE.Object3D; clips: readonly THREE.AnimationClip[]; setup: ModelAnim };
}

function buildPyra(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // Copper, not gold: gold belongs to Grakk's palette (docs/ART_STYLE.md §3).
  const copper = M(0xc8733a);
  // A light knee-length dress over tall boots, bare off-the-shoulder shoulders.
  const boot = M(0x4a2222);
  add(new THREE.CylinderGeometry(0.09, 0.11, 0.6, 8), boot, -0.13, 0.3, 0);
  add(new THREE.CylinderGeometry(0.09, 0.11, 0.6, 8), boot, 0.13, 0.3, 0);
  add(new THREE.CylinderGeometry(0.28, 0.42, 0.55, 16), M(0x9b2f1f), 0, 0.92, 0);
  add(new THREE.CylinderGeometry(0.29, 0.29, 0.1, 16), copper, 0, 1.2, 0);
  add(G.sphere, M(0xa8382a), 0, 1.38, 0, [0.34, 0.3, 0.28]);
  add(G.sphere, M(0xf0c29a), 0, 1.56, 0, [0.38, 0.1, 0.22]);
  add(G.sphere, M(0xf0c29a), 0, 1.78, 0.04, [0.23, 0.25, 0.23]);
  // No hat: a mass of red curls and a copper circlet with a red gem at the hairline.
  add(G.sphere, M(0xc2401a), 0, 1.84, -0.05, [0.29, 0.27, 0.27]);
  add(new THREE.TorusGeometry(0.22, 0.02, 6, 18), copper, 0, 1.9, 0.02).rotation.x = Math.PI / 2 - 0.25;
  add(G.sphere, M(0xd0202a), 0, 1.9, 0.24, [0.04, 0.05, 0.03]);
  const arm = new THREE.Group();
  arm.position.set(0.48, 1.2, 0.12);
  body.add(arm);
  add(new THREE.CylinderGeometry(0.04, 0.05, 2.1, 6), M(0x4b2b17), 0, 0, 0, undefined, arm);
  const gem = new THREE.Mesh(G.sphere, basic(0xffc061));
  gem.scale.setScalar(0.15);
  gem.position.y = 1.1;
  arm.add(gem);
  const halo = new THREE.Mesh(G.sphere, basic(0xff7a2b, 0.35, true));
  halo.scale.setScalar(0.34);
  halo.position.y = 1.1;
  arm.add(halo);
  const hand = new THREE.Mesh(G.sphere, basic(0xff9a3c, 0.9));
  hand.scale.setScalar(0.1);
  hand.position.set(-0.42, 1.2, 0.3);
  body.add(hand);
  return { arm, gem, focus: new THREE.Vector3(0, 1.1, 0), swingAxis: "x" };
}

function buildGrakk(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  const steel = M(0x8f9aa5);
  const gold = M(0xc9a04a);
  const leather = M(0x3a2a20);
  // Navy cloth and shield: Grakk's palette is steel, navy and gold (docs/ART_STYLE.md §3).
  const navy = M(0x24407a);
  add(G.box, leather, -0.19, 0.38, 0, [0.24, 0.76, 0.28]);
  add(G.box, leather, 0.19, 0.38, 0, [0.24, 0.76, 0.28]);
  add(G.box, steel, 0, 1.08, 0, [0.86, 0.78, 0.52]);
  add(G.box, M(0x6b3d22), 0, 0.74, 0, [0.9, 0.14, 0.56]);
  add(G.box, navy, 0, 0.5, 0.22, [0.46, 0.5, 0.06]);
  add(G.sphere, gold, -0.52, 1.42, 0, [0.27, 0.2, 0.27]);
  add(G.sphere, gold, 0.52, 1.42, 0, [0.27, 0.2, 0.27]);
  add(G.sphere, M(0xd9a982), 0, 1.68, 0.02, [0.22, 0.24, 0.22]);
  add(new THREE.CylinderGeometry(0.25, 0.27, 0.32, 14), steel, 0, 1.82, 0);
  add(G.box, gold, 0, 2.02, 0, [0.07, 0.16, 0.44]);
  const shield = new THREE.Group();
  shield.position.set(-0.5, 1.05, 0.36);
  body.add(shield);
  add(G.box, navy, 0, 0, 0, [0.62, 0.86, 0.1], shield);
  add(G.sphere, gold, 0, 0, 0.07, [0.12, 0.12, 0.06], shield);
  const arm = new THREE.Group();
  arm.position.set(0.55, 1.25, 0.05);
  body.add(arm);
  add(new THREE.CylinderGeometry(0.045, 0.05, 1.25, 6), M(0x4b2b17), 0, -0.12, 0.5, undefined, arm).rotation.x = Math.PI / 2;
  add(G.box, M(0xd8dde2), 0, -0.06, 1, [0.06, 0.46, 0.34], arm);
  return { arm, shield, focus: new THREE.Vector3(0, -0.06, 1), swingAxis: "y" };
}

function buildCairn(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // Moss green, weathered stone and bronze: Cairn's palette (docs/ART_STYLE.md §3). Broad and square, like a tower.
  const stone = M(0x8d9482);
  const moss = M(0x5f8a45);
  const bronze = M(0x9a6b3a);
  const leather = M(0x3b3327);
  add(G.box, leather, -0.24, 0.36, 0, [0.3, 0.72, 0.34]);
  add(G.box, leather, 0.24, 0.36, 0, [0.3, 0.72, 0.34]);
  add(G.box, moss, 0, 1.06, 0, [1.02, 0.8, 0.62]);
  add(G.box, bronze, 0, 0.72, 0, [1.06, 0.14, 0.66]);
  add(G.box, stone, -0.66, 1.44, 0, [0.4, 0.34, 0.5]);
  add(G.box, stone, 0.66, 1.44, 0, [0.4, 0.34, 0.5]);
  add(G.sphere, M(0xc99a72), 0, 1.7, 0.02, [0.22, 0.23, 0.22]);
  // A crenellated crown: the rook of the chess set.
  add(new THREE.CylinderGeometry(0.3, 0.27, 0.26, 8), stone, 0, 1.92, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + TAU / 8;
    add(G.box, stone, Math.cos(a) * 0.24, 2.1, Math.sin(a) * 0.24, [0.15, 0.14, 0.15]);
  }
  const arm = new THREE.Group();
  arm.position.set(0.66, 1.2, 0.08);
  body.add(arm);
  // A mason's maul.
  add(new THREE.CylinderGeometry(0.05, 0.055, 1.3, 6), M(0x4b3a26), 0, -0.1, 0.45, undefined, arm).rotation.x = Math.PI / 2;
  add(G.box, stone, 0, -0.1, 1.05, [0.34, 0.34, 0.5], arm);
  return { arm, focus: new THREE.Vector3(0, -0.1, 1.05), swingAxis: "y" };
}

function buildLune(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // Lilac, deep indigo and silver: Lune's palette (docs/ART_STYLE.md §3). Slim, with a crescent over her head.
  const robe = M(0x3a2f7a);
  const lilac = M(0xb9a4ff);
  const silver = M(0xd7dbe8);
  add(new THREE.CylinderGeometry(0.24, 0.62, 1.25, 16), robe, 0, 0.62, 0);
  add(new THREE.CylinderGeometry(0.27, 0.3, 0.12, 16), silver, 0, 1.0, 0);
  add(G.sphere, M(0x4a3d99), 0, 1.32, 0, [0.34, 0.3, 0.28]);
  add(G.sphere, M(0xe9c7b0), 0, 1.74, 0.03, [0.21, 0.23, 0.21]);
  add(G.sphere, M(0xe8e4f7), 0, 1.8, -0.06, [0.25, 0.24, 0.25]);
  // The crescent: a ring seen edge-on from above would vanish, so it lies tilted back.
  const crescent = add(new THREE.TorusGeometry(0.3, 0.05, 8, 20, Math.PI * 1.25), silver, 0, 2.12, -0.05);
  crescent.rotation.set(-0.5, 0, Math.PI * 0.87);
  const arm = new THREE.Group();
  arm.position.set(0.44, 1.25, 0.14);
  body.add(arm);
  const gem = new THREE.Mesh(G.sphere, basic(0xe6dcff));
  gem.scale.setScalar(0.15);
  gem.position.set(0, 0.25, 0.3);
  arm.add(gem);
  const halo = new THREE.Mesh(G.sphere, basic(0x8f73ff, 0.35, true));
  halo.scale.setScalar(0.32);
  halo.position.copy(gem.position);
  arm.add(halo);
  add(G.sphere, lilac, -0.4, 1.2, 0.26, [0.09, 0.09, 0.09]);
  return { arm, gem, focus: new THREE.Vector3(0, 0.25, 0.3), swingAxis: "x" };
}

/** A tapered cylinder from `a` to `b`; `rb` is the radius at `b`. */
function limb(parent: THREE.Object3D, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number): THREE.Mesh {
  const dir = b.clone().sub(a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, 1, 7), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.scale.set(1, dir.length(), 1);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

function buildGochu(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // Chili-coral, cream noodles/headband and black cast-iron accents: Gochu's palette.
  // An upright crab, small and wiry (matches the portrait): two thin legs, a smooth shell chest, a head with tall
  // eye stalks and a chef headband, four arms: one big claw, one dainty claw, and a thinner pair below them.
  const shell = M(0xe63b6e);
  const darkShell = M(0x9e1c47);
  const iron = M(0x281e24);
  const cream = M(0xfff0d6);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Two thin jointed legs on pointed feet, each a hip group so they can stride.
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.13, 0.74, 0);
    body.add(leg);
    const knee = V(sx * 0.04, -0.36, 0.07);
    const ankle = V(sx * 0.05, -0.68, -0.03);
    limb(leg, shell, V(0, 0, 0), knee, 0.065, 0.05);
    add(G.sphere, darkShell, knee.x, knee.y, knee.z, [0.06, 0.06, 0.06], leg);
    limb(leg, shell, knee, ankle, 0.05, 0.035);
    limb(leg, darkShell, ankle, V(sx * 0.06, -0.72, 0.16), 0.045, 0.01);
    legs.push(leg);
  }
  // Waist with the cream sash, then the smooth shell chest and its wide collar.
  add(G.sphere, darkShell, 0, 0.82, 0, [0.16, 0.13, 0.12]);
  add(new THREE.TorusGeometry(1, 0.22, 6, 20), cream, 0, 0.82, 0, [0.16, 0.16, 0.13]).rotation.x = Math.PI / 2;
  add(G.sphere, shell, 0, 1.06, 0.01, [0.24, 0.23, 0.17]);
  add(G.sphere, shell, 0, 1.23, -0.01, [0.32, 0.08, 0.2]);
  // Head: a rounded crab face, cream headband with two tails flying behind.
  add(G.sphere, shell, 0, 1.45, 0.03, [0.16, 0.15, 0.14]);
  add(new THREE.TorusGeometry(1, 0.2, 6, 20), cream, 0, 1.5, 0.03, [0.165, 0.165, 0.15]).rotation.x = Math.PI / 2;
  for (const sx of [-1, 1]) {
    const tail = add(G.box, cream, 0.1 + sx * 0.04, 1.5, -0.3, [0.06, 0.015, 0.32]);
    tail.rotation.set(-0.25, 0.5 + sx * 0.25, 0.3);
  }
  // Tall eye stalks.
  for (const sx of [-1, 1]) {
    limb(body, shell, V(sx * 0.06, 1.56, 0.07), V(sx * 0.1, 1.8, 0.09), 0.028, 0.024);
    add(G.sphere, cream, sx * 0.1, 1.83, 0.1, [0.06, 0.065, 0.06]);
    add(G.sphere, iron, sx * 0.1, 1.84, 0.15, [0.028, 0.032, 0.025]);
  }
  // Lower pair of arms: thin, jointed, pointed, held ready at the sides.
  for (const sx of [-1, 1]) {
    const elbow = V(sx * 0.34, 0.86, 0.06);
    limb(body, darkShell, V(sx * 0.17, 0.96, 0.02), elbow, 0.035, 0.03);
    limb(body, shell, elbow, V(sx * 0.36, 0.92, 0.3), 0.032, 0.006);
  }
  // Upper left arm: a small, dainty claw (shield prop; its z is driven by the view, so it is built around z = 0).
  const shield = new THREE.Group();
  shield.position.set(-0.28, 1.08, 0.36);
  body.add(shield);
  limb(shield, shell, V(0, 0.1, -0.36), V(-0.04, -0.02, -0.12), 0.04, 0.035);
  add(G.sphere, shell, -0.04, -0.02, -0.02, [0.07, 0.06, 0.1], shield);
  limb(shield, darkShell, V(-0.03, 0.01, 0.06), V(-0.02, 0.02, 0.18), 0.03, 0.006);
  limb(shield, iron, V(-0.05, -0.04, 0.06), V(-0.06, -0.05, 0.16), 0.025, 0.006);
  // Upper right arm: the one big pincer, steaming (primary swing arm).
  const arm = new THREE.Group();
  arm.position.set(0.3, 1.2, 0.02);
  body.add(arm);
  limb(arm, shell, V(0, 0, 0), V(0.08, -0.12, 0.17), 0.05, 0.045);
  add(G.sphere, shell, 0.1, -0.1, 0.36, [0.17, 0.14, 0.22], arm);
  limb(arm, shell, V(0.12, -0.02, 0.5), V(0.08, -0.03, 0.78), 0.085, 0.012);
  limb(arm, iron, V(0.09, -0.17, 0.52), V(0.08, -0.13, 0.72), 0.065, 0.01);
  const gem = new THREE.Mesh(G.sphere, basic(0xfff0d6));
  gem.scale.setScalar(0.1);
  gem.position.set(0.09, -0.08, 0.62);
  arm.add(gem);
  const halo = new THREE.Mesh(G.sphere, basic(0xff5c8a, 0.38, true));
  halo.scale.setScalar(0.17);
  halo.position.copy(gem.position);
  arm.add(halo);
  return { arm, shield, gem, legs, focus: new THREE.Vector3(0.09, -0.08, 0.62), swingAxis: "y" };
}

function buildQuill(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // Umber fur, bone quills with venom-magenta tips, a dark snout: Quill's palette. A round, upright porcupine: from above
  // the crown of quills fanning out behind him is the silhouette.
  const fur = M(0x5a4330);
  const belly = M(0xb09676);
  const dark = M(0x2a211a);
  const bone = M(0xf4f0dc);
  const venom = M(0xe455c8);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Short legs with big feet, each a hip group so they can stride.
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.2, 0.42, 0);
    body.add(leg);
    limb(leg, fur, V(0, 0, 0), V(0, -0.32, 0.02), 0.1, 0.08);
    add(G.sphere, dark, 0, -0.38, 0.1, [0.11, 0.06, 0.17], leg);
    legs.push(leg);
  }
  // A pear-shaped body: wide hips, round chest with a pale belly.
  add(G.sphere, fur, 0, 0.78, -0.04, [0.44, 0.46, 0.42]);
  add(G.sphere, belly, 0, 0.8, 0.2, [0.3, 0.36, 0.22]);
  add(G.sphere, fur, 0, 1.24, 0.04, [0.27, 0.25, 0.26]);
  // A pointed snout with a dark nose, small round ears, beady eyes.
  limb(body, belly, V(0, 1.22, 0.2), V(0, 1.16, 0.46), 0.13, 0.05);
  add(G.sphere, dark, 0, 1.16, 0.48, [0.05, 0.045, 0.05]);
  for (const sx of [-1, 1]) {
    add(G.sphere, dark, sx * 0.11, 1.3, 0.24, [0.035, 0.04, 0.03]);
    add(G.sphere, fur, sx * 0.2, 1.42, -0.02, [0.07, 0.07, 0.04]);
  }
  // The quills: rows fanning back and out from the crown down the back, bone with venom-magenta tips.
  const rows = [
    { y: 1.4, n: 5, spread: 1.1, tilt: 0.55, len: 0.55 },
    { y: 1.15, n: 7, spread: 1.7, tilt: 0.95, len: 0.75 },
    { y: 0.85, n: 8, spread: 2.1, tilt: 1.25, len: 0.8 },
    { y: 0.55, n: 6, spread: 1.9, tilt: 1.5, len: 0.6 },
  ];
  // They hang on one group around the middle of the back, so that bristling can push them all out at once.
  const quills = new THREE.Group();
  const QUILL_PIVOT = V(0, 0.95, 0);
  quills.position.copy(QUILL_PIVOT);
  body.add(quills);
  for (const r of rows) {
    for (let i = 0; i < r.n; i++) {
      const a = Math.PI + (i / (r.n - 1) - 0.5) * r.spread;
      // From the back of the body outward and up: (sin a, cos a) is the direction round the body, tilt lifts it.
      const base = V(Math.sin(a) * 0.3, r.y, Math.cos(a) * 0.3).sub(QUILL_PIVOT);
      const dir = V(Math.sin(a) * Math.sin(r.tilt), Math.cos(r.tilt), Math.cos(a) * Math.sin(r.tilt));
      const mid = base.clone().addScaledVector(dir, r.len * 0.75);
      const tip = base.clone().addScaledVector(dir, r.len);
      limb(quills, bone, base, mid, 0.035, 0.022);
      limb(quills, venom, mid, tip, 0.022, 0.004);
    }
  }
  // Left arm: a small paw held up (shield prop; its z is driven by the view, so it is built around z = 0).
  const shield = new THREE.Group();
  shield.position.set(-0.36, 1.0, 0.36);
  body.add(shield);
  limb(shield, fur, V(0.08, 0.04, -0.3), V(0, 0, -0.05), 0.06, 0.05);
  add(G.sphere, dark, 0, 0, 0, [0.07, 0.06, 0.07], shield);
  // Right arm: a paw gripping a bundle of three loose quills (primary swing arm).
  const arm = new THREE.Group();
  arm.position.set(0.36, 1.05, 0.04);
  body.add(arm);
  limb(arm, fur, V(0, 0, 0), V(0.04, -0.06, 0.3), 0.065, 0.05);
  add(G.sphere, dark, 0.04, -0.06, 0.34, [0.07, 0.065, 0.07], arm);
  for (const dx of [-0.05, 0, 0.05]) {
    limb(arm, bone, V(0.04 + dx, -0.08, 0.2), V(0.04 + dx * 1.6, -0.02, 0.62), 0.022, 0.016);
    limb(arm, venom, V(0.04 + dx * 1.6, -0.02, 0.62), V(0.04 + dx * 1.8, 0, 0.74), 0.016, 0.003);
  }
  const gem = new THREE.Mesh(G.sphere, basic(0xf6b3ea));
  gem.scale.setScalar(0.08);
  gem.position.set(0.04, -0.01, 0.7);
  arm.add(gem);
  return { arm, shield, gem, legs, quills, focus: new THREE.Vector3(0.04, -0.01, 0.7), swingAxis: "x" };
}

function buildTally(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // Patina over brass and a canvas duster: Tally's palette, and her portrait's design: a brass automaton in the shape
  // of a woman, a patina bodice and trousers, the drum of a revolver as her corset, long brass-wire hair under a wide
  // hat. From above the hat is the silhouette, and the six chambers round her waist are lit while they hold a round,
  // so the count is on the body as well as over the health bar.
  const patina = M(0x2f9d7a);
  const darkPatina = M(0x1c5c4b);
  const canvas = M(0xe6dcc3);
  const brass = M(0xc9a23f);
  const iron = M(0x363b38);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Thin jointed legs under the duster, each a hip group so they can stride.
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.16, 0.72, 0);
    body.add(leg);
    limb(leg, patina, V(0, 0, 0), V(0, -0.36, 0.03), 0.07, 0.05);
    add(G.sphere, brass, 0, -0.36, 0.03, [0.055, 0.055, 0.055], leg);
    limb(leg, patina, V(0, -0.36, 0.03), V(0, -0.66, 0), 0.05, 0.045);
    add(G.box, iron, 0, -0.69, 0.07, [0.12, 0.06, 0.24], leg);
    legs.push(leg);
  }
  // The duster: canvas, hanging open from the shoulders, wider at the hem.
  add(new THREE.CylinderGeometry(0.34, 0.5, 0.86, 14, 1, true, Math.PI * 0.72, Math.PI * 1.56), canvas, 0, 0.98, -0.02);
  // Hips, then the drum that is her corset, between two patina bands, and the bodice above it.
  add(G.sphere, patina, 0, 0.86, 0, [0.27, 0.16, 0.22]);
  add(new THREE.CylinderGeometry(0.25, 0.22, 0.3, 18), brass, 0, 1.14, 0);
  add(new THREE.CylinderGeometry(0.265, 0.245, 0.05, 18), darkPatina, 0, 0.99, 0);
  add(new THREE.CylinderGeometry(0.275, 0.275, 0.05, 18), darkPatina, 0, 1.29, 0);
  const rounds: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU;
    const round = new THREE.Mesh(G.sphere, basic(0xfff3c4));
    round.scale.set(0.065, 0.1, 0.065);
    round.position.set(Math.sin(a) * 0.24, 1.14, Math.cos(a) * 0.24);
    body.add(round);
    rounds.push(round);
  }
  add(G.sphere, patina, 0, 1.42, 0.02, [0.27, 0.17, 0.21]);
  for (const sx of [-1, 1]) add(G.sphere, brass, sx * 0.33, 1.47, 0, [0.09, 0.09, 0.09]);
  // A slender jointed neck, a brass face with pale-gold eyes, long brass-wire hair down the back and over one shoulder.
  add(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 8), brass, 0, 1.58, 0);
  add(G.sphere, brass, 0, 1.75, 0.01, [0.17, 0.19, 0.17]);
  for (const sx of [-1, 1]) add(G.sphere, basic(0xfff3c4), sx * 0.065, 1.77, 0.15, [0.03, 0.02, 0.02]);
  const hair = M(0xd9b358);
  add(G.sphere, hair, 0, 1.72, -0.1, [0.21, 0.22, 0.19]);
  limb(body, hair, V(-0.02, 1.7, -0.16), V(0.02, 1.2, -0.3), 0.17, 0.09);
  limb(body, hair, V(0.16, 1.72, -0.02), V(0.26, 1.34, 0.12), 0.09, 0.05);
  add(new THREE.CylinderGeometry(0.58, 0.62, 0.05, 22), patina, 0, 1.9, 0);
  add(new THREE.CylinderGeometry(0.22, 0.28, 0.24, 16), patina, 0, 2.03, 0);
  add(new THREE.CylinderGeometry(0.29, 0.29, 0.05, 16), brass, 0, 1.95, 0);
  // The winding key in her back, and the rifle slung across it.
  const key = new THREE.Group();
  key.position.set(0, 1.36, -0.44);
  body.add(key);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 6), iron, 0, 0, 0.05, undefined, key).rotation.x = Math.PI / 2;
  for (const sx of [-1, 1]) add(new THREE.TorusGeometry(0.1, 0.03, 6, 12), brass, sx * 0.1, 0, -0.05, undefined, key);
  limb(body, iron, V(-0.36, 0.98, -0.34), V(0.36, 1.82, -0.34), 0.04, 0.028);
  // Left arm: a jointed brass one, hand on her hip.
  limb(body, brass, V(-0.33, 1.45, 0), V(-0.42, 1.18, 0.02), 0.05, 0.04);
  limb(body, brass, V(-0.42, 1.18, 0.02), V(-0.27, 0.98, 0.12), 0.04, 0.035);
  // Right arm: the revolver (primary swing arm).
  const arm = new THREE.Group();
  arm.position.set(0.34, 1.44, 0.04);
  body.add(arm);
  limb(arm, brass, V(0, 0, 0), V(0.04, -0.1, 0.26), 0.055, 0.045);
  add(G.box, iron, 0.04, -0.14, 0.38, [0.07, 0.14, 0.09], arm);
  add(G.box, iron, 0.04, -0.06, 0.48, [0.09, 0.1, 0.14], arm);
  add(G.box, iron, 0.04, -0.04, 0.68, [0.05, 0.05, 0.3], arm);
  const gem = new THREE.Mesh(G.sphere, basic(0xfff3c4));
  gem.scale.setScalar(0.045);
  gem.position.set(0.04, -0.04, 0.85);
  arm.add(gem);
  return { arm, gem, legs, rounds, key, focus: new THREE.Vector3(0.04, -0.04, 0.85), swingAxis: "x" };
}

function buildHush(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // Her design is the owner's pick of two (art-source/characters/hush/concept_b_portrait.webp): not a woman with wings
  // but a giant night moth upright, a round body of ash-grey fur, an enormous ruff, a small head with glossy black
  // eyes and two great feathered antennae, four thin arms, and wings spread behind like a cape with foxfire eye-spots.
  // From above the wings and the ruff are the silhouette; the lantern she holds to her chest glows foxfire.
  const ash = M(0xb9b6ae);
  const pale = M(0xd8d5cc);
  const soot = M(0x2b2a27);
  const pewter = M(0x8d9396);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Two short legs under the fur, each a hip group so they can stride.
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.15, 0.5, 0);
    body.add(leg);
    limb(leg, soot, V(0, 0, 0), V(0, -0.46, 0.04), 0.06, 0.045);
    add(G.sphere, soot, 0, -0.48, 0.08, [0.08, 0.05, 0.13], leg);
    legs.push(leg);
  }
  // The round body of fur, banded with soot, and the great ruff above it.
  add(G.sphere, ash, 0, 0.95, 0, [0.46, 0.5, 0.42]);
  add(new THREE.TorusGeometry(0.4, 0.06, 6, 18), soot, 0, 0.82, 0).rotation.x = Math.PI / 2;
  add(G.sphere, pale, 0, 1.42, 0.02, [0.5, 0.26, 0.44]);
  // A small head with two glossy black eyes, a foxfire glint in each, and a smug little mouth.
  add(G.sphere, ash, 0, 1.68, 0.06, [0.2, 0.18, 0.18]);
  for (const sx of [-1, 1]) {
    add(G.sphere, soot, sx * 0.1, 1.71, 0.18, [0.085, 0.07, 0.06]);
    add(G.sphere, basic(0xd4e35a), sx * 0.11, 1.72, 0.235, [0.025, 0.018, 0.015]);
    // A feathered antenna: a stalk sweeping up and back, a broad plume along it.
    limb(body, soot, V(sx * 0.07, 1.82, 0.08), V(sx * 0.3, 2.35, -0.12), 0.018, 0.012);
    const plume = add(G.sphere, pale, sx * 0.2, 2.12, -0.03, [0.06, 0.26, 0.03]);
    plume.rotation.z = -sx * 0.45;
    plume.rotation.x = 0.25;
  }
  // The wings, spread behind her like a cape: a big upper pair and a smaller lower one, a soot band and a foxfire eye-spot.
  const spot = basic(0xd4e35a);
  for (const sx of [-1, 1]) {
    const upper = add(G.sphere, ash, sx * 0.62, 1.42, -0.32, [0.55, 0.42, 0.04]);
    upper.rotation.z = -sx * 0.35;
    upper.rotation.y = -sx * 0.3;
    const band = add(G.sphere, soot, sx * 0.66, 1.4, -0.35, [0.4, 0.3, 0.035]);
    band.rotation.copy(upper.rotation);
    const eye = add(G.sphere, spot, sx * 0.7, 1.45, -0.385, [0.13, 0.13, 0.02]);
    eye.rotation.copy(upper.rotation);
    add(G.sphere, soot, sx * 0.71, 1.45, -0.4, [0.06, 0.06, 0.02]).rotation.copy(upper.rotation);
    const lower = add(G.sphere, ash, sx * 0.45, 0.92, -0.3, [0.32, 0.36, 0.04]);
    lower.rotation.z = sx * 0.4;
    lower.rotation.y = -sx * 0.25;
  }
  // Four thin arms: the upper pair holds the lantern to her chest, the lower left one hushes, the lower right throws dust.
  for (const sx of [-1, 1]) {
    limb(body, soot, V(sx * 0.36, 1.3, 0.1), V(sx * 0.3, 1.1, 0.42), 0.045, 0.035);
    limb(body, soot, V(sx * 0.3, 1.1, 0.42), V(sx * 0.13, 1.08, 0.5), 0.035, 0.03);
  }
  const lantern = new THREE.Group();
  lantern.position.set(0, 1.06, 0.55);
  body.add(lantern);
  add(new THREE.CylinderGeometry(0.06, 0.1, 0.06, 10), pewter, 0, 0.17, 0, undefined, lantern);
  add(new THREE.TorusGeometry(0.05, 0.015, 6, 10), pewter, 0, 0.24, 0, undefined, lantern);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 4), pewter, Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12, undefined, lantern);
  }
  add(new THREE.CylinderGeometry(0.11, 0.08, 0.05, 10), pewter, 0, -0.15, 0, undefined, lantern);
  const gem = new THREE.Mesh(G.sphere, basic(0xe9f37a));
  gem.scale.setScalar(0.11);
  lantern.add(gem);
  const glow = new THREE.Mesh(G.sphere, basic(0xd4e35a, 0.3, true));
  glow.scale.setScalar(0.22);
  lantern.add(glow);
  limb(body, soot, V(-0.34, 1.0, 0.12), V(-0.12, 1.55, 0.26), 0.035, 0.025);
  const arm = new THREE.Group();
  arm.position.set(0.34, 1.0, 0.12);
  body.add(arm);
  limb(arm, soot, V(0, 0, 0), V(0.08, -0.05, 0.4), 0.035, 0.028);
  const hand = new THREE.Mesh(G.sphere, basic(0xf2f7b8, 0.9));
  hand.scale.setScalar(0.07);
  hand.position.set(0.08, -0.05, 0.44);
  arm.add(hand);
  return { arm, gem, legs, focus: new THREE.Vector3(0.08, -0.05, 0.44), swingAxis: "x" };
}

function buildFeint(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // A placeholder, with no concept behind it yet: a magpie upright, white belly and shoulders under a blue-black hood
  // and back, a long wedge of a tail (the silhouette from above), a pale beak, a feather held ready in the right
  // wing-hand. His doubles are drawn with this same model (GameView), so nothing on it may differ between two of them.
  const white = M(0xe9eef5);
  const ink = M(0x27304a);
  const sheen = M(0x3d5f8f);
  const horn = M(0xd8c9a0);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.14, 0.62, 0);
    body.add(leg);
    limb(leg, ink, V(0, 0, 0), V(0, -0.56, 0.03), 0.05, 0.035);
    add(G.box, ink, 0, -0.59, 0.09, [0.1, 0.05, 0.22], leg);
    legs.push(leg);
  }
  // The body: a white belly, the dark back over it, white shoulder patches.
  add(G.sphere, white, 0, 1.0, 0.04, [0.34, 0.44, 0.3]);
  add(G.sphere, ink, 0, 1.08, -0.08, [0.36, 0.46, 0.3]);
  for (const sx of [-1, 1]) add(G.sphere, white, sx * 0.3, 1.22, -0.02, [0.12, 0.2, 0.16]);
  // The hood: a round dark head, a bright eye each side, the beak.
  add(G.sphere, ink, 0, 1.66, 0.02, [0.23, 0.23, 0.23]);
  for (const sx of [-1, 1]) add(G.sphere, basic(0xf4f8ff), sx * 0.13, 1.7, 0.17, [0.035, 0.035, 0.025]);
  const beak = add(G.cone, horn, 0, 1.63, 0.3, [0.07, 0.24, 0.07]);
  beak.rotation.x = Math.PI / 2;
  // The tail: long, stepped, with a blue sheen down its middle.
  limb(body, ink, V(0, 0.9, -0.22), V(0, 0.5, -0.95), 0.13, 0.05);
  limb(body, sheen, V(0, 0.93, -0.24), V(0, 0.56, -0.86), 0.06, 0.03);
  // The left wing folded along the body, a white bar across it.
  limb(body, ink, V(-0.36, 1.3, 0), V(-0.4, 0.78, -0.16), 0.11, 0.05);
  limb(body, white, V(-0.39, 1.12, -0.03), V(-0.41, 0.94, -0.1), 0.115, 0.1);
  // The right wing: the throwing arm, a feather in its hand.
  const arm = new THREE.Group();
  arm.position.set(0.36, 1.3, 0.02);
  body.add(arm);
  limb(arm, ink, V(0, 0, 0), V(0.06, -0.12, 0.34), 0.09, 0.05);
  limb(arm, white, V(0.06, -0.12, 0.34), V(0.08, -0.08, 0.86), 0.035, 0.006);
  return { arm, legs, focus: new THREE.Vector3(0.08, -0.08, 0.6), swingAxis: "x" };
}

function buildGulp(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // A placeholder until he has a design (two concepts wait for the owner's pick in art-source/characters/gulp): a squat
  // toad, wider than he is tall, pond blue over a pale belly, two eyes on top of a head that is mostly mouth. The jaw
  // drops when the mouth opens and the cheeks puff when it is full: what he holds is the kit, so it has to show.
  const skin = M(0x4d7dff);
  const dark = M(0x2b469c);
  const belly = M(0xd7e4ff);
  const pink = M(0xff8fa3);
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.44, 0.3, -0.12);
    body.add(leg);
    add(G.sphere, dark, 0, -0.06, 0, [0.22, 0.2, 0.3], leg);
    add(G.sphere, dark, sx * 0.04, -0.24, 0.2, [0.16, 0.06, 0.24], leg);
    legs.push(leg);
    // The front feet, planted.
    add(G.sphere, dark, sx * 0.3, 0.12, 0.42, [0.13, 0.1, 0.18]);
  }
  add(G.sphere, skin, 0, 0.62, -0.05, [0.62, 0.5, 0.6]);
  add(G.sphere, belly, 0, 0.52, 0.14, [0.5, 0.4, 0.5]);
  // The upper half of the head stays; the jaw under it is hinged at the back.
  add(G.sphere, skin, 0, 1.12, 0.12, [0.54, 0.24, 0.5]);
  for (const sx of [-1, 1]) {
    add(G.sphere, skin, sx * 0.27, 1.36, 0.12, [0.16, 0.16, 0.16]);
    add(G.sphere, M(0xfff3b0), sx * 0.28, 1.39, 0.23, [0.09, 0.09, 0.06]);
    add(G.sphere, M(0x16181f), sx * 0.28, 1.39, 0.28, [0.04, 0.065, 0.03]);
    add(G.sphere, dark, sx * 0.3, 0.86, -0.38, [0.12, 0.1, 0.12]);
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, 1.02, -0.24);
  body.add(jaw);
  add(G.sphere, belly, 0, -0.07, 0.38, [0.52, 0.15, 0.48], jaw);
  add(G.sphere, pink, 0, 0, 0.4, [0.42, 0.05, 0.38], jaw);
  const cheeks = [-1, 1].map((sx) => add(G.sphere, belly, sx * 0.48, 0.98, 0.22, [CHEEK_SIZE, CHEEK_SIZE, CHEEK_SIZE]));
  // What swings on a spit: the throat sac under the jaw.
  const arm = new THREE.Group();
  arm.position.set(0, 0.86, 0.3);
  body.add(arm);
  add(G.sphere, belly, 0, 0, 0.12, [0.26, 0.16, 0.2], arm);
  return { arm, legs, jaw, cheeks, focus: new THREE.Vector3(0, 0.2, 0.42), swingAxis: "x" };
}

function buildWick(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // Neither of her two concepts is picked yet (art-source/characters/wick/): the placeholder is what they share. A
  // body of cream wax in a wine-red robe, a wide wine hat with wax run down its brim and a candle burning on its
  // crown, a pewter snuffer in her hand. From above the hat and its flame are the silhouette.
  const wax = M(0xf3e3b3);
  const wine = M(0x7a1f33);
  const dusk = M(0x561424);
  const pewter = M(0x7d7f86);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // The robe to the floor, a belt, the bodice, shoulders and a head of wax.
  add(new THREE.CylinderGeometry(0.2, 0.46, 1.05, 14), wine, 0, 0.55, 0);
  add(new THREE.TorusGeometry(0.24, 0.04, 6, 16), pewter, 0, 1.04, 0).rotation.x = Math.PI / 2;
  add(G.sphere, wine, 0, 1.26, 0, [0.27, 0.3, 0.21]);
  add(G.sphere, wax, 0, 1.5, 0, [0.35, 0.1, 0.2]);
  add(G.sphere, wax, 0, 1.72, 0.03, [0.2, 0.22, 0.2]);
  // The hat: a wide brim, a slumped crown, wax hanging from the brim's edge.
  add(new THREE.CylinderGeometry(0.62, 0.66, 0.05, 20), wine, 0, 1.9, 0);
  add(new THREE.CylinderGeometry(0.12, 0.28, 0.46, 12), dusk, 0, 2.14, -0.03).rotation.x = -0.14;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.2;
    add(G.sphere, wax, Math.sin(a) * 0.62, 1.85 - (i % 3) * 0.025, Math.cos(a) * 0.62, [0.05, 0.07 + (i % 3) * 0.025, 0.05]);
  }
  // The candle on the crown, and its flame (the gem: it breathes, and sheds motes).
  add(new THREE.CylinderGeometry(0.07, 0.1, 0.18, 8), wax, 0, 2.42, -0.07);
  const gem = new THREE.Mesh(G.sphere, basic(0xffc061));
  gem.scale.setScalar(0.15);
  gem.position.set(0, 2.6, -0.07);
  body.add(gem);
  // Her left hand holds a little wax doll; the right arm swings the snuffer.
  limb(body, wax, V(-0.34, 1.42, 0.04), V(-0.36, 1.12, 0.32), 0.05, 0.04);
  add(G.sphere, wax, -0.36, 1.2, 0.4, [0.06, 0.1, 0.05]);
  add(G.sphere, wax, -0.36, 1.33, 0.4, [0.045, 0.045, 0.045]);
  const arm = new THREE.Group();
  arm.position.set(0.36, 1.4, 0.06);
  body.add(arm);
  limb(arm, wax, V(0, 0, 0), V(0.04, -0.2, 0.34), 0.05, 0.04);
  limb(arm, pewter, V(0.04, -0.3, 0.34), V(0.04, 0.42, 0.42), 0.018, 0.018);
  add(G.cone, pewter, 0.04, 0.5, 0.5, [0.09, 0.16, 0.09], arm);
  return { arm, gem, focus: new THREE.Vector3(0.04, 0.5, 0.5), swingAxis: "x" };
}

function buildLatch(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // A placeholder until he is drawn: a jumping spider seen from above. A round abdomen behind with a pale chevron, a
  // flat head-and-chest in front with the two great front eyes of his kind and two small ones beside them, eight
  // banded legs splayed low and wide, and the fangs under the eyes (the arm that swings when he bites).
  const silk = M(0xc7a36a);
  const bark = M(0x6b4f2a);
  const pale = M(0xf0dcae);
  const soot = M(0x1f1a14);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  add(G.sphere, silk, 0, 0.62, -0.34, [0.4, 0.34, 0.46]);
  add(G.sphere, pale, 0, 0.84, -0.3, [0.16, 0.12, 0.3]);
  add(G.sphere, bark, 0, 0.8, -0.56, [0.22, 0.14, 0.16]);
  add(G.sphere, bark, 0, 0.6, 0.2, [0.34, 0.27, 0.34]);
  add(G.sphere, silk, 0, 0.74, 0.16, [0.26, 0.16, 0.26]);
  for (const sx of [-1, 1]) {
    add(G.sphere, soot, sx * 0.11, 0.7, 0.48, [0.1, 0.1, 0.07]);
    add(G.sphere, basic(0xf0dcae), sx * 0.12, 0.73, 0.54, [0.03, 0.03, 0.02]);
    add(G.sphere, soot, sx * 0.25, 0.72, 0.38, [0.05, 0.05, 0.04]);
  }
  // Eight legs, each a hip group so they can skitter: up to a knee above the body, down to a foot far out.
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    for (const [z, reach, fwd] of [
      [0.36, 0.78, 0.42],
      [0.22, 0.86, 0.14],
      [0.08, 0.86, -0.16],
      [-0.06, 0.8, -0.46],
    ] as const) {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.26, 0.6, z);
      body.add(leg);
      const knee = V(sx * reach * 0.5, 0.32, fwd * 0.5);
      const foot = V(sx * reach, -0.58, fwd);
      limb(leg, bark, V(0, 0, 0), knee, 0.05, 0.04);
      add(G.sphere, pale, knee.x, knee.y, knee.z, [0.05, 0.05, 0.05], leg);
      limb(leg, silk, knee, foot, 0.04, 0.015);
      legs.push(leg);
    }
  }
  // The fangs, under the eyes: they swing when he bites.
  const arm = new THREE.Group();
  arm.position.set(0, 0.56, 0.46);
  body.add(arm);
  for (const sx of [-1, 1]) {
    limb(arm, bark, V(sx * 0.08, 0, 0), V(sx * 0.1, -0.06, 0.16), 0.05, 0.04);
    limb(arm, pale, V(sx * 0.1, -0.06, 0.16), V(sx * 0.04, -0.2, 0.22), 0.03, 0.006);
  }
  const gem = new THREE.Mesh(G.sphere, basic(0xf0dcae));
  gem.scale.setScalar(0.05);
  gem.position.set(0, -0.12, 0.22);
  arm.add(gem);
  return { arm, gem, legs, focus: new THREE.Vector3(0, -0.12, 0.22), swingAxis: "x" };
}

function buildFold(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // A placeholder (a first draft: no concept art yet): a figure folded out of one sheet, all flat faces and sharp
  // edges. A pleated paper skirt, a folded bodice, a pale head under a paper hat, a square sheet held ready to fold.
  const paper = M(0xffb6a3);
  const sheet = M(0xfff4ec);
  const crease = M(0xc9655a);
  const ink = M(0x4a3238);
  add(new THREE.CylinderGeometry(0.18, 0.58, 1.05, 6), paper, 0, 0.55, 0);
  add(new THREE.CylinderGeometry(0.2, 0.6, 0.12, 6), crease, 0, 0.1, 0);
  add(new THREE.CylinderGeometry(0.34, 0.16, 0.5, 4), sheet, 0, 1.3, 0).rotation.y = Math.PI / 4;
  add(G.box, crease, 0, 1.06, 0, [0.4, 0.07, 0.3]);
  add(G.sphere, M(0xf3d9c6), 0, 1.72, 0.03, [0.2, 0.22, 0.2]);
  add(G.sphere, ink, 0, 1.78, -0.06, [0.21, 0.19, 0.2]);
  // The hat: a sheet folded into a low boat, its prow forward.
  const hat = add(G.cone, sheet, 0, 2.0, 0, [0.36, 0.3, 0.2]);
  hat.rotation.y = Math.PI / 4;
  add(G.box, crease, 0, 1.88, 0, [0.5, 0.04, 0.26]);
  // Paper sleeves: two flat folds standing off the shoulders.
  for (const sx of [-1, 1]) add(G.box, paper, sx * 0.4, 1.36, -0.02, [0.3, 0.1, 0.34]).rotation.z = -sx * 0.5;
  const off = new THREE.Group();
  off.position.set(-0.42, 1.18, 0.14);
  body.add(off);
  add(G.box, sheet, 0, -0.12, 0.16, [0.07, 0.3, 0.07], off).rotation.x = -0.6;
  const arm = new THREE.Group();
  arm.position.set(0.42, 1.2, 0.12);
  body.add(arm);
  add(G.box, sheet, 0, -0.08, 0.2, [0.07, 0.07, 0.42], arm);
  // The sheet in her hand: a square of paper on its corner, one fold across it.
  const leaf = add(G.box, sheet, 0, -0.04, 0.5, [0.34, 0.34, 0.02], arm);
  leaf.rotation.z = Math.PI / 4;
  add(G.box, crease, 0, -0.04, 0.515, [0.46, 0.025, 0.012], arm);
  return { arm, focus: new THREE.Vector3(0, -0.04, 0.52), swingAxis: "x" };
}

function buildTrill(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // A placeholder until she is drawn: a cricket upright with a fiddle. From above the silhouette is the two long
  // antennae swept back, the wing cases down her back, the big bent hind legs out to the sides, and the fiddle held
  // under her chin with the bow across it (the bow arm is the one that swings).
  const shell = M(0x4a2f8a);
  const violet = M(0x9b5cff);
  const pale = M(0xd9c4ff);
  const dark = M(0x241640);
  const wood = M(0xb9742f);
  const rosin = M(0xf3e2a8);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Two thin walking legs, each a hip group so they can stride.
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.14, 0.62, 0.02);
    body.add(leg);
    limb(leg, dark, V(0, 0, 0), V(0, -0.58, 0.04), 0.055, 0.04);
    add(G.sphere, dark, 0, -0.6, 0.09, [0.07, 0.04, 0.12], leg);
    legs.push(leg);
    // The jumping legs: a thick thigh up and back to a high knee, a thin shank down to the floor.
    limb(body, shell, V(sx * 0.22, 0.72, -0.08), V(sx * 0.52, 1.18, -0.3), 0.11, 0.06);
    limb(body, dark, V(sx * 0.52, 1.18, -0.3), V(sx * 0.58, 0.06, -0.16), 0.045, 0.03);
  }
  // Abdomen, thorax with a collar, and the wing cases folded down the back.
  add(G.sphere, shell, 0, 0.86, -0.06, [0.3, 0.38, 0.32]);
  add(G.sphere, violet, 0, 1.3, 0, [0.3, 0.24, 0.26]);
  add(new THREE.TorusGeometry(0.2, 0.05, 6, 14), pale, 0, 1.5, 0.01).rotation.x = Math.PI / 2;
  for (const sx of [-1, 1]) {
    const wing = add(G.sphere, pale, sx * 0.13, 1.02, -0.31, [0.17, 0.5, 0.05]);
    wing.rotation.x = 0.22;
    wing.rotation.z = sx * 0.12;
  }
  // A round head, two big eyes, and the antennae sweeping up and back.
  add(G.sphere, shell, 0, 1.7, 0.05, [0.2, 0.19, 0.2]);
  for (const sx of [-1, 1]) {
    add(G.sphere, basic(0xd9c4ff), sx * 0.11, 1.74, 0.17, [0.07, 0.07, 0.05]);
    limb(body, dark, V(sx * 0.07, 1.84, 0.1), V(sx * 0.3, 2.3, -0.1), 0.016, 0.012);
    limb(body, dark, V(sx * 0.3, 2.3, -0.1), V(sx * 0.5, 2.42, -0.62), 0.012, 0.006);
  }
  // The fiddle under her chin, on the left shoulder, its neck out along the left arm.
  const fiddle = new THREE.Group();
  fiddle.position.set(-0.2, 1.46, 0.26);
  fiddle.rotation.set(-0.2, 0.5, 0.25);
  body.add(fiddle);
  add(G.sphere, wood, 0, 0, 0, [0.15, 0.05, 0.22], fiddle);
  add(G.box, dark, 0, 0.02, 0.32, [0.045, 0.035, 0.3], fiddle);
  limb(body, shell, V(-0.3, 1.36, 0.02), V(-0.42, 1.34, 0.5), 0.05, 0.04);
  // The bow arm (the swing arm): the bow lies across the fiddle, a bead of rosin light at its tip.
  const arm = new THREE.Group();
  arm.position.set(0.32, 1.38, 0.04);
  body.add(arm);
  limb(arm, shell, V(0, 0, 0), V(-0.08, 0.04, 0.34), 0.05, 0.04);
  limb(arm, rosin, V(-0.62, 0.16, 0.18), V(0.12, 0.02, 0.44), 0.014, 0.014);
  const gem = new THREE.Mesh(G.sphere, basic(0xf3e2a8));
  gem.scale.setScalar(0.05);
  gem.position.set(-0.62, 0.16, 0.18);
  arm.add(gem);
  return { arm, gem, legs, focus: new THREE.Vector3(-0.62, 0.16, 0.18), swingAxis: "x" };
}

function buildHaul(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // A placeholder, with placeholder colours (nothing of his is approved yet): a walrus upright, a great pear of slate
  // blubber with a pale belly, a small head with a broad whiskered muzzle and two long tusks under a knitted cap, a
  // coil of line over one shoulder, the harpoon slung across his back and the gaff in his right flipper. From above
  // the round body, the tusks and the long pole are the silhouette.
  const hide = M(0x6f8796);
  const belly = M(0xb7c9d4);
  const ivory = M(0xf1ead6);
  const navy = M(0x2d4254);
  const iron = M(0x4d5d6b);
  const rope = M(0xb9a27a);
  const wood = M(0x6b4a2c);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Two short hind flippers he walks on, each a hip group so they can waddle.
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.24, 0.3, 0);
    body.add(leg);
    add(G.sphere, hide, 0, -0.2, 0.1, [0.2, 0.11, 0.32], leg);
    legs.push(leg);
  }
  // The body, the belly in front of it, the shoulders rolling into a thick neck.
  add(G.sphere, hide, 0, 0.86, 0, [0.62, 0.7, 0.58]);
  add(G.sphere, belly, 0, 0.8, 0.14, [0.5, 0.56, 0.48]);
  add(G.sphere, hide, 0, 1.42, 0.02, [0.44, 0.34, 0.42]);
  // The head: a muzzle, two small eyes, the tusks, the cap.
  add(G.sphere, hide, 0, 1.76, 0.08, [0.27, 0.25, 0.27]);
  add(G.sphere, belly, 0, 1.68, 0.27, [0.23, 0.15, 0.14]);
  for (const sx of [-1, 1]) {
    add(G.sphere, navy, sx * 0.11, 1.83, 0.27, [0.035, 0.035, 0.03]);
    limb(body, ivory, V(sx * 0.1, 1.64, 0.33), V(sx * 0.12, 1.24, 0.42), 0.05, 0.015);
  }
  add(G.sphere, navy, 0, 1.93, 0.04, [0.26, 0.14, 0.26]);
  // The coil of line, the harpoon across his back, the left flipper at his side.
  add(new THREE.TorusGeometry(0.34, 0.05, 6, 16), rope, -0.14, 1.3, 0).rotation.set(1.25, 0, 0.5);
  limb(body, wood, V(-0.5, 0.7, -0.46), V(0.4, 2.0, -0.46), 0.035, 0.03);
  limb(body, iron, V(0.4, 2.0, -0.46), V(0.56, 2.24, -0.46), 0.07, 0.005);
  limb(body, hide, V(-0.56, 1.36, 0.05), V(-0.74, 0.86, 0.16), 0.13, 0.08);
  // The right flipper and the gaff in it (the swing arm): a pole with an iron hook at its end.
  const arm = new THREE.Group();
  arm.position.set(0.6, 1.26, 0.08);
  body.add(arm);
  limb(arm, hide, V(0, 0, 0), V(0.06, -0.2, 0.32), 0.13, 0.09);
  limb(arm, wood, V(0.06, -0.2, 0.1), V(0.06, -0.2, 1.6), 0.04, 0.035);
  const hook = add(new THREE.TorusGeometry(0.15, 0.03, 6, 10, Math.PI * 1.25), iron, 0.06, -0.05, 1.6, undefined, arm);
  hook.rotation.y = Math.PI / 2;
  return { arm, legs, focus: new THREE.Vector3(0.06, -0.2, 1.6), swingAxis: "y" };
}

function buildDummy(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  const wood = M(0x7a5232);
  const straw = M(0xd8b56a);
  add(new THREE.CylinderGeometry(0.5, 0.6, 0.16, 14), wood, 0, 0.08, 0);
  add(new THREE.CylinderGeometry(0.09, 0.11, 1.9, 8), wood, 0, 0.95, 0);
  add(new THREE.CylinderGeometry(0.36, 0.3, 0.9, 12), straw, 0, 1.05, 0);
  add(G.sphere, straw, 0, 1.78, 0, [0.26, 0.28, 0.26]);
  add(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 6), wood, 0, 1.38, 0).rotation.z = Math.PI / 2;
  const target = new THREE.Group();
  target.position.set(0, 1.08, 0.36);
  body.add(target);
  [
    [0.28, 0xf2ead8],
    [0.19, 0xc0392b],
    [0.09, 0xf2ead8],
  ].forEach(([r, col], i) => {
    const ring = new THREE.Mesh(new THREE.CircleGeometry(r, 24), M(col as number));
    ring.position.z = i * 0.004;
    target.add(ring);
  });
  const arm = new THREE.Group();
  body.add(arm);
  return { arm, focus: new THREE.Vector3(0, 1.2, 0.4), swingAxis: "x" };
}

/**
 * A champion drawn from its glTF model (characters.ts has the contract), or null to use the placeholder. A rigid
 * model's top-level parts become the body's children, so the ragdoll can take them apart like a placeholder's; an
 * animated one goes limp on its own skeleton (BoneRagdoll.ts).
 */
function buildFromModel(id: string, body: THREE.Object3D, mats: Mats): Rig | null {
  const got = characterModel(id);
  if (!got) return null;
  const { model, clips } = got;
  const setup = modelAnim(id);
  if (setup && clips.length) {
    body.add(model);
    collectToon(body, mats);
    // The wind-up glow rides the weapon hand.
    const arm = new THREE.Group();
    (model.getObjectByName(setup.weapon) ?? model).add(arm);
    return { arm, focus: new THREE.Vector3(0, 0.12, 0), swingAxis: modelSwingAxis(id), anim: { root: model, clips, setup } };
  }
  const arm = model.getObjectByName("arm");
  if (!arm) return null;
  // A skinned model stays in one piece: the ragdoll would otherwise tear the mesh from its bones.
  let skinned = false;
  model.traverse((o) => (skinned ||= (o as THREE.SkinnedMesh).isSkinnedMesh === true));
  if (skinned) body.add(model);
  else for (const part of [...model.children]) body.add(part);
  collectToon(body, mats);
  // The wind-up glow sits at `focus`; a real model has no idle gem, the claw itself is the object.
  const focus = arm.getObjectByName("focus")?.position.clone() ?? new THREE.Vector3(0, 0, 0.5);
  // Code animation sets pivot rotations outright: start them from the model's rest pose.
  const legs = ["leg_L", "leg_R"].map((n) => body.getObjectByName(n)).filter((l): l is THREE.Object3D => !!l);
  return { arm, shield: body.getObjectByName("shield"), legs: legs.length ? legs : undefined, focus, swingAxis: modelSwingAxis(id) };
}

/** Every toon material under `root`, for hit flashes. */
function collectToon(root: THREE.Object3D, mats: Mats): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (m instanceof THREE.MeshToonMaterial && !mats.includes(m)) mats.push(m);
    }
  });
}

/** A ring of quills thrown off the body: Quillburst. Its wind-up curls the porcupine up, and it leaves him bald a while. */
function shedsQuills(a: Ability | undefined): boolean {
  return a?.kind === "projectile" && !!a.fan && a.fan.count * a.fan.spreadDeg >= 360 && a.visual.shape === "quill";
}

/**
 * The quills that stand out of the curled ball before they fly: spread evenly over the ball (a Fibonacci sphere), all
 * but straight down into the floor. Hidden until a wind-up raises them.
 */
function buildCrown(body: THREE.Object3D, mats: Mats, core: string, tip: string): THREE.Group {
  const { M } = builder(body, mats);
  const bone = M(rgbHex(core));
  const venom = M(rgbHex(tip));
  const crown = new THREE.Group();
  crown.position.set(0, TUMBLE_HEIGHT, 0);
  crown.visible = false;
  body.add(crown);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < CROWN_COUNT; i++) {
    const y = 1 - (i / (CROWN_COUNT - 1)) * 1.6;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const dir = new THREE.Vector3(Math.cos(i * golden) * r, y, Math.sin(i * golden) * r).normalize();
    const base = dir.clone().multiplyScalar(CROWN_CORE);
    const len = CROWN_LENGTH * (0.8 + 0.4 * ((i * 7) % 5) / 4);
    const mid = base.clone().addScaledVector(dir, len * 0.72);
    const end = base.clone().addScaledVector(dir, len);
    limb(crown, bone, base, mid, 0.04, 0.026).userData.noInk = true;
    limb(crown, venom, mid, end, 0.026, 0.004).userData.noInk = true;
  }
  return crown;
}

const rgbHex = (c: string): number => parseInt(c.slice(1), 16);

/**
 * Quills stuck in a champion (status `quills`): one shows per stack, up in the chest and back at odd angles, bone with
 * the thrower's venom tip, sunk a third of the way in. The thrower's colours come from the status's source.
 */
const STUCK_SPOTS: readonly [number, number, number][] = [
  // [angle round the body from the front, height, how far it points up]
  [0.5, 1.25, 0.35],
  [-2.4, 1.45, 0.15],
  [2.1, 1.05, 0.5],
  [-0.9, 1.0, 0.4],
  [3.0, 1.3, 0.25],
];
const STUCK_LENGTH = 0.55;

function buildStuck(body: THREE.Object3D): THREE.Mesh[] {
  const bone = toon(0xf4f0dc);
  const quills: THREE.Mesh[] = [];
  for (const [a, y, tilt] of STUCK_SPOTS) {
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(tilt), Math.sin(tilt), Math.cos(a) * Math.cos(tilt));
    const inside = new THREE.Vector3(Math.sin(a) * 0.18, y, Math.cos(a) * 0.18);
    const q = limb(body, bone, inside, inside.clone().addScaledVector(dir, STUCK_LENGTH), 0.03, 0.006);
    q.userData.noInk = true;
    q.visible = false;
    quills.push(q);
  }
  return quills;
}

const RIGS: Record<string, (body: THREE.Object3D, mats: Mats) => Rig> = { pyra: buildPyra, grakk: buildGrakk, cairn: buildCairn, lune: buildLune, gochu: buildGochu, quill: buildQuill, tally: buildTally, hush: buildHush, feint: buildFeint, trill: buildTrill, dummy: buildDummy, gulp: buildGulp, wick: buildWick, latch: buildLatch, fold: buildFold, haul: buildHaul };

/**
 * How a veiled champion is drawn for this viewer: `ghost` for its own side (see-through), `shimmer` for an enemy
 * close enough to make it out. When nobody on the viewer's side is that close, the fog hides it (sim `visibleTo`).
 * `none` when it is not veiled.
 */
export type VeilLook = "none" | "ghost" | "shimmer";
const VEIL_OPACITY: Record<VeilLook, number> = { none: 1, ghost: 0.35, shimmer: 0.12 };

export class ChampionView {
  readonly root = new THREE.Group();
  private veilLook: VeilLook = "none";
  /** Where the off-hand prop rests; it pushes forward from there on a bash or a counter. */
  private readonly shieldZ: number;
  private readonly veilMats: { mat: THREE.Material; opacity: number; transparent: boolean; depthWrite: boolean }[] = [];
  readonly champion: Champion;
  private readonly body = new THREE.Group();
  private readonly mats: Mats = [];
  private readonly rig: Rig;
  /** Clip playback for an animated model, or null for pivots driven in code. */
  private readonly animator: Animator | null;
  /** The ability whose clip already started with its wind-up (cast, leap, channel): its release does not restart it. */
  private clipFor: string | null = null;
  /** The channel, dash or brace seen last frame, to let its held pose go when it ends. */
  private lastHeld: object | null = null;
  /** The cast seen last frame: a charged shot's held wind-up goes when its charge ends. */
  private lastCast: ChampionUnit["cast"] = null;
  /** The cast, leap, channel, dash, brace or jumping scurry seen last frame, to notice when a new one starts. */
  private lastAction: object | null = null;
  /** The ability whose held pose went up with its wind-up (a bristle stance) and is still held. */
  private stanceClip: string | null = null;
  private moving = false;
  private readonly bubble: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly stars = new THREE.Group();
  private readonly charge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly empower: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** What a mouth holds, shown over the head (Champion.mouth); null for a champion without one. */
  private readonly held: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly pcol: readonly [RGB, RGB];
  private flashT = 0;
  private flashOn = false;
  private swing = 0;
  private bash = 0;
  private spin = 0;
  /** How far the body is turned away from its facing (a bristle stance shows its back): 0..PI, smoothed. */
  private about = 0;
  /** How far a rolling body has tumbled over. */
  private tumble = 0;
  /** How curled up the body is for a ring of quills (0..1, smoothed), how far it has spun, and its quills. */
  private curl = 0;
  private curlSpin = 0;
  private readonly crown: THREE.Group | null = null;
  private readonly shedMask: ShedMask = { value: 0 };
  /** Seconds since the quills flew, while they grow back. */
  private shedT = SHED_REGROW;
  /** Quills stuck in this champion, one per stack. */
  private readonly stuck: THREE.Mesh[];
  private readonly tmp = new THREE.Vector3();
  /** Smoothed height of a floating champion. */
  private lift = 0;
  /** How far the body has sunk into a puddle (MeltAbility): 0 standing, 1 flat on the floor; smoothed. */
  private sunk = 0;
  /** How much a full mouth has swollen the body (a Big Gulp), eased: 1 when it is not. */
  private swollen = 1;
  /** A doom burning down over the head: a candle that shortens as the time runs out, its flame bigger for every feed. */
  private readonly candle = new THREE.Group();
  private readonly candleWax = new THREE.Mesh(CANDLE_GEO, basic(0xf3e3b3));
  private readonly candleFlame = new THREE.Mesh(G.sphere, basic(0xffb347));
  /** How far it is lifted overhead by a champion who grabbed it (0..1, smoothed). */
  private carry = 0;
  /** It held a catch overhead last frame (its weapon arm is up). */
  private holding = false;
  private ragdoll: DeadBody | null = null;
  /** The ragdoll was started without the death's own blow (it came late): the blow may still take it over. */
  private provisional = false;
  private readonly ring: THREE.Object3D;
  private readonly arrow: THREE.Object3D;
  /** Height of the body above the ground this frame (leaps); the overlay uses it for the health bar. */
  height = 0;

  /** Its kit draws its own shield in code (vfx/FlameShield.ts). */
  private readonly shieldDrawn: boolean;

  constructor(u: ChampionUnit, ally: boolean, private readonly particles: Particles) {
    this.shieldDrawn = Object.values(getChampion(u.champion).abilities).some((a) => codeOn(a.vfx?.code, "shield"));
    this.champion = getChampion(u.champion);
    this.pcol = [rgb(this.champion.particles[0]), rgb(this.champion.particles[1])];
    const team = ally ? ALLY : FOE;
    this.body.rotation.order = "YXZ";
    this.body.scale.setScalar(BODY_SCALE);
    this.root.add(this.body);
    this.candle.add(this.candleWax, this.candleFlame);
    this.candle.position.y = CANDLE.y;
    this.candle.visible = false;
    this.root.add(this.candle);
    this.rig = buildFromModel(u.champion, this.body, this.mats) ?? (RIGS[u.champion] ?? buildDummy)(this.body, this.mats);
    this.shieldZ = this.rig.shield?.position.z ?? 0;
    this.animator = this.rig.anim ? new Animator(this.rig.anim.root, this.rig.anim.clips, this.rig.anim.setup.gait) : null;

    const ring = new THREE.Mesh(G.ring, basic(team, 0.95));
    ring.position.y = 0.03;
    ring.scale.setScalar(RING_SCALE);
    ring.name = "ground-ring";
    this.root.add(ring);
    this.ring = ring;
    const arrow = new THREE.Mesh(G.arrow, basic(team, 0.95));
    arrow.position.y = 0.03;
    arrow.scale.setScalar(0.9);
    this.body.add(arrow);
    this.arrow = arrow;

    this.bubble = new THREE.Mesh(G.sphere, basic(this.champion.color, 0.2, true));
    this.bubble.position.y = 1.2;
    this.bubble.visible = false;
    this.root.add(this.bubble);

    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(G.oct, basic(0xffe066));
      s.position.set(Math.cos((i / 3) * TAU) * 0.45, 0, Math.sin((i / 3) * TAU) * 0.45);
      s.scale.setScalar(0.12);
      this.stars.add(s);
    }
    this.stars.position.y = 2.9;
    this.stars.visible = false;
    this.root.add(this.stars);

    this.charge = new THREE.Mesh(G.sphere, basic(this.champion.color, 0.7, true));
    this.charge.position.copy(this.rig.focus);
    this.charge.visible = false;
    this.rig.arm.add(this.charge);
    this.empower = new THREE.Mesh(G.sphere, basic(0xfff0a0, 0.45, true));
    this.empower.position.copy(this.rig.focus);
    this.empower.scale.setScalar(0.5);
    this.empower.visible = false;
    this.rig.arm.add(this.empower);
    if (this.champion.mouth) {
      this.held = new THREE.Mesh(G.sphere, basic(0xffffff, 0.95));
      this.held.scale.setScalar(HELD_SIZE);
      this.held.position.y = HELD_HEIGHT;
      this.held.visible = false;
      this.root.add(this.held);
    }
    addInk(this.body, inkMaterial());
    // After the outline: a quill this thin is not lined.
    this.stuck = buildStuck(this.body);
    const ult = this.champion.abilities.ultimate;
    if (ult?.kind === "projectile" && shedsQuills(ult)) {
      this.crown = buildCrown(this.body, this.mats, ult.visual.core, ult.visual.glow);
      if (this.rig.anim) installShedMask(this.rig.anim.root, this.shedMask);
    }
    // Every material of the model, kept here: a ragdoll moves the meshes out of `root`, and the veil look must still
    // reach them (and be undone) while they are elsewhere.
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (!this.veilMats.some((v) => v.mat === m)) this.veilMats.push({ mat: m, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite });
      }
    });
  }

  flash(): void {
    this.flashT = FLASH_TIME;
    // A flinch, unless an attack is playing: the blow being dealt matters more than the one taken.
    if (this.animator && !this.animator.busy) this.animator.play("hit", true);
  }

  /** Applies the veil look to every material of the model (kept as it was when it is `none`). */
  setVeil(look: VeilLook): void {
    if (look === this.veilLook) return;
    this.veilLook = look;
    const k = VEIL_OPACITY[look];
    for (const v of this.veilMats) {
      v.mat.opacity = v.opacity * k;
      v.mat.transparent = look === "none" ? v.transparent : true;
      // See-through parts must not hide each other by depth: they would cut holes in the model in draw order.
      v.mat.depthWrite = look === "none" ? v.depthWrite : false;
      v.mat.needsUpdate = true;
    }
  }

  /** An ability fired: play the attack motion. */
  attack(a: Ability): void {
    this.swing = SWING_TIME;
    if (this.crown && shedsQuills(a)) this.shedT = 0;
    if (a.kind === "cone" && a.onHit.knockback) this.bash = 0.2;
    if (this.clipFor === a.id) {
      this.clipFor = null;
      return;
    }
    // A held clip belongs to the channel, dash or brace the ability starts: animate() plays it for as long as that lasts.
    if (abilityClip(this.rig.anim?.setup, a.id)?.hold) return;
    this.playClip(a);
  }

  /**
   * Plays an ability's clip (animated models), fitted to last `duration`; `hold` keeps its last pose until released.
   * `clip` names another of its clips to play (a charged shot's wind-up).
   */
  private playClip(a: Ability, duration = CLIP_INSTANT, hold = false, clip?: string): void {
    const entry = abilityClip(this.rig.anim?.setup, a.id);
    if (!this.animator || !entry) return;
    this.animator.play(clip ?? entry.clip, this.moving, { duration: Math.min(CLIP_MAX, Math.max(CLIP_MIN, duration)), hold });
  }

  /** A scurry the model draws as a clip of its own (Quill's Recoil, a jump back) rather than run on the legs. */
  private jumpingScurry(u: ChampionUnit): boolean {
    const a = u.scurry && this.animator && abilityOf(u, u.scurry.slot);
    return !!a && !!abilityClip(this.rig.anim?.setup, a.id);
  }

  /**
   * The champion died: hand the model over to the ragdoll, launched by the killing blow.
   * `at` is where it died. The model is moved there first: it may not have been drawn for a while
   * (several ticks in one frame, or a skipped kill cam replay), and the body must fall where the death happened.
   * A `provisional` ragdoll is one started for a champion found dead without its death having been handled (an online
   * guest whose own sim saw the death first, or one holding the deciding tick for the kill cam): the death's own blow,
   * when it comes, lands on the body where it is now, which goes on falling rather than standing up to fall again.
   */
  startRagdoll(scene: THREE.Object3D, impulse: Impulse, world: RagdollWorld, at: Pose, provisional = false): void {
    if (this.ragdoll) {
      if (this.provisional && !provisional) {
        this.ragdoll.kick(impulse);
        this.provisional = false;
      }
      return;
    }
    this.provisional = provisional;
    this.setVeil("none");
    this.root.position.set(at.x, Math.max(0, this.root.position.y), at.z);
    this.body.rotation.set(0, at.face, 0);
    this.body.position.set(0, 0, 0);
    this.ring.visible = false;
    const anim = this.rig.anim;
    const bones = anim && humanoidBones(anim.root);
    if (anim && bones) {
      // An animated model goes limp on its own skeleton, from the pose it was in (applied now, in case the model was
      // not drawn since it came in). Quills stuck in it go with the chest; the facing arrow and the quill crown go.
      this.animator?.update(0);
      this.ragdoll = new BoneRagdoll(anim.root, bones, impulse, world, this.stuck, [this.arrow, ...(this.crown ? [this.crown] : [])]);
      return;
    }
    // A placeholder (or a model without a humanoid skeleton) is taken apart over a chain. An animated model's glow
    // anchor is not a part to throw.
    const props = this.animator ? [] : [this.rig.arm, ...(this.rig.shield ? [this.rig.shield] : [])];
    this.ragdoll = new Ragdoll(scene, this.body, props, [this.arrow], impulse, world);
  }

  /**
   * Called every frame before `update`: a dead champion whose body is not a ragdoll yet gets one. `death` is its death
   * as it was handled (the blow and the spot), kept for a view rebuilt while the body flew; without it, the champion
   * was found dead before its death was handled and crumples where it is, provisionally.
   */
  ensureRagdoll(u: ChampionUnit, scene: THREE.Object3D, world: RagdollWorld, pose: Pose, death?: { impulse: Impulse; at: Pose }): void {
    if (!u.dead || this.ragdoll) return;
    this.startRagdoll(scene, death?.impulse ?? collapse(), world, death?.at ?? pose, !death);
  }

  /** The champion's body is a ragdoll (it is dead). */
  get ragdolling(): boolean {
    return this.ragdoll !== null;
  }

  /** Where the ragdoll's body is, or null while the champion is on its feet. */
  get ragdollCenter(): { x: number; z: number } | null {
    return this.ragdoll?.center ?? null;
  }

  /** The view is going away: give back what the ragdoll took out of it (a placeholder's parts sit in the scene). */
  dispose(): void {
    this.endRagdoll();
  }

  private endRagdoll(): void {
    this.ragdoll?.restore();
    this.ragdoll = null;
    this.provisional = false;
    this.ring.visible = true;
  }

  /**
   * Animated models: locomotion from the ground speed, and an ability's clip from the start of its wind-up (a cast),
   * its jump, its channel, dash or brace, timed so the blow lands as the ability goes off.
   */
  private animate(u: ChampionUnit, speed: number, dt: number): void {
    const animator = this.animator!;
    // States with an end the clip waits for: a channel, a dash (the Ram), a brace (Stoneskin), a roll (the Tumble: its
    // spin is the time the pose is reached in) or a bristle stance.
    const timed = u.dash ?? u.brace ?? u.roll;
    const held = u.channel ?? timed ?? statusOf(u, "bristle") ?? null;
    const action = u.cast ?? u.leap ?? held ?? (this.jumpingScurry(u) ? u.scurry : null);
    // A slide that its own wind-up led into (Tally's Kickback: the blast, then thrown back) goes on with the clip the
    // wind-up started, fitted so the blast fell as it went off; it is not started again. Only while that clip still
    // drives the whole body: one started on the move (upper half only), or whose legs went back to the walk when she
    // moved in the wind-up, would leave the legs standing in the idle while she is carried back, so the slide starts
    // it afresh, full body.
    const scurryAbility = action && action === u.scurry ? abilityOf(u, u.scurry.slot) : undefined;
    const scurryClip = scurryAbility && abilityClip(this.rig.anim?.setup, scurryAbility.id)?.clip;
    const carriesOn = slideCarriesOn(scurryClip, this.lastAction === this.lastCast && this.lastCast?.slot === u.scurry?.slot, animator);
    if (action && action !== this.lastAction && !carriesOn) {
      const a = action.slot ? abilityOf(u, action.slot) : undefined;
      const entry = a && abilityClip(this.rig.anim?.setup, a.id);
      if (a && entry) {
        // A cast's blow lands as the wind-up ends: the clip is stretched so its strike point falls there.
        // A held clip is kept on its last pose until the state ends: a channel's is reached quickly, a dash's or a
        // brace's is fitted to the state's length. It plays with its state only, not in the wind-up before it.
        // An ability with a `charge` clip reaches it over its whole wind-up and holds it; its own clip plays when it
        // goes (attack), so it is not marked as played here.
        if (u.cast && entry.charge) this.playClip(a, u.cast.total, true, entry.charge);
        else if (entry.hold) {
          // A bristle stance's pose goes up with its wind-up and stays for the stance: the stance does not restart it.
          if (u.cast && a.kind === "bristle") {
            this.playClip(a, u.cast.total, true);
            this.stanceClip = a.id;
          } else if (action === held && this.stanceClip !== a.id) this.playClip(a, timed && action === timed ? timed.time : CLIP_MIN, true);
        } else {
          // A charge held to go further can wind up for as long as its full charge: the clip is fitted to the longer.
          const windUp = u.cast ? Math.max(u.cast.total, a.kind === "dash" && a.charge ? a.charge.time : 0) : 0;
          const duration = u.cast ? windUp / (entry.strike ?? CLIP_STRIKE) : u.leap ? u.leap.duration : "duration" in a ? a.duration : CLIP_INSTANT;
          this.playClip(a, duration);
          this.clipFor = a.id;
        }
      }
    }
    // A held pose ends with its state, or with its charge let go of or cancelled (a shot plays its own clip).
    // A wind-up that goes straight into the state it was holding its pose for (a bristle stance) is not let go of.
    if ((!held && this.lastHeld) || (!u.cast && this.lastCast && !held)) animator.release();
    if (!held && !u.cast) this.stanceClip = null;
    this.lastHeld = held;
    this.lastCast = u.cast;
    this.lastAction = action;
    animator.locomote(speed);
    animator.update(dt);
  }

  update(u: ChampionUnit, pose: Pose, time: number, dt: number): void {
    const { root, body, rig, particles } = this;
    // Alive again (next round, training respawn, kill cam rewind): put the model back together.
    if (this.ragdoll && !u.dead) this.endRagdoll();
    if (this.ragdoll) {
      this.ragdoll.update(dt);
      this.bubble.visible = this.stars.visible = this.charge.visible = this.empower.visible = false;
      if (this.held) this.held.visible = false;
      if (this.flashT > 0 || this.flashOn) {
        this.flashT = Math.max(0, this.flashT - dt);
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    this.flashT = Math.max(0, this.flashT - dt);
    this.swing = Math.max(0, this.swing - dt);
    this.bash = Math.max(0, this.bash - dt);

    // Off the ground: the arc of a leap, or floating.
    const hoverLeft = statusTime(u, "hover");
    // (Up on a perch, status `perch`: lifted to the top of what the line stuck to, and still.)
    const floating = hoverLeft > 0 ? HOVER_HEIGHT * Math.min(1, hoverLeft / 0.2) + Math.sin(time * 5) * 0.08 : hasStatus(u, "perch") ? PERCH_HEIGHT : 0;
    this.lift += (floating - this.lift) * Math.min(1, dt * 14);
    // Held overhead by a champion who grabbed it: up over its carrier's head (its own state says so: `forced`).
    const carried = !u.dead && u.forced?.kind === "carry";
    this.carry += ((carried ? 1 : 0) - this.carry) * Math.min(1, dt * CARRY_RATE);
    if (!carried && this.carry < 0.01) this.carry = 0;
    this.height = u.leap ? Math.sin(Math.min(1, u.leap.t / u.leap.duration) * Math.PI) * 2 : this.lift + CARRY_HEIGHT * this.carry;
    root.position.set(pose.x, this.height, pose.z);
    // The ring stays on the ground under a floating champion: it marks where she really is.
    this.ring.position.y = 0.03 - (u.leap ? 0 : this.height);
    // ...and it closes in as the float runs out: when it is gone, she comes down.
    const hover = stanceAbility(u, "hover");
    const left = hover ? Math.min(1, hoverLeft / hover.duration) : 1;
    this.ring.scale.setScalar(RING_SCALE * (0.45 + 0.55 * left));

    // A dead champion is drawn by its ragdoll (GameView starts one for every death); this is only the frame before.
    if (!u.dead) {
      // Leaning into a charge or banking sideways into a scurry. A charge with a clip of its own (the Ram) leans in
      // the clip and drives the legs too: the champion is not running then, it is carried by the dash. A scurry with
      // a clip of its own (Quill's Recoil, a jump back) is drawn by it, neither banked nor run on the legs.
      const charge = !!u.dash && !!this.animator && !!abilityClip(this.rig.anim?.setup, abilityOf(u, u.dash.slot)?.id ?? "");
      const jumping = this.jumpingScurry(u);
      body.rotation.x = u.dash && !charge ? 0.45 : 0;
      body.rotation.z = u.scurry && !jumping ? 0.32 : 0;
      // (A ricochet spins as it flies.)
      const spinning = !!u.channel || !!u.ricochet;
      this.spin = spinning ? this.spin + dt * 16 : 0;
      // A bristle stance turns the back to the aim: half way round during its wind-up, all the way while it lasts.
      const casting = u.cast ? abilityOf(u, u.cast.slot) : undefined;
      const turning = casting?.kind === "bristle" && u.cast ? 1 - u.cast.time / u.cast.total : 0;
      const about = hasStatus(u, "bristle") ? Math.PI : turning * Math.PI;
      this.about += (about - this.about) * Math.min(1, dt * ABOUT_TURN_RATE);
      // A ring of quills winding up: curled into a ball, spinning faster as it runs out. After it, the spin comes to
      // rest on the facing the long way round, not with a snap.
      const curling = this.crown && u.cast && shedsQuills(casting) ? 1 - u.cast.time / u.cast.total : 0;
      this.curl += ((curling > 0 ? Math.min(1, curling * 3) : 0) - this.curl) * Math.min(1, dt * CURL_RATE);
      if (curling > 0) this.curlSpin += dt * CURL_SPIN * curling * curling;
      else {
        const rest = Math.round(this.curlSpin / TAU) * TAU;
        this.curlSpin += (rest - this.curlSpin) * Math.min(1, dt * CURL_RATE * 0.6);
      }
      body.rotation.y = pose.face + this.spin + this.about + this.curlSpin;
      const speed = Math.hypot(u.vx, u.vz);
      const moving = speed > 0.6 && !u.leap && !charge && !jumping && !u.roll;
      this.moving = moving;
      if (this.animator) this.animate(u, moving ? speed : 0, dt);
      else body.position.y = moving ? Math.abs(Math.sin(time * 10)) * 0.06 : 0;
      // A roll: curled up, turning over about its middle. On the spot first, then with the ground it covers.
      this.tumble = u.roll ? this.tumble + dt * (u.roll.phase === "spin" ? TUMBLE_SPIN * (1.4 - u.roll.time) : TUMBLE_ROLL) : 0;
      if (u.roll) {
        body.rotation.x = this.tumble;
        const h = TUMBLE_HEIGHT * body.scale.y;
        const back = -Math.sin(this.tumble) * h;
        body.position.set(Math.sin(body.rotation.y) * back, h * (1 - Math.cos(this.tumble)) * 0.62, Math.cos(body.rotation.y) * back);
      } else {
        // A ring of quills about to fly: the body shakes harder as the wind-up runs out.
        const shake = casting?.kind === "projectile" && casting.fan && casting.fan.count * casting.fan.spreadDeg >= 360 && u.cast ? 1 - u.cast.time / u.cast.total : 0;
        body.position.x = shake ? Math.sin(time * 95) * 0.05 * shake : 0;
        body.position.z = shake ? Math.cos(time * 83) * 0.05 * shake : 0;
        if (this.crown) {
          // Curled forward about the middle of the body, as a roll does, and sunk toward the floor.
          const tilt = CURL_TILT * this.curl;
          const h = TUMBLE_HEIGHT * body.scale.y;
          body.rotation.x = tilt;
          body.position.x += Math.sin(body.rotation.y) * -Math.sin(tilt) * h;
          body.position.z += Math.cos(body.rotation.y) * -Math.sin(tilt) * h;
          body.position.y = (this.animator ? 0 : body.position.y) + h * (1 - Math.cos(tilt)) * 0.62 - CURL_DROP * this.curl;
        }
      }
      if (this.crown) {
        // The crown stands further out of the ball as the wind-up runs out, quivering; it goes with the quills.
        const curling = u.cast && shedsQuills(casting) ? 1 - u.cast.time / u.cast.total : 0;
        this.crown.visible = curling > 0 && !u.roll;
        if (this.crown.visible) this.crown.scale.setScalar(0.35 + 0.95 * curling + Math.sin(time * 60) * 0.03 * curling);
        // Thrown off: bald, then the coat grows back in patches. Never while they are standing out of the ball.
        this.shedT = Math.min(SHED_REGROW, this.shedT + dt);
        const k = this.shedT / SHED_REGROW;
        this.shedMask.value = curling > 0 ? 0 : 1 - k * k;
        if (rig.quills && !rig.anim) rig.quills.visible = this.shedMask.value < 0.5;
      }
      if (rig.quills) {
        // Quills out: standing on end in a stance, flat against the ball in a roll.
        const out = hasStatus(u, "bristle") ? 1.3 + Math.sin(time * 40) * 0.03 : u.roll ? 0.8 : 1;
        rig.quills.scale.setScalar(rig.quills.scale.x + (out - rig.quills.scale.x) * Math.min(1, dt * 18));
      }
      if (this.carry > 0 && !u.roll) {
        // Held overhead: laid on its back across its carrier's hands (about its own middle) and turned round and round.
        const tilt = (-Math.PI / 2) * this.carry;
        const h = TUMBLE_HEIGHT * body.scale.y;
        body.rotation.x = tilt;
        body.rotation.y = pose.face + time * CARRY_SPIN * this.carry;
        body.position.x = Math.sin(body.rotation.y) * -Math.sin(tilt) * h;
        body.position.z = Math.cos(body.rotation.y) * -Math.sin(tilt) * h;
      }
      if (rig.rounds) {
        // The drum on the body: a chamber is lit while it holds a round, dark when it has been fired.
        rig.rounds.forEach((round, i) => (round.visible = i < u.ammo));
      }
      // Wound up and running: the key turns, faster while the drum is being filled, and fastest while she is overwound.
      if (rig.key) rig.key.rotation.z = time * (hasStatus(u, "haste") ? 26 : hasStatus(u, "reload") ? 14 : 2.5);
      if (rig.jaw || rig.cheeks) {
        // A mouth: open while its stance lasts or something is on its way in or out, cheeks puffed while it is full,
        // the whole body swollen while it is full of champions (a Big Gulp: the sim's own radius says by how much).
        const full = u.mouth?.content.kind;
        const open = !!u.maw || casting?.kind === "gulp" || casting?.kind === "spit" || (casting?.kind === "projectile" && !!casting.tongue);
        if (rig.jaw) rig.jaw.rotation.x += ((open ? JAW_OPEN : 0) - rig.jaw.rotation.x) * Math.min(1, dt * 20);
        const puffed = CHEEK_SIZE * (full && full !== "gulp" ? CHEEK_PUFF : 1);
        for (const cheek of rig.cheeks ?? []) cheek.scale.setScalar(cheek.scale.x + (puffed - cheek.scale.x) * Math.min(1, dt * 14));
        const swell = full === "gulp" ? u.radius / this.champion.stats.radius : 1;
        this.swollen += (swell - this.swollen) * Math.min(1, dt * 12);
      }
      if (rig.legs) {
        // Legs stride in turn (alternate phases); a scurry is a fast sideways patter.
        const pace = u.scurry ? 34 : 14;
        rig.legs.forEach((leg, i) => {
          leg.rotation.x = moving || u.scurry ? Math.sin(time * pace + i * Math.PI) * 0.5 : 0;
        });
      }
    }

    // (A fake-out is a stance only its own side is shown: the view of an enemy is given a unit without it, GameView.)
    // Melted into a puddle: the body sinks flat and spreads on the floor, and stands up again when it rises.
    this.sunk += ((u.melt && !u.dead ? 1 : 0) - this.sunk) * Math.min(1, dt * MELT_RATE);
    // One place sets the body's scale: swollen by a full mouth (above), flattened by the melt.
    const size = BODY_SCALE * this.swollen;
    const wide = size * (1 + MELT_SPREAD * this.sunk);
    body.scale.set(wide, size * (1 - MELT_FLAT * this.sunk), wide);
    // A doom is a candle over the head for all to see: it burns down with the doom's time, and what it was fed shows in its flame.
    const doom = u.dead ? undefined : statusOf(u, "doom");
    this.candle.visible = !!doom;
    if (doom) {
      const left = doom.total > 0 ? Math.max(0, Math.min(1, doom.time / doom.total)) : 0;
      const tall = CANDLE.stub + (CANDLE.tall - CANDLE.stub) * left;
      const flame = CANDLE.flame + CANDLE.fed * (doom.fed ?? 0);
      this.candleWax.scale.y = tall;
      this.candleFlame.scale.set(flame, flame * 1.5, flame);
      this.candleFlame.position.y = tall + flame * 1.2;
    }

    const countering = hasStatus(u, "counter") || !!u.fakeOut;
    // (A puddle has no bubble round it: its tag says IMMUNE, and there is nothing standing to guard.)
    const invulnerable = (!!u.brace || hasStatus(u, "invulnerable")) && !u.melt;
    // A shield its own code effect draws (Flame Shield's shell of heat) gets no bubble on top.
    const shielded = statusStrength(u, "shield") > 0 && !this.shieldDrawn;
    // A bubble closed on it (status `bubble`) is drawn as one, in that status's colour.
    const bubbled = hasStatus(u, "bubble");
    const guarded = (shielded || statusStrength(u, "guard") > 0 || countering || invulnerable || bubbled) && !u.dead;
    this.bubble.visible = guarded;
    if (guarded) {
      this.bubble.material.color.set(bubbled ? STATUSES.bubble.color : this.champion.color);
      this.bubble.material.opacity = ((invulnerable ? 0.42 : bubbled ? 0.34 : countering ? 0.26 : 0.15) + 0.08 * Math.sin(time * 11)) * VEIL_OPACITY[this.veilLook];
      this.bubble.scale.setScalar(1.35 + 0.05 * Math.sin(time * 6));
    }
    const stunned = hasStatus(u, "stun");
    this.stars.visible = stunned && !u.dead;
    if (stunned) this.stars.rotation.y += dt * 6;

    if (this.flashT > 0 || this.flashOn) {
      const f = (this.flashT / FLASH_TIME) * 0.9;
      for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
      this.flashOn = this.flashT > 0;
    }

    // Arm: raised while winding up, swings through on release.
    const sw = this.swing / SWING_TIME;
    if (this.animator) {
      // Clips move the weapon arm of an animated model.
    } else if (rig.swingAxis === "x") rig.arm.rotation.x = u.cast ? 0.75 : this.swing > 0 ? 0.9 * sw : 0;
    else rig.arm.rotation.y = u.channel ? 1.57 : u.cast ? 1.5 : this.swing > 0 ? 1.3 - 2.5 * (1 - sw) : 0.35;
    // Holding a catch overhead: the weapon arm is up under it, and comes down when it is thrown.
    if (!this.animator && rig.swingAxis === "y" && (u.heave || this.holding)) {
      rig.arm.rotation.x = u.heave ? -1.3 : 0;
      this.holding = !!u.heave;
    }
    if (rig.shield) rig.shield.position.z = this.shieldZ + (this.bash > 0 ? 0.35 : 0) + (countering ? 0.1 : 0);
    if (rig.gem) rig.gem.scale.setScalar(0.15 * (1 + Math.sin(time * 13) * 0.1));

    // Wind-up glow: grows with cast progress in the ability's colour, so every cast is visible on the caster.
    const cast = u.cast && !u.dead ? u.cast : null;
    this.charge.visible = !!cast;
    if (cast) {
      const a = abilityOf(u, cast.slot);
      // (A wind-up charged by a held key runs on past its time: the glow stays full.)
      const k = cast.total > 0 ? Math.min(1, 1 - cast.time / cast.total) : 1;
      this.charge.material.color.set(a?.color ?? this.champion.color);
      this.charge.scale.setScalar(0.12 + 0.34 * k + Math.sin(time * 40) * 0.02);
      this.charge.getWorldPosition(this.tmp);
      if (Math.random() < dt * 60) {
        // Sparks streaming into the focus point.
        const ang = Math.random() * TAU;
        const r = 0.9;
        particles.emit(this.tmp.x + Math.cos(ang) * r, this.tmp.y + rand(-0.3, 0.5), this.tmp.z + Math.sin(ang) * r, {
          spd: 3.2,
          dx: -Math.cos(ang),
          dz: -Math.sin(ang),
          cone: 0,
          col: this.pcol[0],
          col2: this.pcol[1],
          life: 0.22,
          size: 0.3,
        });
      }
    }
    this.empower.visible = hasStatus(u, "empowered") && !u.dead;
    if (this.empower.visible) this.empower.scale.setScalar(0.5 + Math.sin(time * 14) * 0.08);
    if (this.held) {
      // What the mouth holds, for everyone to see: a crate as a box, a caught shot in its own glow, a friend, his companion.
      const c = u.dead ? undefined : u.mouth?.content;
      this.held.visible = !!c && c.kind !== "gulp";
      if (c && c.kind !== "gulp") {
        this.held.geometry = c.kind === "crate" ? G.box : G.sphere;
        this.held.material.color.set(c.kind === "shots" ? (c.shots[0]?.visual.glow ?? this.champion.color) : HELD_COLOR[c.kind]);
        this.held.scale.setScalar(HELD_SIZE * (c.kind === "crate" ? 1.6 : 1) * (1 + Math.sin(time * 6) * 0.08));
        this.held.rotation.y = time * 2;
      }
    }

    if (u.dead) return;
    if (rig.gem && Math.random() < dt * 7) {
      rig.gem.getWorldPosition(this.tmp);
      particles.emit(this.tmp.x, this.tmp.y, this.tmp.z, { spd: 0.4, vy: 1.2, col: this.pcol[0], col2: this.pcol[1], life: 0.5, size: 0.18 });
    }
    if (hasStatus(u, "burn") && Math.random() < dt * 30) {
      particles.emit(pose.x, rand(0.4, 1.6), pose.z, { spd: 0.5, vy: 1.6, col: rgb("#ff9933"), col2: rgb("#991400"), life: 0.45, size: 0.38, jit: 0.6 });
    }
    const stuck = Math.round(statusStrength(u, "quills"));
    this.stuck.forEach((q, i) => (q.visible = i < stuck));
    const lit = statusStrength(u, "light");
    if (lit > 0 && Math.random() < dt * 9 * lit) {
      // Moonlight: motes circling the head, more of them with every stack.
      const ang = time * 4 + Math.random() * TAU;
      particles.emit(pose.x + Math.cos(ang) * 0.55, HEAD_HEIGHT, pose.z + Math.sin(ang) * 0.55, { spd: 0.2, vy: 0.3, col: MARK_A, col2: MARK_B, life: 0.4, size: 0.26 });
    }
    if (hasStatus(u, "slow") && Math.random() < dt * 14) {
      particles.emit(pose.x, 0.15, pose.z, { spd: 0.6, col: SLOW_A, col2: SLOW_B, life: 0.5, size: 0.3, jit: 1 });
    }
    // Every status without a drawing of its own above: motes in its colour, where its row says (statusMotes.ts).
    emitStatusMotes(particles, u, pose.x, pose.z, HEAD_HEIGHT, time, dt);
    if (u.roll && Math.random() < dt * (u.roll.phase === "go" ? 70 : 30)) {
      // Dust from under the ball.
      particles.emit(pose.x, 0.2, pose.z, { spd: 1.6, vy: 0.8, col: DUST_A, col2: DUST_B, life: 0.4, size: 0.4, jit: 0.5 });
    }
    if (u.scurry && Math.random() < dt * 50) {
      particles.emit(pose.x, 0.35, pose.z, { spd: 1.4, vy: 0.9, col: this.pcol[0], col2: this.pcol[1], life: 0.35, size: 0.34, jit: 0.4 });
    }
    if (u.channel) {
      const a = abilityOf(u, u.channel.slot);
      const r = a?.kind === "channel" ? a.radius * 0.82 : 2.6;
      for (let i = 0; i < 3; i++) {
        const ang = Math.random() * TAU;
        particles.emit(pose.x + Math.cos(ang) * r, 1, pose.z + Math.sin(ang) * r, { spd: 1.5, col: this.pcol[0], col2: this.pcol[1], life: 0.3, size: 0.34 });
      }
    }
  }
}

export class CompanionView {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly mats: Mats = [];
  private readonly halo?: THREE.Mesh;
  private readonly head?: THREE.Object3D;
  private readonly legs: THREE.Object3D[] = [];
  private readonly flying: boolean;
  private flashT = 0;
  private flashOn = false;
  private bite = 0;
  /** How far a rolling companion has turned over. */
  private spin = 0;
  private readonly seed: number;
  /** Clip playback when the companion has an animated model (the Hound, the Owl), else null. */
  private animator: Animator | null = null;
  /** A lantern's light on the ground (the Lantern Moth): its reach, brighter the stronger the light. */
  private lightDisc?: THREE.Mesh;
  private lightRing?: THREE.Mesh;
  private readonly wings: THREE.Object3D[] = [];
  /** The Wisp's body, drawn by its code effect. */
  private wisp?: WispBody;
  /** A circle drawn on the floor (the Snuffer's): its line, its faint floor, and the ring that closes in on it while it closes. */
  private circle?: { line: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; floor: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; closing: THREE.Mesh };
  /** An effigy's thread along the floor to the champion it stands for (tether). */
  private thread?: THREE.Mesh;

  /** `kind` is the companion's id in content: it picks the model. */
  constructor(
    c: CompanionUnit,
    ally: boolean,
    flying: boolean,
    private readonly particles: Particles,
    private readonly kind = "",
    /** A mine's fuse in seconds (the `chase` command's): its light pulses quicker as it runs down. */
    private readonly fuse = 1,
    /** Colours for a body drawn by a code effect (the Wisp, vfx/Wisp.ts), in place of a model. */
    codeBody?: [RGB, RGB],
  ) {
    this.flying = flying;
    this.seed = c.team * 1.7;
    const { body, root } = this;
    root.add(body);
    const ring = new THREE.Mesh(G.ring, basic(ally ? ALLY : FOE, 0.9));
    ring.scale.setScalar(c.radius + 0.18);
    ring.position.y = 0.03;
    ring.name = "ground-ring";
    root.add(ring);
    if (kind === "lanternMoth" && this.animatedModel(kind)) {
      // The animated moth (lantern_moth_rig.py) is in the body: its glowing abdomen is the lantern, brighter the
      // stronger the light (update). Its reach is drawn on the ground while it hangs, as below.
      body.position.y = 1.8;
      this.addLightDisc();
    } else if (kind === "lanternMoth") {
      // A fat little moth whose belly is the lantern: ash-grey fur, glossy black eyes, two small wings, a foxfire
      // bulb banded with pewter under it that swells as the light grows. Its reach is drawn on the ground while it hangs.
      const { M, add } = builder(body, this.mats);
      const ash = M(0xb9b6ae);
      const soot = M(0x2b2a27);
      const pewter = M(0x8d9396);
      add(G.sphere, ash, 0, 0.12, 0, [0.24, 0.2, 0.22]);
      for (const sx of [-1, 1]) {
        add(G.sphere, soot, sx * 0.08, 0.16, 0.17, [0.06, 0.06, 0.04]);
        const wing = new THREE.Group();
        wing.position.set(sx * 0.15, 0.16, -0.05);
        body.add(wing);
        add(G.sphere, ash, sx * 0.2, 0, 0, [0.24, 0.03, 0.16], wing);
        add(G.sphere, soot, sx * 0.24, 0.005, 0, [0.12, 0.03, 0.08], wing);
        this.wings.push(wing);
        add(G.sphere, ash, sx * 0.08, 0.38, 0.02, [0.03, 0.12, 0.02]).rotation.z = -sx * 0.5;
      }
      add(new THREE.TorusGeometry(0.17, 0.025, 6, 14), pewter, 0, -0.12, 0).rotation.x = Math.PI / 2;
      add(new THREE.TorusGeometry(0.14, 0.022, 6, 14), pewter, 0, -0.3, 0).rotation.x = Math.PI / 2;
      this.halo = new THREE.Mesh(G.sphere, basic(0xe9f37a, 0.95));
      this.halo.scale.setScalar(0.2);
      this.halo.position.y = -0.2;
      body.add(this.halo);
      body.position.y = 1.8;
      this.addLightDisc();
    } else if (kind === "snuffer") {
      // A candle snuffer on moth wings: a pewter bell hanging mouth down from a short handle with a ring, two small
      // pale wings, an ember inside the bell. The circle it draws is on the floor under it (update).
      const { M, add } = builder(body, this.mats);
      const pewter = M(0x7d7f86);
      const wax = M(0xf3e3b3);
      add(G.cone, pewter, 0, 0, 0, [0.2, 0.3, 0.2]);
      add(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), pewter, 0, 0.28, 0);
      add(new THREE.TorusGeometry(0.06, 0.018, 6, 10), pewter, 0, 0.46, 0);
      for (const sx of [-1, 1]) {
        const wing = new THREE.Group();
        wing.position.set(sx * 0.12, 0.12, -0.02);
        body.add(wing);
        add(G.sphere, wax, sx * 0.2, 0, 0, [0.22, 0.03, 0.14], wing);
        this.wings.push(wing);
      }
      this.halo = new THREE.Mesh(G.sphere, basic(0xffb347, 0.9));
      this.halo.scale.setScalar(0.07);
      this.halo.position.y = -0.14;
      body.add(this.halo);
      body.position.y = 1.8;
      const cmd = snuffer.command;
      const reach = cmd.kind === "circle" ? cmd.radius : 3;
      const line = new THREE.Mesh(G.ring, basic(0xf3e3b3, 0.9, true));
      line.scale.setScalar(reach);
      const floor = new THREE.Mesh(G.circle, basic(0xf3e3b3, 0.08, true));
      floor.scale.setScalar(reach);
      const closing = new THREE.Mesh(G.ring, basic(0xffffff, 0.7, true));
      for (const m of [line, floor, closing]) m.visible = false;
      root.add(floor, line, closing);
      this.circle = { line, floor, closing };
    } else if (kind === "effigy") {
      // A wax doll the height of a champion's chest: a lump of a body, a round head with two dark eyes, stubs of arms
      // and legs, a long pin through it, standing in its own little puddle. Its thread runs along the floor (tether).
      const { M, add } = builder(body, this.mats);
      const wax = M(0xf3e3b3);
      const dark = M(0x5b4a3a);
      const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      add(new THREE.CylinderGeometry(0.5, 0.56, 0.05, 14), wax, 0, 0.025, 0);
      add(G.sphere, wax, 0, 0.66, 0, [0.3, 0.42, 0.24]);
      add(G.sphere, wax, 0, 1.24, 0, [0.24, 0.24, 0.22]);
      for (const sx of [-1, 1]) {
        limb(body, wax, V(sx * 0.24, 0.9, 0), V(sx * 0.52, 0.74, 0.05), 0.09, 0.07);
        limb(body, wax, V(sx * 0.13, 0.36, 0), V(sx * 0.19, 0.04, 0.02), 0.11, 0.09);
        add(G.sphere, dark, sx * 0.09, 1.28, 0.2, [0.035, 0.035, 0.02]);
      }
      limb(body, dark, V(0.06, 0.74, 0.2), V(0.34, 1.0, 0.52), 0.015, 0.015);
      add(G.sphere, dark, 0.36, 1.02, 0.54, [0.05, 0.05, 0.05]);
      this.thread = new THREE.Mesh(G.line, basic(0xf3e3b3, 0.5, true));
      this.thread.position.y = 0.06;
      this.thread.visible = false;
      root.add(this.thread);
    } else if (kind === "moon" && codeOn(moon.vfx?.code, "kit")) {
      // Its body, halo and motes are drawn by its champion's module (vfx/lune/Moon.ts): only its height here.
      body.position.y = 1.8;
    } else if (kind === "moon") {
      // A small pale moon with a dark side, and a halo that swells while it pulls.
      const core = new THREE.Mesh(G.sphere, basic(0xf1ecff));
      core.scale.setScalar(0.3);
      const shade = new THREE.Mesh(G.sphere, basic(0x4a3d99, 0.85));
      shade.scale.setScalar(0.27);
      shade.position.set(0.12, 0.03, 0.08);
      this.halo = new THREE.Mesh(G.sphere, basic(0x8f73ff, 0.36, true));
      this.halo.scale.setScalar(0.55);
      body.add(core, shade, this.halo);
      body.position.y = 1.8;
    } else if (kind === "owl") {
      // The animated owl (owl_rig.py) is in the body; without it, a round tawny owl with a pale face disc and big
      // eyes, wings half open. Either keeps the faint venom halo of its sight.
      if (!this.animatedModel(kind)) {
        const { M, add } = builder(body, this.mats);
        const tawny = M(0xc9b48a);
        const brown = M(0x6e5638);
        add(G.sphere, tawny, 0, 0, 0, [0.3, 0.34, 0.28]);
        add(G.sphere, M(0xf4f0dc), 0, 0.1, 0.18, [0.22, 0.2, 0.1]);
        for (const sx of [-1, 1]) {
          add(G.sphere, basic(0xf6b3ea), sx * 0.09, 0.12, 0.26, [0.065, 0.065, 0.04]);
          add(G.sphere, M(0x1c1712), sx * 0.09, 0.12, 0.29, [0.03, 0.03, 0.02]);
          const wing = add(G.sphere, brown, sx * 0.34, 0.02, -0.04, [0.32, 0.07, 0.2]);
          wing.rotation.z = sx * 0.35;
          add(G.box, brown, sx * 0.11, 0.33, 0, [0.06, 0.12, 0.05]);
        }
        add(G.box, M(0x3a2e20), 0, 0.02, 0.3, [0.04, 0.06, 0.06]);
      }
      this.halo = new THREE.Mesh(G.sphere, basic(0xe455c8, 0.14, true));
      this.halo.scale.setScalar(0.5);
      body.add(this.halo);
      body.position.y = 1.8;
    } else if (kind === "hoglet") {
      // A small porcupine on all fours: a round umber back full of short bone quills with magenta tips, a pale snout.
      const { M, add } = builder(body, this.mats);
      const fur = M(0x5a4330);
      const pale = M(0xb09676);
      const dark = M(0x2a211a);
      const bone = M(0xf4f0dc);
      const venom = M(0xe455c8);
      add(G.sphere, fur, 0, 0.42, 0, [0.46, 0.4, 0.52]);
      const head = new THREE.Group();
      head.position.set(0, 0.38, 0.46);
      body.add(head);
      add(G.sphere, pale, 0, 0, 0, [0.2, 0.18, 0.22], head);
      add(G.sphere, dark, 0, -0.02, 0.2, [0.05, 0.045, 0.05], head);
      for (const sx of [-1, 1]) add(G.sphere, dark, sx * 0.09, 0.07, 0.1, [0.03, 0.035, 0.03], head);
      this.head = head;
      const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      // Quills all over the back, pointing up and out.
      for (let ring = 0; ring < 3; ring++) {
        const n = 5 + ring * 3;
        const tilt = 0.25 + ring * 0.45;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + ring * 0.4;
          const dir = V(Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt) * 1.1 - 0.12).normalize();
          const from = V(0, 0.42, 0).addScaledVector(dir, 0.36);
          const mid = from.clone().addScaledVector(dir, 0.26);
          limb(body, bone, from, mid, 0.03, 0.018);
          limb(body, venom, mid, mid.clone().addScaledVector(dir, 0.1), 0.018, 0.004);
        }
      }
      for (const [x, z] of [
        [-0.2, 0.26],
        [0.2, 0.26],
        [-0.2, -0.26],
        [0.2, -0.26],
      ] as const) {
        const leg = new THREE.Group();
        leg.position.set(x, 0.2, z);
        body.add(leg);
        add(G.sphere, dark, 0, -0.1, 0.03, [0.08, 0.1, 0.1], leg);
        this.legs.push(leg);
      }
    } else if (kind === "ticker") {
      // A wind-up mine: a round brass shell with a patina band and a fuse light on top, a key in its back, four little
      // legs. The light is the tell: dark while it lies, lit and quicker as its fuse runs down.
      const { M, add } = builder(body, this.mats);
      const brass = M(0xc9a23f);
      const patina = M(0x2f9d7a);
      const iron = M(0x363b38);
      add(G.sphere, brass, 0, 0.42, 0, [0.34, 0.3, 0.34]);
      add(new THREE.TorusGeometry(0.335, 0.045, 6, 18), patina, 0, 0.42, 0).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.07, 0.09, 0.1, 8), iron, 0, 0.72, 0);
      // Warm amber, not red: red is the enemy's colour.
      this.halo = new THREE.Mesh(G.sphere, basic(0xffc35a, 0.9));
      this.halo.scale.setScalar(0.07);
      this.halo.position.y = 0.8;
      body.add(this.halo);
      const key = new THREE.Group();
      key.position.set(0, 0.46, -0.36);
      body.add(key);
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 6), iron, 0, 0, 0.04, undefined, key).rotation.x = Math.PI / 2;
      for (const sx of [-1, 1]) add(new THREE.TorusGeometry(0.07, 0.022, 6, 10), brass, sx * 0.07, 0, -0.03, undefined, key);
      this.head = key;
      for (const [x, z] of [
        [-0.2, 0.2],
        [0.2, 0.2],
        [-0.2, -0.2],
        [0.2, -0.2],
      ] as const) {
        const leg = new THREE.Group();
        leg.position.set(x, 0.24, z);
        body.add(leg);
        add(G.box, iron, 0, -0.12, 0.02, [0.06, 0.24, 0.07], leg);
        this.legs.push(leg);
      }
    } else if (kind === "tadpole") {
      // A tadpole in a bubble of spit: a dark blue head and a tail, pale under it, two eyes. The bubble is its whole
      // look: small while it drifts to its host, closed round the host while it rides (update), where it swims about.
      const { M, add } = builder(body, this.mats);
      const skin = M(0x2b469c);
      const pale = M(0xd7e4ff);
      const tad = new THREE.Group();
      body.add(tad);
      add(G.sphere, skin, 0, 0, 0.06, [0.17, 0.15, 0.2], tad);
      add(G.sphere, pale, 0, -0.05, 0.08, [0.13, 0.1, 0.15], tad);
      add(G.sphere, skin, 0, 0, -0.24, [0.04, 0.1, 0.22], tad);
      for (const sx of [-1, 1]) add(G.sphere, M(0x16181f), sx * 0.09, 0.07, 0.19, [0.03, 0.035, 0.025], tad);
      this.head = tad;
      this.halo = new THREE.Mesh(G.sphere, basic(0xaeeaff, 0.24));
      this.halo.scale.setScalar(TADPOLE_BUBBLE);
      body.add(this.halo);
      body.position.y = TADPOLE_HEIGHT;
    } else if (kind === "tuningFork") {
      // A placeholder: a tuning fork standing on a round foot, two steel prongs on a stem, and a bead of light between
      // them that swells when it can be rung again. Its reach is drawn on the ground while it stands (Fx.ts).
      const { M, add } = builder(body, this.mats);
      const steel = M(0xcfd3dc);
      const foot = M(0x4a2f8a);
      add(new THREE.CylinderGeometry(0.22, 0.28, 0.08, 12), foot, 0, 0.04, 0);
      add(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 8), steel, 0, 0.44, 0);
      add(G.box, steel, 0, 0.84, 0, [0.34, 0.08, 0.08]);
      for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.036, 0.036, 0.9, 8), steel, sx * 0.14, 1.3, 0);
      this.halo = new THREE.Mesh(G.sphere, basic(0xd9c4ff, 0.9));
      this.halo.scale.setScalar(0.07);
      this.halo.position.y = 1.3;
      body.add(this.halo);
    } else if (kind === "anchor") {
      // A placeholder: an iron anchor stood on its arms where it came down, the stock across the top under its ring,
      // a few links of chain on the floor beside it. Thrown, it tumbles through the air.
      const { M, add } = builder(body, this.mats);
      const iron = M(0x4d5d6b);
      const worn = M(0x8fb3c9);
      const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      limb(body, iron, V(0, 0.14, 0), V(0, 1.4, 0), 0.1, 0.075);
      // The arms: half a ring, open upward, with a fluke on each tip.
      add(new THREE.TorusGeometry(0.52, 0.09, 6, 14, Math.PI), iron, 0, 0.66, 0).rotation.z = Math.PI;
      for (const sx of [-1, 1]) add(G.cone, worn, sx * 0.52, 0.8, 0, [0.17, 0.34, 0.1]);
      add(new THREE.CylinderGeometry(0.055, 0.055, 0.95, 6), iron, 0, 1.22, 0).rotation.x = Math.PI / 2;
      add(new THREE.TorusGeometry(0.14, 0.04, 6, 12), worn, 0, 1.54, 0);
      for (let i = 0; i < 4; i++) {
        const link = add(new THREE.TorusGeometry(0.09, 0.03, 5, 8), iron, 0.3 + i * 0.15, 0.06, -0.34 - i * 0.07);
        link.rotation.x = Math.PI / 2;
        link.rotation.y = i % 2 ? 0.5 : 0;
      }
      // Big enough to read as cover from above.
      body.scale.setScalar(1.25);
    } else if (kind === "boulder") {
      // A rock that walks: plates on a round back, curled up when it rolls.
      const { M, add } = builder(body, this.mats);
      const rock = M(0x8d9482);
      const moss = M(0x5f8a45);
      add(G.sphere, rock, 0, 0.7, 0, [0.72, 0.66, 0.78]);
      add(G.sphere, moss, 0, 0.98, -0.12, [0.5, 0.36, 0.5]);
      add(G.box, rock, 0, 0.62, 0.62, [0.34, 0.3, 0.3]);
      for (const sx of [-1, 1]) add(G.box, M(0x5c6152), sx * 0.42, 0.22, 0.2, [0.24, 0.4, 0.3]);
    } else if (kind === "kimchiJar") {
      // Korean clay onggi jar with a tied chili-coral cloth lid.
      const { M, add } = builder(body, this.mats);
      const clay = M(0x522b29);
      const iron = M(0x281e24);
      const cloth = M(0xff5c8a);
      const cream = M(0xfff0d6);
      add(new THREE.CylinderGeometry(0.42, 0.34, 0.72, 16), clay, 0, 0.42, 0);
      add(G.sphere, clay, 0, 0.45, 0, [0.54, 0.42, 0.54]);
      add(new THREE.TorusGeometry(0.38, 0.07, 8, 16), iron, 0, 0.78, 0).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.46, 0.48, 0.14, 16), cloth, 0, 0.88, 0);
      add(new THREE.TorusGeometry(0.36, 0.045, 6, 16), cream, 0, 0.8, 0).rotation.x = Math.PI / 2;
      this.halo = new THREE.Mesh(G.sphere, basic(0xff5c8a, 0.25, true));
      this.halo.scale.setScalar(0.68);
      this.halo.position.y = 0.55;
      body.add(this.halo);
    } else if (kind === "kite") {
      // A placeholder: a spiderling hanging under a balloon of silk, on a thread. Its ring on the ground is where the
      // wall is, for the one champion it is a wall to.
      const { M, add } = builder(body, this.mats);
      const silk = M(0xf0dcae);
      const bark = M(0x6b4f2a);
      add(G.sphere, silk, 0, 0.5, 0, [0.34, 0.4, 0.34]);
      add(G.sphere, M(0xc7a36a), 0, 0.14, 0, [0.12, 0.1, 0.12]);
      add(new THREE.CylinderGeometry(0.01, 0.01, 0.5, 4), silk, 0, -0.16, 0);
      add(G.sphere, bark, 0, -0.46, 0, [0.12, 0.1, 0.14]);
      for (const sx of [-1, 1]) for (const z of [-0.08, 0, 0.08]) add(G.box, bark, sx * 0.16, -0.46, z, [0.16, 0.02, 0.02]).rotation.z = sx * 0.5;
      body.position.y = 1.8;
    } else if (kind === "crane") {
      // A paper crane (a placeholder): a folded diamond of a body, a long neck with a bent beak, a pointed tail and two
      // flat wings that beat slowly. It hangs over its gate; the gate itself is drawn on the floor (Fx.ts).
      const { M, add } = builder(body, this.mats);
      const sheet = M(0xfff4ec);
      const paper = M(0xffb6a3);
      const crease = M(0xc9655a);
      add(G.oct, sheet, 0, 0, 0, [0.16, 0.14, 0.3]);
      add(G.box, sheet, 0, 0.16, 0.3, [0.05, 0.36, 0.05]).rotation.x = 0.7;
      add(G.box, crease, 0, 0.27, 0.5, [0.04, 0.04, 0.16]).rotation.x = 0.5;
      add(G.box, paper, 0, 0.14, -0.34, [0.05, 0.34, 0.05]).rotation.x = -0.8;
      for (const sx of [-1, 1]) {
        const wing = new THREE.Group();
        wing.position.set(sx * 0.08, 0.04, 0);
        body.add(wing);
        add(G.box, paper, sx * 0.3, 0, 0, [0.6, 0.02, 0.32], wing);
        add(G.box, crease, sx * 0.3, 0.012, 0, [0.6, 0.012, 0.03], wing);
        this.wings.push(wing);
      }
      body.position.y = 1.8;
    } else if (flying && codeBody) {
      this.wisp = new WispBody(codeBody);
      body.add(this.wisp.group);
      root.add(this.wisp.trail);
      body.position.y = 1.8;
    } else if (flying) {
      const core = new THREE.Mesh(G.sphere, basic(0xffe6a8));
      core.scale.setScalar(0.2);
      this.halo = new THREE.Mesh(G.sphere, basic(0xff7a2b, 0.42, true));
      this.halo.scale.setScalar(0.48);
      const shell = new THREE.Mesh(G.sphere, basic(0xff8a3a, 0.18, true));
      shell.scale.setScalar(0.78);
      body.add(core, this.halo, shell);
      body.position.y = 1.8;
    } else if (this.animatedModel(kind)) {
      // The animated model is in the body now.
    } else {
      const { M, add } = builder(body, this.mats);
      const fur = M(0x9a7650);
      const dark = M(0x4a3626);
      const gold = M(0xc9a04a);
      add(G.box, fur, 0, 0.62, 0, [0.42, 0.36, 0.95]);
      const head = new THREE.Group();
      head.position.set(0, 0.86, 0.55);
      body.add(head);
      add(G.box, fur, 0, 0, 0.05, [0.3, 0.3, 0.34], head);
      add(G.box, dark, 0, -0.05, 0.28, [0.18, 0.14, 0.22], head);
      add(G.box, dark, -0.1, 0.2, -0.02, [0.07, 0.16, 0.07], head);
      add(G.box, dark, 0.1, 0.2, -0.02, [0.07, 0.16, 0.07], head);
      add(G.box, gold, 0, 0.72, 0.4, [0.36, 0.08, 0.1]);
      for (const [x, z] of [
        [-0.14, 0.36],
        [0.14, 0.36],
        [-0.14, -0.36],
        [0.14, -0.36],
      ] as const) {
        const leg = new THREE.Group();
        leg.position.set(x, 0.48, z);
        body.add(leg);
        add(G.box, dark, 0, -0.22, 0, [0.11, 0.46, 0.11], leg);
        this.legs.push(leg);
      }
      add(G.box, fur, 0, 0.78, -0.56, [0.08, 0.08, 0.36]).rotation.x = -0.6;
      body.scale.setScalar(1.4);
      this.head = head;
    }
    addInk(body, inkMaterial());
  }

  /** Height of the health bar anchor. */
  get barHeight(): number {
    return this.flying ? 2.45 : 1.55;
  }

  get centerHeight(): number {
    return this.flying ? 1.8 : 0.8;
  }

  flash(): void {
    this.flashT = FLASH_TIME;
    if (this.animator && !this.animator.busy) this.animator.play("hit", false);
  }

  /** It bit (the Owl: threw its feathers); `heavy` is the pounce landing on its target. */
  attack(heavy = false): void {
    this.bite = 0.18;
    this.animator?.play(this.kind === "owl" ? "attack" : heavy ? "pounce" : "bite", false);
  }

  /**
   * An effigy's thread: drawn along the floor from where it stands to `to`, the champion it stands for; none when
   * `to` is null (the viewer does not see that champion).
   */
  tether(to: { x: number; z: number } | null): void {
    if (!this.thread) return;
    this.thread.visible = !!to;
    if (!to) return;
    const dx = to.x - this.root.position.x;
    const dz = to.z - this.root.position.z;
    this.thread.rotation.y = Math.atan2(dx, dz);
    this.thread.scale.set(0.09, 1, Math.max(0.01, Math.hypot(dx, dz)));
  }

  /** The Lantern Moth's reach, drawn on the ground while it hangs its light. */
  private addLightDisc(): void {
    const cmd = lanternMoth.command;
    const reach = cmd.kind === "lantern" ? cmd.radius : 3;
    this.lightDisc = new THREE.Mesh(new THREE.CircleGeometry(reach, 48), basic(0xd4e35a, 0.12, true));
    this.lightDisc.rotation.x = -Math.PI / 2;
    this.lightDisc.position.y = 0.04;
    this.lightRing = new THREE.Mesh(G.ring, basic(0xd4e35a, 0.7));
    this.lightRing.scale.setScalar(reach);
    this.lightRing.position.y = 0.05;
    this.root.add(this.lightDisc, this.lightRing);
  }

  /** Puts the companion's animated model in the body, if it has one loaded. */
  private animatedModel(kind: string): boolean {
    const setup = modelAnim(kind);
    const got = setup ? characterModel(kind) : null;
    if (!setup || !got?.clips.length) return false;
    this.body.add(got.model);
    collectToon(this.body, this.mats);
    this.animator = new Animator(got.model, got.clips, setup.gait);
    return true;
  }

  /** Frees what this view made for itself (the Wisp's shaders); its shared models stay. */
  dispose(): void {
    this.wisp?.dispose();
  }

  update(c: CompanionUnit, pose: Pose, time: number, dt: number): void {
    this.root.visible = !c.dead;
    if (c.dead) return;
    this.flashT = Math.max(0, this.flashT - dt);
    this.bite = Math.max(0, this.bite - dt);
    this.root.position.set(pose.x, 0, pose.z);
    this.body.rotation.y = pose.face;
    // A companion has no drawing of its own for any status: all it can be under show as motes (a stun and a slow too).
    emitStatusMotes(this.particles, c, pose.x, pose.z, this.flying ? COMPANION_HEAD_FLYING : COMPANION_HEAD, time, dt, true);
    if (this.kind === "lanternMoth") {
      // Bobbing on quick wingbeats; the bulb and the light on the ground grow with what it was fed.
      const cmd = lanternMoth.command;
      const span = cmd.kind === "lantern" ? cmd.light.max - cmd.light.base : 1;
      const base = cmd.kind === "lantern" ? cmd.light.base : 0;
      const k = Math.max(0, Math.min(1, (c.light - base) / span));
      const hanging = c.mode === "lantern";
      if (this.animator) {
        // The model flutters and bobs on its own beats; hanging its light, it tips up with the abdomen hanging.
        this.body.position.y = 1.8 + Math.sin(time * 4 + this.seed) * 0.05;
        this.animator.locomote(Math.hypot(c.vx, c.vz), hanging ? "hang" : "idle");
        this.animator.update(dt);
        // The glow (emissive map) brightens with the light; a hit flash takes the map off so the whole moth flashes.
        const flashing = this.flashT > 0;
        const glow = 0.8 + 0.5 * k + Math.sin(time * 7 + this.seed) * 0.06;
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) {
          const map = m.userData.glow as THREE.Texture | undefined;
          if (map && (m.emissiveMap === null) !== flashing) {
            m.emissiveMap = flashing ? null : map;
            m.needsUpdate = true;
          }
          if (flashing) m.emissive.setRGB(f, f * 0.85, f * 0.7);
          else if (map) m.emissive.setScalar(glow);
        }
      } else {
        this.body.position.y = 1.8 + Math.sin(time * 4 + this.seed) * 0.1;
        this.wings.forEach((w, i) => (w.rotation.z = (i === 0 ? 1 : -1) * Math.sin(time * 30) * 0.5));
        this.halo?.scale.setScalar((0.18 + 0.1 * k) * (1 + Math.sin(time * 7) * 0.06) + (this.flashT > 0 ? 0.08 : 0));
      }
      if (this.lightDisc && this.lightRing) {
        this.lightDisc.visible = this.lightRing.visible = hanging;
        (this.lightDisc.material as THREE.MeshBasicMaterial).opacity = 0.08 + 0.14 * k;
        (this.lightRing.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.4 * k;
      }
      if (hanging && Math.random() < dt * (8 + 20 * k)) {
        this.particles.emit(pose.x + rand(-0.3, 0.3), this.body.position.y - 0.3, pose.z + rand(-0.3, 0.3), { spd: 0.4, vy: -0.6, col: rgb("#f2f7b8"), col2: rgb("#5a6120"), life: 0.7, size: 0.18, jit: 0.2 });
      }
      if (!this.animator && (this.flashT > 0 || this.flashOn)) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "snuffer") {
      // Hovering on quick wingbeats over its circle. The circle is on the floor round the point it was sent to: drawn
      // faint while it closes, with a ring closing in on its line (touching it: closed), then a full line that stands.
      this.body.position.y = 1.8 + Math.sin(time * 4 + this.seed) * 0.08;
      this.wings.forEach((w, i) => (w.rotation.z = (i === 0 ? 1 : -1) * Math.sin(time * 26) * 0.5));
      const cmd = snuffer.command;
      if (this.circle && cmd.kind === "circle") {
        const { line, floor, closing } = this.circle;
        const drawn = c.mode === "circle";
        const open = Math.max(0, Math.min(1, (c.modeTime - cmd.duration) / cmd.closeTime));
        line.visible = floor.visible = drawn;
        closing.visible = drawn && open > 0;
        const ox = c.tx - pose.x;
        const oz = c.tz - pose.z;
        floor.position.set(ox, 0.04, oz);
        line.position.set(ox, 0.05, oz);
        closing.position.set(ox, 0.055, oz);
        line.material.opacity = open > 0 ? 0.2 + 0.4 * (1 - open) : 0.95;
        floor.material.opacity = open > 0 ? 0.04 : 0.05 + 0.09 * Math.min(1, c.modeTime / cmd.duration);
        closing.scale.setScalar(cmd.radius * (1 + 0.35 * open));
      }
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "effigy") {
      // It only stands there. A hit on it flashes it, whoever struck.
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "tadpole") {
      // Drifting to its host in a small bubble; riding, the bubble is closed round the host and the tadpole swims
      // round inside it. The bubble is what takes the blows: it flashes with them.
      const riding = c.mode === "ride";
      this.body.position.y = TADPOLE_HEIGHT + Math.sin(time * 3 + this.seed) * 0.06;
      this.body.rotation.y = riding ? 0 : pose.face;
      const size = riding ? TADPOLE_RIDE_BUBBLE : TADPOLE_BUBBLE;
      if (this.halo) this.halo.scale.setScalar(this.halo.scale.x + (size * (1 + Math.sin(time * 5) * 0.03) + (this.flashT > 0 ? 0.12 : 0) - this.halo.scale.x) * Math.min(1, dt * 12));
      if (this.head) {
        const a = time * 2.6 + this.seed;
        const r = riding ? TADPOLE_RIDE_BUBBLE * 0.72 : 0;
        this.head.position.set(Math.sin(a) * r, riding ? Math.sin(time * 1.7) * 0.3 : 0, Math.cos(a) * r);
        this.head.rotation.y = (riding ? a + Math.PI / 2 : 0) + Math.sin(time * 14) * 0.25;
      }
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "moon") {
      const pulling = c.mode === "well";
      this.body.position.y = 1.8 + Math.sin(time * 3 + this.seed) * 0.12;
      if (!this.halo) return;
      this.halo?.scale.setScalar((pulling ? 1.1 : 0.55) * (1 + Math.sin(time * (pulling ? 16 : 8)) * 0.1) + (this.flashT > 0 ? 0.2 : 0));
      if (Math.random() < dt * (pulling ? 60 : 14)) {
        // Motes falling into it.
        const a = Math.random() * TAU;
        const r = pulling ? 2.4 : 0.6;
        this.particles.emit(pose.x + Math.cos(a) * r, this.body.position.y + rand(-0.4, 0.4), pose.z + Math.sin(a) * r, {
          spd: pulling ? 5 : 1,
          dx: -Math.cos(a),
          dz: -Math.sin(a),
          cone: 0,
          col: rgb("#e6dcff"),
          col2: rgb("#5b3fb3"),
          life: 0.4,
          size: 0.28,
        });
      }
      return;
    }
    if (this.kind === "boulder" || this.kind === "kimchiJar") {
      // Curled up / tumbling while it rolls, upright on the ground as cover.
      const rolling = c.mode === "roll";
      this.spin = rolling ? this.spin + Math.hypot(c.vx, c.vz) * dt * 1.3 : 0;
      this.body.rotation.x = this.spin;
      this.body.position.y = rolling ? 0.2 : 0;
      if (this.kind === "kimchiJar" && Math.random() < dt * (rolling ? 36 : 10)) {
        this.particles.emit(pose.x, 0.85, pose.z, { spd: 0.5, vy: 1.3, col: rgb("#ff8fb3"), col2: rgb("#b8144a"), life: 0.4, size: 0.26, jit: 0.25 });
      }
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "ticker") {
      // Thrown: tumbling through the air with its legs tucked in. Lying: still, its light dark. Awake: the key spins,
      // the light pulses quicker as the fuse runs down, and it runs on quick little legs. Kicked: it flies low and spins.
      const thrown = c.mode === "go";
      const kicked = c.mode === "kicked";
      const awake = c.mode === "chase" || kicked;
      const speed = Math.hypot(c.vx, c.vz);
      this.spin = thrown || kicked ? this.spin + dt * 14 : 0;
      this.body.rotation.x = this.spin;
      // The arc of the throw: highest half way, by how far it still has to go.
      const left = Math.hypot(c.tx - c.x, c.tz - c.z);
      this.body.position.y = thrown ? Math.min(1.6, 0.25 + left * 0.3) : kicked ? 0.35 : 0;
      const sw = awake && !kicked && speed > 0.8 ? Math.sin(time * 34) * 0.9 : 0;
      this.legs.forEach((leg, i) => {
        leg.rotation.x = i === 0 || i === 3 ? sw : -sw;
        leg.visible = !thrown && !kicked;
      });
      if (this.head) this.head.rotation.z = awake ? time * 16 : 0;
      if (this.halo) {
        // The fuse light: dark while it lies; awake, it swells and shrinks, a little quicker as the fuse runs down. A
        // smooth pulse, never an on-off blink (nothing flickers, docs/GAME_DESIGN.md §6).
        const rate = awake ? 5 + 13 * (1 - Math.max(0, Math.min(1, c.modeTime / this.fuse))) : 0;
        this.halo.visible = awake || thrown;
        this.halo.scale.setScalar(awake ? 0.075 + 0.035 * (0.5 + 0.5 * Math.sin(time * rate)) : 0.06);
      }
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "tuningFork") {
      // Thrown: end over end through the air, by how far it still has to go. Standing: still, the bead between its
      // prongs big while it can be rung, small and growing back after a pulse (a smooth swell, nothing blinks).
      const thrown = c.mode === "go";
      this.spin = thrown ? this.spin + dt * 12 : 0;
      this.body.rotation.x = this.spin;
      const left = Math.hypot(c.tx - c.x, c.tz - c.z);
      this.body.position.y = thrown ? Math.min(1.6, 0.25 + left * 0.3) : 0;
      if (this.halo) {
        const ready = c.ringLock <= 0 ? 1 : 0.3;
        const want = (0.06 + 0.07 * ready) * (1 + Math.sin(time * 5 + this.seed) * 0.08);
        this.halo.scale.setScalar(this.halo.scale.x + (want - this.halo.scale.x) * Math.min(1, dt * 6));
      }
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "anchor") {
      // Thrown: turning over in the air, highest half way by how far it still has to go. Lying: still, where it fell.
      const thrown = c.mode === "go";
      this.spin = thrown ? this.spin + dt * 12 : 0;
      this.body.rotation.x = this.spin;
      const left = Math.hypot(c.tx - c.x, c.tz - c.z);
      this.body.position.y = thrown ? Math.min(2.2, 0.4 + left * 0.35) : 0;
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "hoglet") {
      // Running to its post on quick little legs; curled into a ball there, head tucked in, quills out. Sent off by a
      // roll (Tumble), the ball goes over and over the way it rolls.
      const rolling = c.mode === "roll";
      const curled = c.mode === "cover" || rolling;
      this.spin = rolling ? this.spin + Math.hypot(c.vx, c.vz) * dt * 1.6 : 0;
      this.body.rotation.x = this.spin;
      const speed = Math.hypot(c.vx, c.vz);
      const sw = !curled && speed > 0.8 ? Math.sin(time * 26) * 0.8 : 0;
      this.legs.forEach((leg, i) => {
        leg.rotation.x = i === 0 || i === 3 ? sw : -sw;
        leg.visible = !curled;
      });
      if (this.head) this.head.visible = !curled;
      const k = Math.min(1, dt * 14);
      const s = this.body.scale;
      s.set(s.x + ((curled ? 1.18 : 1) - s.x) * k, s.y + ((curled ? 1.3 : 1) - s.y) * k, s.z + ((curled ? 1.05 : 1) - s.z) * k);
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "owl") {
      // Hovering on slow wingbeats; perched on a sentry point it looks about, eyes glowing.
      this.body.position.y = 1.8 + Math.sin(time * 4 + this.seed) * 0.1;
      const watching = c.mode === "sentry";
      this.halo?.scale.setScalar((watching ? 0.62 : 0.5) * (1 + Math.sin(time * 5) * 0.06) + (this.flashT > 0 ? 0.2 : 0));
      if (watching) this.body.rotation.y = pose.face + Math.sin(time * 1.3 + this.seed) * 0.9;
      if (this.animator) {
        // Hovering beats on the spot, flying beats on the way, quicker the faster it goes.
        this.animator.locomote(Math.hypot(c.vx, c.vz));
        this.animator.update(dt);
      }
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "kite") {
      // Swaying on its balloon; it turns slowly on its thread while it hangs.
      this.body.position.y = 1.8 + Math.sin(time * 2 + this.seed) * 0.08;
      if (c.mode === "sentry") this.body.rotation.y = pose.face + Math.sin(time * 0.9 + this.seed) * 0.6;
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "crane") {
      // Gliding on slow beats on its way; hanging over its gate, it turns slowly on the spot.
      const hanging = c.mode === "gate";
      this.body.position.y = 1.8 + Math.sin(time * 3 + this.seed) * 0.08;
      if (hanging) this.body.rotation.y = time * 0.8 + this.seed;
      this.wings.forEach((w, i) => (w.rotation.z = (i === 0 ? -1 : 1) * (0.25 + Math.sin(time * (hanging ? 5 : 11)) * 0.45)));
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.wisp) {
      this.body.position.y = 1.8 + Math.sin(time * 3 + this.seed) * 0.12;
      this.wisp.update(new THREE.Vector3(pose.x, this.body.position.y, pose.z), c.charged, time, dt, this.particles);
      return;
    }
    if (this.flying) {
      this.body.position.y = 1.8 + Math.sin(time * 3 + this.seed) * 0.12;
      this.halo?.scale.setScalar(0.48 * (1 + Math.sin(time * 11) * 0.08) + (this.flashT > 0 ? 0.2 : 0));
      if (Math.random() < dt * 20) {
        this.particles.emit(pose.x, this.body.position.y, pose.z, { spd: 0.3, vy: 0.6, col: rgb("#ffb24d"), col2: rgb("#b31a00"), life: 0.45, size: 0.3, jit: 0.2 });
      }
      return;
    }
    const speed = Math.hypot(c.vx, c.vz);
    const moving = speed > 0.8;
    if (this.animator) {
      this.animator.locomote(moving ? speed : 0);
      this.animator.update(dt);
    }
    const sw = moving ? Math.sin(time * 16) * 0.7 : 0;
    this.legs.forEach((leg, i) => {
      leg.rotation.x = i === 0 || i === 3 ? sw : -sw;
    });
    if (this.head) this.head.position.z = 0.55 + (this.bite > 0 ? 0.2 : 0);
    if (this.flashT > 0 || this.flashOn) {
      const f = (this.flashT / FLASH_TIME) * 0.9;
      for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
      this.flashOn = this.flashT > 0;
    }
  }
}
