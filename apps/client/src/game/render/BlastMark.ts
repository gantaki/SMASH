// The keg's blast has no team. The steady outer rim is the reach, the growing front is the
// burnt share of the fuse, including any damage since ignition. One prewarmed pass per lit keg.
import * as THREE from "three";
import { rules } from "@smash/content";
import { FLOOR_MARK_ORDER, G } from "./gfx.ts";
import { TELEGRAPH } from "./telegraph.ts";
import { OUTLINE, toothCount } from "./telegraphShapes.ts";

export class BlastMark {
  readonly mesh: THREE.Mesh;
  readonly burnt = { value: 0 };

  constructor() {
    const { radius } = rules.barrel;
    this.mesh = new THREE.Mesh(G.circle, new THREE.ShaderMaterial({
      uniforms: {
        burnt: this.burnt, radius: { value: radius }, strength: { value: TELEGRAPH.alpha },
        edge: { value: TELEGRAPH.edge }, teeth: { value: toothCount(radius) },
        base: { value: OUTLINE.toothBase }, depth: { value: OUTLINE.toothDepth },
      },
      transparent: true, depthWrite: false,
      vertexShader: `
        varying vec2 p;
        void main() {
          p = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform float burnt, radius, strength, edge, teeth, base, depth;
        varying vec2 p;
        void main() {
          float r = length(p) * radius;
          float d = radius - r;
          float aa = max(.01, fwidth(r));
          float rim = 1. - smoothstep(edge - aa, edge + aa, d);
          if (d < depth + edge) {
            float a = atan(p.y, p.x) * teeth / 6.2831853;
            float side = abs(fract(a + .5) - .5) * 6.2831853 * radius / teeth;
            float tip = edge + depth * (1. - 2. * side / base);
            rim = max(rim, 1. - smoothstep(tip - aa, tip + aa, d));
          }
          float front = r - burnt * radius;
          float fill = 1. - smoothstep(-aa, aa, front);
          float hot = exp(-abs(front) * 9.) * smoothstep(0., .2, burnt);
          float light = max(rim, hot * .8);
          vec3 color = mix(vec3(.92, .072, .01), vec3(1., .42 + .26 * burnt, .07), light);
          float alpha = max(light, .13 + .22 * fill + .24 * exp(-d * 4.));
          gl_FragColor = vec4(color, strength * alpha);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.scale.setScalar(radius);
    this.mesh.renderOrder = FLOOR_MARK_ORDER;
    this.mesh.userData.movingBlast = true;
    this.mesh.visible = false;
  }
}
