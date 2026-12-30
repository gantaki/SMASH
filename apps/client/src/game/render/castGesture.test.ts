import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { getChampion, playableChampions } from "@smash/content";
import { Animator } from "./animator.ts";
import { CastGesture, sourceOf } from "./castGesture.ts";
import { poseShare, windUpShare } from "./vfx/WindUp.ts";

function bone(parent: THREE.Object3D, name: string, x = 0, y = 0.3) {
  const node = new THREE.Bone();
  node.name = name;
  node.position.set(x, y, 0);
  parent.add(node);
  return node;
}

function rig() {
  const root = new THREE.Group();
  root.rotation.y = 1.4;
  const hips = bone(root, "Hips");
  const foot = bone(hips, "LeftFoot", 0.2, -0.3);
  const spine = bone(bone(bone(hips, "Spine02"), "Spine01"), "Spine");
  const arm = (side: string, sign: number) => {
    const upper = bone(spine, side + "Arm", sign * 0.2);
    return bone(bone(upper, side + "ForeArm", sign * 0.25), side + "Hand", sign * 0.25);
  };
  const left = arm("Left", 1);
  const right = arm("Right", -1);
  const clips = ["idle", "cast"].map(name => new THREE.AnimationClip(name, 1, []));
  return { root, left, right, foot, actor: new Animator(root, clips, { walk: 2, run: 6 }) };
}

const pos = (node: THREE.Object3D) => node.getWorldPosition(new THREE.Vector3());

describe("casting on an animated rig", () => {
  it("tracks the shield, alternating arms, both palms and the mouth in world space", () => {
    const { root, left, right } = rig();
    const shield = new CastGesture("grakk", root);
    expect(shield.locate("shove", right)).toEqual(pos(left));
    expect(shield.locate("cast", left)).toEqual(pos(right));
    const disc = new CastGesture("ferro", root);
    expect(disc.locate("castLeft", root)).toEqual(pos(left));
    expect(disc.locate("castRight", root)).toEqual(pos(right));
    expect(disc.locate("flux", root)).toEqual(pos(left).lerp(pos(right), 0.5));
    expect(sourceOf("latch", "fang_l")).toBe("left");
    const spines = new CastGesture("quill", root);
    const back = pos(root.getObjectByName("Spine02")!);
    expect(spines.locate("bristle", left).y).toBeGreaterThan(back.y);
    const mouth = bone(root, "headfront");
    expect(new CastGesture("gulp", root).locate("lash", right)).toEqual(pos(mouth));
    expect(new CastGesture("dummy").locate(null, right)).toEqual(pos(right));
  });

  it("has a different gather for every playable hero and no overlay at contact", () => {
    const shapes = new Set<number>();
    for (const hero of playableChampions) {
      const g = new CastGesture(hero.id);
      expect(g.shape).toBeGreaterThan(0);
      shapes.add(g.shape);
      g.update(0.02, null, "secondary", 0.55, 0.6);
      expect(Math.abs(g.pitch)).toBeGreaterThan(0);
      g.update(0.02, null, "secondary", 1, 0.6);
      expect(Math.hypot(g.bank, g.yaw, g.pitch, g.spread)).toBe(0);
      g.release("secondary", null);
      g.update(0.04, null, undefined, 0, 0);
      expect(Math.abs(g.pitch)).toBe(0);
      g.update(0.04, null, undefined, 0, 0);
      expect(Math.abs(g.pitch)).toBeGreaterThan(0);
      g.reset();
      g.update(0.04, null, undefined, 0, 0);
      expect(Math.abs(g.pitch)).toBe(0);
    }
    expect(shapes.size).toBe(playableChampions.length);
  });

  it.each(["pyra", "borza"])("retains planted feet and wrist pose without drift for %s", hero => {
    const { root, actor, left, right, foot } = rig();
    const g = new CastGesture(hero, root);
    const start = pos(left), planted = pos(foot), grip = start.distanceTo(pos(right));
    const wrist = left.quaternion.clone();
    const elbow = left.parent!.quaternion.clone();
    g.update(0.04, null, "secondary", 0.59, 0.7);
    actor.update(0.04, 0, 0, g);
    const apex = pos(left);
    expect(start.distanceTo(apex)).toBeGreaterThan(0.04);
    for (let i = 0; i < 30; i++) actor.update(0, 0, 0, g);
    expect(pos(left).distanceTo(apex)).toBeLessThan(1e-8);
    expect(pos(foot)).toEqual(planted);
    expect(left.quaternion.equals(wrist)).toBe(true);
    expect(left.parent!.quaternion.equals(elbow)).toBe(true);
    if (hero === "borza") expect(pos(left).distanceTo(pos(right))).toBeCloseTo(grip, 8);
    actor.update(0);
    expect(pos(left)).toEqual(start);
  });

  it("samples a brief guard on its cast clock and advances a delayed strike to contact only once", () => {
    const { actor } = rig();
    actor.play("cast", false, { hold: true, duration: 0.4 });
    actor.holdAt("cast", 0.8);
    actor.update(0.05);
    expect(actor.progress).toBeCloseTo(0.8);
    actor.holdAt("other", 1);
    expect(actor.progress).toBeCloseTo(0.8);
    actor.holdAt("cast", 1);
    actor.update(0.01);
    expect(actor.progress).toBe(1);
    actor.release();
    actor.play("cast", false, { timing: { fraction: 0.45, seconds: 0.8, elapsed: 0 } });
    actor.contact("other");
    expect(actor.progress).toBe(0);
    actor.contact("cast");
    actor.update(0.05);
    expect(actor.progress).toBeCloseTo(0.45);
    actor.update(0.1);
    actor.contact("cast");
    expect(actor.progress).toBeCloseTo(0.55);
  });

  it.each(["borza", "pyra"])("preserves %s’s cast, hand span and planted feet under shoulder recoil", hero => {
    const { root, actor, left, right, foot } = rig();
    const g = new CastGesture(hero, root);
    actor.play("cast", false, { duration: 1 });
    g.update(0.04, "cast", "secondary", 0.5, 0.7);
    actor.update(0.2, 0, 0, g);
    const before = pos(left), planted = pos(foot), gap = before.distanceTo(pos(right));
    const wrist = left.quaternion.clone(), elbow = left.parent!.quaternion.clone();
    actor.update(0, 0.18, 0.05, g, -0.12);
    const recoil = pos(left);
    expect(before.distanceTo(recoil)).toBeGreaterThan(0.04);
    for (let i = 0; i < 30; i++) actor.update(0, 0.18, 0.05, g, -0.12);
    expect(pos(left).distanceTo(recoil)).toBeLessThan(1e-8);
    expect(pos(foot)).toEqual(planted);
    expect(pos(left).distanceTo(pos(right))).toBeCloseTo(gap, 8);
    expect(left.quaternion.equals(wrist)).toBe(true);
    expect(left.parent!.quaternion.equals(elbow)).toBe(true);
    actor.update(0, 0, 0, g);
    expect(pos(left).distanceTo(before)).toBeLessThan(1e-8);
    expect(actor.current).toBe("cast");
    expect(actor.progress).toBeCloseTo(0.2);
  });

  it("a tap raises the crossbow without displaying a full charge", () => {
    const a = getChampion("borza").abilities.secondary;
    const tap = { slot: "secondary", time: 0.01, total: 0.3, charge: { held: 0, released: true } } as const;
    expect(windUpShare(tap, a)).toBe(0);
    expect(poseShare(tap, a)).toBeGreaterThan(0);
    expect(poseShare(tap, a)).toBeLessThan(0.5);
    const full = { ...tap, charge: { held: 5, released: false } };
    expect(poseShare(full, a)).toBe(1);
    expect(windUpShare(full, a)).toBe(1);
  });
});
