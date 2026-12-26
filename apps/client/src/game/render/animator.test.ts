import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Animator, LEAN, reversed, STRIDE_TURN, type Gait, type StrideTurn } from "./animator.ts";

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
    const QUARTER = Math.PI / 2;
    /**
     * A champion's chain, hips to head, and its legs, with clips that hold every bone straight (as a clip sets them
     * afresh).
     */
    function chain(spine = ["Spine02", "Spine01", "Spine"], stride?: StrideTurn) {
      const root = new THREE.Object3D();
      let parent = root;
      const add = (name: string, to: THREE.Object3D) => {
        const bone = new THREE.Object3D();
        bone.name = name;
        to.add(bone);
        return bone;
      };
      for (const name of ["Hips", ...spine, "Head"]) parent = add(name, parent);
      for (const name of ["LeftUpLeg", "RightUpLeg"]) add(name, root.getObjectByName("Hips")!);
      const names = ["Hips", ...spine, "Head", "LeftUpLeg", "RightUpLeg"];
      const still = (name: string) =>
        new THREE.AnimationClip(name, 1, names.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])));
      const animator = new Animator(root, ["idle", "walk", "run", "attack"].map(still), { walk: 2, run: 8 }, stride);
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

    it.each([
      ["bottom", ["Spine02", "Spine01", "Spine"]],
      ["top, as Solara's", ["Spine", "Spine01", "Spine02"]],
    ])("runs sideways: the legs along the way, the hips part of it, the head on the aim (spine numbered from the %s)", (_, spine) => {
      const { yaw, run, playing } = chain(spine);
      run(6.6, QUARTER);
      expect(playing("run")).toBe(true);
      for (const leg of ["LeftUpLeg", "RightUpLeg"]) expect(yaw(leg)).toBeCloseTo(QUARTER, 2);
      expect(yaw("Hips")).toBeCloseTo(QUARTER * STRIDE_TURN.hips, 2);
      expect(yaw(spine[2]!)).toBeCloseTo(QUARTER * LEAN, 2);
      expect(yaw("Head")).toBeCloseTo(0, 2);
      run(6.6, Math.PI);
      expect(playing("runBack")).toBe(true);
    });

    it("never wrings the waist further than a body turns, whichever way it goes", () => {
      expect(STRIDE_TURN.hips + STRIDE_TURN.legs).toBeCloseTo(1);
      for (let deg = -180; deg <= 180; deg += 15) {
        const { yaw, run } = chain();
        run(6.6, (deg * Math.PI) / 180);
        expect(Math.abs(yaw("Hips") - yaw("Spine"))).toBeLessThan(Math.PI / 4);
      }
    });

    it("keeps the chest on the aim while a one-shot plays", () => {
      const { animator, yaw, run } = chain();
      run(6.6, QUARTER);
      animator.play("attack", true, { hold: true });
      run(6.6, QUARTER);
      expect(yaw("Spine")).toBeCloseTo(0, 2);
      expect(yaw("LeftUpLeg")).toBeCloseTo(QUARTER, 2);
    });

    it("leaves the leg bones of a body without legs where its clip has them on the hips", () => {
      const { yaw, run } = chain(undefined, { hips: 0.4, legs: 0 });
      run(6.6, QUARTER);
      expect(yaw("Hips")).toBeCloseTo(QUARTER * 0.4, 2);
      expect(yaw("LeftUpLeg")).toBeCloseTo(QUARTER * 0.4, 2);
    });

    it("keeps the feet as far apart across the way as they are running straight", () => {
      const hips = new THREE.Object3D();
      const root = new THREE.Object3D().add(hips);
      hips.name = "Hips";
      let spine: THREE.Object3D = hips;
      for (const name of ["Spine02", "Spine01", "Spine"]) {
        const bone = new THREE.Object3D();
        bone.name = name;
        spine.add(bone);
        spine = bone;
      }
      const feet = [1, -1].map((side) => {
        const [thigh, shin, foot] = ["UpLeg", "Leg", "Foot"].map((n) => {
          const bone = new THREE.Object3D();
          bone.name = (side > 0 ? "Left" : "Right") + n;
          return bone;
        }) as [THREE.Object3D, THREE.Object3D, THREE.Object3D];
        thigh.position.set(side * 0.15, 0, 0);
        shin.position.set(0, -0.5, 0);
        foot.position.set(0, -0.5, 0);
        hips.add(thigh);
        thigh.add(shin);
        shin.add(foot);
        return foot;
      });
      const still = (name: string) => new THREE.AnimationClip(name, 1, [new THREE.QuaternionKeyframeTrack("Hips.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])]);
      const animator = new Animator(root, ["idle", "walk", "run"].map(still), { walk: 2, run: 8 });
      for (let i = 0; i < 40; i++) {
        animator.locomote(6.6, "idle", QUARTER);
        animator.update(0.05);
      }
      const [left, right] = feet.map((f) => f.getWorldPosition(new THREE.Vector3())) as [THREE.Vector3, THREE.Vector3];
      // Going to +x, its left is -z. The hips' own turn keeps the tracks apart by its cosine only.
      const joints = 0.3 * Math.cos(QUARTER * STRIDE_TURN.legs);
      expect(joints).toBeLessThan(0.2);
      expect(right.z - left.z).toBeCloseTo(0.3, 1);
    });

    it("turns from a sideways run to a backward one through straight ahead, never round the back", () => {
      const { yaw, run } = chain();
      run(6.6, QUARTER);
      let widest = 0;
      for (let i = 0; i < 40; i++) {
        run(6.6, (3 * Math.PI) / 4, 0.05);
        widest = Math.max(widest, Math.abs(yaw("LeftUpLeg")));
      }
      expect(widest).toBeLessThan(QUARTER + 0.01);
      expect(yaw("LeftUpLeg")).toBeCloseTo(-Math.PI / 4, 2);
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
      expect(yaw("LeftUpLeg")).toBeCloseTo(-Math.PI / 4, 2);
      expect(yaw("Hips")).toBeCloseTo((-Math.PI / 4) * STRIDE_TURN.hips, 2);
      expect(yaw("Head")).toBeCloseTo(0, 2);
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
      expect(yaw("LeftUpLeg")).toBeCloseTo(QUARTER, 2);
      expect(yaw("Hips")).toBeCloseTo(QUARTER * STRIDE_TURN.hips, 2);
      expect(yaw("Head")).toBeCloseTo(0, 2);
    });

    it("straightens the hips when it stops", () => {
      const { yaw, run } = chain();
      run(6.6, Math.PI / 2);
      run(0, Math.PI / 2);
      expect(yaw("Hips")).toBeCloseTo(0, 2);
      expect(yaw("LeftUpLeg")).toBeCloseTo(0, 2);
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
