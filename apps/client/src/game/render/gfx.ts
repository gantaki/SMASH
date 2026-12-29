// Shared geometries, materials and small helpers for the renderer.

import * as THREE from "three";

export const TAU = Math.PI * 2;
export const ALLY = 0x39d0ff;
export const FOE = 0xff4d3d;
export const GOLD = 0xffc93c;
/**
 * The orb's plate in the middle of the arena (World.ts builds it): a disc of stone flush with the floor, its radius
 * including the brass rim. Flat, so that whatever is drawn on the floor is drawn over it too.
 */
export const ORB_DAIS = { x: 0, z: 0, radius: 1.2 };

/**
 * The draw order of a see-through marking on the floor (a portal, a rift, a shard's spot, the zone, the orb's ring):
 * after the fog of war (Fog.ts, -1), so that it is drawn the same way whatever the camera's distance to each, and
 * before the telegraphs (0), which lie over it.
 */
export const FLOOR_MARK_ORDER = -0.5;

export type RGB = [number, number, number];

/** Linear-space RGB triple for the particle shader. */
export const rgb = (c: THREE.ColorRepresentation): RGB => {
  const k = new THREE.Color(c);
  return [k.r, k.g, k.b];
};

export function basic(color: THREE.ColorRepresentation, opacity = 1, additive = false): THREE.MeshBasicMaterial {
  const translucent = opacity < 1 || additive;
  return new THREE.MeshBasicMaterial({
    color,
    transparent: translucent,
    opacity,
    depthWrite: !translucent,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: !additive,
  });
}

export function std(color: THREE.ColorRepresentation, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...opts });
}

const flat = <T extends THREE.BufferGeometry>(g: T): T => {
  g.rotateX(-Math.PI / 2);
  return g;
};

const arrowShape = new THREE.Shape();
arrowShape.moveTo(0, -1.32);
arrowShape.lineTo(-0.24, -1.02);
arrowShape.lineTo(0.24, -1.02);
arrowShape.closePath();

/** Unit-sized geometries; ground shapes lie in the XZ plane. Never dispose these. */
export const G = {
  sphere: new THREE.SphereGeometry(1, 18, 12),
  box: new THREE.BoxGeometry(1, 1, 1),
  oct: new THREE.OctahedronGeometry(1, 0),
  /** Unit cone (radius 1, height 1) pointing up +y, centred on its middle. */
  cone: new THREE.ConeGeometry(1, 1, 8),
  circle: flat(new THREE.CircleGeometry(1, 56)),
  /** Thin ring, inner radius 0.9. */
  ring: flat(new THREE.RingGeometry(0.9, 1, 72)),
  /** Finer rings for the edge of a telegraph (telegraph.ts edgeRing): inner radius 0.94 and 0.97. */
  fineRing: flat(new THREE.RingGeometry(0.94, 1, 72)),
  hairline: flat(new THREE.RingGeometry(0.97, 1, 96)),
  /** The outline of a ring that stands for seconds and must not draw the eye: inner radius 0.988. */
  threadRing: flat(new THREE.RingGeometry(0.988, 1, 128)),
  /** Thick ring, inner radius 0.78. */
  band: flat(new THREE.RingGeometry(0.78, 1, 72)),
  /** Unit quad from z = 0 to z = 1, centred on x: scale to (width, 1, length). */
  line: flat(new THREE.PlaneGeometry(1, 1)).translate(0, 0, 0.5),
  arrow: flat(new THREE.ShapeGeometry(arrowShape)),
};

const sectorCache = new Map<number, THREE.BufferGeometry>();
/** Circle sector pointing at +z with the given half angle (radians). */
export function sector(half: number): THREE.BufferGeometry {
  const key = Math.round(half * 1000);
  let g = sectorCache.get(key);
  if (!g) {
    g = flat(new THREE.CircleGeometry(1, 32, -Math.PI / 2 - half, half * 2));
    sectorCache.set(key, g);
  }
  return g;
}

const shared = new Set<THREE.BufferGeometry>([...Object.values(G)]);

/** Marks a geometry as shared so discard() leaves it alone. */
export const share = <T extends THREE.BufferGeometry>(g: T): T => {
  shared.add(g);
  return g;
};
export const isShared = (g: THREE.BufferGeometry): boolean => shared.has(g);

/** The session's renderer (stage.ts), whose shader cache the anchors below hold. */
let anchorRenderer: THREE.WebGLRenderer | null = null;
/** The material kept for each source (vertex and fragment), never disposed. */
const anchors = new Map<string, THREE.Material>();

/** The renderer the shader anchors are for (stage.ts); a new one (after a lost context) starts with none. */
export function anchorShadersOn(renderer: THREE.WebGLRenderer): void {
  if (renderer === anchorRenderer) return;
  anchorRenderer = renderer;
  anchors.clear();
}

/**
 * Whether a shader material about to be disposed is kept instead, as its source's anchor. three.js keys a shader
 * material's program by a number it gives each distinct source, and gives a new number once the last material with
 * that source is disposed: the program kept for the session (programs.ts `keepPrograms`) is then never found again,
 * and the next material with the same source compiles it once more. One material a source, compiled and kept for the
 * session, holds the number: a bounded set, one a shader the game has.
 */
function anchored(m: THREE.Material): boolean {
  const s = m as THREE.ShaderMaterial;
  if (!s.isShaderMaterial || !anchorRenderer) return false;
  const key = `${s.vertexShader}\0${s.fragmentShader}`;
  const anchor = anchors.get(key);
  if (anchor) return anchor === m;
  if (!(anchorRenderer.properties.get(m) as { currentProgram?: unknown }).currentProgram) return false;
  anchors.set(key, m);
  return true;
}

/** Frees a material of a view going away, unless it is shared (`keep`) or its shader's anchor. */
export function freeMaterial(m: THREE.Material): void {
  if (!m.userData.keep && !anchored(m)) m.dispose();
}

/** Removes an object and frees what it owns (shared geometries are kept). */
export function discard(parent: THREE.Object3D, o: THREE.Object3D): void {
  parent.remove(o);
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (mesh.geometry && !shared.has(mesh.geometry) && ![...sectorCache.values()].includes(mesh.geometry)) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (!mat) return;
    for (const one of Array.isArray(mat) ? mat : [mat]) if (!one.userData.keep && !anchored(one)) one.dispose();
  });
}

/** Marks a material as shared so discard() leaves it alone. */
export const keep = <T extends THREE.Material>(m: T): T => {
  m.userData.keep = true;
  return m;
};

/**
 * Marks a texture as a module's own, made once for the session (a cache): a view going away leaves it on the
 * renderer (`release`). One not marked is freed with the view that drew it, and uploaded again by the next one.
 */
export const shareTexture = <T extends THREE.Texture>(t: T): T => {
  t.userData.shared = true;
  return t;
};

/** The textures a material draws with: its maps, and those in its uniforms. */
export function texturesOf(mat: THREE.Material, into: Set<THREE.Texture>): void {
  for (const v of Object.values(mat)) if (v instanceof THREE.Texture) into.add(v);
  const u = (mat as THREE.ShaderMaterial).uniforms;
  if (u) for (const x of Object.values(u)) if (x?.value instanceof THREE.Texture) into.add(x.value);
}

/** What a view going away frees, gathered first so that each thing is freed once however often it is met. */
class Freeing {
  readonly geometries = new Set<THREE.BufferGeometry>();
  readonly materials = new Set<THREE.Material>();
  readonly textures = new Set<THREE.Texture>();
  readonly others = new Set<{ dispose(): void }>();

  geometry(g: THREE.BufferGeometry): void {
    if (!shared.has(g) && ![...sectorCache.values()].includes(g)) this.geometries.add(g);
  }

  material(m: THREE.Material): void {
    if (m.userData.keep || this.materials.has(m)) return;
    this.materials.add(m);
    // (An anchor's own pictures go: it is never drawn again.)
    texturesOf(m, this.textures);
  }

  tree(root: THREE.Object3D): void {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) this.geometry(mesh.geometry);
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      for (const one of mat ? (Array.isArray(mat) ? mat : [mat]) : []) this.material(one);
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) this.others.add((o as THREE.SkinnedMesh).skeleton);
      if ((o as THREE.InstancedMesh).isInstancedMesh) this.others.add(o as THREE.InstancedMesh);
      if ((o as THREE.Light).isLight) this.others.add(o as THREE.Light);
    });
  }

  free(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) if (!anchored(m)) m.dispose();
    for (const t of this.textures) if (!t.userData.shared) t.dispose();
    for (const o of this.others) o.dispose();
  }
}

/**
 * Frees on the GPU what a view made, everything under `root` but what is shared (`share`, `keep`, `shareTexture`)
 * and a shader's anchor: geometries, materials, the textures of those materials, a skeleton's bone texture, an
 * instanced mesh's buffers, a light's shadow map. The renderer is the session's (stage.ts) and outlives the view:
 * nothing is freed with it.
 */
export function release(root: THREE.Object3D): void {
  const f = new Freeing();
  f.tree(root);
  f.free();
}

/**
 * Frees, as `release` does, every GPU resource reachable from `owner`'s fields, at any depth (its arrays, maps and
 * sets, the objects in them, and every object under an Object3D met there): what a view's effects made for
 * themselves and hold off the scene between casts (a rock's geometry and material kept for the next meteor), which
 * the scene's own walk never meets. The renderer and the page (DOM nodes, typed arrays, functions) are not entered.
 */
export function releaseOwned(owner: object): void {
  const f = new Freeing();
  const seen = new Set<object>();
  const todo: unknown[] = [owner];
  while (todo.length) {
    const v = todo.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    if (v instanceof THREE.Object3D) f.tree(v);
    else if (v instanceof THREE.BufferGeometry) f.geometry(v);
    else if (v instanceof THREE.Material) f.material(v);
    else if (v instanceof THREE.Texture) f.textures.add(v);
    else if (v instanceof THREE.Skeleton || v instanceof THREE.WebGLRenderTarget) f.others.add(v);
    else if (v instanceof THREE.WebGLRenderer || ArrayBuffer.isView(v) || (typeof EventTarget !== "undefined" && v instanceof EventTarget)) continue;
    else if (v instanceof Map) for (const [k, x] of v) todo.push(k, x);
    else if (v instanceof Set || Array.isArray(v)) for (const x of v) todo.push(x);
    else for (const x of Object.values(v)) todo.push(x);
  }
  f.free();
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
