import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { championOfSlot, companionOf, createMatch, effigyOf } from "@smash/sim";
import { characterModelStatus, loadCharacters } from "./characters.ts";
import { CompanionView } from "./Units.ts";
import { Particles } from "./Particles.ts";
import { release } from "./gfx.ts";

const shader = (root: THREE.Object3D, uniform: string) => root.children.find((o): o is THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> =>
  (o as THREE.Mesh).isMesh === true && (o as THREE.Mesh).material instanceof THREE.ShaderMaterial &&
  !!((o as THREE.Mesh).material as THREE.ShaderMaterial).uniforms[uniform]);

it("draws the packed Effigy, Votives and Boulder without losing their animated attachments", async () => {
  // Real geometry/meshopt decode; only image decoding and network fetch are substituted in Node.
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("createImageBitmap", async () => ({ width: 512, height: 512, close() {} }));
  vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(() => new THREE.Texture());
  const assets = join(import.meta.dirname, "../../../../..", "assets");
  vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(function (this: GLTFLoader, url) {
    const file = readFileSync(join(assets, url.split("?")[0]!));
    return this.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, "");
  });
  const particles = new Particles();
  const views: CompanionView[] = [];
  try {
    await loadCharacters(["wick", "cairn"], []);
    for (const id of ["effigy", "votive", "boulder"]) expect(characterModelStatus(id), id).toBe("ready");
    const state = createMatch({mode: "duel", seed: 7, testGround: true,
      players: [{ champion: "wick", controller: "human" }, { champion: "cairn", controller: "human" }]});
    const wick = championOfSlot(state, 0), cairn = championOfSlot(state, 1);

    const votive = companionOf(state, wick)!;
    Object.assign(votive, { dead: false, x: 1, z: 2, face: 0, mode: "circle", modeTime: 3, tx: 1, tz: 2 });
    const candleView = new CompanionView(votive, true, true, particles, "votive");
    views.push(candleView);
    const candleModel = candleView.root.getObjectByName("Small-votive")!;
    expect(candleModel).toBeDefined();
    // Exactly four wicks/one instanced flame sheet; the fifth, shortest candle is intentionally left out.
    const flame = candleView.root.getObjectByName("candleFlames") as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(flame.geometry.getIndex()!.count).toBe(24);
    const wicks: THREE.Object3D[] = [];
    candleView.root.traverse(o => { if (o.name === "votive-wick") wicks.push(o); });
    expect(wicks).toHaveLength(4);
    const glyph = shader(candleView.root, "uDraw")!;
    expect(glyph.visible).toBe(false);
    // Set down on the floor as before; flames must follow those wick tops as the dish descends.
    for (let i = 0; i < 90; i++) candleView.update(votive, votive, i / 60, 1 / 60);
    expect(glyph.visible).toBe(true);
    candleView.root.updateMatrixWorld(true);
    const modelBounds = new THREE.Box3().setFromObject(candleModel);
    expect(modelBounds.min.y).toBeCloseTo(0, 2);
    expect(modelBounds.max.y).toBeCloseTo(0.5, 2);
    const bases = flame.material.uniforms.uBase!.value as THREE.Vector3[];
    for (const [i, w] of wicks.entries()) {
      const tip = w.getWorldPosition(new THREE.Vector3());
      expect(bases[i]!.distanceTo(tip)).toBeCloseTo(0.015, 3);
      // The centre of the wick's top must still meet packed geometry (allow for a small quantization error).
      const ray = new THREE.Raycaster(tip.clone().add(new THREE.Vector3(0, 0.08, 0)), new THREE.Vector3(0, -1, 0));
      const hits = ray.intersectObject(candleModel, true);
      expect(hits.length).toBeGreaterThan(0);
      expect(Math.abs(hits[0]!.point.y - tip.y)).toBeLessThan(0.02);
    }

    const effigy = effigyOf(state, wick)!;
    Object.assign(effigy, { dead: false, x: 0, z: 0, face: 0 });
    const dollView = new CompanionView(effigy, true, false, particles, "effigy");
    views.push(dollView);
    expect(dollView.root.getObjectByName("Small-effigy")).toBeDefined();
    const thread = shader(dollView.root, "lengthM")!;
    expect(thread.visible).toBe(false);
    dollView.update(effigy, effigy, 0, 1 / 60);
    dollView.tether({ x: 3, z: 4 }, true, 0.5);
    expect(thread.visible).toBe(true);
    expect(thread.material.uniforms.lengthM!.value).toBeCloseTo(5);
    dollView.tether(null);
    expect(thread.visible).toBe(false);

    const boulder = companionOf(state, cairn)!;
    Object.assign(boulder, { dead: false, x: 0, z: 0, face: 0, mode: "roll", vx: 5, vz: 0 });
    const ballView = new CompanionView(boulder, true, false, particles, "boulder");
    views.push(ballView);
    const rock = ballView.root.getObjectByName("Small-boulder")!;
    expect(rock).toBeDefined();
    ballView.root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(rock);
    expect(bounds.min.y).toBeCloseTo(0, 2);
    expect(bounds.max.y).toBeCloseTo(1.4, 2);
    const before = rock.getWorldQuaternion(new THREE.Quaternion()).normalize();
    for (let i = 0; i < 12; i++) ballView.update(boulder, boulder, i / 60, 1 / 60);
    const after = rock.getWorldQuaternion(new THREE.Quaternion()).normalize();
    expect(before.angleTo(after)).toBeGreaterThan(0.1);
  } finally {
    for (const view of views) { view.dispose(); release(view.root); }
    particles.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
