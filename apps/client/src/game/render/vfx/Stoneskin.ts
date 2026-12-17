// Krom's Stoneskin (a brace): while he braces, seven slabs of his stone stand up round him and lean in, their cracks
// filling with his light (brighter as the second runs). The burst
// (the brace's `nova`): the slabs fly outward, two rings go out, the ground at his feet cracks, dust is thrown out.

import * as THREE from "three";
import { TAU, rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { dustRing, earthPalette, earthRing, fling, split, stoneBox, stoneMaterial, type FlingItem } from "./earth.ts";

const SLABS = 7;
// The gem sits just outside the slab face and follows the slab's rise and tilt.
const SEAL = new THREE.OctahedronGeometry(0.19).scale(0.8, 1.65, 0.63).translate(0, 1.03, 0.14);
const GEM = new THREE.MeshBasicMaterial({ color: 0x8bffb1 });
/** The slabs stand this far out from his middle (m) and come up over this many seconds. */
const SLAB_R = 1.15;
const SLAB_RISE = 0.15;
const SLAB = stoneBox(0.62, 1.5, 0.24);
/** The glow in the slabs' cracks: at rest, how much it gains as the second runs. */
const GLOW = { base: 0.2, gain: 0.45 };

interface Hold {
  slabs: THREE.InstancedMesh;
  seals: THREE.InstancedMesh;
  ang: number[];
  mat: THREE.MeshToonMaterial;
  t: number;
}

const O = new THREE.Object3D();

export class Stoneskin {
  private readonly holds = new Map<number, Hold>();
  private readonly mats = new Map<string, THREE.MeshToonMaterial>();

  constructor(private readonly kit: Kit) {}

  private slabMat(hex: THREE.ColorRepresentation): THREE.MeshToonMaterial {
    const key = new THREE.Color(hex).getHexString();
    let m = this.mats.get(key);
    if (!m) this.mats.set(key, (m = stoneMaterial(0xffffff, hex, GLOW.base)));
    return m;
  }

  /** Unit `id` braces at (x, z) with `left` of `duration` seconds to go. Call every frame of the brace. */
  hold(id: number, x: number, z: number, left: number, duration: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number, shielded: boolean, face: number): void {
    let h = this.holds.get(id);
    if (!h) {
      const mat = this.slabMat(hex);
      const slabs = new THREE.InstancedMesh(SLAB, mat, SLABS);
      slabs.frustumCulled = false;
      const seals = new THREE.InstancedMesh(SEAL, GEM, SLABS);
      seals.frustumCulled = false;
      this.kit.group.add(slabs, seals);
      // Leave the planted hammer visible between the front two slabs.
      const ang = Array.from({ length: SLABS }, (_, i) => Math.PI / 2 - face + (i + 1) * TAU / (SLABS + 1));
      this.holds.set(id, (h = { slabs, seals, ang, mat, t: 0 }));
    }
    h.t += dt;
    const k = Math.min(1, h.t / SLAB_RISE);
    const up = 1 - (1 - k) ** 3;
    h.ang.forEach((a, i) => {
      const r = SLAB_R - 0.12 * k;
      O.position.set(x + Math.cos(a) * r, -1.5 * (1 - up), z + Math.sin(a) * r);
      O.rotation.set(-0.3 * k, Math.atan2(Math.cos(a), Math.sin(a)), 0, "YXZ");
      O.scale.set(1, 0.56 + 0.08 * (i % 2), 1);
      O.updateMatrix();
      h.slabs.setMatrixAt(i, O.matrix);
      h.seals.setMatrixAt(i, O.matrix);
    });
    h.slabs.instanceMatrix.needsUpdate = true;
    h.seals.visible = shielded;
    h.seals.instanceMatrix.needsUpdate = true;
    const done = duration > 0 ? 1 - left / duration : 1;
    h.mat.emissiveIntensity = GLOW.base + GLOW.gain * done;
    if (dt > 0 && Math.random() < 0.35) {
      const a = rand(0, TAU);
      this.kit.particles.emit(x + Math.cos(a) * 0.85, rand(0.3, 1.2), z + Math.sin(a) * 0.85, { spd: 0, vy: 1.1, col: col[0], col2: col[1], life: 0.6, size: 0.16 });
    }
  }

  /** The braces still held (by unit id); the others are dropped (a burst throws their slabs, see burst). */
  retain(alive: Set<number>): void {
    for (const [id, h] of this.holds) if (!alive.has(id)) this.drop(id, h);
  }

  /** The brace of unit `id` bursts at (x, z) with this radius: the slabs fly out. */
  burst(id: number, x: number, z: number, radius: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const h = this.holds.get(id);
    const ang = h?.ang ?? Array.from({ length: SLABS }, (_, i) => (i / SLABS) * TAU);
    const items: FlingItem[] = ang.map((a) => ({ p: new THREE.Vector3(x + Math.cos(a) * SLAB_R, 0.75, z + Math.sin(a) * SLAB_R), v: new THREE.Vector3(Math.cos(a) * rand(6, 8), rand(3.5, 5), Math.sin(a) * rand(6, 8)), s: new THREE.Vector3(1, 0.95, 1), life: rand(0.75, 0.95), floor: 0.12 }));
    const mat = this.slabMat(hex);
    mat.emissiveIntensity = GLOW.base + GLOW.gain;
    fling(kit, items, SLAB, mat);
    if (h) this.drop(id, h);
    const pal = earthPalette(col, hex);
    earthRing(kit, x, z, 0.6, radius * 1.07, 0.32, pal, 0.3, 0.45);
    earthRing(kit, x, z, 0.4, radius * 0.67, 0.22, pal, 0.16, 0.35);
    split(kit, x, z, 1.4, pal, { dur: 0.8, open: 0.06, cool: 0.35, darkPass: 0.5 });
    dustRing(kit, x, z, 1.6, 14, { speed: 4.5, life: 0.8, size: [0.7, 1.7], opacity: 0.34 });
    kit.particles.emit(x, 0.6, z, { n: 26, spd: 7, up: 0.3, col: col[0], col2: col[1], life: 0.4, size: 0.22, drag: 3 });
  }

  private drop(id: number, h: Hold): void {
    h.slabs.removeFromParent();
    h.slabs.dispose();
    h.seals.removeFromParent();
    h.seals.dispose();
    this.holds.delete(id);
  }

  clear(): void {
    for (const [id, h] of this.holds) this.drop(id, h);
  }
}

// Work in bind space so the jade seams stay attached as the guard comes up.
// Patch each view's toon material before the existing arena/visibility pass.
export function stoneSkin(model: THREE.Object3D) {
  const strength = { value: 0 };
  const materials = new Set<THREE.MeshToonMaterial>();
  model.traverse(obj => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (mat instanceof THREE.MeshToonMaterial) materials.add(mat);
    }
  });
  for (const mat of materials) {
    const compile = mat.onBeforeCompile;
    const key = mat.customProgramCacheKey.bind(mat);
    mat.customProgramCacheKey = () => key() + "-jade-guard";
    mat.onBeforeCompile = (shader, renderer) => {
      shader.uniforms.uJadeGuard = strength;
      shader.vertexShader = "varying vec3 vStone;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vStone = position / 16383.0;
      `);
      shader.fragmentShader = /* glsl */ `
        uniform float uJadeGuard;
        varying vec3 vStone;
        float jadeVein(vec2 p) {
          vec2 cell = floor(p), f = fract(p);
          float first = 8.0, second = 8.0;
          for(int i = -1; i <= 1; ++i) for(int j = -1; j <= 1; ++j) {
            vec2 o = vec2(float(i),float(j));
            vec2 h = fract(sin(vec2(dot(cell+o,vec2(43.7,18.9)),dot(cell+o,vec2(23.2,91.7))))*4375.5);
            vec2 v = o + 0.14 + h*0.72 - f;
            float d = dot(v,v);
            second = min(second,max(first,d));
            first = min(first,d);
          }
          return second-first;
        }
      ` + shader.fragmentShader.replace("#include <opaque_fragment>", /* glsl */ `
        if (uJadeGuard > 0.0) {
          vec2 p = (vStone.xy + vStone.z * vec2(0.64,-0.42)) * 7.5;
          float d = jadeVein(p);
          float core = 1.0 - smoothstep(0.008,0.047,d);
          float halo = exp(-d*8.0);
          float rim = pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),2.0);
          vec3 stone = outgoingLight * vec3(0.32,0.66,0.51) + vec3(0.01,0.04,0.026);
          stone += vec3(0.06,0.54,0.24)*(halo+0.85*rim) + vec3(0.48,1.0,0.56)*core;
          outgoingLight = mix(outgoingLight,stone,uJadeGuard);
        }
        #include <opaque_fragment>
      `);
      compile.call(mat, shader, renderer);
    };
  }
  return (amount: number) => { strength.value = amount; };
}
