import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CandleFlames } from "./candleFlames.ts";

/** A model with a wick bone 1 m up, and the root its flames are added under. */
function setup() {
  const model = new THREE.Group();
  const wick = new THREE.Bone();
  wick.name = "CandleHatL";
  wick.position.set(0, 1, 0);
  model.add(wick);
  const root = new THREE.Group();
  root.add(model);
  return { model, wick, root };
}

const mesh = (root: THREE.Object3D) => root.getObjectByName("candleFlames") as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

describe("candle flames", () => {
  it("are one mesh with a quad a candle, and nothing for a model without the bones", () => {
    const { model, root } = setup();
    expect(CandleFlames.build(model, ["CandleHatR"], "#ffb347", root, 1)).toBeNull();
    expect(CandleFlames.build(model, ["CandleHatL", "CandleHatR"], "#ffb347", root, 1)).not.toBeNull();
    expect(mesh(root).geometry.getIndex()!.count).toBe(6);
  });

  it("stand on the wick and lean back from the way it moves", () => {
    const { model, wick, root } = setup();
    const flames = CandleFlames.build(model, ["CandleHatL"], "#ffb347", root, 1)!;
    flames.update(0, 1 / 60, true, 1);
    const u = mesh(root).material.uniforms;
    expect((u.uBase!.value as THREE.Vector3[])[0]!.y).toBeGreaterThan(1);
    for (let i = 1; i <= 30; i++) {
      wick.position.x = i * 0.1;
      flames.update(i / 60, 1 / 60, true, 1);
    }
    // Moving toward +x (6 m/s), the flame's top leans toward -x.
    expect((u.uLean!.value as THREE.Vector3[])[0]!.x).toBeLessThan(-0.3);
  });

  it("go out when snuffed and are not drawn once out", () => {
    const { model, root } = setup();
    const flames = CandleFlames.build(model, ["CandleHatL"], "#ffb347", root, 1)!;
    flames.update(0, 1 / 60, true, 1);
    expect(mesh(root).visible).toBe(true);
    for (let i = 0; i < 30; i++) flames.update(i / 60, 1 / 60, false, 1);
    expect(mesh(root).visible).toBe(false);
  });
});
