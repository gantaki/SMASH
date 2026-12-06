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
  float v = (exp(-x * x * 14.0) + exp(-x * x * 2.5) * 0.3) * smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.97, vUv.y);
  gl_FragColor = vec4(palCol(v * 1.3) * v * uGain * uFade, 1.0);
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
