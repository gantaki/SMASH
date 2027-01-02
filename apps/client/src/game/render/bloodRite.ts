// The sign of Blood Rite (Varga's ultimate, GroundAoeAbility.spheres): a pictogram drawn in blood on the floor. A
// seven-pointed star in two rings with a drop at each point, traced round as it opens out from under her; once it has its
// full size the blood wells up in it until it goes off. Presentation only: the rim the blast reaches is the telegraph's own.
//
// Drawn, never a light, and nothing flickers (docs/VFX_GUIDE.md §0): it changes only with how far the delay is. One
// quad, one draw call; warmed with the telegraphs (Fx.warmViews).

import * as THREE from "three";

/** The share of the delay over which it opens to its full size, and the size it starts from. */
const OPENS = 0.7;
const FROM = 0.25;

const VERT = /* glsl */ `
varying vec2 vP;
void main() {
  // vP: from the middle, 1 at the rim, as (x, z) (the quad lies with its y along -z).
  vP = vec2(position.x, -position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
#define TAU 6.28318530718
uniform float uSize, uDraw, uWell, uGain;
uniform vec3 uCol, uHot;
varying vec2 vP;
// A brushed line at distance d from its middle, w wide (in shares of the radius).
float line(float d, float w) { return 1.0 - smoothstep(w * 0.55, w, abs(d)); }
float seg(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
}
vec2 point(float i) { float a = i * TAU / 7.0; return vec2(sin(a), cos(a)) * 0.84; }
void main() {
  vec2 p = vP / uSize;
  float r = length(p);
  if (r > 1.0) discard;
  float turn = fract(atan(p.x, p.y) / TAU + 1.0);
  float shown = 1.0 - smoothstep(uDraw - 0.02, uDraw + 0.001, turn * step(uDraw, 0.999));
  // The brush is uneven along its way: a slow swell, the same every time.
  float brush = 0.8 + 0.2 * sin(turn * TAU * 5.0 + r * 9.0);
  float k = max(line(r - 0.962, 0.03 * brush), line(r - 0.84, 0.02 * brush));
  k = max(k, line(r - 0.3, 0.022 * brush));
  for (int n = 0; n < 7; n++) {
    float i = float(n);
    vec2 a = point(i);
    k = max(k, line(seg(p, a, point(mod(i + 3.0, 7.0))), 0.021 * brush));
    // A drop at the point, its tail to the rim, and a tick in the band between two of them.
    k = max(k, 1.0 - smoothstep(0.05, 0.06, length(p - a * 1.02)));
    k = max(k, line(seg(p, a, a * 1.13), 0.02));
    float m = (i + 0.5) * TAU / 7.0;
    vec2 d = vec2(sin(m), cos(m));
    k = max(k, line(seg(p, d * 0.87, d * 0.935), 0.018));
  }
  k = max(k, 1.0 - smoothstep(0.07 + 0.05 * uWell, 0.085 + 0.05 * uWell, r));
  // The blood welling up inside it.
  float flood = uWell * (0.16 + 0.24 * smoothstep(0.2, 1.0, r));
  float a = max(k * 0.92, flood) * shown * uGain;
  gl_FragColor = vec4(mix(uCol, uHot, k * uWell * 0.5), a);
  #include <colorspace_fragment>
}`;

export class RiteSign {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(radius: number, color: THREE.ColorRepresentation, gain: number) {
    const col = new THREE.Color(color);
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: {
          uSize: { value: FROM },
          uDraw: { value: 0 },
          uWell: { value: 0 },
          uGain: { value: gain },
          // Darker and redder than her own colour: it is painted, not lit.
          uCol: { value: col.clone().multiply(new THREE.Color(0.5, 0.1, 0.15)) },
          uHot: { value: col.clone().multiply(new THREE.Color(1, 0.6, 0.6)) },
        },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.scale.setScalar(radius);
    this.mesh.position.y = 0.05;
    this.mesh.renderOrder = 3;
    this.mesh.userData.noInk = true;
    this.group.add(this.mesh);
  }

  /** `k`: how far the delay is, 0 to 1. */
  update(k: number): void {
    const open = Math.min(1, k / OPENS);
    const u = this.mesh.material.uniforms;
    u.uSize!.value = FROM + (1 - FROM) * (1 - (1 - open) ** 3);
    u.uDraw!.value = Math.min(1, open * 1.15);
    u.uWell!.value = THREE.MathUtils.smoothstep(k, 0.35, 1);
  }
}
