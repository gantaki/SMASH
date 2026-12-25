// The doll's floor thread has a continuous amber core with beads moving toward the doll.
// CompanionView supplies the visible endpoints and owns the thread even before the first link.
import * as THREE from "three";
import { G } from "../../gfx.ts";

export function waxThread() {
  const lengthM = { value: 1 }, time = { value: 0 };
  const mesh = new THREE.Mesh(G.line, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { lengthM, time },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float lengthM, time;
      void main() {
        float along = p.y * lengthM;
        float offset = sin(11. * along) * .045;
        float x = abs(p.x + offset);
        float bead = abs(fract(.68*along + .95*time)-.5);
        float d = min(x, length(vec2(x,bead * 3.6))*.48);
        float aa = max(.015, fwidth(x));
        float core = 1. - smoothstep(.076,.1+aa,d);
        vec3 col = mix(vec3(.44,.07,.012),vec3(1.,.88,.49),core);
        gl_FragColor = vec4(col, 1. - smoothstep(.12,.32+aa,d));
        #include <colorspace_fragment>
      }`,
  }));
  mesh.position.y = 0.06;
  mesh.visible = false;
  const quiet = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { mesh, set(dx: number, dz: number, clock: number) {
    time.value = quiet ? 0 : clock;
    lengthM.value = Math.max(0.01, Math.hypot(dx, dz));
    mesh.rotation.y = Math.atan2(dx, dz);
    mesh.scale.set(0.39, 1, lengthM.value);
  } };
}
