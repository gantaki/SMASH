import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Animator, type Gait } from "./animator.ts";

/** A clip with one track on a bone of the lower half and one of the upper, so the animator splits it like a real one. */
function clip(name: string): THREE.AnimationClip {
  return new THREE.AnimationClip(name, 1, [
    new THREE.NumberKeyframeTrack("Hips.position[y]", [0, 1], [0, 1]),
    new THREE.NumberKeyframeTrack("Spine.position[y]", [0, 1], [0, 1]),
  ]);
}

function setup(gait: Gait) {
  const root = new THREE.Object3D();
  for (const name of ["Hips", "Spine"]) {
    const bone = new THREE.Object3D();
    bone.name = name;
    root.add(bone);
  }
  const animator = new Animator(root, ["idle", "walk", "run", "kickback", "hit"].map(clip), gait);
  const clips = (animator as unknown as { clips: Map<string, { lower: THREE.AnimationAction }> }).clips;
  return { animator, scale: (name: string) => clips.get(name)!.lower.timeScale };
}

describe("animator", () => {
  it("matches the stride to the speed", () => {
    const { animator, scale } = setup({ walk: 2, run: 8 });
    animator.locomote(1);
    expect(scale("walk")).toBeCloseTo(0.5);
    animator.locomote(4);
    expect(scale("run")).toBeCloseTo(0.5);
  });

  it("never plays a flyer's wingbeat slower than its floor", () => {
    const { animator, scale } = setup({ walk: 3, run: 7, minScale: 1 });
    animator.locomote(0.7);
    expect(scale("walk")).toBe(1);
    animator.locomote(3.1);
    expect(scale("run")).toBe(1);
    animator.locomote(14);
    expect(scale("run")).toBeCloseTo(2);
  });

  it("names the one-shot playing, so a slide can tell its wind-up's clip was replaced", () => {
    const { animator } = setup({ walk: 2, run: 8 });
    expect(animator.current).toBeNull();
    animator.play("kickback", false, { duration: 1 });
    expect(animator.current).toBe("kickback");
    animator.play("hit", false);
    expect(animator.current).toBe("hit");
    animator.update(2);
    expect(animator.current).toBeNull();
  });

  it("tells whether the one-shot drives the whole body", () => {
    const { animator } = setup({ walk: 2, run: 8 });
    expect(animator.full).toBe(false);
    // Started standing: the whole body, until the champion moves and the legs go back to the walk.
    animator.play("kickback", false, { duration: 1 });
    expect(animator.full).toBe(true);
    animator.locomote(2);
    expect(animator.full).toBe(false);
    expect(animator.current).toBe("kickback");
    // Started on the move: the upper half only.
    animator.play("kickback", true, { duration: 1 });
    expect(animator.full).toBe(false);
  });
});
