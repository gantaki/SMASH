import { Bone, Quaternion, Vector3 } from "three";
import { expect, it } from "vitest";
import { Braids } from "./Braids.ts";

/** A head with one braid of three links and a tip marker, hanging along `down` (a unit vector) from the head. */
function setup(down = new Vector3(0, -1, 0)) {
  const head = new Bone();
  const joints = [0, 1, 2, 3].map((j) => {
    const b = new Bone();
    b.name = `BraidL0_${j}`;
    return b;
  });
  joints[0]!.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), down);
  head.add(joints[0]!);
  for (let j = 1; j < 4; j++) {
    joints[j]!.position.y = 0.4;
    joints[j - 1]!.add(joints[j]!);
  }
  const braids = new Braids(head);
  const rest = joints.map((b) => b.quaternion.clone());
  braids.update(1 / 60);
  const tip = () => joints[3]!.getWorldPosition(new Vector3()).sub(head.getWorldPosition(new Vector3()));
  return { braids, head, joints, rest, tip };
}

const turned = (q: Quaternion, rest: Quaternion) => q.angleTo(rest);

it("leans back on a steady run the same at any frame rate, and settles at rest without accumulating turns", () => {
  const leans: number[] = [];
  for (const fps of [20, 60, 120]) {
    const { head, joints, rest, tip, braids } = setup();
    for (let i = 0; i < fps; i++) {
      head.position.z += 5 / fps;
      head.updateMatrixWorld();
      braids.update(1 / fps);
    }
    leans.push(turned(joints[0]!.quaternion, rest[0]!));
    expect(tip().z).toBeLessThan(-0.1);
    for (let i = 0; i < 2 * fps; i++) braids.update(1 / fps);
    for (let j = 0; j < 3; j++) expect(turned(joints[j]!.quaternion, rest[j]!)).toBeLessThan(0.001);
  }
  expect(leans[0]).toBeGreaterThan(0.05);
  expect(Math.max(...leans) - Math.min(...leans)).toBeLessThan(0.01);
});

it("swings a braid hanging out to the side back too, and turns no link past its limit", () => {
  const { head, joints, rest, tip, braids } = setup(new Vector3(1, -0.4, 0).normalize());
  const before = tip();
  let most = 0;
  for (let i = 0; i < 30; i++) {
    // A hard start: faster than any champion runs.
    head.position.z += 20 / 60;
    head.updateMatrixWorld();
    braids.update(1 / 60);
    most = Math.max(most, ...joints.slice(0, 3).map((b, j) => turned(b.quaternion, rest[j]!)));
  }
  expect(tip().z).toBeLessThan(before.z - 0.15);
  expect(most).toBeLessThanOrEqual(0.26 + 1e-6);
});

it("starts at rest after a blink or a long frame, without moving another character's", () => {
  const { head, joints, rest, braids } = setup();
  const other = setup();
  for (const [distance, dt] of [[5, 1 / 60], [0, 1]] as const) {
    head.position.x += 0.12;
    head.updateMatrixWorld();
    braids.update(1 / 60);
    expect(turned(joints[0]!.quaternion, rest[0]!)).toBeGreaterThan(0.001);
    expect(other.joints[0]!.quaternion.equals(other.rest[0]!)).toBe(true);
    head.position.x += distance;
    head.updateMatrixWorld();
    braids.update(dt);
    for (let j = 0; j < 3; j++) expect(joints[j]!.quaternion.equals(rest[j]!)).toBe(true);
  }
});

it("finds braids only on a head that has them", () => {
  const { head } = setup();
  expect(Braids.of(head)).not.toBeNull();
  const bare = new Bone();
  bare.add(new Bone());
  expect(Braids.of(bare)).toBeNull();
  expect(Braids.of(undefined)).toBeNull();
});

it("swings hair, panels and the sewn hem from independent anchors and resets on a blink", () => {
  const model = new Bone();
  const links = ["Panel1", "HairLeft", "HemRight"].map((name) => {
    const anchor = new Bone(), joint = new Bone(), tip = new Bone();
    joint.name = name + "_0";
    tip.name = name + "_1";
    tip.position.y = -0.2;
    model.add(anchor);
    anchor.add(joint);
    joint.add(tip);
    return joint;
  });
  const dynamics = Braids.of(model)!;
  dynamics.update(1 / 60);
  for (let frame = 0; frame < 180; frame++) {
    for (const link of links) link.parent!.position.z += 0.08;
    dynamics.update(1 / 60);
  }
  const swings = links.map((link) => turned(link.quaternion, new Quaternion()));
  expect(swings[0]!).toBeGreaterThan(swings[1]!);
  expect(swings[1]!).toBeGreaterThan(swings[2]!);
  expect(swings[2]!).toBeGreaterThan(0);
  model.position.x += 10;
  dynamics.update(1 / 60);
  for (const link of links) expect(turned(link.quaternion, new Quaternion())).toBeLessThan(0.001);
});
