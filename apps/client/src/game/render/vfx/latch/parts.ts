// Atrax's own parts (docs/VFX_GUIDE.md §9): his palette as uniforms (pale silk light, his sand gold, bark brown, the
// dark ochre of ART_STYLE §3 for the dark passes) and a web: spokes from a middle and the rings strung between them, laid
// on the floor or stood up facing a line. The rest of what his effects draw (a crescent, a gust, a streak along an arc,
// a thread) is Grakk's parts (grakk/parts.ts), which take any palette.
// Effects are light (GAME_DESIGN §6): additive glow with a dark pass under what lies on the pale floor, no ink, no bands;
// the web's threads are a metre-wide line antialiased to a pixel (fwidth), so they stay thin at any zoom and do not
// shimmer; nothing varies in brightness frame to frame.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import { rand } from "../../gfx.ts";
import { earthPalette, under, type FloorMesh } from "../earth.ts";
import { LOCAL_VERT } from "../light.ts";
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

// ---------- a web ----------

/**
 * A web round the mesh's origin in its local xz (the mesh scaled to its radius, so lengths are shares of it): uSpokes
 * spokes, a little uneven, and rings strung straight from spoke to spoke every uGap, out to uOpen (0 to 1, the web
 * spun out); uA its alpha; uW a thread's width in shares. A hub at the middle; the threads fade toward the rim.
 */
const WEB_FRAG = /* glsl */ `
uniform float uSpokes, uGap, uOpen, uA, uW, uSeed;
varying vec3 vL;
${HEAD}
float line(float d, float w) {
  float aa = max(fwidth(d), 1e-4) * 1.2;
  return 1.0 - smoothstep(w, w + aa, d);
}
void main() {
  vec2 p = vL.xz;
  float r = length(p);
  float a = atan(p.x, p.y) + 3.14159265;
  float sector = 6.2831853 / uSpokes;
  float i = floor(a / sector);
  // Each spoke a little off its even place (fixed by its index: nothing moves).
  float j0 = (noise(vec3(i, uSeed, 0.0)) - 0.5) * 0.35;
  float j1 = (noise(vec3(i + 1.0, uSeed, 0.0)) - 0.5) * 0.35;
  float a0 = (i + j0) * sector, a1 = (i + 1.0 + j1) * sector;
  float da0 = abs(a - a0), da1 = abs(a1 - a);
  float spoke = line(min(da0, da1) * r, uW) * step(r, uOpen);
  // A ring is a straight chord from one spoke to the next: its distance from the middle along the chord's normal.
  float mid = (a0 + a1) * 0.5, half = (a1 - a0) * 0.5;
  float rp = r * cos(a - mid) / cos(half);
  float k = rp / uGap;
  float ring = line(abs(fract(k + 0.5) - 0.5) * uGap, uW * 0.8) * step(0.6, k) * step(rp, uOpen * 0.96);
  float hub = exp(-r * r * 260.0) * 0.9;
  float fade = 1.0 - smoothstep(0.55, 1.0, r / max(uOpen, 0.01));
  float v = (max(spoke, ring * 0.85) * (0.55 + 0.45 * fade) + hub) * uA;
  if (uUnder > 0.0) gl_FragColor = vec4(uDark, clamp(v, 0.0, 1.0) * uUnder);
  else gl_FragColor = vec4(palCol(v * 1.25) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;

/** A flat square, 2 × 2 (−1 to 1 in x and z): scaled to the radius. Shared, never disposed. */
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

export interface WebOpts {
  /** Spokes round it. */
  spokes?: number;
  /** Metres between its rings. */
  gap?: number;
  /** A thread's width (m). */
  width?: number;
  /** The dark pass under it (0: none, for a web stood up on a wall). */
  darkPass?: number;
}

/** A web of radius `r` (m) lying on the floor (stand it up by turning the mesh): set uOpen and uA. */
export function web(pal: Pal, r: number, o: WebOpts = {}): FloorMesh {
  const m = new THREE.Mesh(
    SQUARE,
    new THREE.ShaderMaterial({
      vertexShader: LOCAL_VERT,
      fragmentShader: WEB_FRAG,
      uniforms: { ...pal, uSeed: { value: rand(0, 40) }, uSpokes: { value: o.spokes ?? 9 }, uGap: { value: (o.gap ?? 0.35) / r }, uW: { value: (o.width ?? 0.03) / r }, uOpen: { value: 0 }, uA: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  m.scale.setScalar(r);
  m.renderOrder = 2;
  return o.darkPass ? under(m, o.darkPass) : m;
}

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
