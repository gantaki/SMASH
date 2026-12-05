// The energy bar fills up (100%): a column of swirling energy in the bar's own gold, once, around the champion. First
// the energy is drawn in along the floor to its feet, then a narrow twister bursts up from under it, two thick bands
// and two thin ones wound round it and widening upward like a funnel, with a soft column of light inside; it rises
// past its top and dissolves there. No blast at the end (the owner's choice): it simply goes.
//
// Drawn only for the viewer's own team (Fx.ts): how much energy an enemy has is shown nowhere, and this would say it.
// It follows its champion as it moves, and is hidden with it by the fog of war. Approved from the "B · Twister" take
// of the energy mockup (tools/vfx-preview, December 2026).

import * as THREE from "three";
import { TAU, rand, type RGB } from "../gfx.ts";
import { shader, tex, type Kit } from "./kit.ts";
import { FIRE_HEAD, firePalette, flareAt, ringWave } from "./light.ts";

/** The energy bar's gold (styles.css: `#ffe08a` → `#e9a514`, `--gold` #ffc93c): the particles' pair and the bands' palette. */
const GOLD: [RGB, RGB] = [
  [1, 0.79, 0.24],
  [0.91, 0.65, 0.08],
];
const WHITE: RGB = [1, 0.96, 0.82];

/** Seconds: the energy drawn in to its feet, the twister rising, held at full height, fading as it goes up. */
const TIME = { gather: 0.25, rise: 0.35, hold: 0.15, out: 0.4 };
/** The sparks drawn in along the floor: from how far (m), how fast (m/s), how many a second. */
const GATHER = { r0: 1.6, r1: 2.4, speed: 7, rate: 90 };
/**
 * The bands: height (m), radius at the floor and at the top (m), turns over the height, turns a second, half width (m),
 * share of the height lit behind the head, brightness, and the angle each starts at (two thick ones, two thin ones).
 */
const BANDS = [
  { h: 3.6, r0: 0.35, r1: 0.95, turns: 2.2, spin: 5 / TAU, w: 0.22, len: 0.9, gain: 1.3, phase: 0 },
  { h: 3.6, r0: 0.35, r1: 0.95, turns: 2.2, spin: 5 / TAU, w: 0.22, len: 0.9, gain: 1.3, phase: Math.PI },
  { h: 3.4, r0: 0.25, r1: 0.7, turns: 2.6, spin: 6 / TAU, w: 0.08, len: 0.6, gain: 1.5, phase: 1.3 },
  { h: 3.4, r0: 0.25, r1: 0.7, turns: 2.6, spin: 6 / TAU, w: 0.08, len: 0.6, gain: 1.5, phase: 1.3 + Math.PI },
];
/** How fast the heads climb on past the top as it fades (share of the height a second): it goes up and away. */
const AWAY = 1.8;
/** The column of light inside: radius, height (m), brightness. */
const COLUMN = { r: 0.4, h: 3.6, a: 0.7 };

/**
 * A band wound round a vertical axis, shaped in the vertex shader: uv.x runs 0 (floor) → 1 (top), uv.y across. Its
 * width leans outward, so it reads from the game's high camera and from the side alike.
 */
const BAND_VERT = /* glsl */ `
uniform float uH, uR0, uR1, uTurns, uPhase, uSpin, uTime, uW;
varying vec2 vUv;
void main() {
  float s = uv.x, side = uv.y * 2.0 - 1.0;
  float r = mix(uR0, uR1, pow(s, 1.4));
  float a = uPhase + (s * uTurns + uTime * uSpin) * 6.2831853;
  vec3 rad = vec3(cos(a), 0.0, sin(a));
  vec3 wdir = normalize(rad * 0.6 + vec3(0.0, 0.8, 0.0));
  float w = uW * (0.45 + 0.55 * sin(3.14159 * clamp(s * 1.1, 0.0, 1.0)));
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(rad * r + vec3(0.0, s * uH, 0.0) + wdir * side * w, 1.0);
}`;
/** Lit from the head (uHead, a share of the height) back for uLen; noise runs along it, slowly. */
const BAND_FRAG = /* glsl */ `
uniform float uHead, uLen, uA, uTime, uSeed, uGain;
varying vec2 vUv;
${FIRE_HEAD}
void main() {
  float s = vUv.x, u = (uHead - s) / uLen;
  if (u < 0.0 || u > 1.0) discard;
  float along = smoothstep(0.0, 0.14, u) * pow(1.0 - u, 1.3);
  float x = abs(vUv.y * 2.0 - 1.0), across = 1.0 - x * x;
  float n = fbm(vec3(s * 7.0 - uTime * 2.2, vUv.y * 2.0, uSeed));
  float v = along * across * (0.55 + 0.75 * n) * uA * uGain;
  v += exp(-pow((u - 0.07) * 14.0, 2.0)) * across * 0.5 * uA;
  gl_FragColor = vec4(fireCol(v * 1.25) * v, 1.0);
  #include <colorspace_fragment>
}`;
/** A soft open column, brighter at its rim, fading toward its top, its noise rising. */
const COLUMN_FRAG = /* glsl */ `
uniform float uA, uTime, uSeed;
varying vec3 vP; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
${FIRE_HEAD}
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float h = vUv.y;
  float n = fbm(vec3(atan(vP.z, vP.x) * 1.5 + uSeed, h * 3.0 - uTime * 4.0, uSeed));
  float v = (pow(rim, 1.6) * 0.7 + 0.25) * (0.55 + 0.8 * n) * pow(1.0 - h, 1.6) * uA;
  v += exp(-h * h * 60.0) * 0.5 * uA;
  gl_FragColor = vec4(fireCol(v * 1.2) * v, 1.0);
  #include <colorspace_fragment>
}`;

/** One geometry for every band (shaped in its shader) and one for every column: shared, never disposed. */
const bandGeo = new THREE.PlaneGeometry(1, 1, 160, 1);
const columnGeo = new THREE.CylinderGeometry(COLUMN.r, COLUMN.r, COLUMN.h, 40, 1, true).translate(0, COLUMN.h / 2, 0);

/** Where the champion is drawn this frame, or null while it cannot be seen (fog, off the field). */
export type Where = () => { x: number; z: number } | null;

const easeOut = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;

/** Everything it draws lives on the kit (`Kit.fade`): a round's end clears it with the kit. */
export class EnergyPillar {
  constructor(private readonly kit: Kit) {}

  /** The bar of the champion at `where` has just filled. */
  play(where: Where): void {
    const kit = this.kit;
    const group = new THREE.Group();
    const pal = firePalette(GOLD);
    const bands = BANDS.map((b) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: BAND_VERT,
        fragmentShader: BAND_FRAG,
        uniforms: {
          ...pal,
          uH: { value: b.h },
          uR0: { value: b.r0 },
          uR1: { value: b.r1 },
          uTurns: { value: b.turns },
          uPhase: { value: b.phase },
          uSpin: { value: b.spin },
          uW: { value: b.w },
          uHead: { value: 0 },
          uLen: { value: b.len },
          uA: { value: 0 },
          uGain: { value: b.gain },
          uTime: { value: 0 },
          uSeed: { value: rand(0, 40) },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(bandGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      group.add(mesh);
      return mat;
    });
    const colMat = shader(COLUMN_FRAG, { ...firePalette(GOLD), uA: { value: 0 }, uTime: { value: 0 }, uSeed: { value: rand(0, 40) } }, { additive: true, side: THREE.DoubleSide });
    const column = new THREE.Mesh(columnGeo, colMat);
    column.renderOrder = 5;
    group.add(column);

    const total = TIME.gather + TIME.rise + TIME.hold + TIME.out;
    let last = 0;
    let erupted = false;
    kit.fade(group, [...bands, colMat], total, (k) => {
      const t = k * total;
      const dt = t - last;
      last = t;
      const p = where();
      group.visible = !!p;
      if (!p) return;
      group.position.set(p.x, 0, p.z);
      // Drawn in along the floor to its feet.
      if (t < TIME.gather && dt > 0) {
        for (let n = Math.floor(GATHER.rate * dt + Math.random()); n-- > 0; ) {
          const a = rand(0, TAU);
          const r = rand(GATHER.r0, GATHER.r1);
          kit.particles.emit(p.x + Math.cos(a) * r, 0.15, p.z + Math.sin(a) * r, { dx: -Math.cos(a), dz: -Math.sin(a), cone: 0, spd: GATHER.speed, col: GOLD[0], col2: WHITE, life: 0.28, size: 0.3 });
        }
      }
      const s = t - TIME.gather;
      if (s >= 0 && !erupted) {
        erupted = true;
        ringWave(kit, p.x, p.z, 0.3, 1.5, 0.3, GOLD, 0.25, 1.1);
        flareAt(kit, tex().glow, p.x, 0.4, p.z, 2.4, 0.25, "#fff6d2");
      }
      const up = TIME.rise + TIME.hold;
      const life = s < 0 ? 0 : s < up ? 1 : Math.max(0, 1 - (s - up) / TIME.out);
      const head = easeOut(s / TIME.rise) * 1.05 + Math.max(0, s - TIME.rise) * AWAY;
      for (const m of bands) {
        const u = m.uniforms;
        u.uHead!.value = s < 0 ? 0 : head;
        u.uA!.value = life;
        u.uTime!.value = kit.time;
      }
      colMat.uniforms.uA!.value = s < 0 ? 0 : COLUMN.a * Math.min(1, s / 0.1) * life;
      colMat.uniforms.uTime!.value = kit.time;
    });
  }
}
