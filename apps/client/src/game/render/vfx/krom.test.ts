import { expect, it, vi } from "vitest";
import * as THREE from "three";
import { isShared } from "../gfx.ts";
import { faultCharge } from "./FaultCharge.ts";
import { BANKS, FaultLine } from "./FaultLine.ts";
import { BOULDER_SPIKES, FANG, INLAY, JADE_LIGHT, TEETH } from "./jade.ts";
import type { Kit } from "./kit.ts";

it("keeps the jade geometry alive when one of two overlapping ridges expires", () => {
  for (const geo of [TEETH, INLAY, BOULDER_SPIKES, FANG, ...BANKS.map(b => b.geometry)]) {
    expect(isShared(geo)).toBe(true);
    expect(geo.getAttribute("color").count).toBe(geo.getAttribute("position").count);
  }
  const group = new THREE.Group();
  const fx = new FaultLine({ group, time: 0 } as Kit);
  for (const id of [1, 2]) {
    fx.hold({ id, x: 0, z: 0, rot: 0, halfWidth: 5, temp: 3 }, JADE_LIGHT, 0xffffff, 0.1);
  }
  const banks = group.children.map(g => g.children.find(m => m.castShadow) as THREE.Mesh);
  const first = banks[0]!, second = banks[1]!;
  expect(first.geometry).toBe(second.geometry);
  expect(first.scale.z * BANKS.find(b => b.geometry === first.geometry)!.length).toBeCloseTo(10);
  const disposed = vi.fn();
  first.geometry.addEventListener("dispose", disposed);
  fx.retain(new Set([2]));
  expect(group.children).toHaveLength(1);
  fx.clear();
  expect(group.children).toHaveLength(0);
  first.geometry.removeEventListener("dispose", disposed);
  expect(disposed).not.toHaveBeenCalled();
});

it("switches hammer effects with uniforms on one preloaded mesh", () => {
  const model = new THREE.Group(), hand = new THREE.Bone();
  hand.name = "RightHand";
  model.add(hand);
  const update = faultCharge(model, JADE_LIGHT, "#8fc46b", false)!;
  const mesh = hand.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  const material = mesh.material;
  expect(mesh.visible).toBe(false);
  for (const [power, gather] of [[true, false], [false, true], [false, false]] as const) {
    update(0.5, power, gather);
    expect(hand.children).toHaveLength(1);
    expect(mesh.visible).toBe(true);
    expect(mesh.material).toBe(material);
    expect(material.uniforms.power!.value).toBe(Number(power));
    expect(material.uniforms.gather!.value).toBe(Number(gather));
  }
  update(0);
  expect(mesh.visible).toBe(false);
  material.dispose();
});
