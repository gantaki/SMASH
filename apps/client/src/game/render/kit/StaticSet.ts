// Scenery that never moves, drawn in as few calls as it has materials. Parts are added one by one, each with its
// material and its place; `build` welds every part of one material into a single mesh (and its outline into one hull).
// A street of houses, a wall of blocks or forty cards of ivy cost one draw call each this way, however many pieces
// they were modelled as. What moves, breaks or is hidden on its own (an obstacle, a unit) stays a mesh of its own;
// many copies of one small thing that do not need different textures can also be an InstancedMesh.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { isShared } from "../gfx.ts";
import { addInk, paintToon } from "../toon.ts";

export interface PartOptions {
  /** Outlined with the arena's ink (ART_STYLE §8). Cards that carry a drawn line of their own are not. */
  ink?: boolean;
  /** Throws a shadow. Off for what lies flat or stands where its shadow is never seen. */
  cast?: boolean;
  /** Tints the part (a material that reads vertex colours); white when left out. */
  color?: THREE.ColorRepresentation;
}

interface Bucket {
  material: THREE.Material;
  ink: boolean;
  cast: boolean;
  geometries: THREE.BufferGeometry[];
}

const tint = new THREE.Color();

export class StaticSet {
  private readonly buckets = new Map<string, Bucket>();
  private built = false;
  /**
   * Applied to every part added while it is set, after the part's own place: a group of parts built facing one way
   * (a house, its front toward +z) stood somewhere else and turned.
   */
  base: THREE.Matrix4 | null = null;

  /**
   * Adds one part: `geometry` (left untouched; a copy is welded in) drawn with `material`, placed by `matrix`.
   * Parts are welded by material, so the same material object has to be passed for everything that shares it.
   */
  add(material: THREE.Material, geometry: THREE.BufferGeometry, matrix?: THREE.Matrix4, { ink = false, cast = true, color }: PartOptions = {}): this {
    if (this.built) throw new Error("StaticSet: add() after build()");
    // Everything welded together has to carry the same attributes: position, normal, uv and a colour.
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    const part = new THREE.BufferGeometry();
    part.setAttribute("position", source.getAttribute("position").clone());
    part.setAttribute("normal", source.getAttribute("normal").clone());
    const count = part.getAttribute("position").count;
    const uv = source.getAttribute("uv");
    part.setAttribute("uv", uv ? uv.clone() : new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    // Keep painted vertices (e.g. the lighter top of a hedge) unless a part explicitly replaces them.
    const painted = source.getAttribute("color");
    const colors = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    if (painted && material.vertexColors && color === undefined) {
      for (let i = 0; i < count; i++) colors.setXYZ(i, painted.getX(i), painted.getY(i), painted.getZ(i));
    } else {
      tint.set(color ?? 0xffffff);
      for (let i = 0; i < count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    }
    part.setAttribute("color", colors);
    if (matrix) part.applyMatrix4(matrix);
    if (this.base) part.applyMatrix4(this.base);
    if (source !== geometry) source.dispose();
    const key = `${material.uuid}:${ink ? 1 : 0}:${cast ? 1 : 0}`;
    let bucket = this.buckets.get(key);
    if (!bucket) this.buckets.set(key, (bucket = { material, ink, cast, geometries: [] }));
    bucket.geometries.push(part);
    return this;
  }

  /** Adds a part at a place given the usual way: a position, a turn about each axis (radians, XYZ order) and a scale. */
  place(material: THREE.Material, geometry: THREE.BufferGeometry, at: { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }, options?: PartOptions): this {
    dummy.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
    dummy.rotation.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
    dummy.scale.set(at.sx ?? 1, at.sy ?? 1, at.sz ?? 1);
    dummy.updateMatrix();
    return this.add(material, geometry, dummy.matrix, options);
  }

  /**
   * Welds in a mesh built the usual way (and every mesh under it), each by its own material: for scenery assembled
   * from helpers that return meshes. `noInk` on a mesh's userData is respected; the meshes themselves are not kept.
   */
  addObject(root: THREE.Object3D, options: PartOptions = {}): this {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      this.add(mesh.material, mesh.geometry, mesh.matrixWorld, { ...options, ink: (options.ink ?? false) && !mesh.userData.noInk, cast: options.cast ?? mesh.castShadow });
    });
    return this;
  }

  /** How many draw calls the set costs in the colour pass, before outlines and shadows: one per bucket. */
  get size(): number {
    return this.buckets.size;
  }

  /** Welds the parts: one mesh per material (two where only some of its parts are outlined or throw a shadow). */
  build(ink?: THREE.Material): THREE.Group {
    this.built = true;
    const group = new THREE.Group();
    for (const b of this.buckets.values()) {
      const geometry = mergeGeometries(b.geometries);
      for (const g of b.geometries) g.dispose();
      const mesh = new THREE.Mesh(geometry, b.material);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      if (!b.ink) mesh.userData.noInk = true;
      group.add(mesh);
    }
    this.buckets.clear();
    if (ink) addInk(group, ink, true);
    return group;
  }
}

const dummy = new THREE.Object3D();

/** A part that is one plain cel-shaded colour and nothing else: it can take its colour from its vertices. */
function plain(m: THREE.Material): m is THREE.MeshToonMaterial {
  return m instanceof THREE.MeshToonMaterial && !m.map && !m.vertexColors && !m.transparent && m.alphaTest === 0 && m.side === THREE.FrontSide && (m.emissive.getHex() === 0 || m.emissiveIntensity === 0);
}

/**
 * Welds what was built under `root` the usual way, mesh by mesh, into as few meshes as it has materials, in place.
 * Every part of a plain colour goes into one mesh whatever its colour (it is repainted with `paintToon`); an
 * instanced mesh is welded copy by copy. Outline hulls are dropped: outline the result afterwards (`addInk`). What
 * is not a mesh (a sprite, a light) stays where it is. For something assembled once and then left alone: an
 * obstacle that does not break, a wall, a fence.
 */
export function weld(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const set = new StaticSet();
  const flat = paintToon();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !Array.isArray(mesh.material)) meshes.push(mesh);
  });
  const local = new THREE.Matrix4();
  const copy = new THREE.Matrix4();
  for (const mesh of meshes) {
    const material = mesh.material as THREE.Material;
    if (mesh.name !== "ink") {
      const inked = material instanceof THREE.MeshToonMaterial && !mesh.userData.noInk;
      const options = plain(material) ? { ink: inked, cast: mesh.castShadow, color: material.color } : { ink: inked, cast: mesh.castShadow };
      const target = plain(material) ? flat : material;
      local.multiplyMatrices(toRoot, mesh.matrixWorld);
      const instanced = mesh as THREE.InstancedMesh;
      if (instanced.isInstancedMesh) {
        for (let i = 0; i < instanced.count; i++) {
          instanced.getMatrixAt(i, copy);
          set.add(target, mesh.geometry, copy.premultiply(local), options);
        }
      } else set.add(target, mesh.geometry, local, options);
      if (plain(material) && !material.userData.keep) material.dispose();
    }
    mesh.removeFromParent();
    if (mesh.name !== "ink" && !isShared(mesh.geometry)) mesh.geometry.dispose();
  }
  root.add(set.build());
}
