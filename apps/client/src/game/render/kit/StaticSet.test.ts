import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { box, roofSlopes, wallQuad } from "./lowpoly.ts";
import { StaticSet, weld } from "./StaticSet.ts";

const triangles = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

describe("StaticSet", () => {
  it("welds every part of one material into one mesh, however many parts there are", () => {
    const stone = new THREE.MeshBasicMaterial();
    const roof = new THREE.MeshBasicMaterial();
    const set = new StaticSet();
    for (let i = 0; i < 30; i++) set.place(stone, box(1, 2, 1), { x: i * 2 });
    for (let i = 0; i < 30; i++) set.place(roof, roofSlopes(1, 1, 0.5, "x", 1), { x: i * 2, y: 2 });
    expect(set.size).toBe(2);
    const group = set.build();
    expect(group.children).toHaveLength(2);
    // A box without its bottom is five quads; a roof is two.
    expect(triangles((group.children[0] as THREE.Mesh).geometry)).toBe(30 * 10);
    expect(triangles((group.children[1] as THREE.Mesh).geometry)).toBe(30 * 4);
  });

  it("preserves the painted top and sides of a welded part unless an explicit tint replaces them", () => {
    const mat = new THREE.MeshToonMaterial({ vertexColors: true });
    const quad = new THREE.PlaneGeometry();
    quad.setAttribute("color", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 0.25, 0, 0, 0.25, 0], 3));
    const set = new StaticSet().add(mat, quad).add(mat, quad, undefined, { color: 0xff0000 });
    const mesh = set.build().children[0] as THREE.Mesh;
    const colors = mesh.geometry.getAttribute("color");
    expect(colors.getY(0)).toBe(1);
    expect(colors.getY(1)).toBe(0.25);
    expect(colors.getX(6)).toBe(1);
    expect(colors.getY(6)).toBe(0);
  });

  it("puts each part where it was placed and paints it its own colour", () => {
    const paint = new THREE.MeshBasicMaterial({ vertexColors: true });
    const group = new StaticSet().place(paint, wallQuad(2, 1), { x: 10, y: 3 }, { color: 0xff0000 }).place(paint, wallQuad(2, 1), { x: -10 }, { color: 0x0000ff }).build();
    const g = (group.children[0] as THREE.Mesh).geometry;
    g.computeBoundingBox();
    expect(g.boundingBox!.min.x).toBeCloseTo(-11);
    expect(g.boundingBox!.max.x).toBeCloseTo(11);
    expect(g.boundingBox!.max.y).toBeCloseTo(4);
    const color = g.getAttribute("color");
    expect([color.getX(0), color.getZ(0)]).toEqual([1, 0]);
    expect([color.getX(color.count - 1), color.getZ(color.count - 1)]).toEqual([0, 1]);
  });

  it("welds something built mesh by mesh in place: plain colours into one mesh, instances copy by copy", () => {
    const root = new THREE.Group();
    for (const color of [0xff0000, 0x00ff00, 0x0000ff]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshToonMaterial({ color }));
      m.position.x = color & 0xff ? 4 : 0;
      root.add(m);
    }
    const many = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshToonMaterial({ color: 0x888888 }), 5);
    for (let i = 0; i < 5; i++) many.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, i * 2, 0));
    root.add(many);
    const light = new THREE.PointLight();
    root.add(light);
    weld(root);
    const meshes = root.children.flatMap((c) => c.children) as THREE.Mesh[];
    expect(meshes).toHaveLength(1);
    expect(triangles(meshes[0]!.geometry)).toBe((3 + 5) * 12);
    // What is not a mesh stays.
    expect(root.children).toContain(light);
  });
});
