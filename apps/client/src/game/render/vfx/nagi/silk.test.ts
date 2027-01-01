import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rigidPropMesh } from "../../characters.ts";
import { needleMatrix, Silk } from "./silk.ts";

vi.mock("../../characters.ts", () => ({ rigidPropMesh: vi.fn() }));

const source = () => new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.3), new THREE.MeshToonMaterial({ color: 0xffd464 }));

afterEach(() => vi.resetAllMocks());

describe("Zari's modelled needles", () => {
  it("lands the point at the floor and the true eye at the old thread height", () => {
    const at = { x: 2.7, z: -4.1 };
    const matrix = needleMatrix(new THREE.Matrix4(), at, Silk.base, 1, 0, Math.PI / 2);
    const point = new THREE.Vector3(0, 0, .65).applyMatrix4(matrix);
    const eye = new THREE.Vector3(0, 0, -.477).applyMatrix4(matrix);
    expect(point.x).toBeCloseTo(at.x);
    expect(point.y).toBeCloseTo(0);
    expect(point.z).toBeCloseTo(at.z);
    expect(eye.x).toBeCloseTo(at.x);
    expect(eye.y).toBeCloseTo(Silk.eye);
    expect(eye.z).toBeCloseTo(at.z);
    // Local +Y is the eye's normal: the upright ring should not read edge-on.
    const normal = new THREE.Vector3(0, 1, 0).transformDirection(matrix);
    expect(Math.abs(normal.z)).toBeCloseTo(1);
    expect(matrix.determinant()).toBeCloseTo(1);
  });

  it("points along the shot on any heading, and remains a rigid rotation on recall", () => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.6, .8]]) {
      const origin = new THREE.Vector3(2, 1.32, 3);
      for (const tilt of [0, .23, 1.1, Math.PI / 2]) {
        const matrix = needleMatrix(new THREE.Matrix4(), origin, origin.y, dx!, dz!, tilt);
        const point = new THREE.Vector3(0, 0, .65).applyMatrix4(matrix);
        const aim = point.sub(origin).normalize();
        expect(aim.x).toBeCloseTo(dx! * Math.cos(tilt));
        expect(aim.y).toBeCloseTo(-Math.sin(tilt));
        expect(aim.z).toBeCloseTo(dz! * Math.cos(tilt));
        expect(matrix.determinant()).toBeCloseTo(1);
      }
    }
  });

  it("batches planted, flying and fading needles, preserving the trail and thread", () => {
    vi.mocked(rigidPropMesh).mockReturnValue(source());
    const group = new THREE.Group();
    const silk = new Silk(group);
    const a = { x: 2, z: 3 };
    const b = { x: 3, z: 5 };
    silk.begin(1);
    silk.pin(a, Infinity, .45);
    silk.needle(b, 1.32, 1, 0, 1);
    silk.thread(a, b, .3, 0);
    silk.end();
    const mesh = group.getObjectByName("Zari needle models") as THREE.InstancedMesh;
    expect(mesh.count).toBe(2);
    const fade = mesh.geometry.getAttribute("instanceNeedleFade");
    expect(fade.getX(0)).toBeCloseTo(.45);
    expect(fade.getX(1)).toBeCloseTo(1);
    expect(group.getObjectByName("Zari trail")?.visible).toBe(true);
    expect(group.getObjectByName("Zari thread")?.visible).toBe(true);
    expect(group.getObjectByName("Zari needle")).toBeUndefined();
    silk.begin(2);
    silk.end();
    expect(mesh.count).toBe(0);
    silk.clear();
    expect(group.children).toHaveLength(0);
  });

  it("keeps the procedural fallback when the asset is missing and exposes a warm-up for the real batch", () => {
    vi.mocked(rigidPropMesh).mockReturnValue(null);
    const group = new THREE.Group();
    const silk = new Silk(group);
    silk.begin(0);
    silk.needle({ x: 0, z: 0 }, Silk.base, 1, 0, 0, Math.PI / 2);
    silk.end();
    expect(group.getObjectByName("Zari needle")?.visible).toBe(true);
    expect(Silk.needleWarmup()).toBeNull();
    silk.clear();
    vi.mocked(rigidPropMesh).mockReturnValue(source());
    const warm = Silk.needleWarmup();
    expect((warm?.getObjectByName("Zari needle models") as THREE.InstancedMesh).count).toBe(1);
  });

  it("loads the packed mesh, with a real eye at the thread point, into the exact warmed batch", async () => {
    // The production GLTFLoader decodes meshopt and runs characters.ts's
    // rigid geometry normalization. Only Node's HTTP/image transport is stubbed.
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("createImageBitmap", async () => ({ width: 512, height: 512, close() {} }));
    vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(() => new THREE.Texture());
    const root = join(import.meta.dirname, "../../../../../../..", "assets");
    vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(function (this: GLTFLoader, url) {
      const file = readFileSync(join(root, url.split("?")[0]!));
      return this.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, "");
    });
    try {
      const actual = await vi.importActual<typeof import("../../characters.ts")>("../../characters.ts");
      await actual.loadCharacter("zariNeedle");
      const mesh = actual.rigidPropMesh("zariNeedle");
      expect(mesh).not.toBeNull();
      expect(mesh!.material).toBeInstanceOf(THREE.MeshToonMaterial);
      mesh!.geometry.computeBoundingBox();
      expect(mesh!.geometry.boundingBox!.max.z).toBeCloseTo(.65, 2);
      // There is no face across the eye at z=-.477; check both sides. Adjacent
      // rays must hit the ring itself, so this is not a test for empty space.
      const hit = (x: number, z: number, side: number) => {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, side, z), new THREE.Vector3(0, -side, 0));
        return ray.intersectObject(mesh!, false).length > 0;
      };
      expect(hit(0, -.477, 1)).toBe(false);
      expect(hit(0, -.477, -1)).toBe(false);
      for (const side of [1, -1]) {
        expect(Array.from({ length: 80 }, (_, i) => -.2 + i * .005).some(x => hit(x, -.477, side))).toBe(true);
      }
      vi.mocked(rigidPropMesh).mockReturnValue(mesh!);
      const warm = Silk.needleWarmup()!;
      const batch = warm.getObjectByName("Zari needle models") as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      expect(batch.count).toBe(1);
      expect(batch.material.map).toBe((mesh!.material as THREE.MeshToonMaterial).map);
      // Check that Three's actual basic shader has all the injection sites and
      // our instance alpha reaches the output, not just the JS attribute.
      const shader = { vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader, uniforms: THREE.ShaderLib.basic.uniforms };
      batch.material.onBeforeCompile(shader as Parameters<THREE.Material["onBeforeCompile"]>[0], {} as THREE.WebGLRenderer);
      expect(shader.vertexShader).toContain("vNeedleFade=instanceNeedleFade;");
      expect(shader.fragmentShader).toContain("diffuseColor.a *= vNeedleFade;");
      batch.material.dispose();
      batch.geometry.dispose();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});
