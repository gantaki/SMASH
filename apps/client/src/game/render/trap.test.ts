import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { discard, share, shareTexture } from "./gfx.ts";
import { jawTrapModel, trapGeometry } from "./trap.ts";

describe("jaw trap model", () => {
  it("uses the original mesh in trigger-radius units when the GLB is unavailable", () => {
    const fallback = jawTrapModel(1.2, null);
    expect(fallback.fitted).toBe(false);
    expect(fallback.group.scale.toArray()).toEqual([1.2, 1.2, 1.2]);
    expect((fallback.group.children[0] as THREE.Mesh).geometry).toBe(trapGeometry);
    expect(fallback.iron.vertexColors).toBe(true);
    expect(fallback.iron.transparent).toBe(true);
    expect(fallback.iron.depthWrite).toBe(false);
    discard(new THREE.Group().add(fallback.group), fallback.group);
  });

  it("uses the GLB's shared mesh and texture, preserving its fitted transform and independent opacity", () => {
    const geometry = share(new THREE.BoxGeometry(1.8, 0.4, 1.8));
    const map = shareTexture(new THREE.Texture());
    const source = new THREE.Mesh(geometry, new THREE.MeshToonMaterial({ map }));
    source.position.y = 0.2;
    source.rotation.y = Math.PI / 8;

    const a = jawTrapModel(1.2, source);
    const b = jawTrapModel(1.2, source);
    const mesh = a.group.children[0] as THREE.Mesh;
    expect(a.fitted).toBe(true);
    expect(mesh).not.toBe(source);
    expect(mesh.geometry).toBe(geometry);
    expect(mesh.position.toArray()).toEqual(source.position.toArray());
    expect(mesh.quaternion.toArray()).toEqual(source.quaternion.toArray());
    expect(mesh.material).toBe(a.iron);
    expect(a.iron.map).toBe(map);
    expect(a.iron.transparent).toBe(true);
    expect(a.iron.depthWrite).toBe(false);
    expect(mesh.userData.ownUpload).toBe(true);
    expect(mesh.castShadow).toBe(false);
    a.iron.opacity = 0.55;
    expect(b.iron.opacity).toBe(0.99);
    expect(source.material.opacity).toBe(1);

    const dispose = vi.spyOn(geometry, "dispose");
    const disposeMap = vi.spyOn(map, "dispose");
    const disposeMat = vi.spyOn(a.iron, "dispose");
    discard(new THREE.Group().add(a.group), a.group);
    expect(dispose).not.toHaveBeenCalled();
    expect(disposeMap).not.toHaveBeenCalled();
    expect(disposeMat).toHaveBeenCalledOnce();
    discard(new THREE.Group().add(b.group), b.group);
    source.material.dispose();
    vi.restoreAllMocks();
  });
});
