// The counter's aura: while a champion stands in a counter, its own motes move round it, steadily and plainly, so a
// counter reads from across the arena as well as on the model (the shell, counterShell.ts, makes the model a
// hologram). Each counter champion has its motes, from its palette and its pattern (COUNTER_LOOKS): Grakk's gold
// plates circling, Tenebra's wax embers rising, Atrax's silk needles winding up, Jana's shards turning in two rings.
//
// One mesh of quads, every mote worked out in the vertex shader from its seed and the time: nothing is written per
// frame but the uniforms, no texture (the shapes are drawn), one program for every champion (the look is uniforms).
// Built hidden with the view, so the warm-up compiles it (`warmHidden`). Presentation only; drawn, never a light; the
// motes move evenly and fade in and out over their lives, nothing flickers (docs/VFX_GUIDE.md §0).
//
// When a blow is countered the motes are flung out and fade; when a directed shove breaks the counter they go out.

import * as THREE from "three";
import { PATTERN, type CounterLook } from "./counterShell.ts";

/** How many motes. */
const COUNT = 30;
/** Seconds to come up, and to fade over the counter's last moments (as the shell's). */
const RISE = 0.12;
const FADE = 0.15;
/** Seconds the motes take to be flung out when a blow is countered, and to go out when the counter is broken. */
const BURST = 0.4;
const BREAK = 0.18;

const VERT = /* glsl */ `
  attribute vec4 seed;
  uniform float uTime;
  uniform float uStyle;
  uniform float uBurst;
  varying vec2 vUv;
  varying float vLife;
  varying float vTone;
  const float TAU = 6.2831853;

  void main() {
    vec2 corner = position.xy;
    float ang = 0.0;
    float rad = 0.6;
    float h = 1.0;
    float size = 0.2;
    float rot = 0.0;
    vec2 stretch = vec2(1.0);
    float life = 1.0;
    if (uStyle > 3.5) {
      // Shards: two rings at two heights turning opposite ways, each shard tumbling as it goes.
      float tier = step(0.5, seed.w);
      float dir = tier * 2.0 - 1.0;
      ang = seed.x * TAU + dir * uTime * (1.5 + 0.5 * seed.z);
      rad = 0.75 + 0.15 * seed.y;
      h = mix(0.7, 1.55, tier) + 0.12 * sin(uTime * 2.4 + seed.z * TAU);
      size = 0.2 + 0.08 * seed.y;
      rot = uTime * (2.0 + 2.0 * seed.z) + seed.x * TAU;
      life = 0.75 + 0.25 * sin(uTime * 3.0 + seed.y * TAU);
    } else if (uStyle > 2.5) {
      // Threads: fine needles winding up round the body, quick and tight.
      float p = fract(uTime * (0.7 + 0.3 * seed.y) + seed.x);
      ang = seed.x * TAU + uTime * 3.5 + p * 4.0;
      rad = 0.65 * (1.0 - 0.35 * p) + 0.1 * seed.w;
      h = 0.15 + p * 2.1;
      size = 0.26 + 0.08 * seed.z;
      stretch = vec2(0.3, 1.0);
      rot = 0.9;
      life = sin(3.14159 * p);
    } else if (uStyle > 1.5) {
      // Drips: embers of wax rising off the body, drifting round as they go, smaller as they cool.
      float p = fract(uTime * (0.55 + 0.35 * seed.y) + seed.x);
      ang = seed.x * TAU + p * 1.6 + uTime * 0.6;
      rad = (0.45 + 0.35 * seed.w) * (1.0 + 0.3 * p);
      h = 0.3 + p * 2.0;
      size = (0.26 + 0.08 * seed.z) * (1.0 - 0.45 * p);
      stretch = vec2(0.75, 1.0);
      life = sin(3.14159 * p);
    } else if (uStyle > 0.5) {
      // Plates: flakes of gold circling the chest in a band, each turning on itself.
      ang = seed.x * TAU + uTime * (1.3 + 0.5 * seed.z);
      rad = 0.8 + 0.2 * seed.w;
      h = 0.55 + 1.1 * seed.y + 0.1 * sin(uTime * 2.0 + seed.z * TAU);
      size = 0.18 + 0.08 * seed.z;
      rot = uTime * (1.5 + 1.5 * seed.y) + seed.w * TAU;
      life = 0.7 + 0.3 * sin(uTime * 2.5 + seed.x * TAU);
    } else {
      // Plain: motes rising in a slow helix.
      float p = fract(uTime * 0.6 + seed.x);
      ang = seed.x * TAU + uTime * 1.2;
      rad = 0.6 + 0.2 * seed.w;
      h = 0.2 + p * 2.0;
      size = 0.18;
      life = sin(3.14159 * p);
    }
    // Countered: flung out and up as they fade.
    rad *= 1.0 + 2.5 * uBurst;
    h += 0.6 * uBurst * seed.y;
    vec3 centre = vec3(sin(ang) * rad, h, cos(ang) * rad);
    vec4 wc = modelMatrix * vec4(centre, 1.0);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float c = cos(rot);
    float s = sin(rot);
    vec2 q = corner * stretch * size;
    q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    wc.xyz += right * q.x + up * q.y;
    vUv = corner * 2.0;
    vLife = max(life, 0.0);
    vTone = seed.z;
    gl_Position = projectionMatrix * viewMatrix * wc;
  }`;

const FRAG = /* glsl */ `
  uniform vec3 uAccent;
  uniform vec3 uHot;
  uniform float uStyle;
  uniform float uAlpha;
  varying vec2 vUv;
  varying float vLife;
  varying float vTone;

  void main() {
    vec2 p = vUv;
    float d;
    if (uStyle > 3.5) {
      // A shard: a sharp triangle.
      d = max(abs(p.x) * 0.866 + p.y * 0.5, -p.y) * 1.6;
    } else if (uStyle > 2.5) {
      // A needle: a long diamond (the quad is stretched).
      d = abs(p.x) + abs(p.y);
    } else if (uStyle > 1.5) {
      // An ember of wax: a drop, round below and drawn to a point above.
      float w = 1.0 - 0.55 * clamp(p.y * 0.5 + 0.5, 0.0, 1.0);
      d = length(vec2(p.x / w, p.y));
    } else if (uStyle > 0.5) {
      // A plate: a square flake.
      d = max(abs(p.x), abs(p.y)) * 1.1;
    } else {
      d = length(p);
    }
    float body = smoothstep(1.0, 0.55, d);
    float core = smoothstep(0.6, 0.0, d);
    if (body <= 0.001) discard;
    vec3 col = mix(uAccent, uHot, 0.35 + 0.4 * vTone);
    col = mix(col, vec3(1.0), core * 0.55);
    float a = body * (0.55 + 0.45 * core) * vLife * uAlpha;
    gl_FragColor = vec4(col * a, 1.0);
  }`;

/** A tiny deterministic generator for the motes' seeds (presentation only: every aura alike, nothing random at run). */
function seeds(n: number): Float32Array {
  let s = 0x2f6b9a1d;
  const next = (): number => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    // Spread round the circle evenly, jittered, so no side is bare.
    out[i * 4] = (i + 0.6 * next()) / n;
    out[i * 4 + 1] = next();
    out[i * 4 + 2] = next();
    out[i * 4 + 3] = i % 2 === 0 ? 0.25 * next() : 0.75 + 0.25 * next();
  }
  return out;
}

function geometry(): THREE.BufferGeometry {
  const pos = new Float32Array(COUNT * 4 * 3);
  const seed = new Float32Array(COUNT * 4 * 4);
  const index: number[] = [];
  const per = seeds(COUNT);
  const corners = [-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5];
  for (let i = 0; i < COUNT; i++) {
    for (let k = 0; k < 4; k++) {
      const v = i * 4 + k;
      pos[v * 3] = corners[k * 2]!;
      pos[v * 3 + 1] = corners[k * 2 + 1]!;
      for (let j = 0; j < 4; j++) seed[v * 4 + j] = per[i * 4 + j]!;
    }
    const b = i * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
  g.setIndex(index);
  return g;
}

export class CounterAura {
  private readonly mat: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;
  private up = 0;
  private burstT = 0;
  private breakT = 0;

  /** Laid on `parent` (the champion's root, unscaled: the aura is measured in metres round its feet). */
  constructor(parent: THREE.Object3D, look: CounterLook) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uAccent: { value: new THREE.Color(look.accent) },
        uHot: { value: new THREE.Color(look.hot) },
        uStyle: { value: PATTERN[look.pattern] },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uBurst: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geometry(), this.mat);
    this.mesh.name = "counter-aura";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.renderOrder = 6;
    this.mesh.raycast = () => undefined;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  /** A blow was countered: the motes are flung out. */
  answered(): void {
    this.burstT = BURST;
    this.breakT = 0;
  }

  /** A directed shove broke the counter: the motes go out. */
  broken(): void {
    this.breakT = BREAK;
    this.burstT = 0;
    this.up = 0;
  }

  /** Every frame, as the shell's: whether the counter is up, its seconds left, the time, and how much of the model shows. */
  update(on: boolean, left: number, time: number, dt: number, show: number): void {
    this.burstT = Math.max(0, this.burstT - dt);
    this.breakT = Math.max(0, this.breakT - dt);
    this.up = on ? Math.min(1, this.up + dt / RISE) : 0;
    const ending = on ? Math.min(1, Math.max(0, left) / FADE) : 0;
    const burst = this.burstT > 0 ? 1 - this.burstT / BURST : 0;
    const fling = this.burstT > 0 ? this.burstT / BURST : 0;
    const broke = this.breakT / BREAK;
    const alpha = Math.max(this.up * ending, fling, broke * 0.6) * show;
    const u = this.mat.uniforms;
    u.uAlpha!.value = alpha;
    u.uBurst!.value = burst;
    u.uTime!.value = time;
    this.mesh.visible = alpha > 0.005;
  }

  /** Off at once (a death, a new round). */
  reset(): void {
    this.up = this.burstT = this.breakT = 0;
    this.mat.uniforms.uAlpha!.value = 0;
    this.mesh.visible = false;
  }
}
