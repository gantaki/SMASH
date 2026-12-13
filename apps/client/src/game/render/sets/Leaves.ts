// Petals in the gardens and maple leaves on Thunder Court.
import * as THREE from "three";
import { hash } from "../arenaLook.ts";
import { ZONE } from "../zone.ts";

type Clock = { value: number };

/** A folded five-point maple leaf. Each instance tumbles as it loses height in the gust. */
export function windblownLeaves(time: Clock, petals: boolean): THREE.Mesh {
  const geo = new THREE.InstancedBufferGeometry();
  const blade = [0, 0, 0];
  const faces = [];
  const tips = petals ? [1, .9, .64, .48, .45, .48, .56, .48, .45, .48, .64, .9] : [1, .39, .83, .32, .61, .26, .2, .26, .61, .32, .83, .39];
  for (const [i, r] of tips.entries()) {
    const a = i * Math.PI / 6;
    blade.push(Math.sin(a) * r, Math.cos(a) * r, .33 * Math.abs(Math.sin(a)) * r);
    faces.push(0, i + 1, 1 + (i + 1) % tips.length);
  }
  geo.setIndex(faces);
  geo.setAttribute("position", new THREE.Float32BufferAttribute(blade, 3));
  geo.instanceCount = petals ? 82 : 48;
  const seeds = Float32Array.from({ length: geo.instanceCount * 4 }, (_, i) => hash(7.9 * i + .2));
  geo.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { time, petals: { value: petals }, limit: ZONE.uVoidR },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      uniform float time, limit;
      uniform bool petals;
      attribute vec4 seed;
      varying vec4 tint;
      mat2 turn(float a) {
        float c = cos(a), s = sin(a);
        return mat2(c, s, -s, c);
      }
      void main() {
        float t = time * (.7 + seed.z * .6);
        float spin = seed.x * 30. + t * 2.7;
        float age = fract(seed.x + .062 * t);
        float gust = sin(.78 * time + 4. * seed.y);
        vec3 p = vec3(48. * age - 24. + 1.25 * gust, 4.8 - 5.2 * age + .36 * sin(spin), 44. * seed.y - 22. + .9 * gust);
        if (petals) p.xz *= 1.18;
        float radius = length(p.xz) / (petals ? 1.18 : 1.);
        // Keep the space around the orb, the drums and the fighters clear.
        float fade = smoothstep(12., 16., radius) * (1. - smoothstep(21., 24., radius));
        fade *= smoothstep(0., .12, age) * (1. - smoothstep(.76, .92, age)) * smoothstep(0., 1., limit - radius);
        vec3 leaf = position * (.135 + .135 * seed.w) * (petals ? .72 : 1.);
        leaf.xy = turn(spin) * leaf.xy;
        leaf.yz = turn(1. + .95 * cos(1.32 * spin)) * leaf.yz;
        leaf.xz = turn(.65 * spin) * leaf.xz;
        tint = vec4(mix(vec3(.41,.036,.014), vec3(.87,.32,.048), seed.w), .72 * fade);
        if (petals) tint.rgb = mix(vec3(.81,.17,.4), vec3(1.,.75,.78), seed.w);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p + leaf, 1.);
      }`,
    fragmentShader: `
      varying vec4 tint;
      void main() {
        gl_FragColor = tint;
        #include <colorspace_fragment>
      }`,
  });
  const leaves = new THREE.Mesh(geo, mat);
  leaves.frustumCulled = false;
  return leaves;
}
