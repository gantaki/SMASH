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
