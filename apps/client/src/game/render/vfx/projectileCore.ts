// The body of a projectile: a small boiling ball of light in the projectile's own colours, with a soft halo. It is
// the part that has volume and depth; what trails behind it is a Spine loop (or plain particles) drawn by the view.

import * as THREE from "three";
import { G } from "../gfx.ts";
import { HOT, NOISE, shader } from "./kit.ts";

/** The halo's radius, in core radii. */
const HALO = 2.3;
/** The core is drawn a little longer along its flight than across it: a head, not a ball. */
const STRETCH = 1.25;

/** White-hot where it faces the camera, the core colour around that, the glow colour on the rim; noise makes it boil. */
const CORE_FRAG = /* glsl */ `
uniform float uTime; uniform float uSeed; uniform vec3 uHot; uniform vec3 uCore; uniform vec3 uGlow;
varying vec3 vP; varying vec3 vN; varying vec3 vV;
${NOISE}
void main() {
  float rim = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0);
  float n = fbm(vP * 2.6 + vec3(uSeed, uTime * 1.7, -uTime * 2.3));
  float k = rim * 1.1 + (n - 0.5) * 0.6;
  vec3 c = mix(uHot, uCore, smoothstep(0.12, 0.48, k));
  c = mix(c, uGlow, smoothstep(0.55, 0.95, k));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** Light that is strongest in the middle of the disc and gone at its edge. */
const HALO_FRAG = /* glsl */ `
uniform vec3 uGlow; uniform float uPulse;
varying vec3 vN; varying vec3 vV;
void main() {
  float f = max(dot(normalize(vN), normalize(vV)), 0.0);
  gl_FragColor = vec4(uGlow, pow(f, 2.6) * 0.75 * uPulse);
  #include <colorspace_fragment>
}`;

export interface ProjectileCore {
  group: THREE.Group;
  /** Call every frame: `time` in seconds. */
  update(time: number): void;
  dispose(): void;
}

/** `size`: the core's radius in meters. The group's +z is the direction of flight. */
export function projectileCore(core: THREE.ColorRepresentation, glow: THREE.ColorRepresentation, size: number, seed: number): ProjectileCore {
  const hot = HOT.clone().lerp(new THREE.Color(core), 0.35);
  const coreMat = shader(CORE_FRAG, {
    uTime: { value: 0 },
    uSeed: { value: seed * 7.13 },
    uHot: { value: hot },
    uCore: { value: new THREE.Color(core) },
    uGlow: { value: new THREE.Color(glow) },
  });
  const haloMat = shader(HALO_FRAG, { uGlow: { value: new THREE.Color(glow) }, uPulse: { value: 1 } }, { additive: true });
  const body = new THREE.Mesh(G.sphere, coreMat);
  body.scale.set(size, size, size * STRETCH);
  const halo = new THREE.Mesh(G.sphere, haloMat);
  halo.scale.setScalar(size * HALO);
  const group = new THREE.Group();
  group.add(body, halo);
  return {
    group,
    update(time) {
      coreMat.uniforms.uTime!.value = time;
      haloMat.uniforms.uPulse!.value = 1 + Math.sin(time * 30 + seed) * 0.12;
    },
    dispose() {
      coreMat.dispose();
      haloMat.dispose();
    },
  };
}
