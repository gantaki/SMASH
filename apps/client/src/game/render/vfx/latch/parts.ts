// Atrax's own parts (docs/VFX_GUIDE.md §9): his palette as uniforms (pale silk light, his sand gold, bark brown, the
// dark ochre of ART_STYLE §3 for the dark passes) and a thread of silk between two points. The rest of what his effects
// draw (a crescent, a gust, a streak along an arc) is Grakk's parts (grakk/parts.ts), which take any palette.
// Effects are light (GAME_DESIGN §6): additive glow, no ink, no bands; nothing varies in brightness frame to frame.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import { earthPalette } from "../earth.ts";
import { HEAD, type Pal } from "../grakk/parts.ts";

/** His dark tone (docs/ART_STYLE.md §3, dark ochre brown): the dark passes under his light. */
export const OCHRE = "#4a3a1c";

/** His palette as uniforms (earth.ts's tones from his two particle colours and his signature) with the ochre dark. */
export function latchPal(col: [RGB, RGB], hex: THREE.ColorRepresentation): Pal {
  const p = earthPalette(col, hex);
  p.uDark!.value = new THREE.Color(OCHRE);
  return p;
}

/** Pale silk: his light particle colour lifted toward white, the head of a strand of silk thrown out. */
export const silk = (col: [RGB, RGB]): RGB => [col[0][0] * 0.4 + 0.6, col[0][1] * 0.4 + 0.6, col[0][2] * 0.4 + 0.6];

// ---------- a thread of silk between two points ----------

/**
 * A strip from uA to uB (world), turned to face the camera, uW m wide, sagging by uSag m at its middle (a line let go
 * slack; 0: taut). Placed in the vertex shader: its geometry's own bounds mean nothing.
 */
const THREAD_VERT = /* glsl */ `
uniform vec3 uA, uB;
uniform float uW, uSag;
varying vec2 vUv;
void main() {
  vUv = uv;
  float t = uv.y;
  vec3 p = mix(uA, uB, t) - vec3(0.0, uSag * 4.0 * t * (1.0 - t), 0.0);
  vec3 along = normalize(uB - uA + vec3(0.0, 1e-4, 0.0));
  vec3 side = normalize(cross(along, cameraPosition - p));
  p += side * (uv.x - 0.5) * uW;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

/** Even along its length: a hot core in a soft glow, uFade its strength; the ends soften over the last few centimetres. */
const THREAD_FRAG = /* glsl */ `
uniform float uFade, uGain;
varying vec2 vUv;
${HEAD}
void main() {
  float x = (vUv.x - 0.5) * 2.0;
  float ends = smoothstep(0.0, 0.04, min(vUv.y, 1.0 - vUv.y));
  float v = (exp(-x * x * 19.0) + exp(-x * x * 3.2) * 0.34) * ends;
  gl_FragColor = vec4(palCol(v * 1.18), v * uGain * uFade);
  #include <colorspace_fragment>
}`;

/** A strip along its length, 16 rows for the sag. Shared, never disposed. */
const THREAD_STRIP = new THREE.PlaneGeometry(1, 1, 1, 16).translate(0.5, 0.5, 0);

export type Thread = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

/** A thread `width` m wide: set its ends with `setThread`. */
export function thread(pal: Pal, width: number, gain = 1): Thread {
  const m = new THREE.Mesh(
    THREAD_STRIP,
    new THREE.ShaderMaterial({
      vertexShader: THREAD_VERT,
      fragmentShader: THREAD_FRAG,
      uniforms: { ...pal, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uW: { value: width }, uSag: { value: 0 }, uFade: { value: 1 }, uGain: { value: gain } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

/** Sets a thread's ends and its sag. */
export function setThread(t: Thread, a: THREE.Vector3, b: THREE.Vector3, sag = 0): void {
  const u = t.material.uniforms;
  (u.uA!.value as THREE.Vector3).copy(a);
  (u.uB!.value as THREE.Vector3).copy(b);
  u.uSag!.value = sag;
}

// ---------- his fixed light: silk, and red for the strike that matters ----------
// The approved preview (tools/vfx-preview/kits/latch.js, take Fang A «Когти в воздухе», 6 December 2026): pale silk and
// sand gold for every strike, red for the heavy one and the glow on his hooks while it is armed.

/** A palette's four tones: white-hot, main, deep (where the light dies), the dark of the passes under it. */
export interface Tones {
  hot: string;
  main: string;
  deep: string;
  dark: string;
}
export const SILK: Tones = { hot: "#fff6e2", main: "#e3c07e", deep: "#8a6534", dark: "#22180b" };
export const RED: Tones = { hot: "#ffe6dc", main: "#ff4a2c", deep: "#a3141a", dark: "#260705" };

/** Tones as uniforms for palCol (HEAD in grakk/parts.ts). A material owns its uniforms: a fresh record each call. */
export function palOf(t: Tones): Pal {
  const hot = new THREE.Color(t.hot);
  return {
    uCore: { value: hot.clone().lerp(new THREE.Color(1, 1, 1), 0.35) },
    uYel: { value: hot.clone().lerp(new THREE.Color(t.main), 0.45) },
    uMid: { value: new THREE.Color(t.main) },
    uEdge: { value: new THREE.Color(t.deep) },
    uDark: { value: new THREE.Color(t.dark) },
    uUnder: { value: 0 },
  };
}

/** Tones as particle colours: hot, main, deep. */
export const rgbOf = (t: Tones): { hot: RGB; main: RGB; deep: RGB } => {
  const c = (s: string): RGB => {
    const k = new THREE.Color(s);
    return [k.r, k.g, k.b];
  };
  return { hot: c(t.hot), main: c(t.main), deep: c(t.deep) };
};

// ---------- sparks, shards and filaments: one instanced quad each ----------

/**
 * A quad along its instance's z axis (as long as the z column), as wide as its x column, turned about that axis to
 * face the camera. instanceColor: r alpha, g heat (toward white).
 */
const AX_VERT = /* glsl */ `
varying vec2 vUv; varying float vA; varying float vT;
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec3 ax = M[2].xyz; float L = length(ax); vec3 d = ax / max(L, 1e-5);
  float W = length(M[0].xyz); vec3 side = normalize(cross(d, normalize(cameraPosition - c)));
  vec3 p = c + d * (uv.y - 0.5) * L + side * (uv.x - 0.5) * W;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
/** A spark or a shard of chitin: a lens, pointed at both ends, a white-hot thread down its middle in a soft halo. */
const LENS_FRAG = /* glsl */ `
uniform float uGain;
varying vec2 vUv; varying float vA; varying float vT;
${HEAD}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float w = sqrt(max(1.0 - q.y * q.y, 0.0)); float x = q.x / max(w, 0.05);
  float v = (exp(-x * x * 22.0) * w * (0.9 + vT) + exp(-x * x * 2.4) * w * w * 0.45) * vA;
  gl_FragColor = vec4(palCol(v * 1.4 + vT * 0.45) * v * uGain, 1.0);
  #include <colorspace_fragment>
}`;
/** A filament (a hook raised in a wind-up): even along its length, its ends soft, a hot core in a soft halo. */
const FILAMENT_FRAG = /* glsl */ `
uniform float uGain;
varying vec2 vUv; varying float vA; varying float vT;
${HEAD}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float ends = smoothstep(1.0, 0.94, abs(q.y));
  float v = (exp(-q.x * q.x * 18.0) * (1.0 + vT) + exp(-q.x * q.x * 2.0) * 0.3) * vA * ends;
  gl_FragColor = vec4(palCol(v * 1.4 + vT * 0.5) * v * uGain, 1.0);
  #include <colorspace_fragment>
}`;

const QUAD = new THREE.PlaneGeometry(1, 1);
const ZZ = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();

/** Every quad of one kind and palette this frame: begin(), put(…) for each, end(). One draw call whatever their number. */
export class LensSet {
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly tint: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(
    group: THREE.Object3D,
    kind: "lens" | "filament",
    t: Tones,
    private readonly max: number,
  ) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: AX_VERT,
      fragmentShader: kind === "lens" ? LENS_FRAG : FILAMENT_FRAG,
      uniforms: { ...palOf(t), uGain: { value: kind === "lens" ? 1.9 : 1.5 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(QUAD, mat, max);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor = this.tint;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = kind === "lens" ? 8 : 6;
    group.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  /** A quad centred at c along dir, len long and w wide, at alpha a, heat t (toward white). */
  put(c: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, a = 1, t = 0): void {
    if (this.n >= this.max || len < 0.004 || a < 0.004) return;
    if (_d.copy(dir).lengthSq() < 1e-8) _d.copy(ZZ);
    _q.setFromUnitVectors(ZZ, _d.normalize());
    _m.compose(c, _q, _s.set(w, 1, len));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, 0);
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tint.needsUpdate = true;
  }
}
