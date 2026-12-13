import * as T from "three";
import { expect, it } from "vitest";
import { attachField, coreMaterial } from "./field.ts";

it("fades the armour, attached plasma, glow and iron filings together without dimming a deployed core", () => {
  const root = new T.Group();
  const core = new T.Bone();
  core.name = "Core";
  root.add(core);
  const geometry = new T.BoxGeometry();
  const body = ["Forge", "Lodestone", "Ion", "Flux"].map(name => {
    const mesh = new T.SkinnedMesh(geometry, new T.MeshBasicMaterial({ name }));
    root.add(mesh);
    return mesh;
  });
  const field = attachField(root, true);
  const detached = coreMaterial();
  const shaders: T.ShaderMaterial[] = [];
  root.traverse(o => {
    if (o instanceof T.Mesh && o.material instanceof T.ShaderMaterial) shaders.push(o.material);
  });
  expect(shaders).toHaveLength(6);
  for (const opacity of [0.1, 1]) {
    field.setOpacity(opacity);
    for (const shader of shaders) expect(shader.uniforms.visibility!.value).toBe(opacity);
    expect(detached.uniforms.visibility!.value).toBe(1);
  }
  field.dispose();
  detached.dispose();
  geometry.dispose();
  for (const mesh of body) mesh.material.dispose();
});

it("keeps the packed enamel UV transform and restores the original material on removal", () => {
  const root = new T.Group();
  for (const name of ["Core", "LeftForeArm", "RightForeArm", "LeftRib", "RightRib", "Spine", "Spine02"]) {
    const joint = new T.Bone();
    joint.name = name;
    root.add(joint);
  }
  const map = new T.Texture();
  map.offset.set(.02, .01);
  map.repeat.set(15.9, 15.8);
  const enamel = new T.MeshToonMaterial({name: "Forge", map});
  const body = new T.SkinnedMesh<T.BufferGeometry, T.Material>(new T.BoxGeometry(), enamel);
  root.add(body);
  const field = attachField(root, true);
  const finish = body.material as T.ShaderMaterial;
  expect(finish.uniforms.atlas!.value).toBe(map);
  expect(new T.Vector2(.05, .05).applyMatrix3(finish.uniforms.atlasMatrix!.value).x).toBeCloseTo(.815);
  field.update(1, 1.6, .2);
  expect(finish.uniforms.strength!.value).toBe(1.6);
  field.dispose();
  expect(body.material).toBe(enamel);
  expect(body.frustumCulled).toBe(true);
  body.geometry.dispose();
  enamel.dispose();
  map.dispose();
});
