// glTF champion models (ADR 0007). A champion listed here is drawn from assets/characters/<id>.glb instead of the
// primitive placeholder in Units.ts; anything not listed, not loaded yet or failing to load keeps the placeholder.
//
// Model contract (what the Blender script in tools/blender/ exports):
// - Y up, facing +Z, meters, in the same body space as the placeholders (the view scales the body by 1.22).
// - Rigid parts: the scene's top-level nodes are the body parts, and the ragdoll spreads them over its chain by
//   height. Skinned: one mesh on an armature; the ragdoll then carries the whole model as one piece.
// - Named pivots (nodes or bones): `arm` (weapon arm, swings), `shield` (off-hand prop, optional), `leg_L` /
//   `leg_R` (stride, optional); a node named `focus` inside `arm` marks where wind-up glows sit.
// - Animated (ADR 0008): Meshy's humanoid skeleton and named clips instead of pivots; see ModelAnim.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { toonFrom } from "./toon.ts";
import type { Gait } from "./animator.ts";

/**
 * An animated model (ADR 0008): Meshy's humanoid skeleton with named clips (idle, walk, run, attack…).
 * - `weapon`: the bone the weapon hangs from; the wind-up glow sits on it.
 * - `gait`: how fast the walk and run clips travel at time scale 1, in m/s as drawn (the view's ×1.22 included),
 *   measured on the planted foot; the client matches the stride to the champion's speed with it.
 * - `abilities`: ability id -> clip it plays, or the clip and where in it the blow falls (`strike`, a fraction of the
 *   clip; Units.ts assumes one when not given). A channel's clip with `hold` is a pose kept to the channel's end;
 *   with `spin` it loops for the channel instead (see SpinClip). Abilities not listed play nothing of their own.
 */
export interface ModelAnim {
  weapon: string;
  gait: Gait;
  abilities: Record<string, string | AbilityClip>;
}

export interface AbilityClip {
  clip: string;
  strike?: number;
  hold?: boolean;
  spin?: SpinClip;
}

/**
 * A spinning channel (Grakk's Whirlwind): `enter` plays once as the channel starts, then `clip` loops until it ends,
 * then `exit` plays back into locomotion. The clips were built with the body's net turn taken out (anim_import.py,
 * "detrend"), and the view turns the body instead, by `turns` (+ counter-clockwise seen from above) per loop of
 * `clip`, so the spin keeps pace with the limbs. Render tuning, not balance.
 */
export interface SpinClip {
  enter: string;
  exit: string;
  /** Seconds the wind-up, one loop and the exit last. */
  enterTime: number;
  loopTime: number;
  exitTime: number;
  /** Body turns over the wind-up and per loop, as measured in the source clip (the turns the build took out). */
  enterTurns: number;
  turns: number;
}

/** The clip an ability plays on a model, if any. */
export function abilityClip(setup: ModelAnim | undefined, abilityId: string): AbilityClip | undefined {
  const entry = setup?.abilities[abilityId];
  return typeof entry === "string" ? { clip: entry } : entry;
}

/**
 * Champions and companions (by content id) that have a glTF model. A rigid-pivot model (rig_import.py) says how its weapon arm swings: "y" sweeps
 * it sideways about the shoulder (claws, axes, mauls), "x" tips it forward (a caster's staff or orb hand), as their
 * placeholders do. An animated model (anim_import.py) has `anim` instead.
 */
const MODELS: Record<string, { swingAxis: "x" | "y"; anim?: ModelAnim }> = {
  gochu: {
    swingAxis: "y",
    anim: {
      weapon: "RightHand",
      gait: { walk: 2.4, run: 8.2 },
      abilities: { "gochu.searClaw": "attack", "gochu.spicyCrab": "heavy", "gochu.tteokbokki": "cast", "gochu.crabRamen": "cast" },
    },
  },
  grakk: {
    swingAxis: "y",
    anim: {
      weapon: "RightHand",
      gait: { walk: 2.3, run: 7.6 },
      abilities: {
        // The chop starts with the axe raised overhead; the axe meets the ground at frame 12 of 21 (clip_review.py).
        "grakk.cleave": { clip: "attack", strike: 0.57 },
        // Cut and measured with clip_review.py: the shield's push and the harpoon's fling come halfway.
        "grakk.shieldBash": { clip: "bash", strike: 0.5 },
        "grakk.harpoon": { clip: "cast", strike: 0.52 },
        "grakk.leap": "leap",
        // A coil with the axe raised, then one turn looped for the channel (350° taken out of 44 frames: the axe out
        // at arm's length, across the front, a dip past the leg and the whip back out), then the axe up and settled.
        // Wind-up and loop play 2.3x their generated speed (about 1.25 turns a second); the build's printout gives
        // the turns ("took out a turn of ...").
        "grakk.whirlwind": {
          clip: "spin",
          spin: { enter: "spin_in", exit: "spin_out", enterTime: 0.32, loopTime: 0.78, exitTime: 0.45, enterTurns: 67 / 360, turns: 350 / 360 },
        },
      },
    },
  },
  pyra: {
    swingAxis: "x",
    anim: {
      // The staff rides her left hand; spells leave the free right one.
      weapon: "RightHand",
      gait: { walk: 2.4, run: 8.1 },
      abilities: {
        "pyra.fireBolt": "bolt",
        "pyra.fireball": "fireball",
        "pyra.ringOfFire": "ring",
        "pyra.flameShield": "shield",
        "pyra.meteor": "meteor",
      },
    },
  },
  cairn: {
    swingAxis: "y",
    anim: {
      weapon: "RightHand",
      gait: { walk: 2.2, run: 7.4 },
      abilities: {
        "cairn.maul": "attack",
        "cairn.shatter": "slam",
        "cairn.raiseWall": "stomp",
        "cairn.stoneskin": "brace",
        "cairn.colosseum": "stomp",
      },
    },
  },
  lune: {
    swingAxis: "x",
    anim: {
      weapon: "RightHand",
      gait: { walk: 2.3, run: 7.5 },
      abilities: {
        "lune.moonshard": "shard",
        // Ebb is a shove at range: the same push as Surge (the "lift" clip was for the old crate Lift).
        "lune.ebb": "surge",
        "lune.surge": "surge",
        "lune.gravityWell": "well",
        "lune.maelstrom": "maelstrom",
      },
    },
  },
  // Grakk's companion (tools/blender/hound_rig.py: its own four-legged skeleton and clips idle, walk, run, bite,
  // pounce, hit). Drawn unscaled, so its gait is as built.
  hound: {
    swingAxis: "y",
    anim: { weapon: "Head", gait: { walk: 1.79, run: 5.5 }, abilities: {} },
  },
};
const MODEL_IDS = Object.keys(MODELS);

/** How a model's weapon arm swings (see MODELS). */
export function modelSwingAxis(id: string): "x" | "y" {
  return MODELS[id]?.swingAxis ?? "y";
}

/** The animation setup of a champion's model, or undefined for a rigid-pivot model or none. */
export function modelAnim(id: string): ModelAnim | undefined {
  return MODELS[id]?.anim;
}

const cache = new Map<string, { scene: THREE.Object3D; clips: THREE.AnimationClip[] }>();
let loading: Promise<void> | null = null;
let loaded = false;

/** Every listed model has finished loading (or failed and keeps its placeholder). */
export function charactersLoaded(): boolean {
  return loaded;
}

/** Starts loading every listed model once. Safe to call repeatedly; failures leave the placeholder in use. */
export function preloadCharacters(): Promise<void> {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    await Promise.all(
      MODEL_IDS.map(async (id) => {
        try {
          const gltf = await loader.loadAsync(`/characters/${id}.glb`);
          // The model's PBR materials become the inked cel look every champion uses (toon.ts).
          gltf.scene.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(toonFrom) : toonFrom(mesh.material);
          });
          cache.set(id, { scene: gltf.scene, clips: gltf.animations });
        } catch (err) {
          console.warn(`[characters] ${id}.glb not loaded, using the placeholder`, err);
        }
      }),
    );
    loaded = true;
  })();
  return loading;
}

/**
 * A fresh copy of a champion's model, or null when there is none (yet). Materials are cloned too: hit flashes and
 * the veil change them per champion, and a mirror match has two of the same.
 */
export function characterModel(id: string): { model: THREE.Object3D; clips: readonly THREE.AnimationClip[] } | null {
  const src = cache.get(id);
  if (!src) return null;
  // SkeletonUtils' clone rebinds a skinned mesh to the copy's own bones (a plain clone would keep the original's).
  const copy = cloneSkinned(src.scene);
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
    mesh.castShadow = true;
  });
  // Clips are shared: they hold no per-copy state.
  return { model: copy, clips: src.clips };
}
