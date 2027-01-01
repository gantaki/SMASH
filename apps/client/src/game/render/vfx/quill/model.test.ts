import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rigidPropMesh } from "../../characters.ts";
import type { Particles } from "../../Particles.ts";
import type { Projectile } from "@smash/sim";
import { Kit } from "../kit.ts";
import { upgradeAttachedQuills } from "./attached.ts";
import { Flight } from "./Flight.ts";
import { quillFx } from "./index.ts";
import { prepareHystrixQuills, quillPal, QuillSet, type Q } from "./parts.ts";

vi.mock("../../characters.ts", () => ({ rigidPropMesh: vi.fn() }));

const source = () => new THREE.Mesh(new THREE.BoxGeometry(2, 2, 1), new THREE.MeshToonMaterial({ color: 0xffd0e2 }));
const kit = () => new Kit({ emit() {} } as unknown as Particles);
const pal = quillPal([[1, 0.3, 0.7], [0.3, 0.02, 0.12]], "#cc3377", [1, 0.9, 0.6]);
const at = new THREE.Vector3(2, 3, 4);
const dir = new THREE.Vector3(1, 0, 0);
const counts = (k: Kit) => k.group.children.filter((v): v is THREE.InstancedMesh => (v as THREE.InstancedMesh).isInstancedMesh).map((v) => v.count);

afterEach(() => vi.resetAllMocks());

describe("Hystrix's modelled quills", () => {
  it("uses the original instanced look when loading fails", () => {
    vi.mocked(rigidPropMesh).mockReturnValue(null);
    const k = kit(), qs = new QuillSet(k, pal, 16);
    expect(prepareHystrixQuills(k)).toBeNull();
    qs.quill(at, dir, 2, 0.1);
    qs.trail(at, dir, 1);
    qs.end();
    expect(counts(k)).toEqual([1, 1, 1]);
  });

  it("upgrades a kit made before model preload, then draws one model instance per quill and retains the tracer", () => {
    vi.mocked(rigidPropMesh).mockReturnValue(null);
    const k = kit(), qs = new QuillSet(k, pal, 16);
    const model = source();
    vi.mocked(rigidPropMesh).mockReturnValue(model);
    const warm = prepareHystrixQuills(k)!;
    expect(warm).not.toBeNull();
    expect(warm.geometry).toBe(model.geometry);
    expect(warm.material).toBe(model.material);
    expect(warm.count).toBe(1);

    qs.quill(at, dir, 2, 0.1);
    qs.trail(at, dir, 1);
    qs.end();
    const body = k.group.children[0] as THREE.InstancedMesh;
    expect(body.geometry).toBe(model.geometry);
    expect(body.material).toBe(model.material);
    expect(counts(k)).toEqual([1, 0, 1]);
    const m = new THREE.Matrix4();
    body.getMatrixAt(0, m);
    const point = new THREE.Vector3(0, 0, 0.5).applyMatrix4(m);
    expect(point.x).toBeCloseTo(3);
    expect(point.y).toBeCloseTo(3);
    expect(point.z).toBeCloseTo(4);
  });

  it("claims only the kit's own quill projectiles, draws them point-first along their flight and keeps their tracer", () => {
    vi.mocked(rigidPropMesh).mockReturnValue(source());
    const k = kit(), qs = new QuillSet(k, pal, 16);
    const p = { id: 7, visual: { shape: "quill", length: 0.75, size: 0.065 }, abilityId: "quill.quillSpray", volley: 0, dist: 1 } as unknown as Projectile;
    const fx = quillFx(kit());
    expect(fx.head?.(p, {} as never)).toBe(true);
    expect(fx.head?.({ ...p, abilityId: "nagi.needle" }, {} as never)).toBe(false);
    expect(fx.head?.({ ...p, visual: { ...p.visual, shape: "bullet" } }, {} as never)).toBe(false);
    const q = { qs, kit: k, pal, t: 0, shots: [], stuck: [] } as Q;
    new Flight(q).fly(p, 2, 3, 1, 0);
    qs.end();
    expect(counts(k)).toEqual([1, 0, 1]);
    const m = new THREE.Matrix4();
    (k.group.children[0] as THREE.InstancedMesh).getMatrixAt(0, m);
    const point = new THREE.Vector3(0, 0, 0.5).applyMatrix4(m);
    expect(point.x).toBeCloseTo(2.375);
    expect(point.y).toBeCloseTo(1.15);
    expect(point.z).toBeCloseTo(3);
  });

  it("keeps a body's per-champion material and upgrades the crown in one draw without moving its base", () => {
    const material = new THREE.MeshToonMaterial({ opacity: 0.35, transparent: true, depthWrite: false });
    const stuck = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.03, 1, 7), material);
    stuck.scale.y = 0.55;
    stuck.position.copy(at);
    stuck.visible = false;
    const crown = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.04, 1, 7));
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.026, 1, 7));
    shaft.scale.y = 0.72;
    shaft.position.y = 0.36;
    tip.scale.y = 0.28;
    tip.position.y = 0.86;
    crown.add(shaft, tip);
    vi.mocked(rigidPropMesh).mockReturnValue(null);
    expect(upgradeAttachedQuills([stuck], crown)).toBe(false);
    const model = source();
    vi.mocked(rigidPropMesh).mockReturnValue(model);
    expect(upgradeAttachedQuills([stuck], crown)).toBe(true);
    expect(upgradeAttachedQuills([stuck], crown)).toBe(false);
    expect(stuck.geometry).toBe(model.geometry);
    expect(stuck.material).toBe(material);
    expect(material.opacity).toBe(0.35);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(stuck.position.equals(at)).toBe(true);
    expect(stuck.visible).toBe(false);
    expect(shaft.visible).toBe(false);
    expect(tip.visible).toBe(false);
    const inst = crown.children[2] as THREE.InstancedMesh;
    expect(inst.count).toBe(1);
    expect(inst.geometry).toBe(model.geometry);
    const m = new THREE.Matrix4();
    inst.getMatrixAt(0, m);
    expect(new THREE.Vector3(0, 0, -0.5).applyMatrix4(m).length()).toBeCloseTo(0);
    expect(new THREE.Vector3(0, 0, 0.5).applyMatrix4(m).y).toBeCloseTo(1);
  });
});
