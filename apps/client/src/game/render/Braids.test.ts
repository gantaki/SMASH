import { Bone, Vector3 } from "three";
import { expect, it } from "vitest";
import { Braids } from "./Braids.ts";

function setup() {
  const head = new Bone();
  const root = new Bone();
  root.name = "BraidL0_0";
  root.rotation.x = Math.PI;
  const tip = new Bone();
  tip.name = "BraidL0_1";
  tip.position.y = 0.4;
  head.add(root);
  root.add(tip);
  const braids = new Braids(head);
  const rest = root.quaternion.clone();
  braids.update(1 / 60);
  return { braids, head, root, tip, rest };
}

it("trails behind the head at different frame rates and settles without accumulating turns", () => {
  for (const fps of [20, 60, 120]) {
    const { head, root, tip, rest, braids } = setup();
    for (let i = 0; i < fps; i++) {
      head.position.z += 5 / fps;
      braids.update(1 / fps);
    }
    expect(root.quaternion.angleTo(rest)).toBeCloseTo(0.12, 3);
    const end = tip.localToWorld(new Vector3(0, 0.4, 0));
    expect(end.z).toBeLessThan(head.position.z - 0.1);
    for (let i = 0; i < fps; i++) braids.update(1 / fps);
    expect(root.quaternion.angleTo(rest)).toBeLessThan(0.001);
    expect(tip.rotation.x).toBeCloseTo(0, 3);
  }
});

it("clears momentum on a blink or a long frame, without moving another character", () => {
  const { head, root, rest, braids } = setup();
  const other = setup();
  for (const [distance, dt] of [[5, 1 / 60], [0, 1]] as const) {
    head.position.x += 0.12;
    braids.update(1 / 60);
    expect(root.quaternion.angleTo(rest)).toBeGreaterThan(0.001);
    expect(other.root.quaternion.equals(other.rest)).toBe(true);
    head.position.x += distance;
    braids.update(dt);
    expect(root.quaternion.equals(rest)).toBe(true);
  }
});
