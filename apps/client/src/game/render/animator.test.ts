import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Animator, reversed, type Gait } from "./animator.ts";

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
  return { animator, time: (name: string) => clips.get(name)!.lower.time, scale: (name: string) => clips.get(name)!.lower.timeScale };
}

describe("animator", () => {
  it("crosses the strike on time even across a long frame and a late first snapshot", () => {
    const { animator, time } = setup({ walk: 2, run: 8 });
    animator.play("kickback", false, { duration: 1.3, timing: { fraction: 0.44, seconds: 0.75, elapsed: 0.2 } });
    animator.update(0.5);
    expect(time("kickback")).toBeCloseTo(0.44 * 0.7 / 0.75);
    animator.update(0.1);
    expect(time("kickback")).toBeCloseTo(0.44 + 0.05 / 1.3);
    animator.update(0.1);
    expect(time("kickback")).toBeCloseTo(0.44 + 0.15 / 1.3);
  });

  it.each([true, false])("cancels without advancing the strike, then restarts cleanly (held %s)", (hold) => {
    const { animator, time } = setup({ walk: 2, run: 8 });
    animator.play("hit", false, { hold, timing: { fraction: 0.5, seconds: 1, elapsed: 0 } });
    animator.update(0.2);
    animator.cancel();
    animator.update(0.25);
    expect(animator.current).toBeNull();
    expect(time("hit")).toBeCloseTo(0.1);
    animator.play("hit", false);
    animator.update(0.2);
    expect(time("hit")).toBeCloseTo(0.2);
  });

  it("pulses a held pose only after reaching it and leaves its replacement alone", () => {
    const { animator, time } = setup({ walk: 2, run: 8 });
    animator.play("hit", false, { hold: true });
    animator.pulse("hit", 0.7);
    animator.update(0.2);
    expect(time("hit")).toBeCloseTo(0.2);
    animator.update(1);
    animator.pulse("hit", 0.7);
    animator.update(0.1);
    expect(time("hit")).toBeCloseTo(0.7);
    animator.play("kickback", false);
    animator.pulse("hit", 0.8);
    expect(time("kickback")).toBe(0);
  });

  it("matches the stride to the speed", () => {
    const { animator, scale } = setup({ walk: 2, run: 8 });
    animator.locomote(1);
    expect(scale("walk")).toBeCloseTo(0.5);
    animator.locomote(4);
    expect(scale("run")).toBeCloseTo(0.5);
  });

  it("transfers the supporting foot across different walk, run and backward cycle lengths", () => {
    const root = new THREE.Object3D();
    let parent = root;
    for (const name of ["Hips", "Spine02", "Spine01", "Spine"]) {
      const node = new THREE.Object3D();
      node.name = name;
      parent.add(node);
      parent = node;
    }
    const run = clip("run");
    run.duration = 0.5;
    const back = clip("runBack");
    back.duration = 0.68;
    const animator = new Animator(root, [clip("idle"), clip("walk"), run, back],
      { walk: 2, run: 6, runBack: 5, runPhase: -0.07 });
    const base = () => (animator as unknown as { base: { lower: THREE.AnimationAction } }).base.lower;
    animator.locomote(2);
    animator.update(0.4);
    animator.locomote(6);
    expect(base().time).toBeCloseTo(0.33 * 0.5);
    animator.locomote(5, "idle", Math.PI);
    expect(base().time).toBeCloseTo(0.67 * 0.68);
    animator.locomote(2);
    expect(base().time).toBeCloseTo(0.4);
  });

  it("returns the upper body to the step in progress after a moving attack ends or is cancelled", () => {
    for (const cancel of [true, false]) {
      const { animator } = setup({ walk: 2, run: 8 });
      const base = () => (animator as unknown as { base: { lower: THREE.AnimationAction; upper: THREE.AnimationAction } }).base;
      animator.locomote(6);
      animator.update(0.3);
      animator.play("kickback", true, { duration: 0.45 });
      animator.update(0.2);
      animator.locomote(2);
      animator.update(0.15);
      if (cancel) animator.cancel();
      animator.update(0.12);
      expect(animator.busy).toBe(false);
      expect(base().lower.time).toBeCloseTo(0.645);
      expect(base().upper.time).toBeCloseTo(base().lower.time);
      animator.update(0.2);
      expect(base().upper.time).toBeCloseTo(base().lower.time);
    }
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

  it("plays a clip back to front, a held key holding over the gap before it", () => {
    const clip = new THREE.AnimationClip("run", 1, [
      new THREE.NumberKeyframeTrack("Hips.position[y]", [0, 0.25, 1], [0, 1, 2]),
      new THREE.NumberKeyframeTrack("Spine.scale[y]", [0, 0.5], [3, 4], THREE.InterpolateDiscrete),
    ]);
    const back = reversed(clip, "runBack");
    expect(back.name).toBe("runBack");
    expect(back.duration).toBe(1);
    const [smooth, held] = back.tracks;
    expect([...smooth!.times]).toEqual([0, 0.75, 1]);
    expect([...smooth!.values]).toEqual([2, 1, 0]);
    // Forwards: 3 up to 0.5, then 4. Backwards: 4 up to 0.5, then 3.
    expect([...held!.times]).toEqual([0, 0.5]);
    expect([...held!.values]).toEqual([4, 3]);
    expect(held!.getInterpolation()).toBe(THREE.InterpolateDiscrete);
  });

  describe("turned to the way it goes", () => {
    /** A champion's chain, hips to chest, with clips that hold every bone straight (as a clip sets them afresh). */
    function chain(names = ["Hips", "Spine02", "Spine01", "Spine"]) {
      const root = new THREE.Object3D();
      let parent = root;
      for (const name of names) {
        const bone = new THREE.Object3D();
        bone.name = name;
        parent.add(bone);
        parent = bone;
      }
      const still = (name: string) =>
        new THREE.AnimationClip(name, 1, names.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])));
      const animator = new Animator(root, ["idle", "walk", "run"].map(still), { walk: 2, run: 8 });
      const clips = (animator as unknown as { clips: Map<string, { lower: THREE.AnimationAction }> }).clips;
      const yaw = (name: string) => {
        const o = root.getObjectByName(name)!;
        const q = o.getWorldQuaternion(new THREE.Quaternion());
        const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
        return Math.atan2(f.x, f.z);
      };
      const run = (speed: number, heading: number, seconds = 1) => {
        for (let t = 0; t < seconds; t += 0.05) {
          animator.locomote(speed, "idle", heading);
          animator.update(0.05);
        }
      };
      const playing = (name: string) => {
        const a = clips.get(name)!.lower;
        return a.isRunning() && a.getEffectiveWeight() > 0.5;
      };
      return { animator, clips, yaw, run, playing };
    }

    it("turns Solara's hips with the spine numbered from bottom to top", () => {
      const { yaw, run, playing } = chain(["Hips", "Spine", "Spine01", "Spine02"]);
      run(6.6, Math.PI / 2);
      expect(yaw("Hips")).toBeCloseTo(Math.PI / 2, 2);
      expect(yaw("Spine02")).toBeCloseTo(0, 2);
      run(6.6, Math.PI);
      expect(playing("runBack")).toBe(true);
    });

    it("runs sideways with the hips turned to the way and the chest kept to the aim", () => {
      const { yaw, run, playing } = chain();
      run(6.6, Math.PI / 2);
      expect(playing("run")).toBe(true);
      expect(yaw("Hips")).toBeCloseTo(Math.PI / 2, 2);
      expect(yaw("Spine")).toBeCloseTo(0, 2);
    });

    it("runs backwards away from the aim, at the forward run's stride, the hips straight", () => {
      const { clips, yaw, run, playing } = chain();
      run(4, Math.PI);
      expect(playing("runBack")).toBe(true);
      expect(clips.get("runBack")!.lower.timeScale).toBeCloseTo(0.5);
      expect(yaw("Hips")).toBeCloseTo(0, 2);
      // Back and to one side: the hips turned the other way, so the legs still point along the way it goes.
      run(4, (3 * Math.PI) / 4);
      expect(playing("runBack")).toBe(true);
      expect(yaw("Hips")).toBeCloseTo(-Math.PI / 4, 2);
      expect(yaw("Spine")).toBeCloseTo(0, 2);
    });

    it("does not flip between forwards and backwards at a quarter turn", () => {
      const { run, playing } = chain();
      run(6.6, 1.7);
      expect(playing("run")).toBe(true);
      run(6.6, 1.9);
      expect(playing("runBack")).toBe(true);
      run(6.6, 1.5);
      expect(playing("runBack")).toBe(true);
      run(6.6, 1.3);
      expect(playing("run")).toBe(true);
    });

    it("turns through the front on an abrupt change of strafe without twisting the chest around", () => {
      const { animator, yaw, run } = chain();
      run(6, 1.7);
      animator.locomote(6, "idle", -1.7);
      animator.update(0.05);
      expect(Math.abs(yaw("Hips"))).toBeLessThan(0.1);
      expect(yaw("Spine")).toBeCloseTo(0, 4);
    });

    it("keeps the same foot placement with and without a lean as a turn settles", () => {
      const plain = chain(), leaning = chain();
      for (const rig of [plain, leaning]) {
        rig.run(6, 1.5);
        rig.animator.locomote(6, "idle", 0);
      }
      for (let i = 0; i < 60; i++) {
        plain.animator.update(1 / 60);
        leaning.animator.update(1 / 60, 0.15, -0.07);
        expect(leaning.yaw("Hips")).toBeCloseTo(plain.yaw("Hips"), 8);
      }
    });

    it("turns to the backward run on the same step, read back to front", () => {
      const { animator, clips } = chain();
      animator.locomote(6.6, "idle", 0);
      animator.update(0.3 * (8 / 6.6));
      const at = clips.get("run")!.lower.time;
      animator.locomote(6.6, "idle", Math.PI);
      expect(clips.get("runBack")!.lower.time).toBeCloseTo(1 - at);
    });

    it("turns a pose held still only once (a stun stops the clips, and the mixer then writes nothing)", () => {
      const { animator, yaw, run } = chain();
      run(6.6, Math.PI / 2);
      for (let i = 0; i < 10; i++) {
        animator.locomote(6.6, "idle", Math.PI / 2);
        animator.update(0);
      }
      expect(yaw("Hips")).toBeCloseTo(Math.PI / 2, 2);
      expect(yaw("Spine")).toBeCloseTo(0, 2);
    });

    it("straightens the hips when it stops", () => {
      const { yaw, run } = chain();
      run(6.6, Math.PI / 2);
      run(0, Math.PI / 2);
      expect(yaw("Hips")).toBeCloseTo(0, 2);
    });
  });
});

describe("Solara mantle", () => {
  it("lags behind a strafe, reverses and settles without accumulating a held pose", () => {
    const root = new THREE.Group();
    for (const name of ["Hips", "Spine", "Cape0_0", "Cape0_3"]) {
      const bone = new THREE.Bone();
      bone.name = name;
      root.add(bone);
    }
    const animator = new Animator(root, ["idle", "walk", "run"].map(clip), { walk: 2, run: 7 });
    const shoulder = root.getObjectByName("Cape0_0")!;
    const hem = root.getObjectByName("Cape0_3")!;
    animator.locomote(7, "idle", Math.PI / 2);
    animator.update(0.04);
    expect(hem.quaternion.z).toBeLessThan(0);
    expect(hem.quaternion.z).toBeGreaterThan(shoulder.quaternion.z);
    const held = hem.quaternion.clone();
    animator.update(0);
    expect(hem.quaternion.equals(held)).toBe(true);
    animator.locomote(7, "idle", -Math.PI / 2);
    for (let i = 0; i < 60; i++) animator.update(1 / 60);
    expect(hem.quaternion.z).toBeGreaterThan(0);
    animator.locomote(0);
    for (let i = 0; i < 120; i++) animator.update(1 / 60);
    expect(hem.quaternion.z).toBeCloseTo(0, 5);
  });
});
