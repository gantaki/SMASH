// A circle drawn on the floor as a glyph of light (Tenebra's Votives, the `circle` companion command): two thin
// lines, the outer one on the circle itself, and between them a band of small runes. While the circle closes the
// glyph is traced round from where she stands, its tip brightest; closed, it stands, the band of runes turning slowly;
// in its last moments it fades. Presentation only.
//
// Drawn, never a light, and nothing flickers (docs/VFX_GUIDE.md §0): its brightness changes only with how far it is
// traced and how long it has left. One quad, one draw call (docs/PERFORMANCE.md); it is built with its view, in the
// scene from the start, so the warm-up compiles it.

import * as THREE from "three";

/** How far inside the circle the inner line is, metres. */
const BAND = 0.2;
/** How thin a line is, metres (its core; the soft glow round it is three times as wide). */
const LINE = 0.018;
/** How many runes stand round the band. */
const RUNES = 20;
/** How fast the band of runes turns, radians a second. */
const TURN = 0.12;
/** How bright the glyph is: while it closes, and once it is closed. */
const CLOSING = 0.55;
const CLOSED = 1;
/** The last seconds of the circle, over which it fades. */
const FADE = 0.5;
/** The margin round the circle the quad leaves for the glow, metres. */
const MARGIN = 0.15;

const VERT = /* glsl */ `
uniform float uR;
varying vec2 vP;
void main() {
  // vP: metres from the middle, on the floor, as (x, z) (the quad lies with its y along -z).
  vP = vec2(position.x, -position.y) * (uR + ${MARGIN.toFixed(2)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
#define TAU 6.28318530718
uniform float uR, uDraw, uStart, uTurn, uGain;
uniform vec3 uCol, uHot;
varying vec2 vP;
// A thin line at distance d from its middle: a hard core and a soft glow.
float line(float d) {
  float w = ${LINE.toFixed(3)};
  return exp(-pow(d / w, 2.0)) + 0.35 * exp(-abs(d) / (w * 3.0));
}
void main() {
  float r = length(vP);
  // The angle round the circle, as a share of the turn, counted from where the tracing started.
  float a = fract((atan(vP.x, vP.y) - uStart) / TAU + 1.0);
  if (a > uDraw) discard;
  float outer = line(r - uR);
  float inner = line(r - (uR - ${BAND.toFixed(2)})) * 0.6;
  // The runes: in each of the band's cells, a stroke across the band and, every other cell, a small diamond.
  float ra = fract((atan(vP.x, vP.y) - uTurn) / TAU + 1.0) * ${RUNES.toFixed(1)};
  float cell = floor(ra);
  float u = (fract(ra) - 0.5) * (TAU * (uR - ${(BAND / 2).toFixed(2)}) / ${RUNES.toFixed(1)});
  float v = r - (uR - ${(BAND / 2).toFixed(2)});
  float inBand = step(abs(v), ${(BAND / 2 - LINE).toFixed(3)});
  float rune;
  if (mod(cell, 2.0) < 0.5) rune = line(u) * inBand;
  else rune = line(abs(u) + abs(v) - ${(BAND * 0.3).toFixed(3)}) * inBand;
  float tip = (1.0 - smoothstep(0.0, 0.06, uDraw - a)) * step(uDraw, 0.999);
  float k = (outer + inner + rune * 0.7) * uGain;
  vec3 col = mix(uCol, uHot, clamp(tip + outer * 0.25, 0.0, 1.0)) * (k + tip * outer);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class GlyphRing {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  /** A glyph of `radius` metres in `color`. Added under `parent`, lying on the floor at the parent's origin. */
  constructor(radius: number, color: THREE.ColorRepresentation, parent: THREE.Object3D) {
    const col = new THREE.Color(color);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uR: { value: radius },
        uDraw: { value: 0 },
        uStart: { value: 0 },
        uTurn: { value: 0 },
        uGain: { value: 0 },
        uCol: { value: col },
        uHot: { value: col.clone().lerp(new THREE.Color(1, 1, 1), 0.6) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.mesh.rotation.x = -Math.PI / 2;
    // The quad is 2 units across, drawn as wide as the circle and its margin; the shader reads metres off it the same way.
    this.mesh.scale.setScalar(radius + MARGIN);
    this.mesh.position.y = 0.05;
    this.mesh.renderOrder = 2;
    this.mesh.userData.noInk = true;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  /**
   * Shows the glyph round (`x`, `z`) in its parent's frame, or hides it (`drawn` false). `closing` is how much of the
   * closing is left (1 just begun, 0 closed); `left` the seconds it has to stand; `start` the angle (radians, 0 = +z)
   * it is traced from.
   */
  update(drawn: boolean, x: number, z: number, closing: number, left: number, start: number, time: number): void {
    this.mesh.visible = drawn;
    if (!drawn) return;
    this.mesh.position.x = x;
    this.mesh.position.z = z;
    const u = this.mesh.material.uniforms;
    u.uDraw!.value = 1 - closing;
    u.uStart!.value = start;
    u.uTurn!.value = time * TURN;
    u.uGain!.value = (closing > 0 ? CLOSING : CLOSED) * Math.min(1, left / FADE);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
