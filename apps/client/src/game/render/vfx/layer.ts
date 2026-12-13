// One transparent surface for both the coloured body and the light spilling off it. The body keeps
// its colour on pale stone. Premultiplied blending lets the halo add light without a second draw.

import * as THREE from "three";
import { discard, share } from "../gfx.ts";
import { shader, type Kit } from "./kit.ts";

const quad = share(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
export type Palette = readonly [hot: string, body: string, shade: string];
export type Layer = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

const HEAD = /* glsl */ `
varying vec3 vP;
uniform vec3 uHot, uBody, uShade;
uniform float uAge, uTime, uFade;
float sat(float x) { return clamp(x, 0., 1.); }
float soft(float d, float width) { return 1. - smoothstep(0., width, abs(d)); }
float stroke(float d, float w) {
  float aa = max(fwidth(d) * .65, .001);
  return 1. - smoothstep(w - aa, w + aa, abs(d));
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
// Opacity covers the floor. Gain over that opacity is pure light.
void paint(vec3 colour, float opacity, float gain) {
  gl_FragColor = vec4(colour, sat(opacity) * uFade);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= (sat(opacity) + gain) * uFade;
}
`;

export function layer(frag: string, [hot, body, shade]: Palette, geometry: THREE.BufferGeometry = quad): Layer {
  const mat = shader(HEAD + frag, {
    uHot: { value: new THREE.Color(hot) }, uBody: { value: new THREE.Color(body) }, uShade: { value: new THREE.Color(shade) },
    uAge: { value: 0 }, uTime: { value: 0 }, uFade: { value: 1 },
  }, { transparent: true });
  mat.premultipliedAlpha = true;
  return new THREE.Mesh(geometry, mat);
}

/** Progress comes from the sim for a held layer, from Kit.fade for a one-shot. */
export function pose(m: Layer, x: number, y: number, z: number, radius: number, age: number, time: number, fade = 1): void {
  m.position.set(x, y, z);
  m.scale.setScalar(radius);
  const u = m.material.uniforms;
  u.uAge!.value = age;
  u.uTime!.value = time;
  u.uFade!.value = fade;
}

/** One layer per visible entity. A cancelled cast, fog, or a replaced snapshot can end it without an event. */
export class HeldLayers {
  private readonly active = new Map<number, Layer>();
  private readonly drawn = new Set<number>();

  constructor(private readonly kit: Kit, private readonly build: () => Layer) {}

  get(id: number): Layer | undefined { return this.active.get(id); }

  draw(id: number): Layer {
    let m = this.active.get(id);
    if (!m) {
      m = this.build();
      this.kit.group.add(m);
      this.active.set(id, m);
    }
    this.drawn.add(id);
    return m;
  }

  endFrame(): void {
    for (const [id, m] of this.active) {
      if (this.drawn.has(id)) continue;
      discard(this.kit.group, m);
      this.active.delete(id);
    }
    this.drawn.clear();
  }

  clear(): void {
    this.drawn.clear();
    this.endFrame();
  }
}
