// Champion and companion models: the glTF model where characters.ts lists one, a placeholder of primitives otherwise.
// Views read sim state and animate; they never write to it.

import { padHeight } from "./FixtureGauge.ts";
import { BOULDER_SPIKES, jadeSurface } from "./vfx/jade.ts";
import { attachField } from "./vfx/ferro/field.ts";
import * as THREE from "three";
import { exBaseOf, getChampion, kimchiJar, lanternMoth, moon, standard, tuningFork, votive, type Ability, type AbilitySlot, type Champion, type StatusId } from "@smash/content";
import { comboLast, powerReady, abilityOf, hasStatus, stanceAbility, statusOf, statusStrength, statusTime, type ChampionUnit, type CompanionUnit } from "@smash/sim";
import { leapHeight } from "./leapArc.ts";
import { ALLY, FOE, G, TAU, basic, rand, rgb, share, type RGB } from "./gfx.ts";
import { HERO_MARK } from "./telegraph.ts";
import { emitStatusMotes } from "./statusMotes.ts";
import { EMBER_A, EMBER_B, StatusMarks } from "./statusMarks.ts";
import { abilityClip, characterModel, modelAnim, modelSwingAxis, propModel, type ModelAnim } from "./characters.ts";
import { HitSequence, ImpactMotion, type Contact, type Strike } from "./impactMotion.ts";
import { mothMotion } from "./mothRig.ts";
import { CastGesture } from "./castGesture.ts";
import { Animator, type StrikeTiming } from "./animator.ts";
import { TravelPose } from "./TravelPose.ts";
import { stoneSkin } from "./vfx/Stoneskin.ts";
import { faultCharge, faultHeight } from "./vfx/FaultCharge.ts";
import { ReleaseMark, WindUp, poseShare, windUpShare } from "./vfx/WindUp.ts";
import { WeaponGlow } from "./weaponGlow.ts";
import { CounterAura } from "./counterAura.ts";
import { CounterShell } from "./counterShell.ts";
import { CandleFlames } from "./candleFlames.ts";
import { DOOM_CANDLE, candleFlame, candleTall } from "./doomCandle.ts";
import { GlyphRing } from "./glyphRing.ts";
import { waxThread } from "./vfx/wick/Thread.ts";
import { buildAnchor, buildCrane, buildHoglet, buildJar, buildJarMark, buildStandard, buildTicker, companionPaint } from "./kit/CompanionModels.ts";
import { addInk, glowMap, inkMaterial, toon, toonCopy } from "./toon.ts";
import { upgradeAttachedQuills } from "./vfx/quill/attached.ts";
import { buildStake, STAKE_MIDDLE } from "./StakeModel.ts";
import { setZoneMelt, setZoneRole } from "./zone.ts";
import type { Particles } from "./Particles.ts";
import { Braids } from "./Braids.ts";
import { BoneRagdoll, humanoidBones } from "./BoneRagdoll.ts";
import { Ragdoll, collapse, type DeadBody, type Impulse, type RagdollWorld } from "./Ragdoll.ts";
import { installShedMask, type ShedMask } from "./quillShed.ts";
import { FORK_BEAD, FORK_HEIGHT, stakeArcHeight } from "./thrown.ts";
import { codeOn } from "./vfx/codeEffects.ts";
import { WispBody } from "./vfx/Wisp.ts";
import { ANCHOR_SCALE, STAND_Y, anchorLay, anchorOrigin, type AnchorLine } from "./anchorLay.ts";

export interface Pose {
  x: number;
  z: number;
  face: number;
}

const FLASH_TIME = 0.12;
// Glow lifts the lit side without turning the whole model white. Guard and health have different hues.
const damageFlash = {
  tick: { duration: 0.075, gain: 0.085 },
  guard: { duration: 0.11, gain: 0.21 },
  light: { duration: 0.095, gain: 0.24 },
  bash: { duration: 0.14, gain: 0.37 },
  repulse: { duration: 0.15, gain: 0.34 },
  tether: { duration: 0.10, gain: 0.24 },
  snare: { duration: 0.105, gain: 0.23 },
  echo: { duration: 0.13, gain: 0.26 },
  companion: { duration: 0.09, gain: 0.22 },
  pulse: { duration: 0.115, gain: 0.32 },
  heavy: { duration: 0.15, gain: 0.43 },
  ultimate: { duration: 0.17, gain: 0.4 },
};
/** How high a floating champion hangs above the ground. */
const HOVER_HEIGHT = 0.9;
/** Trill's Fork on the field (its height and bead: thrown.ts). */
const FORK_PROP = "trill_fork";
/** And this much thicker across than it is long, prongs and stem: from above, at its full height, it read as a wire. */
const FORK_GIRTH = 1.4;
/** A rung Fork's shake (rad, rad/s), dying away as this power of what is left of its lock (the owner's take «Гул»). */
const FORK_SHAKE = { sway: 0.05, swayRate: 31, tip: 0.03, tipRate: 27, fade: 1.6 };
/** How high a champion perched on the arena wall sits (status `perch`); on an obstacle it sits at its top (GameView perchTop). */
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
/** A model's throat pouch while the mouth is full (Chanchu's `Throat` bone): presentation, as the cheeks are. */
const THROAT_PUFF = 1.35;
/** How far a model's `Jaw` bone turns down while the mouth is open, in radians (the chin drops and goes back). */
const MODEL_JAW_OPEN = 0.78;
/** How far the head tips back while the mouth is open, so the camera above sees into it, in radians. */
const MODEL_HEAD_TOSS = 0.3;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const JAW_TURN = new THREE.Quaternion();
const HELD_HEIGHT = 2.75;
const HELD_SIZE = 0.2;
const HELD_COLOR = { crate: 0xb5803c, orb: 0x6a8cff, ally: 0xffffff, companion: 0xaeeaff } as const;
const SWING_TIME = 0.22;
/** The weapon's glow (render/weaponGlow.ts) is its basic attack's colour, this much of the way to white. */
const GLOW_WHITE = new THREE.Color(0xffffff);
/** A roll tumbles the body about this height (the middle of it), and how fast: slower while it spins up, then with the ground. */
const TUMBLE_HEIGHT = 0.95;
const TUMBLE_SPIN = 14;
const TUMBLE_ROLL = 26;
/**
 * A companion that rolls as a ball (the Boulder, the Kimchi Jar) turns over about its own middle, about the axis across
 * the way it rolls (up × its velocity), as far as its edge runs along the floor. The turn takes a new way within about
 * 1/ROLL_GRIP s, so a bounce eases round instead of snapping; stopped, it turns on a little (fading at ROLL_COAST) while
 * it settles back upright, facing the way it went (ROLL_SETTLE). A knock (a bounce, a blow, a stop against something
 * at more than HARD_STOP m/s) squashes it on a spring, as hard as KNOCK_FULL m/s would.
 */
const ROLL_GRIP = 18;
const ROLL_COAST = 5;
const ROLL_SETTLE = 7;
const HARD_STOP = 8;
const KNOCK_FULL = 16;
const SQUASH = { stiff: 260, damp: 13, kick: 2.2, max: 0.2, step: 1 / 60 };
/** Where its middle is above the floor, and its radius for the turn (m). */
// The Kimchi Jar is built about its middle too, to tumble on in the air, but it never rolls: its own branch turns it.
const BALLS: Partial<Record<string, { middle: number; radius: number }>> = { boulder: { middle: 0.7, radius: 0.7 }, kimchiJar: { middle: 0.45, radius: 0.45 } };
const UP = new THREE.Vector3(0, 1, 0);
const ROLL_AXIS = new THREE.Vector3();
const ROLL_TURN = new THREE.Quaternion();
const ROLL_REST = new THREE.Quaternion();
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

/** Which of a champion's actions `ChampionView.animate` is drawing a clip for. */
export type ActionField = "cast" | "leap" | "channel" | "dash" | "brace" | "roll" | "bristle" | "scurry" | "counter" | "melt" | "maw" | "possess";

/**
 * An action as the clip sees it from frame to frame. An online match rebuilds the whole state from every snapshot
 * (ADR 0051), so the same wind-up is a new object twenty times a second: it is told apart from the next one by what
 * it is and by its clock, never by the object.
 */
export interface ActionMark {
  readonly field: ActionField;
  readonly slot: AbilitySlot | null;
  /** A roll’s spin and run stay one action; possession’s lunge and exit are separate actions. */
  readonly phase: "spin" | "go" | "lunge" | "out" | "in" | null;
  /** Seconds left (a leap counts up: its time gone, negated), so it only runs down while the action lasts. */
  readonly left: number;
}

/** How far an action's clock may move back and still be the same action: a snapshot's correction of a few ticks. */
const RESTART_SLACK = 0.1;

export function actionMark(u: ChampionUnit, action: object | null): ActionMark | null {
  if (!action) return null;
  if (action === u.cast) return { field: "cast", slot: u.cast.slot, phase: null, left: u.cast.time };
  if (action === u.leap) return { field: "leap", slot: u.leap.slot, phase: null, left: -u.leap.t };
  if (action === u.channel) return { field: "channel", slot: u.channel.slot, phase: null, left: u.channel.time };
  if (action === u.dash) return { field: "dash", slot: u.dash.slot, phase: null, left: u.dash.time };
  if (action === u.brace) return { field: "brace", slot: u.brace.slot, phase: null, left: u.brace.time };
  if (action === u.roll) return { field: "roll", slot: u.roll.slot, phase: u.roll.phase, left: u.roll.time };
  if (action === u.scurry) return { field: "scurry", slot: u.scurry.slot, phase: null, left: u.scurry.time };
  if (action === u.melt) return { field: "melt", slot: u.melt.slot, phase: null, left: u.melt.time };
  if (action === u.possess) return { field: "possess", slot: u.possess.slot, phase: u.possess.phase, left: u.possess.time };
  if (action === u.maw) return { field: "maw", slot: u.maw.slot, phase: null, left: u.maw.time };
  const counter = statusOf(u, "counter");
  if (counter && action === counter) return { field: "counter", slot: counter.slot, phase: null, left: counter.time };
  const s = action as { time: number; slot: AbilitySlot | null };
  return { field: "bristle", slot: s.slot, phase: null, left: s.time };
}

/** `next` goes on from `prev` (seen the frame before): the same kind of action on the same button, not begun again. */
export function sameAction(prev: ActionMark | null, next: ActionMark | null): boolean {
  if (!prev || !next) return prev === next;
  if (prev.field !== next.field || prev.slot !== next.slot) return false;
  if (prev.phase === "spin" && next.phase === "go") return true;
  return prev.phase === next.phase && next.left <= prev.left + RESTART_SLACK;
}
/** The Tadpole: how high it drifts, its own bubble, and the bubble closed round its host while it rides. */
const TADPOLE_HEIGHT = 1.25;
const TADPOLE_BUBBLE = 0.5;
const TADPOLE_RIDE_BUBBLE = 1.5;
/** Where a champion's head is, for what circles it (the signs of its statuses, statusMarks.ts). */
const HEAD_HEIGHT = 2.1;
/** The same for a companion: one that walks, and one that flies (its body hangs at 1.8 m). */
const COMPANION_HEAD = 1.2;
const COMPANION_HEAD_FLYING = 2.2;
const DUST_A = rgb("#cbb89a");
const DUST_B = rgb("#5a4a35");
const EMBER_COL = rgb(EMBER_A);
const EMBER_COL2 = rgb(EMBER_B);
/** The flame a doom's candle and her Votives burn in: her Hex Candle's, as the candles on her model do. */
const WICK_FLAME = getChampion("wick").abilities.secondary?.color ?? "#ffb347";
/** A candle of unit height standing on its base (scaled to what is left of it). */
const CANDLE_GEO = share(new THREE.CylinderGeometry(0.085, 0.1, 1, 8).translate(0, 0.5, 0));
/** How fast a champion sinks into a puddle and rises out of it (MeltAbility), and how flat and wide the puddle is. */
const MELT_RATE = 16;
const MELT_FLAT = 0.9;
const MELT_SPREAD = 0.55;

type Mats = THREE.MeshToonMaterial[];

/** A body that died in sudden death's void: it lies this long as it fell, then melts away over this long. */
const VOID_MELT_DELAY = 0.35;
const VOID_MELT_TIME = 1.3;

function builder(body: THREE.Object3D, mats: Mats) {
  const M = (color: number) => {
    const m = toon(color, null, "thing", false);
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

/** A model's head tipped back while its mouth is open: the turn its clip gave it, and the turn it was set to. */
interface HeadToss {
  bone: THREE.Object3D;
  base: THREE.Quaternion;
  set: THREE.Quaternion;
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
  /** A mouth on an animated model: the bone of the throat pouch under it, swollen while the mouth is full. */
  throat?: THREE.Object3D;
  /** A mouth on an animated model: its `Jaw` bone and the turn its clips key it at, opened from there. */
  jawBone?: { bone: THREE.Object3D; rest: THREE.Quaternion; head?: HeadToss };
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
  // Moss green, weathered stone and bronze: Krom's palette (docs/ART_STYLE.md §3). Broad and square, like a tower.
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
  // Umber fur, bone quills with venom-magenta tips, a dark snout: Hystrix's palette. A round, upright porcupine: from above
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
  // Patina over brass and a canvas duster: Tala's palette, and her portrait's design: a brass automaton in the shape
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
  // After her portrait (assets/art/portraits/feint.webp, the owner's pick): a harlequin in black and white, one leg and
  // one arm of each, a chrome half mask over the right side of her face, short black hair with one white sweep, and a
  // cape of magpie feathers standing out round her shoulders (the silhouette from above). Feather darts fanned in the
  // throwing hand. Her doubles are drawn with this same model (GameView), so nothing on it may differ between two.
  const white = M(0xe9eef5);
  const ink = M(0x1b1b22);
  const sheen = M(0x4a3470);
  const skin = M(0xe6b89a);
  const chrome = M(0xc9d2dc);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.13, 0.66, 0);
    body.add(leg);
    limb(leg, sx < 0 ? ink : white, V(0, 0, 0), V(0, -0.6, 0.02), 0.08, 0.05);
    add(G.box, sx < 0 ? white : ink, 0, -0.63, 0.07, [0.1, 0.06, 0.2], leg);
    legs.push(leg);
  }
  // The motley: a white bodice with a black half and two diamonds down the front.
  add(G.sphere, white, 0, 1.08, 0, [0.25, 0.38, 0.19]);
  add(G.sphere, ink, -0.09, 1.08, -0.01, [0.18, 0.37, 0.19]);
  for (const y of [0.92, 1.16]) add(G.box, ink, 0.1, y, 0.17, [0.1, 0.1, 0.03]).rotation.z = Math.PI / 4;
  // The feather cape: a ring of feathers lying out from the shoulders, longest down the back, open at the front.
  for (let i = 0; i < 11; i++) {
    const a = Math.PI * (0.32 + (i / 10) * 1.36);
    const back = 1 - Math.abs(i - 5) / 5;
    const feather = add(G.sphere, [ink, white, sheen][i % 3]!, Math.sin(a) * 0.34, 1.38 - back * 0.1, Math.cos(a) * 0.34, [0.09, 0.03, 0.2 + back * 0.16]);
    feather.rotation.set(0.5, a, 0, "YXZ");
  }
  // A high collar standing behind the neck, and the clasp of the cape.
  add(G.box, white, 0, 1.52, -0.14, [0.44, 0.22, 0.04]).rotation.x = -0.3;
  add(G.sphere, chrome, 0, 1.4, 0.2, [0.05, 0.05, 0.03]);
  // The head: black hair, a white sweep over the masked side, the chrome half mask, a black diamond over the other eye.
  add(G.sphere, skin, 0, 1.7, 0.03, [0.19, 0.22, 0.19]);
  add(G.sphere, ink, -0.03, 1.78, -0.04, [0.22, 0.2, 0.22]);
  add(G.sphere, white, 0.1, 1.83, 0.02, [0.14, 0.15, 0.19]);
  add(G.sphere, chrome, 0.08, 1.69, 0.13, [0.1, 0.15, 0.09]);
  add(G.box, ink, -0.08, 1.72, 0.2, [0.06, 0.06, 0.02]).rotation.z = Math.PI / 4;
  // The left arm at her side, a hand mirror in it.
  limb(body, ink, V(-0.3, 1.36, 0.02), V(-0.36, 1.02, 0.2), 0.055, 0.04);
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 12), chrome, -0.36, 1.08, 0.3).rotation.x = Math.PI / 2;
  // The throwing arm, three feather darts fanned in its hand.
  const arm = new THREE.Group();
  arm.position.set(0.3, 1.36, 0.02);
  body.add(arm);
  limb(arm, white, V(0, 0, 0), V(0.06, -0.12, 0.34), 0.055, 0.04);
  for (const [dx, mat] of [[-0.08, ink], [0, white], [0.08, ink]] as const) limb(arm, mat, V(0.06, -0.12, 0.34), V(0.06 + dx * 2.2, -0.04, 0.84), 0.035, 0.006);
  return { arm, legs, focus: new THREE.Vector3(0.06, -0.06, 0.6), swingAxis: "x" };
}

function buildGulp(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // After his portrait (assets/art/portraits/gulp.webp, the owner's pick): a squat toad, wider than he is tall, cobalt
  // with black blotches over a cream belly and throat, two heavy-lidded eyes on top of a head that is mostly mouth, a
  // studded nickel collar. The jaw drops when the mouth opens and the cheeks puff when it is full: what he holds is
  // the kit, so it has to show.
  const skin = M(0x3f6fe8);
  const dark = M(0x1a2a66);
  const blotch = M(0x141a33);
  const belly = M(0xf0e2c0);
  const tongue = M(0x7d9bff);
  const nickel = M(0x9a9da3);
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.44, 0.3, -0.12);
    body.add(leg);
    add(G.sphere, skin, 0, -0.06, 0, [0.22, 0.2, 0.3], leg);
    add(G.sphere, dark, sx * 0.04, -0.24, 0.2, [0.16, 0.06, 0.24], leg);
    add(G.sphere, blotch, sx * 0.06, 0.1, -0.06, [0.1, 0.05, 0.12], leg);
    legs.push(leg);
    // The front feet, planted.
    add(G.sphere, skin, sx * 0.3, 0.12, 0.42, [0.13, 0.1, 0.18]);
  }
  add(G.sphere, skin, 0, 0.62, -0.05, [0.62, 0.5, 0.6]);
  add(G.sphere, belly, 0, 0.52, 0.14, [0.5, 0.4, 0.5]);
  // The collar: a nickel band round him under the jaw, a ring hanging at its front.
  add(new THREE.TorusGeometry(0.57, 0.06, 6, 22), nickel, 0, 0.86, 0).rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.08, 0.025, 6, 12), nickel, 0, 0.78, 0.6);
  // The upper half of the head stays; the jaw under it is hinged at the back.
  add(G.sphere, skin, 0, 1.12, 0.12, [0.54, 0.24, 0.5]);
  // Black blotches over his back and head: what the camera sees of him.
  for (const [x, y, z, r] of [[0.22, 1.3, -0.08, 0.1], [-0.26, 1.27, 0.0, 0.08], [0.0, 1.33, -0.22, 0.09], [0.34, 0.98, -0.34, 0.11], [-0.3, 1.0, -0.36, 0.12], [0.02, 0.98, -0.52, 0.1], [-0.46, 0.78, -0.16, 0.08], [0.48, 0.76, -0.1, 0.08]] as const) {
    add(G.sphere, blotch, x, y, z, [r, r * 0.45, r]);
  }
  for (const sx of [-1, 1]) {
    add(G.sphere, skin, sx * 0.27, 1.36, 0.12, [0.16, 0.16, 0.16]);
    add(G.sphere, M(0xf2e3b0), sx * 0.28, 1.39, 0.23, [0.09, 0.07, 0.06]);
    add(G.sphere, M(0x16181f), sx * 0.28, 1.39, 0.28, [0.04, 0.05, 0.03]);
    add(G.sphere, dark, sx * 0.3, 0.86, -0.38, [0.12, 0.1, 0.12]);
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, 1.02, -0.24);
  body.add(jaw);
  add(G.sphere, belly, 0, -0.07, 0.38, [0.52, 0.15, 0.48], jaw);
  add(G.sphere, tongue, 0, 0, 0.4, [0.42, 0.05, 0.38], jaw);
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
  // After her portrait (assets/art/portraits/wick.webp, the owner's pick): not a woman in a hat but a hunched heap of
  // melted ivory candles, drips running down her, under a tall crooked oxblood witch's hat and a ragged shawl. Stubs
  // of candles burn on her shoulders and round the hat's brim; two flames for eyes. From above the hat, its ring of
  // flames and the pale mound under it are the silhouette.
  const wax = M(0xf3e3b3);
  const drip = M(0xe2cf98);
  const wine = M(0x7a1f33);
  const dusk = M(0x561424);
  const tin = M(0x54525a);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const flame = (x: number, y: number, z: number, s = 0.05, parent?: THREE.Object3D) => add(G.sphere, basic(0xfff3c4), x, y, z, [s, s * 1.7, s], parent);
  // The heap: a wide skirt of pooled wax, a lumpy mound over it, a hunched back.
  add(new THREE.CylinderGeometry(0.34, 0.6, 0.5, 12), wax, 0, 0.25, 0);
  add(G.sphere, wax, 0, 0.74, -0.02, [0.46, 0.48, 0.42]);
  add(G.sphere, wax, 0, 1.2, -0.06, [0.4, 0.34, 0.36]);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.3;
    add(G.sphere, drip, Math.sin(a) * (0.42 + (i % 2) * 0.1), 0.36 + (i % 3) * 0.2, Math.cos(a) * (0.4 + (i % 2) * 0.1), [0.07, 0.16 + (i % 3) * 0.05, 0.07]);
  }
  // The shawl over the shoulders and the belt with the snuffer's bell.
  add(G.sphere, wine, 0, 1.28, -0.04, [0.47, 0.2, 0.42]);
  add(new THREE.TorusGeometry(0.44, 0.04, 6, 16), tin, 0, 0.9, 0).rotation.x = Math.PI / 2;
  add(G.cone, tin, 0.2, 0.74, 0.4, [0.08, 0.14, 0.08]);
  // Candle stubs on the shoulders, each with its flame.
  for (const [x, y, z, h] of [[-0.36, 1.42, 0.02, 0.2], [0.38, 1.4, -0.06, 0.16], [-0.22, 1.44, -0.3, 0.14], [0.2, 1.42, -0.32, 0.18]] as const) {
    add(new THREE.CylinderGeometry(0.055, 0.07, h, 8), wax, x, y + h / 2, z);
    flame(x, y + h + 0.07, z);
  }
  // The face: a half-melted mask, two hollow eyes with a flame in each, a crooked grin.
  add(G.sphere, wax, 0, 1.6, 0.08, [0.22, 0.24, 0.21]);
  for (const sx of [-1, 1]) {
    add(G.sphere, M(0x2a1418), sx * 0.08, 1.64, 0.25, [0.05, 0.06, 0.03]);
    flame(sx * 0.08, 1.64, 0.28, 0.022);
    add(G.sphere, drip, sx * 0.14, 1.46, 0.2, [0.04, 0.1, 0.04]);
  }
  add(G.box, M(0x2a1418), 0, 1.52, 0.27, [0.16, 0.025, 0.02]).rotation.z = 0.15;
  // The hat: a wide ragged brim, a tall crown bent over to one side, a studded band, candles round the brim.
  add(new THREE.CylinderGeometry(0.6, 0.64, 0.05, 9), wine, 0, 1.82, 0);
  add(new THREE.CylinderGeometry(0.2, 0.3, 0.3, 10), dusk, 0, 1.98, -0.02);
  add(new THREE.TorusGeometry(0.29, 0.035, 6, 14), tin, 0, 1.88, -0.02).rotation.x = Math.PI / 2;
  limb(body, dusk, V(0, 2.1, -0.02), V(0.14, 2.46, -0.12), 0.2, 0.1);
  limb(body, wine, V(0.14, 2.46, -0.12), V(0.42, 2.6, -0.34), 0.1, 0.02);
  for (const a of [0.9, 2.2, 3.6, 5.1]) {
    const x = Math.sin(a) * 0.46;
    const z = Math.cos(a) * 0.46;
    add(new THREE.CylinderGeometry(0.045, 0.055, 0.12, 8), wax, x, 1.9, z);
    flame(x, 2.02, z, 0.04);
  }
  // The flame that breathes and sheds motes (the gem): the tallest candle, at the front of the brim.
  add(new THREE.CylinderGeometry(0.05, 0.065, 0.18, 8), wax, -0.12, 1.94, 0.44);
  const gem = new THREE.Mesh(G.sphere, basic(0xffe9a8));
  gem.scale.setScalar(0.1);
  gem.position.set(-0.12, 2.12, 0.44);
  body.add(gem);
  // The left hand dangles a little wax doll on a string; the right arm, long dripping fingers, pinches a flame out.
  limb(body, wax, V(-0.4, 1.24, 0.06), V(-0.46, 0.96, 0.34), 0.07, 0.05);
  limb(body, tin, V(-0.46, 0.96, 0.34), V(-0.46, 0.74, 0.36), 0.008, 0.008);
  add(G.sphere, wax, -0.46, 0.66, 0.36, [0.06, 0.1, 0.05]);
  add(G.sphere, wax, -0.46, 0.79, 0.36, [0.045, 0.045, 0.045]);
  const arm = new THREE.Group();
  arm.position.set(0.4, 1.26, 0.06);
  body.add(arm);
  limb(arm, wax, V(0, 0, 0), V(0.04, 0.02, 0.36), 0.07, 0.05);
  for (const dx of [-0.04, 0.04]) limb(arm, drip, V(0.04, 0.02, 0.36), V(0.04 + dx, 0.12, 0.5), 0.025, 0.01);
  flame(0.04, 0.2, 0.52, 0.04, arm);
  return { arm, gem, focus: new THREE.Vector3(0.04, 0.2, 0.52), swingAxis: "x" };
}

function buildLatch(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // After his portrait (assets/art/portraits/latch.webp, the owner's pick): not a spider but a wiry man dressed as one.
  // A hood and mantle of tawny fur with soot-black bands, a bone mask with the eight eyes of a jumping spider (two of
  // them huge), a black suit crossed with pale wrappings, silk rope wound round his waist and coiled at his hip,
  // curved bone hooks on his forearms. From above the banded hood and mantle and the hooked arms are the silhouette.
  const fur = M(0xc7a36a);
  const soot = M(0x1f1a14);
  const bone = M(0xf0e6d2);
  const silk = M(0xe9dfc8);
  const skin = M(0xd9a27e);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.14, 0.66, 0);
    body.add(leg);
    limb(leg, soot, V(0, 0, 0), V(0, -0.6, 0.03), 0.09, 0.06);
    add(G.box, silk, 0, -0.44, 0.03, [0.15, 0.12, 0.15], leg);
    add(G.box, soot, 0, -0.63, 0.08, [0.11, 0.06, 0.22], leg);
    legs.push(leg);
  }
  // The suit, crossed with wrappings, and the rope wound round the waist with a coil at the hip.
  add(G.sphere, soot, 0, 1.08, 0, [0.27, 0.4, 0.2]);
  for (const s of [-1, 1]) add(G.box, silk, 0, 1.12, 0.17, [0.5, 0.045, 0.03]).rotation.z = s * 0.7;
  for (const y of [0.74, 0.8]) add(new THREE.TorusGeometry(0.25, 0.03, 6, 16), silk, 0, y, 0).rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.13, 0.04, 6, 14), silk, -0.3, 0.72, 0.1).rotation.y = Math.PI / 2;
  // The mantle: fur over both shoulders and down the back, banded.
  for (const sx of [-1, 1]) {
    add(G.sphere, fur, sx * 0.3, 1.4, -0.04, [0.24, 0.16, 0.26]);
    add(G.sphere, soot, sx * 0.3, 1.4, -0.04, [0.25, 0.17, 0.045]);
    add(G.sphere, soot, sx * 0.3, 1.4, -0.2, [0.19, 0.13, 0.04]);
  }
  add(G.sphere, fur, 0, 1.3, -0.2, [0.36, 0.26, 0.2]);
  add(G.sphere, soot, 0, 1.3, -0.26, [0.3, 0.22, 0.04]);
  // The hood, banded across the top, and the bone mask under its brow with the eyes of a jumping spider.
  add(G.sphere, fur, 0, 1.76, -0.02, [0.27, 0.27, 0.27]);
  for (const z of [-0.16, -0.02, 0.12]) {
    const k = Math.sqrt(1 - ((z + 0.02) / 0.27) ** 2) * 0.285;
    add(G.sphere, soot, 0, 1.76, z, [k, k, 0.035]);
  }
  add(G.sphere, skin, 0, 1.62, 0.12, [0.15, 0.13, 0.13]);
  add(G.sphere, bone, 0, 1.74, 0.17, [0.17, 0.13, 0.12]);
  for (const sx of [-1, 1]) {
    add(G.sphere, soot, sx * 0.065, 1.75, 0.27, [0.05, 0.05, 0.03]);
    add(G.sphere, soot, sx * 0.14, 1.78, 0.22, [0.022, 0.022, 0.02]);
    add(G.sphere, soot, sx * 0.05, 1.83, 0.24, [0.016, 0.016, 0.014]);
  }
  // The left arm: wrapped to the elbow, hooks on the forearm, a hand on the coil.
  limb(body, skin, V(-0.34, 1.34, 0.02), V(-0.4, 1.04, 0.16), 0.06, 0.05);
  limb(body, silk, V(-0.4, 1.04, 0.16), V(-0.34, 0.8, 0.2), 0.055, 0.045);
  limb(body, bone, V(-0.42, 0.98, 0.18), V(-0.58, 0.9, 0.3), 0.025, 0.004);
  // The right arm (the one that swings): wrapped, two hooks curving forward off the forearm, their tips the gem.
  const arm = new THREE.Group();
  arm.position.set(0.34, 1.34, 0.02);
  body.add(arm);
  limb(arm, skin, V(0, 0, 0), V(0.04, -0.14, 0.2), 0.06, 0.05);
  limb(arm, silk, V(0.04, -0.14, 0.2), V(0.06, -0.16, 0.46), 0.055, 0.045);
  for (const dx of [-0.05, 0.07]) {
    limb(arm, bone, V(0.06 + dx, -0.12, 0.34), V(0.06 + dx * 2, 0.0, 0.56), 0.03, 0.012);
    limb(arm, bone, V(0.06 + dx * 2, 0.0, 0.56), V(0.06 + dx * 1.4, -0.1, 0.7), 0.012, 0.003);
  }
  const gem = new THREE.Mesh(G.sphere, basic(0xf0e6d2));
  gem.scale.setScalar(0.04);
  gem.position.set(0.1, -0.1, 0.7);
  arm.add(gem);
  return { arm, gem, legs, focus: new THREE.Vector3(0.1, -0.1, 0.7), swingAxis: "x" };
}

function buildFold(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // After the portrait (assets/art/portraits/fold.webp, the owner's pick): a figure folded out of paper, all flat faces
  // and sharp creases, with no person inside. A long neck and a head folded like a paper crane's, its beak forward and
  // a crest curling back; a pleated robe in peach and cream with a charcoal sash and black lacquer clasps; sleeves
  // that are folded wings. From above the pointed head, the wide angular sleeves and the pleats are the silhouette.
  const paper = M(0xffb6a3);
  const sheet = M(0xfff0e2);
  const crease = M(0xd98474);
  const ink = M(0x4a4550);
  const lacquer = M(0x1d1a1c);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // The robe: six pleats to the floor, a hem, the sash and its long end down the front.
  add(new THREE.CylinderGeometry(0.18, 0.58, 1.05, 6), paper, 0, 0.55, 0);
  add(new THREE.CylinderGeometry(0.2, 0.6, 0.12, 6), sheet, 0, 0.1, 0);
  add(new THREE.CylinderGeometry(0.24, 0.26, 0.14, 6), ink, 0, 1.04, 0);
  add(G.box, ink, 0.06, 0.62, 0.3, [0.14, 0.8, 0.03]).rotation.x = -0.36;
  // The bodice: a folded collar crossed over the chest, two clasps down it.
  add(new THREE.CylinderGeometry(0.34, 0.16, 0.5, 4), sheet, 0, 1.32, 0).rotation.y = Math.PI / 4;
  add(G.box, paper, -0.08, 1.34, 0.12, [0.3, 0.42, 0.05]).rotation.z = 0.5;
  for (const y of [1.2, 1.38]) add(G.box, lacquer, 0.06, y, 0.2, [0.12, 0.05, 0.04]);
  // The sleeves: folded wings standing out and back from the shoulders, a second fold under each.
  for (const sx of [-1, 1]) {
    const wing = add(new THREE.ConeGeometry(0.3, 0.74, 4), paper, sx * 0.46, 1.26, -0.08, [1, 1, 0.4]);
    wing.rotation.set(0.2, 0, -sx * 2.1);
    const under = add(new THREE.ConeGeometry(0.22, 0.56, 4), sheet, sx * 0.4, 1.04, -0.02, [1, 1, 0.4]);
    under.rotation.set(0.1, 0, -sx * 2.5);
  }
  // The neck and the crane's head: a long folded beak forward and down, a crest folded back over it, an ink-dot eye.
  limb(body, sheet, V(0, 1.5, 0), V(0, 1.86, 0.04), 0.07, 0.045);
  const head = add(new THREE.ConeGeometry(0.13, 0.56, 4), sheet, 0, 1.92, 0.2, [1, 1, 0.7]);
  head.rotation.x = Math.PI / 2 + 0.35;
  add(new THREE.ConeGeometry(0.12, 0.3, 4), paper, 0, 2.04, 0.02, [0.8, 1, 1]).rotation.x = -0.5;
  limb(body, paper, V(0, 2.1, -0.04), V(0, 2.34, -0.3), 0.07, 0.03);
  limb(body, sheet, V(0, 2.34, -0.3), V(0, 2.26, -0.5), 0.045, 0.006);
  for (const sx of [-1, 1]) add(G.sphere, lacquer, sx * 0.075, 1.97, 0.1, [0.02, 0.025, 0.02]);
  // The off hand: long pointed fingers of folded paper, held up.
  const off = new THREE.Group();
  off.position.set(-0.42, 1.2, 0.14);
  body.add(off);
  add(G.box, sheet, 0, -0.1, 0.16, [0.07, 0.3, 0.07], off).rotation.x = -0.6;
  for (const dx of [-0.05, 0, 0.05]) limb(off, sheet, V(dx, 0.02, 0.26), V(dx * 2, 0.2, 0.36), 0.018, 0.004);
  const arm = new THREE.Group();
  arm.position.set(0.42, 1.2, 0.12);
  body.add(arm);
  add(G.box, sheet, 0, -0.08, 0.2, [0.07, 0.07, 0.42], arm);
  // The sheet in the hand: a square of paper on its corner, one fold across it.
  const leaf = add(G.box, sheet, 0, -0.04, 0.5, [0.34, 0.34, 0.02], arm);
  leaf.rotation.z = Math.PI / 4;
  add(G.box, crease, 0, -0.04, 0.515, [0.46, 0.025, 0.012], arm);
  return { arm, focus: new THREE.Vector3(0, -0.04, 0.52), swingAxis: "x" };
}

function buildTrill(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // After the portrait (assets/art/portraits/trill.webp, the owner's pick): a cricket upright with a fiddle, glossy
  // black, in a royal violet tailcoat over a cream cravat and waistcoat. From above the silhouette is the two very
  // long antennae swept back, the coat's two tails down the back, the big bent hind legs out to the sides, and the
  // fiddle held under the chin with the bow across it (the bow arm is the one that swings).
  const chitin = M(0x221d2a);
  const violet = M(0x7a3fd6);
  const lining = M(0x54289c);
  const cream = M(0xf2e6c8);
  const wood = M(0xc98a6a);
  const rose = M(0xe0a48c);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Two thin walking legs, each a hip group so they can stride.
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.14, 0.62, 0.02);
    body.add(leg);
    limb(leg, violet, V(0, 0, 0), V(0, -0.3, 0.02), 0.07, 0.055);
    limb(leg, chitin, V(0, -0.3, 0.02), V(0, -0.58, 0.04), 0.045, 0.035);
    add(G.sphere, chitin, 0, -0.6, 0.09, [0.07, 0.04, 0.12], leg);
    legs.push(leg);
    // The jumping legs: a thick thigh up and back to a high knee, a thin shank down to the floor.
    limb(body, chitin, V(sx * 0.22, 0.72, -0.08), V(sx * 0.52, 1.18, -0.3), 0.11, 0.06);
    limb(body, chitin, V(sx * 0.52, 1.18, -0.3), V(sx * 0.58, 0.06, -0.16), 0.045, 0.03);
  }
  // The coat: buttoned over the waist, wide at the shoulders with a standing collar, two long tails down the back.
  add(G.sphere, violet, 0, 0.88, -0.04, [0.3, 0.36, 0.3]);
  add(G.sphere, violet, 0, 1.3, 0, [0.32, 0.25, 0.27]);
  add(G.box, lining, 0, 1.5, -0.14, [0.46, 0.16, 0.04]).rotation.x = -0.35;
  for (const sx of [-1, 1]) {
    const tail = add(G.sphere, sx < 0 ? violet : lining, sx * 0.13, 0.84, -0.36, [0.16, 0.52, 0.05]);
    tail.rotation.x = 0.3;
    tail.rotation.z = sx * 0.14;
  }
  // The waistcoat and the cravat: cream down the front, a rose-gold pin at the throat.
  add(G.sphere, cream, 0, 1.0, 0.16, [0.17, 0.3, 0.14]);
  add(G.sphere, cream, 0, 1.4, 0.2, [0.17, 0.13, 0.1]);
  add(G.sphere, rose, 0, 1.46, 0.29, [0.035, 0.045, 0.03]);
  // A narrow black head, two big pale eyes, and the antennae sweeping up and far back.
  add(G.sphere, chitin, 0, 1.72, 0.05, [0.18, 0.2, 0.21]);
  for (const sx of [-1, 1]) {
    add(G.sphere, basic(0xf2e6c8), sx * 0.1, 1.76, 0.18, [0.07, 0.075, 0.05]);
    add(G.sphere, chitin, sx * 0.09, 1.75, 0.225, [0.03, 0.04, 0.02]);
    limb(body, chitin, V(sx * 0.07, 1.86, 0.1), V(sx * 0.32, 2.4, -0.08), 0.018, 0.013);
    limb(body, chitin, V(sx * 0.32, 2.4, -0.08), V(sx * 0.56, 2.5, -0.78), 0.013, 0.005);
  }
  // The fiddle under the chin, on the left shoulder, its neck out along the left arm.
  const fiddle = new THREE.Group();
  fiddle.position.set(-0.2, 1.46, 0.26);
  fiddle.rotation.set(-0.2, 0.5, 0.25);
  body.add(fiddle);
  add(G.sphere, wood, 0, 0, 0, [0.15, 0.05, 0.22], fiddle);
  add(G.box, chitin, 0, 0.02, 0.32, [0.045, 0.035, 0.3], fiddle);
  limb(body, violet, V(-0.3, 1.36, 0.02), V(-0.38, 1.35, 0.3), 0.06, 0.05);
  limb(body, chitin, V(-0.38, 1.35, 0.3), V(-0.42, 1.34, 0.5), 0.04, 0.03);
  // The bow arm (the swing arm): the bow lies across the fiddle, a bead of rosin light at its tip.
  const arm = new THREE.Group();
  arm.position.set(0.32, 1.38, 0.04);
  body.add(arm);
  limb(arm, violet, V(0, 0, 0), V(-0.05, 0.02, 0.2), 0.06, 0.05);
  limb(arm, chitin, V(-0.05, 0.02, 0.2), V(-0.08, 0.04, 0.34), 0.04, 0.03);
  limb(arm, rose, V(-0.62, 0.16, 0.18), V(0.12, 0.02, 0.44), 0.014, 0.014);
  const gem = new THREE.Mesh(G.sphere, basic(0xf3e2a8));
  gem.scale.setScalar(0.05);
  gem.position.set(-0.62, 0.16, 0.18);
  arm.add(gem);
  return { arm, gem, legs, focus: new THREE.Vector3(-0.62, 0.16, 0.18), swingAxis: "x" };
}

function buildHaul(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  // After his portrait (assets/art/portraits/haul.webp, the owner's pick): a walrus upright, a great pear of slate
  // blue-grey hide, a broad muzzle with a bristling white moustache and two very long tusks, under a tar-black
  // sou'wester; an open oilskin coat, a coil of hemp rope across his chest, the barbed harpoon and a rusted anchor on
  // a chain slung across his back, the gaff in his right flipper. From above the hat's brim, the tusks and moustache,
  // the anchor and the long pole are the silhouette.
  const hide = M(0x7f9bb0);
  const belly = M(0xa9bfcc);
  const ivory = M(0xf1ead6);
  const tar = M(0x23252c);
  const rust = M(0x8a5a3c);
  const rope = M(0xb9a27a);
  const wood = M(0x5a4634);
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
  // The body and the belly, the open coat over the back and both sides, the shoulders rolling into a thick neck.
  add(G.sphere, hide, 0, 0.86, 0.04, [0.6, 0.7, 0.56]);
  add(G.sphere, belly, 0, 0.8, 0.18, [0.46, 0.56, 0.46]);
  // (The coat hangs open and has slipped off his shoulders: from above the slate hide of his neck and shoulders shows.)
  add(G.sphere, tar, 0, 0.74, -0.16, [0.66, 0.6, 0.5]);
  for (const sx of [-1, 1]) add(G.sphere, tar, sx * 0.48, 0.74, 0.1, [0.2, 0.52, 0.34]);
  add(G.sphere, hide, 0, 1.42, 0.02, [0.46, 0.34, 0.42]);
  for (const sx of [-1, 1]) add(G.box, belly, sx * 0.3, 1.34, 0.3, [0.05, 0.3, 0.04]).rotation.z = sx * 0.3;
  // The head: a muzzle, two small eyes under the brim, the moustache bristling out to both sides, the tusks.
  add(G.sphere, hide, 0, 1.76, 0.08, [0.27, 0.25, 0.27]);
  add(G.sphere, hide, 0, 1.68, 0.28, [0.23, 0.15, 0.14]);
  for (const sx of [-1, 1]) {
    add(G.sphere, tar, sx * 0.11, 1.83, 0.28, [0.03, 0.03, 0.025]);
    add(G.sphere, ivory, sx * 0.17, 1.64, 0.32, [0.17, 0.09, 0.1]).rotation.z = -sx * 0.4;
    limb(body, ivory, V(sx * 0.09, 1.62, 0.36), V(sx * 0.13, 1.08, 0.52), 0.06, 0.018);
  }
  // The sou'wester: a dome and a brim that dips at the back.
  add(G.sphere, tar, 0, 1.96, 0.03, [0.27, 0.16, 0.27]);
  add(new THREE.CylinderGeometry(0.33, 0.35, 0.04, 16), tar, 0, 1.9, -0.05).rotation.x = -0.14;
  // The coil of line across the chest, the harpoon across his back with its barbs, the anchor on its chain.
  add(new THREE.TorusGeometry(0.4, 0.055, 6, 18), rope, -0.06, 1.2, 0.04).rotation.set(1.2, 0, 0.6);
  limb(body, wood, V(-0.56, 0.6, -0.5), V(0.44, 2.0, -0.5), 0.035, 0.03);
  limb(body, rust, V(0.44, 2.0, -0.5), V(0.62, 2.26, -0.5), 0.075, 0.005);
  for (const s of [-1, 1]) limb(body, rust, V(0.5, 2.09, -0.5), V(0.5 + s * 0.12 - 0.04, 2.0 - s * 0.03, -0.5), 0.02, 0.004);
  limb(body, rust, V(0.3, 1.5, -0.54), V(0.36, 0.78, -0.6), 0.05, 0.05);
  const fluke = add(new THREE.TorusGeometry(0.24, 0.045, 6, 12, Math.PI), rust, 0.36, 0.8, -0.6);
  fluke.rotation.z = Math.PI;
  add(new THREE.TorusGeometry(0.08, 0.025, 6, 10), rust, 0.29, 1.56, -0.54);
  limb(body, hide, V(-0.56, 1.36, 0.05), V(-0.74, 0.86, 0.16), 0.13, 0.08);
  // The right flipper and the gaff in it (the swing arm): a pole with an iron hook at its end.
  const arm = new THREE.Group();
  arm.position.set(0.6, 1.26, 0.08);
  body.add(arm);
  limb(arm, hide, V(0, 0, 0), V(0.06, -0.2, 0.34), 0.13, 0.09);
  add(G.sphere, tar, 0.03, -0.1, 0.16, [0.15, 0.13, 0.08], arm);
  limb(arm, wood, V(0.06, -0.2, 0.1), V(0.06, -0.2, 1.6), 0.04, 0.035);
  const hook = add(new THREE.TorusGeometry(0.15, 0.03, 6, 10, Math.PI * 1.25), rust, 0.06, -0.05, 1.6, undefined, arm);
  hook.rotation.y = Math.PI / 2;
  return { arm, legs, focus: new THREE.Vector3(0.06, -0.2, 1.6), swingAxis: "y" };
}

/** Zari's silhouette from above: a black bob, a white forelock and a porcelain mask. */
function buildZari(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  const ink = M(0x211628), rose = M(0xef124f), porcelain = M(0xfff1d6), gold = M(0xffc43a), ivory = M(0xffefce);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  add(new THREE.CylinderGeometry(0.27, 0.56, 0.62, 12), rose, 0, 0.54, -0.07);
  add(new THREE.CylinderGeometry(0.56, 0.58, 0.07, 12), gold, 0, 0.23, -0.07);
  add(G.sphere, ink, 0, 0.89, 0, [0.32, 0.4, 0.25]);
  add(G.sphere, rose, 0, 1.24, 0, [0.43, 0.33, 0.3]);
  add(new THREE.CylinderGeometry(0.35, 0.34, 0.07, 12), gold, 0, 1.03, 0);
  add(G.sphere, ink, 0, 1.73, -0.15, [0.51, 0.55, 0.49]);
  add(G.sphere, porcelain, 0, 1.68, 0.17, [0.39, 0.4, 0.38]);
  for (const side of [-1, 1]) {
    add(G.sphere, ink, side * 0.22, 0.13, 0.06, [0.16, 0.14, 0.23]);
    add(G.sphere, ivory, side * 0.46, 1.24, 0, [0.27, 0.29, 0.27]);
    add(G.sphere, ivory, side * 0.4, 1.56, 0.32, [0.075, 0.09, 0.075]);
    add(G.sphere, ink, side * 0.16, 1.79, 0.5, [0.115, 0.07, 0.05]).rotation.z = side * 0.26;
    add(G.sphere, gold, side * 0.16, 1.78, 0.535, [0.046, 0.048, 0.025]);
    add(G.oct, ink, side * 0.39, 1.87, -0.13, [0.32, 0.46, 0.5]).rotation.z = -side * 0.47;
    add(G.oct, ink, side * 0.28, 2.09, -0.11, [0.43, 0.29, 0.46]).rotation.z = -side * 0.36;
    add(G.oct, ink, side * 0.35, 1.39, -0.06, [0.24, 0.34, 0.18]).rotation.z = -side * 0.78;
    for (const angle of [-0.7, 0.7]) {
      add(G.box, gold, side * 0.105, 1.58, 0.535, [0.026, 0.105, 0.026]).rotation.z = angle;
    }
  }
  add(G.sphere, ivory, 0.19, 2.08, 0.23, [0.13, 0.18, 0.34]).rotation.y = 0.5;
  add(G.sphere, ivory, 0.33, 1.93, 0.39, [0.1, 0.21, 0.1]).rotation.z = 0.4;
  // She pinches the thread in one hand and raises a finger to the stitches with the other.
  limb(body, ivory, V(-0.46, 1.23, 0), V(-0.69, 1.04, 0.24), 0.15, 0.1);
  limb(body, ink, V(-0.69, 1.04, 0.24), V(-0.72, 1.4, 0.45), 0.11, 0.14);
  add(G.sphere, gold, -0.72, 1.4, 0.45, [0.095, 0.095, 0.095]);
  add(G.sphere, porcelain, -0.72, 1.53, 0.48, [0.1, 0.12, 0.09]);
  limb(body, porcelain, V(-0.75, 1.59, 0.48), V(-0.58, 1.7, 0.51), 0.046, 0.018);
  limb(body, porcelain, V(-0.67, 1.53, 0.5), V(-0.58, 1.68, 0.51), 0.046, 0.018);
  const arm = new THREE.Group();
  arm.position.set(0.43, 1.22, 0.1);
  body.add(arm);
  limb(arm, ivory, V(0, 0, 0), V(0.03, -0.24, 0.26), 0.14, 0.1);
  limb(arm, ink, V(0.03, -0.24, 0.26), V(-0.27, 0.02, 0.51), 0.11, 0.14);
  add(G.sphere, gold, -0.27, 0.02, 0.51, [0.09, 0.09, 0.09], arm);
  add(G.sphere, porcelain, -0.36, 0.12, 0.52, [0.12, 0.115, 0.085], arm);
  limb(arm, porcelain, V(-0.43, 0.15, 0.52), V(-0.43, 0.39, 0.49), 0.04, 0.034);
  const focus = V(-0.43, 0.48, 0.48);
  limb(arm, ink, V(-0.43, 0.39, 0.49), focus, 0.035, 0.005);
  return { arm, focus, swingAxis: "x" };
}

/**
 * Efua (a placeholder, docs/champions/efua.md "Look"): very tall and gaunt, near-black skin, a long turquoise skirt
 * with a sunflower-yellow pattern, a cowrie breastplate, a top-knot, and behind her head a ring and sunburst of ebony
 * stakes. In her hand the carved mask her Spirit lives in.
 */
function buildEfua(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  const skin = M(0x17131c), ebony = M(0x0e0b12), cloth = M(0x19d3da), sun = M(0xf2c230), cowrie = M(0xf6efe0);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // The wrapped skirt to the floor, its toothed hem and two bands of the pattern.
  add(new THREE.CylinderGeometry(0.17, 0.4, 1.2, 14), cloth, 0, 0.62, 0);
  add(new THREE.CylinderGeometry(0.41, 0.43, 0.07, 14), sun, 0, 0.06, 0);
  add(new THREE.CylinderGeometry(0.3, 0.325, 0.08, 14), sun, 0, 0.5, 0);
  add(new THREE.CylinderGeometry(0.215, 0.235, 0.07, 14), sun, 0, 0.9, 0);
  // A narrow waist, the cowrie breastplate, a long neck.
  add(new THREE.CylinderGeometry(0.15, 0.17, 0.36, 10), skin, 0, 1.38, 0);
  add(new THREE.CylinderGeometry(0.2, 0.16, 0.26, 10), cowrie, 0, 1.62, 0);
  add(G.sphere, skin, 0, 1.76, 0, [0.31, 0.09, 0.17]);
  add(new THREE.CylinderGeometry(0.055, 0.065, 0.3, 8), skin, 0, 1.92, 0);
  add(G.sphere, skin, 0, 2.16, 0.02, [0.19, 0.23, 0.2]);
  // Chalk-white lids: two small marks, no other face.
  for (const sx of [-1, 1]) add(G.sphere, cowrie, sx * 0.075, 2.19, 0.19, [0.05, 0.02, 0.02]);
  // Braids gathered in a top-knot, two falling behind.
  add(G.sphere, ebony, 0, 2.23, -0.06, [0.21, 0.2, 0.2]);
  add(G.sphere, ebony, 0, 2.47, -0.04, [0.11, 0.13, 0.11]);
  for (const sx of [-1, 1]) limb(body, ebony, V(sx * 0.14, 2.2, -0.14), V(sx * 0.2, 1.45, -0.2), 0.045, 0.02);
  // The ring and sunburst of stakes behind her head.
  const burst = new THREE.Group();
  burst.position.set(0, 2.2, -0.2);
  body.add(burst);
  add(new THREE.TorusGeometry(0.34, 0.025, 6, 20), ebony, 0, 0, 0, undefined, burst);
  for (let i = 0; i < 11; i++) {
    const a = Math.PI * (-0.1 + (1.2 * i) / 10);
    const stake = add(G.box, ebony, Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0, [0.035, 0.38, 0.035], burst);
    stake.rotation.z = a - Math.PI / 2;
  }
  // The off hand at her side; the weapon arm holds the mask out.
  limb(body, skin, V(-0.3, 1.74, 0), V(-0.4, 1.3, 0.05), 0.06, 0.045);
  limb(body, skin, V(-0.4, 1.3, 0.05), V(-0.36, 0.95, 0.16), 0.045, 0.035);
  const arm = new THREE.Group();
  arm.position.set(0.3, 1.74, 0);
  body.add(arm);
  limb(arm, skin, V(0, 0, 0), V(0.12, -0.36, 0.1), 0.06, 0.045);
  limb(arm, skin, V(0.12, -0.36, 0.1), V(0.1, -0.3, 0.46), 0.045, 0.035);
  const focus = V(0.1, -0.24, 0.56);
  add(G.sphere, ebony, focus.x, focus.y, focus.z, [0.12, 0.17, 0.05], arm);
  for (const sx of [-1, 1]) add(G.box, cloth, focus.x + sx * 0.045, focus.y + 0.03, focus.z + 0.045, [0.05, 0.016, 0.02], arm);
  return { arm, focus, swingAxis: "x" };
}

/**
 * Varga, a placeholder built in code until she has a concept and a model: a tall narrow figure in a garnet robe that
 * flares to the floor, a high collar open at the back, white hair to the waist, and a bowl of blood held out in her
 * right hand, which is what swings and glows. From above: the white hair, the collar's two points, the red bowl.
 */
function buildVarga(body: THREE.Object3D, mats: Mats): Rig {
  const { M, add } = builder(body, mats);
  const robe = M(0x8e1f38), lining = M(0x4a1020), skin = M(0xe8d3cc), hair = M(0xf3ece8), silver = M(0xaab2bb);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  add(new THREE.CylinderGeometry(0.2, 0.46, 1.15, 14), robe, 0, 0.58, 0);
  add(new THREE.CylinderGeometry(0.47, 0.5, 0.07, 14), lining, 0, 0.05, 0);
  add(new THREE.CylinderGeometry(0.24, 0.19, 0.42, 12), robe, 0, 1.34, 0);
  add(new THREE.TorusGeometry(0.2, 0.03, 6, 16), silver, 0, 1.14, 0).rotation.x = Math.PI / 2;
  add(G.sphere, robe, 0, 1.56, 0, [0.35, 0.12, 0.2]);
  // The collar: two blades rising behind the head.
  for (const sx of [-1, 1]) {
    const blade = add(G.box, lining, sx * 0.2, 1.8, -0.14, [0.05, 0.5, 0.26]);
    blade.rotation.set(-0.25, 0, -sx * 0.35);
  }
  add(new THREE.CylinderGeometry(0.06, 0.07, 0.18, 8), skin, 0, 1.68, 0.02);
  add(G.sphere, skin, 0, 1.9, 0.05, [0.17, 0.21, 0.18]);
  add(G.sphere, hair, 0, 1.96, -0.03, [0.2, 0.2, 0.2]);
  add(G.box, hair, 0, 1.5, -0.24, [0.3, 0.9, 0.08]).rotation.x = 0.1;
  limb(body, robe, V(-0.3, 1.54, 0), V(-0.44, 1.14, 0.1), 0.085, 0.12);
  limb(body, skin, V(-0.44, 1.14, 0.1), V(-0.4, 0.94, 0.3), 0.05, 0.04);
  const arm = new THREE.Group();
  arm.position.set(0.31, 1.54, 0);
  body.add(arm);
  limb(arm, robe, V(0, 0, 0), V(0.14, -0.34, 0.18), 0.085, 0.12);
  limb(arm, skin, V(0.14, -0.34, 0.18), V(0.1, -0.24, 0.5), 0.05, 0.04);
  const focus = V(0.1, -0.1, 0.6);
  add(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), silver, focus.x, focus.y, focus.z, [0.17, 0.13, 0.17], arm);
  add(G.sphere, basic(0xe0304c), focus.x, focus.y, focus.z, [0.14, 0.05, 0.14], arm);
  return { arm, focus, swingAxis: "x" };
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
    const throat = model.getObjectByName("Throat") ?? undefined;
    const jaw = model.getObjectByName("Jaw");
    const head = jaw?.parent;
    const toss = head ? { bone: head, base: head.quaternion.clone(), set: head.quaternion.clone() } : undefined;
    const jawBone = jaw ? { bone: jaw, rest: jaw.quaternion.clone(), head: toss } : undefined;
    return { arm, focus: new THREE.Vector3(0, 0.12, 0), swingAxis: modelSwingAxis(id), throat, jawBone, anim: { root: model, clips, setup } };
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
  const bone = toon(0xf4f0dc, null, "thing", false);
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

const RIGS: Record<string, (body: THREE.Object3D, mats: Mats) => Rig> = { pyra: buildPyra, grakk: buildGrakk, cairn: buildCairn, lune: buildLune, gochu: buildGochu, quill: buildQuill, tally: buildTally, hush: buildHush, feint: buildFeint, trill: buildTrill, dummy: buildDummy, gulp: buildGulp, wick: buildWick, latch: buildLatch, fold: buildFold, haul: buildHaul, nagi: buildZari, efua: buildEfua, varga: buildVarga };

/**
 * How see-through a champion is drawn for this viewer. Veiled: `ghost` for its own side, `shimmer` for an enemy whose
 * side makes it out all the same (an Owl, a `revealed` status; otherwise the fog hides it: sim `visibleTo`). In its
 * immaterial frames (ADR 0047), for both sides: `gone` as it fades out over a blink's wind-up, `ghost` on a dash that
 * gets away (a leap needs nothing: it is up in the air). `none` otherwise. Every look but `none` is one program, warmed
 * with the model (GameView.addUnitView): a look changes an opacity, never compiles.
 */
export type VeilLook = "none" | "ghost" | "shimmer" | "gone";
const VEIL_OPACITY: Record<VeilLook, number> = { none: 1, ghost: 0.35, shimmer: 0.12, gone: 0.1 };

/**
 * How much of the body still shows at the height of a counter's hologram (render/counterShell.ts): the model goes
 * see-through under its shell, on top of any veil look. The same program as a veil look (warmed with the model).
 */
const HOLO_OPACITY = 0.42;

/** Of two looks, the one that shows less of the champion. */
export const fainterLook = (a: VeilLook, b: VeilLook): VeilLook => (VEIL_OPACITY[b] < VEIL_OPACITY[a] ? b : a);

export class ChampionView {
  readonly root = new THREE.Group();
  /** Perched on an obstacle: how high its top is drawn; null on the arena wall (PERCH_HEIGHT). Set by GameView. */
  perchTop: number | null = null;
  /** A leap coming down on a top (a stake: the sim's `leap.onto`): how high it is, rising to it over the leap. Set by GameView. */
  leapTop: number | null = null;
  private fadeOpacity = 1;
  private veilLook: VeilLook = "none";
  /** Where the off-hand prop rests; it pushes forward from there on a bash or a counter. */
  private readonly shieldZ: number;
  private readonly veilMats: { mat: THREE.Material; opacity: number; transparent: boolean; depthWrite: boolean }[] = [];
  readonly champion: Champion;
  private readonly body = new THREE.Group();
  private readonly mats: Mats = [];
  private readonly rig: Rig;
  /** Clip playback for an animated model, or null for pivots driven in code. */
  private readonly field?: ReturnType<typeof attachField>;
  private readonly animator: Animator | null;
  private readonly travel: TravelPose;
  private readonly moth?: ReturnType<typeof mothMotion>;
  /** The weapon in hand lit while the chain's last swing is ready (render/weaponGlow.ts), when the model has one. */
  private readonly weaponGlow: WeaponGlow | null;
  private readonly jadeGuard: ReturnType<typeof stoneSkin> | null;
  private readonly faultLight: ReturnType<typeof faultCharge>;
  /** The flames on the model's candles (render/candleFlames.ts), when it has any. */
  private readonly flames: CandleFlames | null;
  /** The shell drawn over the model while it stands in a counter (render/counterShell.ts), when its kit has one. */
  private readonly counterShell: CounterShell | null;
  /** Its motes round it while it stands in a counter (render/counterAura.ts), with the shell. */
  private readonly counterAura: CounterAura | null;
  /** The opacity factor and see-through state its materials were last given (the veil look times the hologram). */
  private shownK = 1;
  private shownSeeThrough = false;
  private fieldWasOut = false;
  private readonly fieldSocket?: THREE.Vector3;
  /** The bone of the R's thing in hand (`stow` in characters.ts), when the model carries one: Trill's Fork. */
  private readonly stowBone: THREE.Object3D | null;
  private readonly braids: Braids | null;
  /** The R's thing stands on the field, so the one in hand is hidden (set by GameView from the match). */
  stowed = false;
  /** Time left on Wingbeat. The wind outlasts the hand motion and can overlap another cast. */
  gustTime = 0;
  /** How much of the body is shown (a code effect standing in its place: Fx.presence): 1 all, 0 none. */
  presence = 1;
  /** A slide clip playing (`slide` in characters.ts): its name and the share of it where he gets up. */
  private slideClip: { clip: string; at: number } | null = null;
  /** The ability whose clip already started with its wind-up (cast, leap, channel): its release does not restart it. */
  private clipFor: string | null = null;
  private winding: { id: string; clip: string } | null = null;
  /** A channel, dash or brace was on last frame, to let its held pose go when it ends. */
  private lastHeld = false;
  /** A cast was on last frame: a charged shot's held wind-up goes when its charge ends. */
  private lastCast = false;
  /** The cast, leap, channel, dash, brace or jumping scurry seen last frame, to notice when a new one starts. */
  private lastAction: ActionMark | null = null;
  /** The ability whose held pose went up with its wind-up (a bristle stance) and is still held. */
  private stanceClip: string | null = null;
  /** Which clip an alternating strike swung last (Atrax's Fang, one hook and then the other). */
  private alternated = false;
  /** Under the floor in a melt whose clip is held: the melt, to rise in its `rise` clip when it ends. */
  private melted: Ability | null = null;
  /** A heave's catch is held overhead in its `carry` pose. */
  private hoisting = false;
  private moving = false;
  /** Its statuses round the model: the floor's mark, signs round the head, a shell (statusMarks.ts). */
  private readonly marks: StatusMarks;
  private readonly charge: WindUp;
  readonly gesture: CastGesture;

  get castFocus(): Readonly<THREE.Vector3> | undefined {
    return this.charge.visible ? this.gesture.focus : undefined;
  }
  readonly releaseMark: ReleaseMark;
  private readonly empower: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** What a mouth holds, shown over the head (Champion.mouth); null for a champion without one. */
  private readonly held: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly pcol: readonly [RGB, RGB];
  readonly hits = new HitSequence();
  private flashLook = damageFlash.light;
  private flashBase?: THREE.Color[];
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
  /** How much a full mouth has swollen a model's throat pouch, eased: 1 when it is empty. */
  private throatPuff = 1;
  private inFlop = false;
  private flopTime = 0;
  /** How far a model's jaw is open, eased: 0 shut, 1 open. */
  private jawOpen = 0;
  /** A doom burning down over the head: a candle that shortens as the time runs out, its flame bigger for every feed. */
  private readonly candle = new THREE.Group();
  private readonly candleWax = new THREE.Mesh(CANDLE_GEO, basic(0xf3e3b3));
  /** Its wick (moved up as the candle burns down) and the flame on it. */
  private readonly candleWick = new THREE.Object3D();
  private readonly candleFlame: CandleFlames;
  /** How far a new candle has grown in (eased 0..1 from its delay below 0; reset while there is none). */
  private candleIn = 0;
  /** The doom's time left last frame (a rise means a new one). */
  private candleTime = 0;
  /** How far it is lifted overhead by a champion who grabbed it (0..1, smoothed). */
  private carry = 0;
  /** It held a catch overhead last frame (its weapon arm is up). */
  private holding = false;
  private ragdoll: DeadBody | null = null;
  /** Seconds since its body began to melt into the void (meltIntoVoid); -1 when it is not. */
  private voidMelt = -1;
  /** The ragdoll was started without the death's own blow (it came late): the blow may still take it over. */
  private provisional = false;
  private readonly ring: THREE.Object3D;
  private readonly arrow: THREE.Object3D;
  /** Height of the body above the ground this frame (leaps); the overlay uses it for the health bar. */
  height = 0;

  /** Its kit draws its own shield in code (vfx/FlameShield.ts). */
  private readonly shieldDrawn: boolean;
  /** Its shield drawn by the module of whoever gave it (a `shell`, Allegro's): no bubble. Set by GameView. */
  shellDrawn = false;
  /** A guard its own code effect draws (Blubber's water) gets no bubble either. */
  private readonly guardDrawn: boolean;

  private readonly impact = new ImpactMotion();

  constructor(u: ChampionUnit, ally: boolean, private readonly particles: Particles, private readonly reducedMotion = false) {
    this.shieldDrawn = Object.values(getChampion(u.champion).abilities).some((a) => codeOn(a.vfx?.code, "shield"));
    this.guardDrawn = Object.values(getChampion(u.champion).abilities).some((a) => codeOn(a.vfx?.code, "guard"));
    this.champion = getChampion(u.champion);
    this.pcol = [rgb(this.champion.particles[0]), rgb(this.champion.particles[1])];
    const team = ally ? ALLY : FOE;
    this.body.rotation.order = "YXZ";
    this.body.scale.setScalar(BODY_SCALE);
    this.root.add(this.body);
    this.candle.add(this.candleWax, this.candleWick);
    this.candle.position.y = DOOM_CANDLE.y;
    this.candle.visible = false;
    this.root.add(this.candle);
    this.candleFlame = CandleFlames.on([this.candleWick], WICK_FLAME, this.candle);
    this.rig = buildFromModel(u.champion, this.body, this.mats) ?? (RIGS[u.champion] ?? buildDummy)(this.body, this.mats);
    this.braids = Braids.of(this.rig.anim?.root);
    if (u.champion === "ferro" && this.rig.anim) this.field = attachField(this.rig.anim.root, true);
    this.shieldZ = this.rig.shield?.position.z ?? 0;
    if (u.champion === "hush" && this.rig.anim && !reducedMotion) this.moth = mothMotion(this.rig.anim.root);
    this.animator = this.rig.anim ? new Animator(this.rig.anim.root, this.rig.anim.clips, this.rig.anim.setup.gait) : null;
    this.travel = new TravelPose(u.champion);

    const ring = new THREE.Mesh(G.ring, basic(team, HERO_MARK.ring));
    ring.position.y = 0.03;
    ring.scale.setScalar(RING_SCALE);
    ring.name = "ground-ring";
    this.root.add(ring);
    this.ring = ring;
    const arrow = new THREE.Mesh(G.arrow, basic(team, HERO_MARK.arrow));
    arrow.position.y = 0.03;
    arrow.scale.setScalar(0.9);
    this.body.add(arrow);
    this.arrow = arrow;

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
    // After the outline: a glow has none.
    this.gesture = new CastGesture(this.champion.id, this.rig.anim?.root);
    this.releaseMark = new ReleaseMark(this.gesture.shape);
    this.charge = new WindUp();
    this.charge.position.copy(this.rig.focus);
    if (this.rig.anim) this.root.add(this.charge);
    else this.rig.arm.add(this.charge);
    this.root.add(this.releaseMark);
    const glowBone = this.rig.anim?.setup.glow;
    const primary = this.champion.abilities.primary;
    this.weaponGlow = glowBone && primary ? WeaponGlow.build(this.rig.anim!.root, glowBone, new THREE.Color(primary.color).lerp(GLOW_WHITE, 0.55)) : null;
    // Unlined too, and before the veil's list below: the flames fade with the model.
    const flames = this.rig.anim?.setup.flames;
    const flameColor = flames && this.champion.abilities[flames.slot]?.color;
    this.flames = flames && flameColor ? CandleFlames.build(this.rig.anim!.root, flames.bones, flameColor, this.root, BODY_SCALE) : null;
    const stow = this.rig.anim?.setup.stow;
    this.stowBone = stow ? (this.rig.anim!.root.getObjectByName(stow) ?? null) : null;
    if (this.field && this.stowBone) this.fieldSocket = this.stowBone.position.clone();
    // After the outline: a quill this thin is not lined.
    this.stuck = buildStuck(this.body);
    const ult = this.champion.abilities.ultimate;
    if (ult?.kind === "projectile" && shedsQuills(ult)) {
      this.crown = buildCrown(this.body, this.mats, ult.visual.core, ult.visual.glow);
      if (this.rig.anim) installShedMask(this.rig.anim.root, this.shedMask);
    }
    this.prepareQuillModel();
    // Every material of the model, kept here: a ragdoll moves the meshes out of `root`, and the veil look must still
    // reach them (and be undone) while they are elsewhere.
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (!this.veilMats.some((v) => v.mat === m)) this.veilMats.push({ mat: m, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite });
      }
    });
    // Sudden death's void does not eat a champion: it darkens to a silhouette there, and melts only once dead (zone.ts).
    setZoneRole(this.root, "body");
    // After the list above: what it adds round the model fades with the veil by itself.
    this.marks = new StatusMarks(this.root, HEAD_HEIGHT);
    // After the veil's list: the shell is never see-through by the veil's rule, it fades by its own.
    const counters = Object.values(this.champion.abilities).some((a) => a.kind === "counter" || a.kind === "fakeOut" || a.ex?.kind === "counter" || a.ex?.kind === "fakeOut");
    const look = CounterShell.lookOf(this.champion.id, this.champion.color);
    this.counterShell = counters ? new CounterShell(this.body, look) : null;
    this.jadeGuard = this.rig.anim && this.champion.id === "cairn" ? stoneSkin(this.rig.anim.root) : null;
    this.faultLight = this.rig.anim && this.champion.abilities.secondary?.kind === "faultLine"
      ? faultCharge(this.rig.anim.root, [...this.pcol], this.champion.color, reducedMotion) : null;
    this.counterAura = counters ? new CounterAura(this.root, look) : null;
  }

  /** Install the already-loaded quill model without changing status visibility or the crown pose. */
  prepareQuillModel(): boolean { return upgradeAttachedQuills(this.stuck, this.crown); }

  /** A blow struck its counter and was answered (event `counter`): the shell flashes. */
  counterAnswered(): void {
    this.counterShell?.answered();
    this.counterAura?.answered();
  }

  /** A directed shove broke its counter (event `counterBroken`): the shell goes out. */
  counterBroken(): void {
    this.counterShell?.broken();
    this.counterAura?.broken();
  }

  /** A champion who died in sudden death's void: its body melts away into it, with the void's burning lip. */
  meltIntoVoid(): void {
    if (this.voidMelt < 0) this.voidMelt = 0;
  }

  flash(kind: Strike | "tick" = "light"): void {
    const next = damageFlash[kind];
    if (next.gain < this.flashLook.gain * this.flashT / this.flashLook.duration) return;
    this.flashLook = next;
    this.flashT = next.duration;
  }

  private showFlash(): void {
    if (!this.flashOn && this.flashT <= 0) return;
    const f = this.flashLook.gain * (this.flashT / this.flashLook.duration) ** 1.55 * (this.reducedMotion ? 0.5 : 1);
    const guard = this.flashLook === damageFlash.guard;
    this.flashBase ??= this.mats.map((m) => m.emissive.clone());
    for (let i = 0; i < this.mats.length; i++) {
      const tint = this.mats[i]!.emissive.copy(this.flashBase[i]!);
      tint.r += f * (guard ? 0.33 : 1);
      tint.g += f * 0.78;
      tint.b += f * (guard ? 1 : 0.53);
    }
    this.flashOn = this.flashT > 0;
  }

  react(kind: Contact, dx = 0, dz = 0): void {
    if (this.reducedMotion || !this.impact.hit(kind, dx, dz)) return;
    // An authored flinch is upper-body only. Never replace a cast, guard, channel or another action.
    if ((kind === "heavy" || kind === "ultimate") && this.animator && !this.animator.busy) {
      this.animator.play(this.field ? "flinch" : "hit", true, { duration: kind === "ultimate" ? 0.43 : 0.29 });
    }
  }

  /** The veil look its materials have now. */
  get veil(): VeilLook {
    return this.veilLook;
  }

  /** Applies the veil look to every material of the model (kept as it was when it is `none`). */
  setVeil(look: VeilLook, fade = 1): void {
    if (look === this.veilLook && fade === this.fadeOpacity) return;
    this.fadeOpacity = fade;
    this.veilLook = look;
    this.applyOpacity();
  }

  /**
   * Gives every material of the model the veil look's opacity times the counter's hologram. The see-through state
   * (and with it `needsUpdate`) changes only when the model goes from solid to see-through or back; in between only the
   * opacity uniform moves.
   */
  private applyOpacity(): void {
    const holo = this.counterShell?.level ?? 0;
    const k = this.fadeOpacity * VEIL_OPACITY[this.veilLook] * (1 - (1 - HOLO_OPACITY) * holo);
    const see = this.fadeOpacity < 1 || this.veilLook !== "none" || holo > 0;
    if (Math.abs(k - this.shownK) < 1e-3 && see === this.shownSeeThrough) return;
    const flip = see !== this.shownSeeThrough;
    this.field?.setOpacity(k);
    this.shownK = k;
    this.shownSeeThrough = see;
    for (const v of this.veilMats) {
      v.mat.opacity = v.opacity * k;
      if (!flip) continue;
      v.mat.transparent = see ? true : v.transparent;
      // See-through parts must not hide each other by depth: they would cut holes in the model in draw order.
      v.mat.depthWrite = see ? false : v.depthWrite;
      v.mat.needsUpdate = true;
    }
  }

  /** Match the wind-up by id. A companion command or a later action may already own the pose. */
  cancelCast(id: string): void {
    if (this.winding?.id !== id) return;
    this.gesture.reset();
    this.charge.visible = false;
    if (this.animator?.current === this.winding.clip) this.animator.cancel();
    this.winding = null;
    if (this.clipFor === id) this.clipFor = null;
    if (this.stanceClip === id) this.stanceClip = null;
  }

  clearCombatEffects(): void {
    this.travel.reset();
    if (this.animator?.current === (this.field ? "flinch" : "hit")) this.animator.cancel();
    this.hits.reset();
    this.impact.reset();
    this.flashT = 0;
    this.showFlash();
    this.releaseMark.visible = this.charge.visible = false;
    this.gesture.reset();
  }

  burstShot(a: Ability): void {
    const entry = abilityClip(this.rig.anim?.setup, a.id);
    if (a.id === "lune.moonshard" && entry?.strike) this.animator?.repeatRelease(entry.clip, entry.strike);
    else this.attack(a);
  }

  /** An ability fired: play the attack motion. */
  attack(a: Ability, slot?: AbilitySlot): void {
    const clip = this.winding?.id === a.id ? this.winding.clip : undefined;
    if (clip) {
      if (this.stanceClip === a.id) this.animator?.holdAt(clip, 1);
      else this.animator?.contact(clip);
    }
    if (slot && !(a.kind === "companionCommand" && this.animator?.busy)) {
      this.gesture.release(slot, clip ?? abilityClip(this.rig.anim?.setup, a.id)?.clip ?? null);
    }
    this.swing = SWING_TIME;
    if (this.crown && shedsQuills(a)) this.shedT = 0;
    if (a.kind === "cone" && a.onHit.knockback) this.bash = 0.2;
    if (this.winding?.id === a.id) this.winding = null;
    if (this.clipFor === a.id) {
      this.clipFor = null;
      return;
    }
    // A held clip belongs to the channel, dash or brace the ability starts: animate() plays it for as long as that lasts.
    if (abilityClip(this.rig.anim?.setup, a.id)?.hold) return;
    // A companion may be commanded mid-cast. Preserve the current gesture.
    if (a.kind === "companionCommand" && this.animator?.busy) return;
    this.playClip(a);
  }

  /**
   * A melt, a counter stance or an open mouth (a maw) whose clip this model holds for it (`hold`); null on a model that
   * has none, whose counter goes on playing its attack motion.
   */
  private heldStance(u: ChampionUnit): { time: number; slot: AbilitySlot | null } | null {
    const stance = u.melt ?? statusOf(u, "counter") ?? u.maw;
    const a = stance?.slot ? abilityOf(u, stance.slot) : undefined;
    return stance && a && abilityClip(this.rig.anim?.setup, a.id)?.hold ? stance : null;
  }

  /** Immediate exit (e.g. a killed host) has no travel state to drive the emergence. */
  emergeFromPossession(): void {
    this.animator?.play("emerge", false, { duration: 0.22 });
  }

  /** A heave threw its catch: its `toss` clip, or the attack motion where it has none. */
  hurl(a: Ability): void {
    const toss = abilityClip(this.rig.anim?.setup, a.id)?.toss;
    if (!toss || !this.animator) return this.attack(a);
    this.hoisting = false;
    this.playClip(a, CLIP_INSTANT, false, toss);
  }

  /**
   * Plays an ability's clip (animated models), fitted to last `duration`; `hold` keeps its last pose until released.
   * `clip` names another of its clips to play (a charged shot's wind-up).
   */
  private playClip(a: Ability, duration = CLIP_INSTANT, hold = false, clip?: string, timing?: StrikeTiming): void {
    const entry = abilityClip(this.rig.anim?.setup, a.id);
    if (!this.animator || !entry) return;
    const fitted = Math.min(entry.max ?? CLIP_MAX, Math.max(entry.min ?? CLIP_MIN, duration));
    this.animator.play(clip ?? entry.clip, this.moving && a.kind !== "faultLine" && a.id !== "cairn.maul", { duration: fitted, hold, timing });
  }

  /**
   * The weapon in hand lit while the basic attack's chain has its last swing ready (ConeAbility.combo): charged up with
   * sparks drawn into the fist, then a steady glow until the swing (it flashes out) or the chain running out (it fades).
   */
  private glowWeapon(u: ChampionUnit, glow: WeaponGlow, dt: number): void {
    const a = abilityOf(u, "primary");
    const combo = a?.kind === "cone" ? a.combo : undefined;
    glow.update(!!combo && !u.dead && u.weapon.chain === combo.every - 1, !!combo && u.weapon.idle <= combo.window, dt);
    if (glow.charging < 0 || Math.random() > dt * 70) return;
    this.rig.arm.getWorldPosition(this.tmp);
    const ang = Math.random() * TAU;
    const r = 0.7;
    this.particles.emit(this.tmp.x + Math.cos(ang) * r, this.tmp.y + rand(-0.2, 0.4), this.tmp.z + Math.sin(ang) * r, {
      spd: 3.4,
      dx: -Math.cos(ang),
      dz: -Math.sin(ang),
      cone: 0,
      col: this.pcol[0],
      col2: this.pcol[1],
      life: 0.18,
      size: 0.26,
    });
  }

  private knuckles: THREE.Object3D[] | null | undefined;

  /** The fist of its weapon hand (FxCtx.fist), off the hand's own bones; false on a model without them, or a hidden one. */
  fist(at: THREE.Vector3, up: THREE.Vector3, out: THREE.Vector3): boolean {
    const anim = this.rig.anim;
    if (this.knuckles === undefined) {
      const found = anim ? ["", "Index1", "Pinky1", "Middle1"].map((n) => anim.root.getObjectByName(anim.setup.weapon + n)) : [];
      this.knuckles = found.length && found.every((b) => !!b) ? (found as THREE.Object3D[]) : null;
    }
    if (!this.knuckles || !this.root.visible) return false;
    const [hand, index, pinky, middle] = this.knuckles as [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D];
    hand.getWorldPosition(at);
    index.getWorldPosition(up).sub(pinky.getWorldPosition(this.tmp)).normalize();
    middle.getWorldPosition(this.tmp);
    out.copy(this.tmp).sub(at).normalize();
    at.lerp(this.tmp, 0.9);
    return true;
  }

  /** A scurry the model draws as a slide on its body (Rosmar's Belly Slide, `slide` in characters.ts). */
  private slidingScurry(u: ChampionUnit): boolean {
    const a = u.scurry && this.animator && abilityOf(u, u.scurry.slot);
    return !!a && !!abilityClip(this.rig.anim?.setup, a.id)?.slide;
  }

  /** A scurry the model draws as a clip of its own (Hystrix's Recoil, a jump back) rather than run on the legs. */
  private jumpingScurry(u: ChampionUnit): boolean {
    const a = u.scurry && this.animator && abilityOf(u, u.scurry.slot);
    // (A split's step apart from a double is walked on the legs, as the double's is: its command's clip is not a jump.)
    return !!a && a.kind !== "companionCommand" && !!abilityClip(this.rig.anim?.setup, a.id);
  }

  /**
   * The champion died: hand the model over to the ragdoll, launched by the killing blow.
   * `at` is where it died. The model is moved there first: it may not have been drawn for a while
   * (several ticks in one frame), and the body must fall where the death happened.
   * A `provisional` ragdoll is one started for a champion found dead without its death having been handled (an online
   * guest whose own sim saw the death first): the death's own blow,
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
    this.field?.dispose();
  }

  private endRagdoll(): void {
    if (this.voidMelt >= 0) {
      this.voidMelt = -1;
      setZoneMelt(this.veilMats.map((v) => v.mat), 0);
    }
    this.ragdoll?.restore();
    this.ragdoll = null;
    this.provisional = false;
    this.ring.visible = true;
  }

  /**
   * Animated models: locomotion from the ground speed, and an ability's clip from the start of its wind-up (a cast),
   * its jump, its channel, dash or brace, timed so the blow lands as the ability goes off.
   */
  private animate(u: ChampionUnit, speed: number, heading: number, dt: number): void {
    const animator = this.animator!;
    // States with an end the clip waits for: a channel, a dash (the Ram), a brace (Stoneskin), a roll (the Tumble: its
    // spin is the time the pose is reached in) or a bristle stance.
    const timed = u.dash ?? u.brace ?? u.roll;
    const stance = this.heldStance(u);
    const held = u.channel ?? timed ?? statusOf(u, "bristle") ?? statusOf(u, "block") ?? stance ?? null;
    const possession = u.possess && u.possess.phase !== "in" ? u.possess : null;
    const action = u.cast ?? possession ?? u.leap ?? held ?? (this.jumpingScurry(u) ? u.scurry : null);
    // A slide that its own wind-up led into (Tala's Kickback: the blast, then thrown back) goes on with the clip the
    // wind-up started, fitted so the blast fell as it went off; it is not started again. Only while that clip still
    // drives the whole body: one started on the move (upper half only), or whose legs went back to the walk when she
    // moved in the wind-up, would leave the legs standing in the idle while she is carried back, so the slide starts
    // it afresh, full body.
    // The same for a recoil thrown back through the air (RecoilAbility.arc): its leap goes on with the wind-up's clip.
    const recoilLeap = action && action === u.leap && abilityOf(u, u.leap.slot)?.kind === "recoil" ? u.leap : undefined;
    const thrown = action && action === u.scurry ? u.scurry : recoilLeap;
    const scurryAbility = thrown ? abilityOf(u, thrown.slot) : undefined;
    const scurryClip = scurryAbility && abilityClip(this.rig.anim?.setup, scurryAbility.id)?.clip;
    const carriesOn = slideCarriesOn(scurryClip, this.lastAction?.field === "cast" && this.lastAction.slot === thrown?.slot, animator);
    const mark = actionMark(u, action);
    if (action && !sameAction(this.lastAction, mark) && !carriesOn) {
      const a = action.slot ? abilityOf(u, action.slot) : undefined;
      const plain = a && abilityClip(this.rig.anim?.setup, a.id);
      // A strike pressed empowered (the charged Maul) swings its own clip, fitted to its own wind-up: the weapon stays armed until release.
      let entry = plain?.empowered && u.cast && powerReady(u) ? { ...plain, ...plain.empowered } : plain;
      // A chain's last swing (ConeAbility.combo) swings its own clip, fitted to its own wind-up.
      if (entry === plain && plain?.last && u.cast && a?.kind === "cone" && a.combo && comboLast(u, a.combo) && !(a.empoweredOnHit && powerReady(u))) entry = { ...plain, ...plain.last };
      if (entry?.lastRound && u.cast && u.ammo === 1) entry = { ...entry, clip: entry.lastRound };
      // A strike that alternates (one hook and then the other) swings its other clip every other press.
      if (entry === plain && plain?.alternate && u.cast) {
        if (this.alternated) entry = { ...plain, clip: plain.alternate };
        this.alternated = !this.alternated;
      }
      if (action === possession && possession && u.champion === "varga") {
        // The network state owns the travel. Do not run the gait at dash speed or
        // restart the wind-up on lunge/exit. A late snapshot seeks to its phase.
        const clip = possession.phase === "lunge" ? "lunge" : "emerge";
        const duration = Math.max(possession.phase === "out" ? 0.2 : 0.06, possession.total);
        animator.play(clip, false, { duration });
        animator.skipTo(clip, Math.max(0, Math.min(1, (possession.total - possession.time) / duration)));
        this.winding = null;
        this.clipFor = null;
      } else if (a && entry) {
        const raiseStance = a.kind === "bristle" || a.kind === "block" || a.kind === "counter";
        if (u.cast && (!entry.hold || raiseStance || entry.charge)) {
          this.winding = { id: a.id, clip: entry.charge ?? entry.clip };
        }
        // A cast's blow lands as the wind-up ends. Only the follow-through uses the clamped speed.
        // A held clip is kept on its last pose until the state ends: a channel's is reached quickly, a dash's or a
        // brace's is fitted to the state's length. It plays with its state only, not in the wind-up before it.
        // An ability with a `charge` clip reaches it over its whole wind-up and holds it; its own clip plays when it
        // goes (attack), so it is not marked as played here.
        // A leap out of the ability with a clip of its own (a counter's vault) plays it over the leap.
        if (action === u.leap && entry.leap) {
          this.playClip(a, u.leap.duration / (entry.lands ?? 1), false, entry.leap);
          this.clipFor = a.id;
        } else if (u.cast && entry.charge) {
          const bloom = a.kind === "groundAoe" && a.allies?.bloom;
          const draw = a.kind === "projectile" ? a.charge?.time : undefined;
          this.playClip(a, draw ?? (bloom ? bloom.time : u.cast.total), true, entry.charge);
        } else if (entry.hold) {
          // A shield or bristle pose goes up with its wind-up and stays for the stance: the stance does not restart it.
          if (u.cast && raiseStance) {
            this.playClip(a, u.cast.total, true);
            this.stanceClip = a.id;
          } else if (action === held && this.stanceClip !== a.id) this.playClip(a, timed && action === timed ? timed.time : CLIP_MIN, true);
        } else {
          // A charge held to go further can wind up for as long as its full charge: the clip is fitted to the longer.
          const windUp = u.cast ? Math.max(u.cast.total, a.kind === "dash" && a.charge ? a.charge.time : 0) : 0;
          // A slide on the body is fitted so the scurry ends where its clip has him getting up.
          const slide = action === u.scurry && entry.slide ? u.scurry.total / entry.slide : 0;
          this.slideClip = slide ? { clip: entry.clip, at: entry.slide! } : null;
          const duration = u.cast ? windUp / (entry.strike ?? CLIP_STRIKE) : u.leap ? u.leap.duration : slide || ("duration" in a ? a.duration : CLIP_INSTANT);
          this.playClip(a, duration, false, entry.clip, u.cast ? {
            fraction: entry.strike ?? CLIP_STRIKE,
            seconds: windUp,
            elapsed: Math.max(0, u.cast.total - u.cast.time - dt),
          } : undefined);
          this.clipFor = a.id;
        }
      }
    }
    // A slide that ended before its clip has him getting up (one held to go on, let go of early, or stopped by a wall)
    // goes on to the getting up.
    if (this.slideClip && !u.scurry) {
      animator.skipTo(this.slideClip.clip, this.slideClip.at);
      this.slideClip = null;
    }
    // Out of the floor: a melt with a `rise` clip comes up in it (it takes over from the held pose), unless another
    // action has begun since (ticks between frames, a snapshot past the melt's end): its clip, started above, stays.
    if (this.melted && !u.melt) {
      const rise = abilityClip(this.rig.anim?.setup, this.melted.id)?.rise;
      if (rise && !u.dead && !action) this.playClip(this.melted, CLIP_INSTANT, false, rise);
    }
    this.melted = u.melt && stance === u.melt ? (abilityOf(u, u.melt.slot) ?? null) : null;
    // A held pose ends with its state, or with its charge let go of or cancelled (a shot plays its own clip).
    // A wind-up that goes straight into the state it was holding its pose for (a bristle stance) is not let go of.
    if ((!held && this.lastHeld) || (!u.cast && this.lastCast && !held)) animator.release();
    if (!held && !u.cast) this.stanceClip = null;
    // A heave's catch held overhead: its carry pose is reached over the hold and kept (the throw plays its toss, hurl);
    // a catch lost from his hands lets it go.
    const carry = u.heave ? abilityOf(u, u.heave.slot) : undefined;
    const carryClip = carry && abilityClip(this.rig.anim?.setup, carry.id)?.carry;
    if (u.heave && carry && carryClip && !this.hoisting) {
      this.playClip(carry, u.heave.time, true, carryClip);
      this.hoisting = true;
    } else if (!u.heave && this.hoisting) {
      this.hoisting = false;
      animator.release();
    }
    if (!possession && this.lastAction?.field === "possess" && animator.current === "lunge") animator.cancel();
    this.lastHeld = !!held;
    this.lastCast = !!u.cast;
    this.lastAction = mark;
    // Up on a perch, a model that has a crouch for it stands in it instead of the idle.
    const perch = this.rig.anim?.setup.perch;
    if (u.champion === "latch" && hasStatus(u, "frenzy") && !hasStatus(u, "perch")) animator.locomote(speed, "prowl", heading);
    else if (u.champion === "gochu" && u.scurry) animator.locomote(0, "sidestep");
    else animator.locomote(speed, this.field && this.stowed ? "suspend" : perch && hasStatus(u, "perch") ? perch : "idle", heading);
    // Relax the clasp over the final quarter second. It stays closed until the seal is gone.
    const seal = u.champion === "wick" && statusOf(u, "block");
    if (seal && seal.time < 0.25) animator.pulse("seal", 0.75 + seal.time);
    let pulse = 0;
    // Ease the raised lantern down between pulses, back up on the tick. Use the channel clock
    // so a late snapshot or a slower frame never shifts the beat against the sound.
    if (u.channel) {
      const a = abilityOf(u, u.channel.slot);
      const entry = a && abilityClip(this.rig.anim?.setup, a.id);
      if (a?.kind === "channel" && entry?.pulse) {
        const phase = u.channel.tick / a.tickInterval;
        pulse = Math.cos(Math.PI * phase) ** 2;
        animator.pulse(entry.clip, 1 - entry.pulse * (1 - pulse));
      }
    }
    // A stun or a sleep all but stops it (statusMarks.ts).
    const flinching = animator.current === (this.field ? "flinch" : "hit");
    const acting = !!u.cast || (animator.busy && !flinching);
    if (!this.reducedMotion) this.impact.update(dt, this.body.rotation.y, acting, u.forced, hasStatus(u, "stun"));
    // Pausing a running mixer would slide planted feet. The bend still holds at its peak in motion.
    const hold = speed > 0.6 ? 0 : this.impact.heldTime;
    const elapsed = Math.max(0, dt - hold) * this.marks.animRate;
    const a = u.cast && abilityOf(u, u.cast.slot);
    const k = u.cast ? poseShare(u.cast, a ?? undefined) : 0;
    if (a && this.winding?.id === a.id) animator.holdAt(this.winding.clip, k);
    this.gesture.update(elapsed, animator.current, u.cast?.slot, k, u.cast?.total ?? 0);
    const travel = this.travel;
    if (!this.reducedMotion) {
      const locked = u.forced || u.roll || u.melt || this.marks.animRate < 1 || hasStatus(u, "perch") || hasStatus(u, "hover");
      const mode = locked ? "off" : u.leap ? "leap" : u.dash || u.scurry || possession ? "dash" : "ground";
      travel.update(dt, speed ? u.vx : 0, speed ? u.vz : 0, this.body.rotation.y, mode, !!action || animator.busy);
    }
    // A hard hit owns the spine. Let the gait back in as the reaction fades.
    const travelWeight = Math.max(0, 1 - Math.hypot(this.impact.x, this.impact.z) / 0.26);
    animator.update(elapsed, this.impact.x + travel.x * travelWeight, this.impact.z + travel.z * travelWeight,
      this.reducedMotion ? undefined : this.gesture, this.impact.twist);
    this.moth?.(dt * this.marks.animRate, speed, animator.current, animator.progress, pulse, this.gustTime);
  }

  update(u: ChampionUnit, pose: Pose, time: number, dt: number): void {
    const { root, body, rig, particles } = this;
    // Alive again (next round, training respawn): put the model back together.
    if (this.ragdoll && !u.dead) {
      this.endRagdoll();
      this.clearCombatEffects();
    }
    if (u.dead) {
      this.gesture.reset();
      this.releaseMark.visible = false;
    } else this.releaseMark.update(dt, this.reducedMotion);
    const casting = u.cast ? abilityOf(u, u.cast.slot) : undefined;
    const gathering = casting?.kind === "dash" && casting.vfx?.code === "cairn_ram";
    const elapsed = u.cast && !u.dead ? u.cast.total - u.cast.time : 0;
    const power = casting?.kind === "smash" && powerReady(u);
    const duration = gathering ? casting.charge?.time : power || casting?.kind === "faultLine" ? u.cast?.total : 0;
    const windUp = duration ? Math.min(1, elapsed / duration) : 0;
    this.faultLight?.(windUp, power, gathering);
    const brace = this.jadeGuard && !u.dead && u.brace ? abilityOf(u, u.brace.slot) : undefined;
    const guarding = brace?.kind === "brace";
    const guardLeft = u.brace?.time ?? 0;
    this.jadeGuard?.(guarding ? Math.max(0, Math.min(1, guardLeft * 9, (brace.duration - guardLeft) * 10)) : 0);
    if (this.ragdoll) {
      this.ragdoll.update(dt);
      if (this.voidMelt >= 0) {
        this.voidMelt += dt;
        setZoneMelt(this.veilMats.map((v) => v.mat), Math.min(1, Math.max(0, this.voidMelt - VOID_MELT_DELAY) / VOID_MELT_TIME));
      }
      this.marks.hide();
      this.charge.visible = this.empower.visible = false;
      if (this.held) this.held.visible = false;
      // The free motes were last positioned around a standing rig. Power down with the Core.
      this.field?.update(time, 0);
      // Its candles go out as it falls.
      this.flames?.update(time, dt, false, VEIL_OPACITY[this.veilLook]);
      this.flashT = Math.max(0, this.flashT - dt);
      this.showFlash();
      return;
    }
    this.flashT = Math.max(0, this.flashT - dt);
    this.swing = Math.max(0, this.swing - dt);
    this.bash = Math.max(0, this.bash - dt);

    // Off the ground: the arc of a leap, or floating.
    const hoverLeft = statusTime(u, "hover");
    // (Up on a perch, status `perch`: lifted to the top of what the line stuck to, and still.)
    const floating = hoverLeft > 0 ? HOVER_HEIGHT * Math.min(1, hoverLeft / 0.2) + Math.sin(time * 5) * 0.08 : hasStatus(u, "perch") ? (this.perchTop ?? PERCH_HEIGHT) : 0;
    this.lift += (floating - this.lift) * Math.min(1, dt * 14);
    // Held overhead by a champion who grabbed it: up over its carrier's head (its own state says so: `forced`).
    const carried = !u.dead && u.forced?.kind === "carry";
    this.carry += ((carried ? 1 : 0) - this.carry) * Math.min(1, dt * CARRY_RATE);
    if (!carried && this.carry < 0.01) this.carry = 0;
    const k = u.leap ? Math.min(1, u.leap.t / u.leap.duration) : 0;
    // Coming down on a stake: the arc ends on its top, and the perch that follows starts there.
    if (u.leap && this.leapTop !== null) this.lift = k * this.leapTop;
    this.height = u.leap ? leapHeight(k, u.leap.pad ? undefined : abilityOf(u, u.leap.slot)) + (this.leapTop !== null ? this.lift : 0) : this.lift + CARRY_HEIGHT * this.carry;
    if (u.leap?.jumpPad) this.height = padHeight({ progress: k });
    if (casting?.kind === "faultLine") this.height += faultHeight((windUp - casting.takeoffShare) / (1 - casting.takeoffShare));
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
      // a clip of its own (Hystrix's Recoil, a jump back) is drawn by it, neither banked nor run on the legs.
      const charge = !!u.dash && !!this.animator && !!abilityClip(this.rig.anim?.setup, abilityOf(u, u.dash.slot)?.id ?? "");
      const jumping = this.jumpingScurry(u);
      // Stepping apart from her Double (the `double` command's `split`): stepped as it steps, not banked and still
      // facing her aim, so neither stands out.
      const splitting = !!u.scurry && abilityOf(u, u.scurry.slot)?.kind === "companionCommand";
      body.rotation.x = u.dash && !charge ? 0.45 : 0;
      const scuttle = u.scurry && u.scurry.total > 0 && u.champion === "gochu" && !this.reducedMotion
        ? Math.sin(Math.PI * u.scurry.time / u.scurry.total) : 0;
      body.rotation.z = u.champion === "gochu" ? -0.22 * scuttle : u.scurry && !jumping && !splitting ? 0.32 : 0;
      const channel = u.channel && abilityOf(u, u.channel.slot);
      const spinning = channel && abilityClip(this.rig.anim?.setup, channel.id)?.spin;
      this.spin = spinning ? this.spin + dt * spinning : 0;
      // A bristle stance turns the back to the aim: half way round during its wind-up, all the way while it lasts.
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
      // A slide on the body faces the way it goes, wherever the cursor is.
      const sliding = this.slidingScurry(u);
      const possessTravel = u.champion === "varga" && u.possess && u.possess.phase !== "in" ? u.possess : null;
      const face = possessTravel ? Math.atan2(possessTravel.vx, possessTravel.vz) : sliding && !splitting && u.scurry ? Math.atan2(u.scurry.vx, u.scurry.vz) : pose.face;
      // Lead with the claw during the short side step. Keep the aim and targeting state unchanged.
      body.rotation.y = face + this.spin + this.about + this.curlSpin - scuttle * 1.26;
      const speed = Math.hypot(u.vx, u.vz);
      // A knock or a pull displaces the body without running the legs at the speed of the hit.
      const moving = speed > 0.6 && !u.forced && !gathering && !u.leap && !charge && !jumping && !u.roll && !possessTravel;
      this.moving = moving;
      if (this.animator) {
        // The way it goes, from the way the model faces: its legs turn to it (not while it spins on the spot).
        const heading = moving && !spinning ? Math.atan2(u.vx, u.vz) - body.rotation.y : 0;
        // Recall also happens on timeout. Never interrupt an attack to catch the Core.
        if (this.field && this.fieldWasOut && !this.stowed && !u.cast && !u.dead &&
          (!this.animator.busy || this.animator.current === "deploy"))
          this.animator.play("recall", moving);
        this.fieldWasOut = this.stowed;
        this.animate(u, moving ? speed : 0, heading, dt);
        this.braids?.update(dt);
        // After the clips: they key every bone's scale, the thing in hand's included.
        if (this.stowed) {
          this.stowBone?.scale.setScalar(0);
          // While deployed, the filaments meet at the vacant chest socket.
          if (this.fieldSocket) this.stowBone?.position.copy(this.fieldSocket);
        } else if (!this.field) this.stowBone?.scale.setScalar(1);
        this.field?.update(time, this.stowed ? 0.45 : u.cast ? 2.2 : 1.55, this.flashT / this.flashLook.duration);
      } else body.position.y = moving ? Math.abs(Math.sin(time * 10)) * 0.06 : 0;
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
      if (rig.jaw || rig.cheeks || rig.throat || rig.jawBone) {
        // A mouth: open while its stance lasts or something is on its way in or out, cheeks puffed while it is full,
        // the whole body swollen while it is full of champions (a Big Gulp: the sim's own radius says by how much).
        const full = u.mouth?.content.kind;
        const pop = casting?.id === "gulp.spitball" && u.cast && u.cast.total > 0 ? 1 - u.cast.time / u.cast.total : 0;
        const open = pop > 0.76 || !!u.maw || casting?.kind === "gulp" || casting?.kind === "spit" || (casting?.kind === "projectile" && !!casting.tongue);
        if (rig.jaw) rig.jaw.rotation.x += ((open ? JAW_OPEN : 0) - rig.jaw.rotation.x) * Math.min(1, dt * 20);
        const puffed = CHEEK_SIZE * (full && full !== "gulp" ? CHEEK_PUFF : 1);
        for (const cheek of rig.cheeks ?? []) cheek.scale.setScalar(cheek.scale.x + (puffed - cheek.scale.x) * Math.min(1, dt * 14));
        // A model's throat pouch, set after its clips (which key it at rest every frame), eased on its own clock.
        // A stored volley grows the pouch in steps. A breath without a catch is smaller.
        const shots = u.mouth?.content.kind === "shots" ? u.mouth.content.shots.length : 0;
        // Anticipate the automatic release without suggesting a direction for a random spit.
        const gulp = u.mouth?.content.kind === "gulp" ? Math.max(0, 1 - u.mouth.time / 0.35) : 0;
        const puff = shots ? 1.24 + 0.11 * Math.min(3, shots)
          : full && full !== "gulp" ? THROAT_PUFF : u.maw ? 1.14 : 1 + 0.22 * Math.sin(Math.PI * pop) + 0.54 * gulp;
        this.throatPuff += (puff - this.throatPuff) * (1 - Math.exp(-dt * 17));
        rig.throat?.scale.setScalar(this.throatPuff);
        // A model's jaw, the same: turned down from where its clips keep it.
        this.jawOpen += ((open ? 1 : 0) - this.jawOpen) * Math.min(1, dt * 20);
        if (rig.jawBone) {
          const { bone, rest, head } = rig.jawBone;
          bone.quaternion.copy(rest).multiply(JAW_TURN.setFromAxisAngle(X_AXIS, -MODEL_JAW_OPEN * this.jawOpen));
          // The head tipped back about the hinge, so the camera above sees in: from where its clip put it this frame,
          // or, when no clip keys it (a still track is dropped from the file), from where it was before the last tip.
          if (head) {
            if (!head.bone.quaternion.equals(head.set)) head.base.copy(head.bone.quaternion);
            const tip = JAW_TURN.setFromAxisAngle(this.tmp.copy(X_AXIS).applyQuaternion(rest), MODEL_HEAD_TOSS * this.jawOpen);
            head.bone.quaternion.copy(head.base).multiply(tip);
            head.set.copy(head.bone.quaternion);
          }
        }
        const swell = full === "gulp" ? u.radius / this.champion.stats.radius : 1;
        this.swollen += (swell - this.swollen) * Math.min(1, dt * 12);
        if (this.inFlop && !u.leap && !u.dead && !this.reducedMotion) this.flopTime = 0.24;
        this.inFlop = !!u.leap && u.champion === "gulp" && u.leap.slot === "mobility";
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
    // A code effect standing in its place (Senba come apart into a flock, a champion turned into a paper frog): the
    // body shrinks away down to the floor, narrowing a little, and is gone.
    const shown = this.presence;
    const narrow = 0.75 + 0.25 * shown;
    // A brief, volume-preserving compression after Belly Flop. Keep the ground ring and hit radius unchanged.
    let squash = u.dead ? 1 : this.impact.squash;
    if (this.flopTime > 0) {
      this.flopTime = u.dead || this.reducedMotion ? 0 : Math.max(0, this.flopTime - dt);
      const t = 1 - this.flopTime / 0.24;
      squash -= 0.26 * Math.sin(2 * Math.PI * t) * (1 - t) ** 2;
    }
    const width = wide * narrow / Math.sqrt(squash);
    body.scale.set(width, size * squash * (1 - MELT_FLAT * this.sunk) * Math.max(0.001, shown), width);
    body.visible = shown > 0.03;
    // A doom is a candle over the head for all to see: it burns down with the doom's time, and what it was fed shows in its flame.
    const doom = u.dead ? undefined : statusOf(u, "doom");
    this.candle.visible = !!doom;
    // Lit, it grows up out of the wax her shot threw up into it (vfx/wick/Doom.ts), after that wax arrives.
    // A new doom (none before, or one put on afresh: its time went up) starts growing again.
    const fresh = !doom || doom.time > this.candleTime;
    this.candleTime = doom?.time ?? 0;
    this.candleIn = (fresh ? -DOOM_CANDLE.growDelay / DOOM_CANDLE.grow : this.candleIn) + (doom ? dt / DOOM_CANDLE.grow : 0);
    if (doom) {
      const grown = Math.max(0.001, 1 - (1 - Math.min(1, Math.max(0, this.candleIn))) ** 2);
      const tall = candleTall(doom) * grown;
      this.candleWax.scale.y = tall;
      this.candleWick.position.y = tall;
      this.candleFlame.setSize(candleFlame(doom.fed ?? 0));
    }
    this.candleFlame.update(time, dt, !!doom, VEIL_OPACITY[this.veilLook]);

    // A counter is drawn as its shell over the model (render/counterShell.ts) when its kit has one.
    const counter = statusOf(u, "counter");
    const countering = (!!counter || !!u.fakeOut) && !u.dead;
    const counterLeft = counter ? counter.time : (u.fakeOut?.time ?? 0);
    this.counterShell?.update(countering, counterLeft, this.root.position.y, time, dt, VEIL_OPACITY[this.veilLook]);
    this.counterAura?.update(countering, counterLeft, time, dt, VEIL_OPACITY[this.veilLook]);
    // The body goes see-through under the shell: a hologram (HOLO_OPACITY).
    if (this.counterShell) this.applyOpacity();
    // Its other statuses round the model (statusLooks.ts). A shield or a guard its own code effect draws (Flame
    // Shield's shell of heat, Blubber's water) gets no shell on top when it put it on itself, nor a shield its giver's
    // module draws (Allegro's); a puddle none either (its tag says IMMUNE, and there is nothing standing to guard). A
    // brace is an immunity, a feint a parry, though no status says so; a counter its own shell draws gets none.
    const ownStatus = (id: StatusId): boolean => statusOf(u, id)?.source === u.id;
    this.marks.update(u, {
      time,
      dt,
      lift: u.leap ? 0 : this.height,
      opacity: VEIL_OPACITY[this.veilLook],
      shellOk: (id) =>
        !(id === "shield" && ((this.shieldDrawn && ownStatus(id)) || this.shellDrawn || (guarding && ownStatus(id) && statusOf(u, id)?.slot === u.brace?.slot))) &&
        !(id === "guard" && this.guardDrawn && ownStatus(id)) &&
        !(id === "invulnerable" && u.melt) &&
        !(id === "counter" && this.counterShell),
      shellExtra: u.brace && !u.melt && !guarding ? "invulnerable" : u.fakeOut && !this.counterShell ? "counter" : undefined,
      off: u.dead,
    });

    this.showFlash();

    // Arm: raised while winding up, swings through on release.
    const sw = this.swing / SWING_TIME;
    if (this.animator) {
      // Clips move the weapon arm of an animated model.
    } else if (rig.swingAxis === "x") rig.arm.rotation.x = u.cast ? 0.75 : this.swing > 0 ? 0.9 * sw : 0;
    else rig.arm.rotation.y = u.channel && this.champion.id === "grakk" ? 1.57 : u.cast ? 1.5 : this.swing > 0 ? 1.3 - 2.5 * (1 - sw) : 0.35;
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
      const a = casting;
      const k = windUpShare(cast, a);
      const stitch = a?.kind === "groundAoe" && a.embroidery && !this.reducedMotion
        ? 0.12 * Math.max(0, Math.cos(TAU * k * a.embroidery.count)) ** 6 : 0;
      this.charge.show(cast.slot, a?.color ?? this.champion.color, k, stitch * Math.min(1, 8 * k), !!a && !!exBaseOf(a.id),
        this.gesture.shape, this.reducedMotion ? 0 : this.gesture.gather);
      if (this.rig.anim) {
        const focus = this.gesture.locate(this.animator?.current ?? null, this.rig.arm);
        this.root.worldToLocal(this.charge.position.copy(focus));
      } else this.charge.getWorldPosition(this.gesture.focus);
      this.tmp.copy(this.gesture.focus);
      if (a?.id === "hush.moonpollen" && !this.reducedMotion) {
        if (Math.random() < dt * 45) particles.emit(this.tmp.x, this.tmp.y, this.tmp.z, { n: 2, spd: 0.54, vy: -0.35, grav: 1.5,
          col: rgb("#fff4ae"), col2: rgb("#8fffea"), life: 0.35, size: 0.16, size1: 0.03, jit: 0.26 });
      } else if (!this.reducedMotion && k < 0.9 && Math.random() < dt * (cast.slot === "secondary" ? 52 : 30)) {
        // Converge quickly: a long-lived spark would point back at the hand's previous pose.
        const ang = Math.random() * TAU;
        const life = 0.14 - 0.04 * k;
        const r = life * 4.8;
        particles.emit(this.tmp.x + Math.cos(ang) * r, this.tmp.y + rand(-0.3, 0.5), this.tmp.z + Math.sin(ang) * r, {
          spd: 5,
          dx: -Math.cos(ang),
          dz: -Math.sin(ang),
          cone: 0,
          col: this.pcol[0],
          col2: this.pcol[1],
          life,
          size: 0.24,
          size1: 0.035,
        });
      }
    }
    this.empower.visible = powerReady(u) && !u.dead;
    if (this.empower.visible) this.empower.scale.setScalar(0.5 + Math.sin(time * 14) * 0.08);
    if (this.weaponGlow) this.glowWeapon(u, this.weaponGlow, dt);
    // Snuffed under the floor and in death; lit again as she rises. They fade with the veil (a see-through look).
    if (this.flames) this.flames.update(time, dt, !u.dead && !u.melt, VEIL_OPACITY[this.veilLook]);
    if (this.held) {
      // What the mouth holds, for everyone to see: a crate as a box, the orb as a big glowing ball, a caught shot in its own glow, a friend, his companion.
      const c = u.dead ? undefined : u.mouth?.content;
      this.held.visible = !!c && c.kind !== "gulp";
      if (c && c.kind !== "gulp") {
        this.held.geometry = c.kind === "crate" ? G.box : G.sphere;
        this.held.material.color.set(c.kind === "shots" ? (c.shots[0]?.visual.glow ?? this.champion.color) : HELD_COLOR[c.kind]);
        this.held.scale.setScalar(HELD_SIZE * (c.kind === "crate" || c.kind === "orb" ? 1.6 : 1) * (1 + Math.sin(time * 6) * 0.08));
        this.held.rotation.y = time * 2;
      }
    }

    if (u.dead) return;
    if (rig.gem && Math.random() < dt * 7) {
      rig.gem.getWorldPosition(this.tmp);
      particles.emit(this.tmp.x, this.tmp.y, this.tmp.z, { spd: 0.4, vy: 1.2, col: this.pcol[0], col2: this.pcol[1], life: 0.5, size: 0.18 });
    }
    if (Math.random() < dt * this.marks.embers) {
      // Embers off a burning body (statusMarks.ts says when).
      particles.emit(pose.x + rand(-0.25, 0.25), this.height + rand(0.7, 1.5), pose.z + rand(-0.25, 0.25), { spd: 0.25, vy: 1.4, col: EMBER_COL, col2: EMBER_COL2, life: 0.7, size: 0.2, jit: 0.5 });
    }
    if (Math.random() < dt * this.marks.drops) {
      // Drops off a bleeding body (statusMarks.ts says when), falling to the floor.
      const col = rgb(this.marks.dropColor);
      particles.emit(pose.x + rand(-0.3, 0.3), this.height + rand(0.5, 1.2), pose.z + rand(-0.3, 0.3), { spd: 0.3, vy: -0.4, grav: 9, col, col2: col, life: 0.45, size: 0.13, size1: 0.08, jit: 0.15 });
    }
    const stuck = Math.round(statusStrength(u, "quills"));
    this.stuck.forEach((q, i) => (q.visible = i < stuck));
    if (u.roll && Math.random() < dt * (u.roll.phase === "go" ? 70 : 30)) {
      // Dust from under the ball.
      particles.emit(pose.x, 0.2, pose.z, { spd: 1.6, vy: 0.8, col: DUST_A, col2: DUST_B, life: 0.4, size: 0.4, jit: 0.5 });
    }
    // A slide on the body leaves its own wet streak and spray (Rosmar's module, vfx/haul/BellySlide.ts).
    if (u.scurry && !this.slidingScurry(u) && Math.random() < dt * 50) {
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

/** How fast the Anchor settles into a new lay (1/s). */
const ANCHOR_SETTLE = 16;

/**
 * Her Votives: the candles on their dish (where each stands, how tall, and the stub left unlit), how high they float
 * beside her and how they bob, and how fast they settle on the floor of their circle and rise from it again (1/s).
 */
const VOTIVE_CANDLES: readonly { x: number; z: number; h: number }[] = [
  { x: -0.12, z: 0.05, h: 0.34 },
  { x: 0.1, z: 0.1, h: 0.24 },
  { x: 0.02, z: -0.12, h: 0.42 },
  { x: 0.16, z: -0.08, h: 0.18 },
  { x: -0.14, z: -0.12, h: 0.12 },
];
const VOTIVE_LIT = 4;
/** The four fitted GLB wick tips in the dish's local coordinates, tallest candles only (x, y, z). */
const VOTIVE_MODEL_WICKS: readonly (readonly [number, number, number])[] = [
  [-0.11142, 0.40889, -0.06414],
  [0.00914, 0.50, -0.12294],
  [0.04785, 0.32975, 0.06631],
  [0.14287, 0.41109, -0.06284],
];
const VOTIVE_FLOAT = 1.5;
const VOTIVE_BOB = 0.07;
const VOTIVE_SETTLE = 6;
/** Their flames, against the size of those on her model. */
const VOTIVE_FLAME = 0.7;
/** How strongly an effigy's link ring is drawn while it holds nobody, and while it holds somebody. */
const LINK_RING_IDLE = 0.13;
const LINK_RING_HELD = 0.28;

/** How far the Kimchi Jar's toss goes: its arc is drawn over it. */
const TOSS_DISTANCE = kimchiJar.command.kind === "jar" ? kimchiJar.command.toss.distance : 1;

export class CompanionView {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly mats: Mats = [];
  private halo?: THREE.Mesh;
  private readonly head?: THREE.Object3D;
  private readonly legs: THREE.Object3D[] = [];
  private readonly flying: boolean;
  private flashT = 0;
  private flashOn = false;
  private bite = 0;
  /** How far a rolling companion has turned over. */
  private spin = 0;
  /** A jar with its owner hidden in it (the `jar` command's `hide`): set by the view every frame. */
  occupied = false;
  /**
   * A companion that rolls as a ball (BALLS): what turns about its middle, its turn in the world's axes, how fast it
   * turns (rad/s about the vector), the squash of a knock and its speed, and whether and how fast it rolled last frame.
   */
  private ball?: { group: THREE.Group; middle: number; radius: number; turn: THREE.Quaternion | null; spin: THREE.Vector3; squash: number; squashV: number; rolling: boolean; speed: number };
  /** The Anchor: the links lying beside it (hidden once it is off its crown), how far it is tipped, its middle's height. */
  private readonly loose: THREE.Object3D[] = [];
  private tip = 0;
  private lift = STAND_Y;
  private readonly seed: number;
  /** Clip playback when the companion has an animated model (the Hound, the Owl), else null. */
  private animator: Animator | null = null;
  /** A lantern's light on the ground (the Lantern Moth): its reach, brighter the stronger the light. */
  private lightDisc?: THREE.Mesh;
  private lightRing?: THREE.Mesh;
  private readonly wings: THREE.Object3D[] = [];
  /** The Wisp's body, drawn by its code effect. */
  private wisp?: WispBody;
  /** Her Votives: the flames on their candles, the glyph of their circle, how far they have settled, where the glyph is traced from. */
  private votive?: { flames: CandleFlames; glyph: GlyphRing; down: number; start: number | null };
  /** An effigy's thread along the floor to the champion it stands for (tether). */
  private thread?: ReturnType<typeof waxThread>;
  /** An effigy's link drawn on the floor round it: brighter while it holds somebody. */
  private linkRing?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** A stake in flight: what turns it end over end, and where it was thrown from (seen first), for its arc. */
  private readonly sunRays: Mats = [];
  private spinner?: THREE.Group;
  private thrownFrom: { x: number; z: number } | null = null;
  /** A Fork's last pulse (view time) and the lock it left, to shake it while it cannot be rung again. */
  private rungAt = -Infinity;
  private lastLock = 0;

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
    if (kind === "lodestone") return; // Drawn by the magnetic field effect.
    if (kind === "lanternMoth" && this.animatedModel(kind)) {
      // The animated moth (lantern_moth_rig.py) is in the body: its glowing abdomen is the lantern, brighter the
      // stronger the light (update). Its reach is drawn on the ground while it hangs, as below.
      body.position.y = 1.8;
      this.addLightDisc();
    } else if (kind === "bat") {
      // The rig's source stands from z=0 to 1 in Blender, with a 2.35 m
      // wingspan. Fit it around the old companion pivot; keep the fallback.
      const animated = this.animatedModel(kind);
      if (animated) {
        const model = body.children[0]!;
        model.scale.setScalar(0.65);
        model.position.y = -0.31;
      } else {
        // A placeholder: a dark round body, two ears, two wings of a bent quad each that beat (update), red eyes none: a
        // thing of hers, not a character. It swells as it drinks.
        const { M, add } = builder(body, this.mats);
        const fur = M(0x3a1420), skin = M(0xa32a42);
        add(G.sphere, fur, 0, 0, 0, [0.17, 0.19, 0.22]);
        for (const sx of [-1, 1]) {
          add(G.cone, fur, sx * 0.09, 0.2, 0.06, [0.05, 0.16, 0.04]);
          const wing = new THREE.Group();
          wing.position.set(sx * 0.12, 0.04, 0);
          body.add(wing);
          add(G.box, skin, sx * 0.24, 0, 0, [0.46, 0.025, 0.34], wing).rotation.z = sx * 0.12;
          add(G.box, skin, sx * 0.58, 0.02, -0.08, [0.3, 0.025, 0.2], wing).rotation.y = sx * 0.5;
          this.wings.push(wing);
        }
      }
      this.halo = new THREE.Mesh(G.sphere, basic(0xe0304c, 0.9));
      this.halo.position.y = -0.14;
      this.halo.scale.setScalar(0.001);
      body.add(this.halo);
      body.position.y = 1.7;
      body.scale.setScalar(1.35);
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
    } else if (kind === "votive") {
      // Her Votives: a cluster of ivory candles of uneven height on a little pewter dish, four of them lit in her own
      // flame (candleFlames.ts) and a stub that has burnt out. They float on their way where they are sent;
      // there they set down on the floor, and the circle is drawn round them as a glyph of light (update).
      const wicks: THREE.Object3D[] = [];
      const wickAt = (x: number, y: number, z: number): void => {
        const wick = new THREE.Object3D();
        wick.name = "votive-wick";
        wick.position.set(x, y, z);
        body.add(wick);
        wicks.push(wick);
      };
      if (this.rigidModel(kind, body)) {
        for (const [x, y, z] of VOTIVE_MODEL_WICKS) wickAt(x, y, z);
      } else {
        const { M, add } = builder(body, this.mats);
        const wax = M(0xf3e3b3);
        const dark = M(0x4a3a2c);
        const pewter = M(0x7d7f86);
        add(new THREE.CylinderGeometry(0.27, 0.22, 0.05, 14), pewter, 0, 0.025, 0);
        VOTIVE_CANDLES.forEach((v, i) => {
          add(new THREE.CylinderGeometry(0.055, 0.065, v.h, 8), wax, v.x, 0.05 + v.h / 2, v.z);
          add(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 4), dark, v.x, 0.05 + v.h + 0.02, v.z);
          if (i < VOTIVE_LIT) wickAt(v.x, 0.05 + v.h + 0.03, v.z);
        });
      }
      body.position.y = VOTIVE_FLOAT;
      const flames = CandleFlames.on(wicks, WICK_FLAME, root);
      flames.setSize(VOTIVE_FLAME);
      const cmd = votive.command;
      const glyph = new GlyphRing(cmd.kind === "circle" ? cmd.radius : 3, WICK_FLAME, root);
      this.votive = { flames, glyph, down: 0, start: null };
    } else if (kind === "effigy") {
      // A wax doll the height of a champion's chest: a lump of a body, a round head with two dark eyes, stubs of arms
      // and legs, a long pin through it, standing in its own little puddle. Its thread runs along the floor (tether).
      if (!this.rigidModel(kind, body)) {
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
      }
      this.thread = waxThread();
      // Its link on the floor (EffigyAbility.link): who stands inside it is the one the wax takes. Faint while it holds nobody.
      const doll = getChampion("wick").abilities.ultimate;
      this.linkRing = new THREE.Mesh(G.hairline, basic(0xf3e3b3, LINK_RING_IDLE, true));
      this.linkRing.scale.setScalar(doll?.kind === "effigy" ? doll.link : 6);
      this.linkRing.position.y = 0.045;
      root.add(this.thread.mesh, this.linkRing);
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
      const hog = buildHoglet(body, companionPaint(this.mats));
      this.spinner = hog.back;
      this.head = hog.head;
      this.legs.push(...hog.legs);
    } else if (kind === "ticker") {
      const mine = buildTicker(body, companionPaint(this.mats));
      this.head = mine.key;
      this.legs.push(...mine.legs);
      this.halo = new THREE.Mesh(G.sphere, basic(0xffc35a, 0.94));
      this.halo.position.y = 0.8;
      this.halo.visible = false;
      body.add(this.halo);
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
    } else if (kind === "sunDisc") {
      const { M, add } = builder(body, this.mats);
      const rim = M(0xc98f33), core = M(0xe3cb80);
      const wheel = this.spinner = new THREE.Group();
      body.add(wheel);
      const spoke = new THREE.BoxGeometry(1, 1, 1);
      const vertices = spoke.attributes.position!;
      for (let i = 0; i < vertices.count; i++) {
        vertices.setX(i, vertices.getX(i) * (1 + .86 * vertices.getZ(i)));
      }
      spoke.computeVertexNormals();
      // One separately lit panel per eighth of the disc's remaining health.
      for (let i = 0; i < 8; i++) {
        const a = TAU * i / 8;
        const ray = M(0xfff2ae);
        const panel = add(spoke, ray, 0.365 * Math.sin(a), 0, 0.365 * Math.cos(a), [0.15, 0.082, 0.42], wheel);
        panel.rotation.y = a;
        const clasp = add(G.box, rim, .57 * Math.sin(a), 0, .57 * Math.cos(a), [.142, .11, .113], wheel);
        clasp.rotation.y = a;
        this.sunRays.push(ray);
      }
      add(new THREE.TorusGeometry(.548, .045, 6, 48), rim, 0, 0, 0, [1, 1, 1], wheel).rotation.x = Math.PI / 2;
      add(G.sphere, rim, 0, 0, 0, [0.246, 0.11, 0.246], wheel);
      add(G.sphere, core, 0, .049, 0, [0.207, .113, .207], wheel);
      add(G.oct, M(0x235abd), 0, -.11, 0, [.10, .067, .14], wheel);
    } else if (kind === "tuningFork" && this.forkModel()) {
      // His Fork (above), and a bead of light between its prongs that swells when it can be rung again. Its reach is
      // drawn on the ground while it stands (Fx.ts).
    } else if (kind === "tuningFork") {
      // A placeholder while his model is not loaded: a tuning fork standing on a round foot, two steel prongs on a stem,
      // and the bead of light.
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
      const fitted = this.rigidModel(kind, body);
      this.loose.push(buildAnchor(body, companionPaint(this.mats), !fitted));
      body.scale.setScalar(ANCHOR_SCALE);
      body.rotation.order = "YXZ";
    } else if (kind === "boulder") {
      const ball = this.addBall(kind);
      if (!this.rigidModel(kind, ball)) {
        const { M, add } = builder(ball, this.mats);
        const shell = M(0x806d56);
        add(new THREE.DodecahedronGeometry(0.71, 0), shell, 0, 0, 0);
        add(BOULDER_SPIKES, jadeSurface(), 0, 0, 0).userData.noInk = true;
      }
    } else if (kind === "kimchiJar") {
      const ball = this.addBall(kind);
      if (this.rigidModel(kind, ball)) buildJarMark(ball, companionPaint(this.mats));
      else buildJar(ball, companionPaint(this.mats));
    } else if (kind === "stake") {
      // The stake in flight, the same one that will stand (StakeModel.ts): turned end over end about its middle, so
      // that it comes down foot first. Thrown and gone; what stays is the obstacle.
      const spinner = new THREE.Group();
      const stake = buildStake();
      stake.group.position.y = -STAKE_MIDDLE;
      spinner.add(stake.group);
      body.add(spinner);
      this.spinner = spinner;
    } else if (kind === "crane") {
      this.wings.push(...buildCrane(body, companionPaint(this.mats)));
      body.position.y = 1.8;
    } else if (kind === "spirit") {
      // Efua's Spirit is drawn by her module (vfx/efua/): this view has only what lies round it, no body of its own.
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
    } else if (kind === "shuttle") {
      if (!this.rigidModel(kind, body)) {
        const { M, add } = builder(body, this.mats);
        const gold = M(0xffbd22), ivory = M(0xffefce), rose = M(0xec1853);
        add(new THREE.CylinderGeometry(0.15, 0.045, 1.6, 10), gold, 0, 0.8, 0);
        const eye = add(new THREE.TorusGeometry(0.24, 0.086, 8, 16), gold, 0, 1.96, 0);
        eye.scale.y = 1.75;
        eye.rotation.x = -0.42;
        add(new THREE.TorusGeometry(0.45, 0.055, 6, 20), ivory, 0, 0.08, 0).rotation.x = Math.PI / 2;
        add(new THREE.TorusGeometry(0.28, 0.045, 6, 16), rose, 0.25, 1.92, 0).rotation.x = 1.1;
      }
    } else if (kind === "standard") {
      if (!this.rigidModel(kind, body)) buildStandard(body, companionPaint(this.mats));
      if (standard.command.kind === "post" && standard.command.aura) {
        this.lightRing = new THREE.Mesh(G.threadRing, basic(0xffc93c, 0.4));
        this.lightRing.scale.setScalar(standard.command.aura.radius);
        this.lightRing.position.y = 0.05;
        this.lightRing.visible = false;
        root.add(this.lightRing);
      }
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
    // Sudden death's void does not eat a companion: it darkens to a silhouette there (zone.ts).
    setZoneRole(body, "body");
  }

  /** Height of the health bar anchor. */
  get barHeight(): number {
    // Over his Fork's prongs, not across them.
    if (this.kind === "tuningFork" && this.spinner) return FORK_HEIGHT + 0.3;
    return this.flying ? 2.45 : 1.55;
  }

  get centerHeight(): number {
    return this.flying ? 1.8 : 0.8;
  }

  /** A ball that rolls (BALLS): the group it is built in, about its middle. */
  private addBall(kind: string): THREE.Group {
    const spec = BALLS[kind]!;
    const group = new THREE.Group();
    group.position.y = spec.middle;
    this.body.add(group);
    this.ball = { group, ...spec, turn: null, spin: new THREE.Vector3(), squash: 0, squashV: 0, rolling: false, speed: 0 };
    return group;
  }

  /** Something knocked it (a bounce, its owner's blow, a hard stop) at about `speed` m/s: it squashes on a spring. */
  knock(speed = KNOCK_FULL): void {
    if (this.ball) this.ball.squashV += SQUASH.kick * Math.min(1, speed / KNOCK_FULL);
  }

  private rollBall(b: NonNullable<CompanionView["ball"]>, c: CompanionUnit, face: number, dt: number): void {
    // Its turn is in the world's axes, not after the body's yaw: the body stays square to the world.
    this.body.rotation.y = 0;
    const turn = (b.turn ??= new THREE.Quaternion().setFromAxisAngle(UP, face));
    const rolling = c.mode === "roll";
    const speed = Math.hypot(c.vx, c.vz);
    if (rolling && speed > 0.05) {
      // About the axis across the way it rolls, as far as its edge runs: up × velocity, over its radius.
      ROLL_AXIS.set(c.vz, 0, -c.vx).divideScalar(b.radius);
      b.spin.lerp(ROLL_AXIS, 1 - Math.exp(-dt * ROLL_GRIP));
    } else {
      // Stopped against something while still going hard: a knock. (Rolled to rest, it was slow by then.)
      if (b.rolling && b.speed > HARD_STOP) this.knock(b.speed);
      b.spin.multiplyScalar(Math.exp(-dt * ROLL_COAST));
      // Curling up for a roll it faces the cursor; lying, the way it went.
      turn.slerp(ROLL_REST.setFromAxisAngle(UP, face), 1 - Math.exp(-dt * ROLL_SETTLE));
    }
    const w = b.spin.length();
    if (w > 1e-4) turn.premultiply(ROLL_TURN.setFromAxisAngle(ROLL_AXIS.copy(b.spin).divideScalar(w), w * dt)).normalize();
    b.group.quaternion.copy(turn);
    // The squash, in steps short enough for the spring to stay steady on a slow frame. On the body, which does not
    // turn: flattened toward the floor it stands on.
    for (let left = dt; left > 1e-6; left -= SQUASH.step) {
      const h = Math.min(left, SQUASH.step);
      b.squashV += (-SQUASH.stiff * b.squash - SQUASH.damp * b.squashV) * h;
      b.squash = Math.max(-SQUASH.max, Math.min(SQUASH.max, b.squash + b.squashV * h));
    }
    this.body.scale.set(1 + b.squash * 0.5, 1 - b.squash, 1 + b.squash * 0.5);
    b.rolling = rolling;
    b.speed = speed;
  }

  flash(): void {
    this.flashT = FLASH_TIME;
    if (this.animator && !this.animator.busy) this.animator.play("hit", false);
  }

  /** It bit (the Owl: threw its feathers); `heavy` is the pounce landing on its target. */
  attack(heavy = false): void {
    this.bite = 0.18;
    this.animator?.play(this.kind === "owl" ? "attack" : this.kind === "bat" ? "bite" : heavy ? "pounce" : "bite", false);
  }

  /**
   * An effigy's thread: drawn along the floor from where it stands to `to`, the champion it stands for; none when
   * `to` is null (the viewer does not see that champion).
   */
  tether(to: { x: number; z: number } | null, holds = !!to, time = 0): void {
    if (!this.thread) return;
    if (this.linkRing) this.linkRing.material.opacity = holds ? LINK_RING_HELD : LINK_RING_IDLE;
    this.thread.mesh.visible = !!to;
    if (!to) return;
    const dx = to.x - this.root.position.x;
    const dz = to.z - this.root.position.z;
    this.thread.set(dx, dz, time);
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

  /**
   * Trill's Fork drawn as the model he holds, when it is loaded: stood on its ball, its prongs across, turned end over
   * end about its middle in flight (`spinner`), the bead between its prongs. False while it is not, for the placeholder.
   */
  private forkModel(): boolean {
    const model = propModel(FORK_PROP, FORK_HEIGHT);
    if (!model) return false;
    // Laid out for flight (the haft along +z, prongs forward, flat in XZ): thickened across, then stood up, prongs up,
    // their faces to the camera.
    model.scale.x *= FORK_GIRTH;
    model.scale.y *= FORK_GIRTH;
    model.rotation.x = -Math.PI / 2;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Its own copy: the hit flash lights this Fork, not every Fork.
      const mat = toonCopy(mesh.material as THREE.Material) as THREE.MeshToonMaterial;
      mesh.material = mat;
      this.mats.push(mat);
      mesh.castShadow = true;
    });
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const mid = (box.max.y - box.min.y) / 2;
    model.position.y = -box.min.y - mid;
    const spinner = new THREE.Group();
    spinner.position.y = mid;
    spinner.add(model);
    this.halo = new THREE.Mesh(G.sphere, basic(0xd9c4ff, 0.9));
    this.halo.scale.setScalar(0.07);
    this.halo.position.y = (FORK_BEAD - 0.5) * 2 * mid;
    spinner.add(this.halo);
    this.body.add(spinner);
    this.spinner = spinner;
    return true;
  }

  /** A fitted R mesh shares the old pivot, animation and hit flash; fallback is still available offline. */
  private rigidModel(kind: string, parent: THREE.Group): boolean {
    const got = characterModel(kind);
    if (!got || got.clips.length) return false;
    parent.add(got.model);
    collectToon(got.model, this.mats);
    return true;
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
    this.votive?.glyph.dispose();
  }

  /** `line`: who holds it on his line, for Rosmar's Anchor (anchorLay.ts). */
  update(c: CompanionUnit, pose: Pose, time: number, dt: number, line?: AnchorLine | null): void {
    this.root.visible = !c.dead;
    if (c.dead) {
      this.thrownFrom = null;
      return;
    }
    this.flashT = Math.max(0, this.flashT - dt);
    this.bite = Math.max(0, this.bite - dt);
    this.root.position.set(pose.x, padHeight(c.padFlight), pose.z);
    this.body.rotation.y = pose.face;
    // A companion has no drawing of its own for any status: all it can be under show as motes (a stun and a slow too).
    emitStatusMotes(this.particles, c, pose.x, pose.z, this.flying ? COMPANION_HEAD_FLYING : COMPANION_HEAD, time, dt);
    if (this.kind === "lodestone") return;
    if (this.kind === "standard" || this.kind === "shuttle") {
      // Flying to where it is planted, it leans along its throw; planted, its ring of guard shows on the floor.
      const standing = c.mode === "cover";
      this.body.rotation.x = standing ? 0 : 0.5;
      // The arc of the throw: highest half way, by how far it still has to go.
      const left = Math.hypot(c.tx - c.x, c.tz - c.z);
      this.body.position.y = standing ? 0 : Math.min(1.2, left * 0.25);
      if (this.lightRing) this.lightRing.visible = standing;
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.kind === "bat") {
      // Quick wingbeats, and the drop under it that grows with every bite it has had. Its owner inside it, it is bigger.
      this.body.scale.setScalar(c.mode === "ridden" ? 1.9 : 1.35);
      this.body.position.y = 1.7 + Math.sin(time * 5 + this.seed) * 0.08;
      if (this.animator) {
        this.animator.locomote(Math.hypot(c.vx, c.vz));
        this.animator.update(dt);
      } else this.wings.forEach((w, i) => (w.rotation.z = (i === 0 ? -1 : 1) * (0.15 + Math.sin(time * 22 + this.seed) * 0.6)));
      this.halo?.scale.setScalar(0.001 + 0.055 * (c.sips ?? 0));
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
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
          const map = glowMap(m);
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
    if (this.kind === "votive" && this.votive) {
      // Floating on their way, bobbing; set down on the floor in the middle of their circle while it stands. The
      // circle is a glyph round the point they were sent to: traced round while it closes, from the side they came
      // from, then standing until its time is up.
      const v = this.votive;
      const drawn = c.mode === "circle";
      v.down += ((drawn ? 1 : 0) - v.down) * Math.min(1, dt * VOTIVE_SETTLE);
      this.body.position.y = (VOTIVE_FLOAT + Math.sin(time * 2.2 + this.seed) * VOTIVE_BOB) * (1 - v.down);
      if (drawn && v.start === null) v.start = pose.face + Math.PI;
      if (!drawn) v.start = null;
      const cmd = votive.command;
      if (cmd.kind === "circle") {
        const closing = Math.max(0, Math.min(1, (c.modeTime - cmd.duration) / cmd.closeTime));
        v.glyph.update(drawn, c.tx - pose.x, c.tz - pose.z, closing, Math.min(c.modeTime, cmd.duration), v.start ?? 0, time);
      }
      v.flames.update(time, dt, true, 1);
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
    if (this.kind === "kimchiJar") {
      // Thrown to its spot: a high arc, end over end. Tossed over him: a low arc, tumbling. Standing: upright, and
      // with Gochu hidden in it (`occupied`) it rattles and steams more.
      const thrown = c.mode === "go";
      const tossed = c.mode === "toss";
      const left = thrown ? Math.hypot(c.tx - c.x, c.tz - c.z) : 0;
      this.spin = thrown || tossed ? this.spin + dt * (tossed ? 16 : 11) : 0;
      // About its middle (it is built about it, BALLS), not its foot.
      if (this.ball) this.ball.group.rotation.x = this.spin;
      this.body.position.y = thrown ? Math.min(1.6, 0.25 + left * 0.3) : tossed ? 0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, c.travel / TOSS_DISTANCE)) : 0;
      this.body.rotation.z = this.occupied && !thrown && !tossed ? Math.sin(time * 31) * 0.05 + Math.sin(time * 13) * 0.03 : 0;
      if (Math.random() < dt * (thrown || tossed ? 36 : this.occupied ? 22 : 10)) {
        this.particles.emit(pose.x, this.body.position.y + 0.85, pose.z, { spd: 0.5, vy: 1.3, col: rgb("#ff8fb3"), col2: rgb("#b8144a"), life: 0.4, size: 0.26, jit: 0.25 });
      }
      if (this.flashT > 0 || this.flashOn) {
        const f = (this.flashT / FLASH_TIME) * 0.9;
        for (const m of this.mats) m.emissive.setRGB(f, f * 0.85, f * 0.7);
        this.flashOn = this.flashT > 0;
      }
      return;
    }
    if (this.ball) {
      // Turning over about its middle while it rolls, upright on the ground as cover.
      this.rollBall(this.ball, c, pose.face, dt);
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
        // smooth pulse, never an on-off blink (nothing flickers, docs/VFX_GUIDE.md §0).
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
    if (this.kind === "sunDisc" && this.spinner) {
      const thrown = c.mode === "go";
      this.body.rotation.set(.46, 0, 0);
      this.body.position.y = thrown ? 1.3 + Math.min(.65, Math.hypot(c.x - c.tx, c.z - c.tz) * .28) : .95 + .075 * Math.sin(3*time);
      this.spinner.rotation.y = time * (thrown ? 6 : .6);
      this.sunRays.forEach((ray, i) => {
        const lit = i < c.hp / c.maxHp * this.sunRays.length;
        ray.color.setHex(lit ? 0xe2cd8a : 0x6b452e);
        ray.emissive.setHex(lit ? 0x2f2409 : 0x000000);
        ray.emissive.addScalar(this.flashT / FLASH_TIME);
      });
      return;
    }
    if (this.kind === "tuningFork") {
      // Thrown: end over end through the air. His model: an arc from his hand, one turn about its middle, upright as it
      // lands on its ball (as a stake's). The placeholder: by how far it still has to go. Standing: still, the bead
      // between its prongs big while it can be rung, small and growing back after a pulse (a smooth swell, nothing blinks).
      const thrown = c.mode === "go";
      if (this.spinner) {
        // Where this throw left from: forgotten once it lands, so a throw from where it stands starts afresh.
        if (!thrown) this.thrownFrom = null;
        const from = thrown ? (this.thrownFrom ??= { x: pose.x, z: pose.z }) : null;
        const total = from ? Math.hypot(c.tx - from.x, c.tz - from.z) : 0;
        const left = Math.hypot(c.tx - pose.x, c.tz - pose.z);
        const p = from && total > 0.05 ? Math.min(1, Math.max(0, 1 - left / total)) : 1;
        const high = stakeArcHeight(total);
        this.body.position.y = 4 * high * p * (1 - p);
        // It stands turned as it flew (it never turns of itself).
        if (from && total > 0.05) this.body.rotation.y = Math.atan2(c.tx - from.x, c.tz - from.z);
        this.spinner.rotation.x = (1 - p) * Math.PI * 2;
        // Rung: it shivers and sways, dying away over the time before it can be rung again (its pulse's cooldown), by
        // the view's clock (the lock steps by ticks).
        if (c.ringLock > this.lastLock + 1e-3) this.rungAt = time;
        this.lastLock = c.ringLock;
        const again = tuningFork.command.kind === "fork" ? tuningFork.command.pulse.cooldown : 0;
        const r = time - this.rungAt;
        const fade = !thrown && again > 0 && r < again ? (1 - r / again) ** FORK_SHAKE.fade : 0;
        this.spinner.rotation.z = FORK_SHAKE.sway * Math.sin(r * FORK_SHAKE.swayRate) * fade;
        this.spinner.rotation.x += FORK_SHAKE.tip * Math.cos(r * FORK_SHAKE.tipRate) * fade;
      } else {
        this.spin = thrown ? this.spin + dt * 12 : 0;
        this.body.rotation.x = this.spin;
        const left = Math.hypot(c.tx - c.x, c.tz - c.z);
        this.body.position.y = thrown ? Math.min(1.6, 0.25 + left * 0.3) : 0;
      }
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
      // Whirled on its chain by the eye through the wind-up, then flying crown first along the aim; caught on Rosmar's
      // line, pulled over toward him by the eye, then swung round him crown outward. Lying: stood on its crown where it
      // stopped. Never spun about its own shank. It settles quickly into each lay rather than jumping.
      const lay = anchorLay(c, pose.x, pose.z, pose.face, line ?? null);
      // (On a line it follows its lay exactly: the chain is made fast to the eye of that lay.)
      const k = line ? 1 : Math.min(1, dt * ANCHOR_SETTLE);
      this.tip += (lay.tip - this.tip) * k;
      this.lift += (lay.y - this.lift) * k;
      lay.tip = this.tip;
      lay.y = this.lift;
      const o = anchorOrigin(lay);
      this.body.rotation.set(lay.tip, lay.yaw, 0);
      this.body.position.set(o.x - pose.x, o.y, o.z - pose.z);
      for (const link of this.loose) link.visible = lay.tip > -0.2;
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
      if (this.spinner) this.spinner.rotation.x = this.spin;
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
    if (this.spinner) {
      // An arc from where it was thrown to where it goes in, one turn end over end on the way: upright in his hand,
      // upright as it lands, its foot on the floor.
      const from = (this.thrownFrom ??= { x: pose.x, z: pose.z });
      const total = Math.hypot(c.tx - from.x, c.tz - from.z);
      const left = Math.hypot(c.tx - pose.x, c.tz - pose.z);
      const p = total > 0.05 ? Math.min(1, Math.max(0, 1 - left / total)) : 1;
      const high = stakeArcHeight(total);
      this.body.position.y = STAKE_MIDDLE + 4 * high * p * (1 - p);
      if (total > 0.05) this.body.rotation.y = Math.atan2(c.tx - from.x, c.tz - from.z);
      this.spinner.rotation.x = (1 - p) * Math.PI * 2;
      return;
    }
    if (this.kind === "spirit") return;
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
