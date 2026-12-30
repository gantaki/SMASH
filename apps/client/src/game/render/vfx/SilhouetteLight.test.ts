import * as THREE from "three";
import { expect, it } from "vitest";
import { SilhouetteLight } from "./SilhouetteLight.ts";

it("projects the chest in framebuffer pixels, skips behind-camera bodies and forgets the last frame", () => {
  const mask = new SilhouetteLight();
  const camera = new THREE.PerspectiveCamera(50, 2, 0.1, 100);
  const material = new THREE.ShaderMaterial();
  mask.protect(material);
  const count = material.uniforms.uActorCount!;
  mask.add(camera, 1000, 500, new THREE.Vector3(0, -1.28, 10), 0.6);
  expect(count.value).toBe(0);
  mask.add(camera, 1000, 500, new THREE.Vector3(0, -1.28, -10), 0.6);
  const centre = material.uniforms.uActors!.value[0];
  expect(centre.x).toBe(500);
  expect(centre.y).toBe(250);
  expect(count.value).toBe(1);
  mask.begin();
  expect(count.value).toBe(0);
  material.dispose();
});
