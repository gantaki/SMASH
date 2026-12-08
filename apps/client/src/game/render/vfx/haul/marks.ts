// What Rosmar's iron leaves on the floor: the groove a fluke of his Anchor scores in the stone as it is thrown along the
// ground, and the dent where iron bit (where the Anchor lies, where a bola's weights fell). Dark scored stone with pale
// chips at its lips, in normal blend: marks in the floor, not light on it (docs/VFX_GUIDE.md §0).

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import { NOISE, type Kit } from "../kit.ts";
import { smooth01, type FloorMesh } from "./water.ts";

/** The scored stone, and its pale chips. */
const DARK = new THREE.Color("#2b2219");
const PALE = new THREE.Color("#f3e8d2");

const LOCAL_VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * A groove along +z from 0 to uL (m), uW m half wide: a wandering dark score with chipped pale lips. uK: the share of it
 * scored so far (from its start). uGone: how far it has gone again, from its start to its end (0 to 1).
 */
const GROOVE_FRAG = /* glsl */ `
uniform float uL, uW, uK, uA, uGone, uSeed;
uniform vec3 uDark, uPale;
varying vec3 vL;
${NOISE}
void main() {
  float zz = vL.z;
  float reveal = smoothstep(uK * uL + 0.04, uK * uL - 0.12, zz) * smoothstep(0.0, 0.25, zz);
  float wig = (noise(vec3(zz * 1.4, uSeed, 0.0)) - 0.5) * 0.5;
  float xc = vL.x / uW - wig;
  float groove = exp(-xc * xc * 5.0) * (0.6 + 0.55 * noise(vec3(zz * 7.0, uSeed, 1.0)));
  float lip = exp(-pow((abs(xc) - 1.05) * 3.2, 2.0)) * smoothstep(0.42, 0.6, noise(vec3(zz * 3.2, uSeed + sign(xc) * 5.0, 2.0)));
  float g = uGone * (uL + 1.2) - 0.6;
  float kept = smoothstep(g - 0.6, g + 0.6, zz);
  float a = max(groove * 0.75, lip * 0.5) * reveal * kept * uA;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uPale, uDark, groove / (groove + lip + 1e-3)), a);
  #include <colorspace_fragment>
}`;

/** A groove `len` m long and `half` m half wide along +z from its origin: set uK as it is scored. Its own geometry. */
export function groove(len: number, half: number): FloorMesh {
  const g = new THREE.PlaneGeometry(half * 4, len).rotateX(-Math.PI / 2).translate(0, 0, len / 2);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      vertexShader: LOCAL_VERT,
      fragmentShader: GROOVE_FRAG,
      uniforms: { uL: { value: len }, uW: { value: half }, uK: { value: 0 }, uA: { value: 1 }, uGone: { value: 0 }, uSeed: { value: rand(0, 40) }, uDark: { value: DARK }, uPale: { value: PALE } },
      transparent: true,
      depthWrite: false,
    }),
  );
  m.renderOrder = 1;
  m.position.y = 0.03;
  return m;
}

/** Lets a groove go: it is taken away from its start to its end over `dur` seconds, then disposed. */
export function eraseGroove(kit: Kit, m: FloorMesh, dur: number): void {
  m.removeFromParent();
  kit.fade(m, [m.material], dur, (k) => (m.material.uniforms.uGone!.value = smooth01(k)), [m.geometry]);
}

/** A dent in a unit disc: a dark pit, cracks running out, chips round it. */
const DENT_FRAG = /* glsl */ `
uniform float uA, uSeed;
uniform vec3 uDark, uPale;
varying vec3 vL;
${NOISE}
void main() {
  vec2 p = vL.xz;
  float r = length(p);
  vec2 d = p / max(r, 1e-3);
  float cr = noise(vec3(d * 2.6 + uSeed, r * 0.7));
  float crack = (1.0 - smoothstep(0.0, 0.035 + 0.03 * r, abs(cr - 0.5))) * smoothstep(1.0, 0.25, r);
  float pit = exp(-r * r * 14.0);
  float chips = smoothstep(0.7, 0.8, noise(vec3(p * 9.0, uSeed + 3.0))) * smoothstep(0.75, 0.3, r) * (1.0 - pit);
  float a = max(max(crack * 0.6, pit * 0.55), chips * 0.3) * uA;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uDark, uPale, chips / (chips + crack + pit + 1e-3)), a);
  #include <colorspace_fragment>
}`;

const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

/** A dent of radius `r` at (x, z), held for `hold` of `dur` seconds, then fading. */
export function dent(kit: Kit, x: number, z: number, r: number, dur: number, hold = 0.75): void {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: DENT_FRAG,
    uniforms: { uA: { value: 1 }, uSeed: { value: rand(0, 40) }, uDark: { value: DARK }, uPale: { value: PALE } },
    transparent: true,
    depthWrite: false,
  });
  const m = new THREE.Mesh(SQUARE, mat);
  m.position.set(x, 0.031, z);
  m.scale.setScalar(r);
  m.rotation.y = rand(0, TAU);
  m.renderOrder = 1;
  kit.fade(m, [mat], dur, (k) => (mat.uniforms.uA!.value = k < hold ? 1 : 1 - smooth01((k - hold) / (1 - hold))));
}
