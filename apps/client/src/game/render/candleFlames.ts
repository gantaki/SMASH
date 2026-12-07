// The flames on a model's candles (Tenebra's four: two on her hat, one on each shoulder): a teardrop of fire on each
// wick, upright on the screen, with a soft halo round it. The wicks are helper bones of the model (wick_rig.py:
// CandleHatL, CandleHatR, CandleShoulderL, CandleShoulderR), so the flames go wherever a clip takes the candles. The
// same flame burns on any other wick of hers (CandleFlames.on): her Votives' candles, the doom's candle over a head.
// Presentation only. Drawn, never a light (docs/VFX_GUIDE.md §0); nothing flickers: a flame sways by noise rising up
// it, its brightness never changes from frame to frame (§0 "Nothing flickers"). The owner's pick of two takes
// (take B, "witch lights", 7 December 2026).
//
// Cheap by design (docs/PERFORMANCE.md): every flame of a model is one quad of one mesh, so the whole set is one draw
// call; the CPU reads the wicks' places and leans the flames, four points a frame, and nothing else.

import * as THREE from "three";
import { HOT, NOISE } from "./vfx/kit.ts";

/** A flame's width and height, metres (the view's own scale is not applied: these are sizes as drawn). */
const FLAME_W = 0.17;
const FLAME_H = 0.4;
/** The halo's diameter, metres, and how bright it is beside the flame. */
const HALO_D = 0.64;
const HALO_GAIN = 0.55;
/** The flame's brightness (additive). */
const GAIN = 1.4;
/** How far above the wick bone's head the flame stands, metres as drawn. */
const LIFT = 0.015;
/** How far a flame leans back per m/s of the wick's speed, and the most it leans (a fraction of its height). */
const LEAN = 0.1;
const LEAN_MAX = 1.4;
/** How fast the leaning follows the wick's speed (per second): smoothed, so a step does not jerk it. */
const LEAN_RATE = 8;
/** How fast the flames go out (snuffed: melted, dead) and light again, per second. */
const OUT_RATE = 14;
const IN_RATE = 4;
/** Seen from above a flame is foreshortened: it keeps at least this share of its height on the screen. */
const MIN_TALL = 0.55;
/** The flame's colours from the colour it is lit in: the middle a little toward white, the edge deeper. */
const MID_WHITE = 0.3;
const EDGE = new THREE.Color(1, 0.77, 0.6);
/** The most candles one model has (the size of the shader's arrays). */
const MAX = 4;

const VERT = /* glsl */ `
uniform vec3 uBase[${MAX}], uLean[${MAX}];
uniform float uSize;
attribute vec2 aCorner;
attribute float aIdx;
varying vec2 vP, vS;
varying float vSeed;
void main() {
  int i = int(aIdx);
  vSeed = aIdx * 7.31;
  vec4 b = viewMatrix * vec4(uBase[i], 1.0);
  // Up is the world's up bent back by the lean, drawn upright on the screen however the camera looks down at it.
  vec3 upV = (viewMatrix * vec4(normalize(vec3(0.0, 1.0, 0.0) + uLean[i]), 0.0)).xyz;
  vec2 up = normalize(upV.xy + vec2(0.0, 1e-4));
  float tall = max(length(upV.xy), ${MIN_TALL.toFixed(2)});
  vec2 right = vec2(up.y, -up.x);
  // The quad holds the halo round the wick and the flame above it; vP is in metres, x across and y up the flame.
  vP = aCorner;
  vec2 off = (right * aCorner.x + up * aCorner.y * tall) * uSize;
  vS = vec2(aCorner.x, aCorner.y * tall);
  gl_Position = projectionMatrix * vec4(b.xy + off, b.z + 0.02, 1.0);
}`;

const FRAG = /* glsl */ `
uniform float uTime, uOn;
uniform vec3 uHot, uMid, uEdge, uHalo;
varying vec2 vP, vS;
varying float vSeed;
${NOISE}
void main() {
  // The halo: soft round light about the wick, round on the screen.
  float r = length(vS) / ${(HALO_D / 2).toFixed(3)};
  float halo = pow(max(0.0, 1.0 - r), 2.2) * ${HALO_GAIN.toFixed(2)};
  // The flame: a teardrop, round at the wick and drawn to a point, swaying by noise that rises up it (more at the tip).
  float y = vP.y / ${FLAME_H.toFixed(3)} + 0.08;
  float x = vP.x / ${FLAME_W.toFixed(3)};
  x -= (noise(vec3(y * 2.6 - uTime * 2.2, vSeed, 0.0)) - 0.5) * 0.22 * smoothstep(0.1, 1.0, y);
  float w = 0.42 * pow(clamp(y / 0.28, 0.0, 1.0), 0.5) * pow(clamp((1.0 - y) / 0.72, 0.0, 1.0), 1.25);
  float d = abs(x) / max(w, 1e-3);
  float body = (1.0 - smoothstep(0.55, 1.0, d)) * smoothstep(0.0, 0.06, y) * step(y, 1.0);
  float core = (1.0 - smoothstep(0.0, 0.55, d)) * (1.0 - smoothstep(0.15, 0.6, y));
  vec3 c = mix(mix(uEdge, uMid, smoothstep(0.0, 0.8, 1.0 - d)), uHot, core);
  vec3 col = (c * body * ${GAIN.toFixed(2)} + uHalo * halo) * uOn;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class CandleFlames {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly bases: THREE.Vector3[];
  private readonly leans: THREE.Vector3[];
  private readonly vel: THREE.Vector3[];
  private readonly last: THREE.Vector3[];
  private seen = false;
  private on = 1;
  private readonly tmp = new THREE.Vector3();

  private constructor(
    private readonly bones: THREE.Object3D[],
    private readonly scale: number,
    color: THREE.ColorRepresentation,
  ) {
    const n = bones.length;
    // One quad a candle: from the halo's bottom to the flame's tip, as wide as the halo.
    const half = HALO_D / 2;
    const corners = [-half, -half, half, -half, half, FLAME_H, -half, FLAME_H];
    const aCorner = new Float32Array(n * 8);
    const aIdx = new Float32Array(n * 4);
    const index: number[] = [];
    for (let i = 0; i < n; i++) {
      aCorner.set(corners, i * 8);
      aIdx.fill(i, i * 4, i * 4 + 4);
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("aCorner", new THREE.BufferAttribute(aCorner, 2));
    g.setAttribute("aIdx", new THREE.BufferAttribute(aIdx, 1));
    // three.js needs a position to count the vertices by; the vertex shader places them from aCorner.
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 12), 3));
    g.setIndex(index);
    this.bases = Array.from({ length: MAX }, () => new THREE.Vector3());
    this.leans = Array.from({ length: MAX }, () => new THREE.Vector3());
    this.vel = bones.map(() => new THREE.Vector3());
    this.last = bones.map(() => new THREE.Vector3());
    const lit = new THREE.Color(color);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uBase: { value: this.bases },
        uLean: { value: this.leans },
        uTime: { value: 0 },
        uOn: { value: 1 },
        uSize: { value: 1 },
        uHot: { value: HOT.clone() },
        uMid: { value: lit.clone().lerp(new THREE.Color(1, 1, 1), MID_WHITE) },
        uEdge: { value: lit.clone().multiply(EDGE) },
        uHalo: { value: lit.clone().lerp(lit.clone().multiply(EDGE), 0.5) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = "candleFlames";
    this.mesh.userData.noInk = true;
  }

  /**
   * The flames on the bones named `boneNames` of `model`, lit in `color`, or null when it has none of them (a
   * placeholder). `scale` is the view's scale of the body, for the wick's lift. The mesh is added under `parent` (the
   * champion's root: hidden with it by the fog, faded with it by the veil); it is in the scene from the start, so the
   * warm-up compiles it.
   */
  static build(model: THREE.Object3D, boneNames: readonly string[], color: THREE.ColorRepresentation, parent: THREE.Object3D, scale: number): CandleFlames | null {
    const bones: THREE.Bone[] = [];
    for (const name of boneNames.slice(0, MAX)) {
      const bone = model.getObjectByName(name);
      if ((bone as THREE.Bone | undefined)?.isBone) bones.push(bone as THREE.Bone);
    }
    if (!bones.length) return null;
    return CandleFlames.on(bones, color, parent, scale);
  }

  /**
   * Flames on wicks that are not a model's bones: `wicks` are points of the view (an Object3D's origin, its y axis
   * up the wick), at most four. The mesh is added under `parent`, as `build` does.
   */
  static on(wicks: readonly THREE.Object3D[], color: THREE.ColorRepresentation, parent: THREE.Object3D, scale = 1): CandleFlames {
    const flames = new CandleFlames(wicks.slice(0, MAX), scale, color);
    parent.add(flames.mesh);
    return flames;
  }

  /** Every flame drawn `k` times its size (1: as on her model). */
  setSize(k: number): void {
    this.mesh.material.uniforms.uSize!.value = k;
  }

  /**
   * Puts each flame on its wick and leans it back from the way the wick moves. `lit` is whether they burn (not under
   * the floor, not dead); `opacity` the model's veil (1 in the open).
   */
  update(time: number, dt: number, lit: boolean, opacity: number): void {
    this.on += ((lit ? 1 : 0) - this.on) * Math.min(1, dt * (lit ? IN_RATE : OUT_RATE));
    const u = this.mesh.material.uniforms;
    u.uOn!.value = this.on * opacity;
    this.mesh.visible = this.on > 0.01 && opacity > 0;
    if (!this.mesh.visible) {
      this.seen = false;
      return;
    }
    u.uTime!.value = time;
    for (let i = 0; i < this.bones.length; i++) {
      const bone = this.bones[i]!;
      // This frame's pose, not the last frame's: the clip has moved the bones since the scene's matrices were made.
      bone.updateWorldMatrix(true, false);
      const e = bone.matrixWorld.elements;
      // The wick: the bone's head, a little up its own axis (its y column, which carries the body's scale).
      const p = this.tmp.set(e[12]!, e[13]!, e[14]!);
      const len = Math.hypot(e[4]!, e[5]!, e[6]!) || 1;
      p.x += (e[4]! / len) * LIFT * this.scale;
      p.y += (e[5]! / len) * LIFT * this.scale;
      p.z += (e[6]! / len) * LIFT * this.scale;
      const v = this.vel[i]!;
      if (this.seen && dt > 0) {
        const k = Math.min(1, dt * LEAN_RATE);
        v.x += ((p.x - this.last[i]!.x) / dt - v.x) * k;
        v.z += ((p.z - this.last[i]!.z) / dt - v.z) * k;
      } else v.set(0, 0, 0);
      this.last[i]!.copy(p);
      this.bases[i]!.copy(p);
      this.leans[i]!.set(-v.x * LEAN, 0, -v.z * LEAN).clampLength(0, LEAN_MAX);
    }
    this.seen = true;
  }
}
