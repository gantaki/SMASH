import * as THREE from "three";
import type { ArenaId } from "@smash/content";
import { ZONE } from "../zone.ts";

/** One batch of soft puffs. The wheel throws spray in an arc and the stacks vent upwards. */
export function vapour(id: ArenaId, vents: THREE.Vector3[], time: { value: number }): THREE.InstancedMesh {
  const spray = id === "quay";
  const smoke = id === "forge";
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time, limit: ZONE.uVoidR,
      spray: { value: spray },
      tint: { value: new THREE.Color(spray ? 0xadebff : smoke ? 0x593b3c : 0xbcd4c9) },
    },
    transparent: true, depthWrite: false,
    vertexShader: `
      uniform float time, limit;
      uniform bool spray;
      varying vec2 p;
      varying float alpha;
      void main() {
        float i = float(gl_InstanceID);
        float seed = fract(i * .618);
        float age = fract(time * (spray ? 1.36 : .44) + seed);
        vec3 start = instanceMatrix[3].xyz;
        vec3 point = start;
        if (spray) {
          point += vec3(.8 * sin(i * 7.8) * age, age * (1. - age) * (1.8 + seed), .35 * age);
        } else {
          point.x += age * (.84 + .56 * sin(time * 1.7 + start.x)) + .14 * sin(6. * age + i);
          point.y += age * (3. + seed);
        }
        float size = spray ? .19 : .53 + 1.75 * age;
        vec4 eye = modelViewMatrix * vec4(point, 1.);
        eye.xy += position.xy * size;
        p = position.xy * 2.;
        alpha = smoothstep(.0,.15,age) * (1. - age) * (spray ? .76 : .27) * step(length(start.xz), limit);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying vec2 p;
      varying float alpha;
      void main() {
        float k = max(0., 1. - dot(p,p));
        gl_FragColor = vec4(tint, k*k*alpha);
        #include <colorspace_fragment>
      }`,
  });
  const count = spray ? 12 : 7;
  const batch = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, vents.length * count);
  const matrix = new THREE.Matrix4();
  vents.forEach((v, i) => {
    matrix.setPosition(v);
    for (let j=0; j<count; j++) batch.setMatrixAt(i*count+j, matrix);
  });
  batch.frustumCulled = false;
  return batch;
}
