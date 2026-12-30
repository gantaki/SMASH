// Bloom: light bleeds from the brightest things on the screen (fire, lanterns, lit windows, the orb, spells).
//
// It is laid over the finished frame, not built into how the frame is drawn (ADR 0026): the scene is rendered to the
// screen exactly as without it (the browser's own anti-aliasing, the tone curve, the colours that are kept off the
// tone curve on purpose), then the frame is copied once, its bright parts are blurred through a short chain of
// smaller and smaller pictures, and the blur is added on top. Turned off, it costs nothing and changes nothing.
//
// The blur is "dual filtering": each step down reads five points of the picture above it, each step up eight of the
// one below, and bilinear filtering does the rest. Four levels starting at half the screen's size: in all about two
// thirds of one screen of cheap pixels, plus one copy and one full-screen add.

import * as THREE from "three";
import { freeMaterial } from "../gfx.ts";
import type { SilhouetteLight } from "../vfx/SilhouetteLight.ts";

export const BLOOM = {
  /** How bright a pixel has to read (0 to 1, as shown) before it glows, and how soft that edge is. */
  threshold: 0.86,
  knee: 0.06,
  /** How much of the blur is added to the frame. */
  strength: 1.5,
  /** Levels of the chain, the first at half the screen's size. More reach further and cost almost nothing more. */
  levels: 4,
  /** Never smaller than this on its short side: below it a level adds nothing but flicker. */
  minSize: 8,
} as const;

/** The sizes of the chain's levels for a drawing buffer: each half the one before, the first half the screen. */
export function bloomLevels(width: number, height: number, levels: number = BLOOM.levels, minSize: number = BLOOM.minSize): { width: number; height: number }[] {
  const out: { width: number; height: number }[] = [];
  let w = width;
  let h = height;
  for (let i = 0; i < levels; i++) {
    w = Math.max(1, Math.floor(w / 2));
    h = Math.max(1, Math.floor(h / 2));
    if (i > 0 && Math.min(w, h) < minSize) break;
    out.push({ width: w, height: h });
  }
  return out;
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** The frame's bright parts, at half size: four taps, then everything under the threshold is let go. */
const PREFILTER = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
void main() {
  vec3 c = (texture2D(uMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(1.0, -1.0)).rgb
          + texture2D(uMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(1.0, 1.0)).rgb) * 0.25;
  // How bright it reads: mostly its luminance, so that sunlit warm stone (a high red, little else) stays under the
  // threshold, with a share of its brightest channel, so that a saturated blue or cyan light still counts.
  float peak = max(c.r, max(c.g, c.b));
  float chroma = peak - min(c.r, min(c.g, c.b));
  float bright = mix(dot(c, vec3(0.2126, 0.7152, 0.0722)), peak, 0.3 + 0.48 * chroma);
  float soft = clamp(bright - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  gl_FragColor = vec4(c * max(soft, bright - uThreshold) / max(bright, 1e-4), 1.0);
}`;

const DOWN = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb * 4.0;
  c += texture2D(uMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture2D(uMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(c * 0.125, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uMap, vUv + uTexel * vec2(-2.0, 0.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(2.0, 0.0)).rgb;
  c += texture2D(uMap, vUv + uTexel * vec2(0.0, -2.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(0.0, 2.0)).rgb;
  c += (texture2D(uMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(1.0, 1.0)).rgb) * 2.0;
  c += (texture2D(uMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(1.0, -1.0)).rgb) * 2.0;
  gl_FragColor = vec4(c / 12.0 * uStrength, 1.0);
}`;

function pass(fragment: string, additive: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: fragment,
    uniforms: { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: BLOOM.threshold }, uKnee: { value: BLOOM.knee }, uStrength: { value: 1 } },
    depthTest: false,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NoBlending,
    // Added to what is there: its own alpha is not the frame's.
    transparent: additive,
    toneMapped: false,
    fog: false,
  });
}

export class Bloom {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly prefilter = pass(PREFILTER, false);
  private readonly down = pass(DOWN, false);
  private readonly up = pass(UP, true);
  private readonly composite = pass(UP, true);
  private frame: THREE.FramebufferTexture | null = null;
  private targets: THREE.WebGLRenderTarget[] = [];
  private readonly size = new THREE.Vector2();

  constructor(private readonly renderer: THREE.WebGLRenderer, silhouettes: SilhouetteLight) {
    // Only the last add uses full-resolution screen coordinates. The blur chain is unchanged.
    silhouettes.protect(this.composite);
    // One triangle that covers the screen.
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(geometry, this.prefilter);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.setSize();
  }

  /** Follows the drawing buffer: call when the canvas has been resized. */
  setSize(): void {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (size.equals(this.size) && this.frame) return;
    this.size.copy(size);
    this.release();
    this.frame = new THREE.FramebufferTexture(size.x, size.y);
    this.frame.minFilter = this.frame.magFilter = THREE.LinearFilter;
    this.targets = bloomLevels(size.x, size.y).map(
      (l) => new THREE.WebGLRenderTarget(l.width, l.height, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, colorSpace: THREE.NoColorSpace }),
    );
  }

  private draw(material: THREE.ShaderMaterial, map: THREE.Texture, mapWidth: number, mapHeight: number, target: THREE.WebGLRenderTarget | null, strength = 1): void {
    material.uniforms.uMap!.value = map;
    (material.uniforms.uTexel!.value as THREE.Vector2).set(1 / mapWidth, 1 / mapHeight);
    material.uniforms.uStrength!.value = strength;
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  /** Adds the glow to the frame just rendered to the screen. */
  render(): void {
    const { renderer, targets, frame } = this;
    if (!frame || targets.length === 0) return;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.copyFramebufferToTexture(frame);
    this.draw(this.prefilter, frame, this.size.x, this.size.y, targets[0]!);
    for (let i = 1; i < targets.length; i++) this.draw(this.down, targets[i - 1]!.texture, targets[i - 1]!.width, targets[i - 1]!.height, targets[i]!);
    // Back up the chain, each level added into the one above it, and the last onto the screen.
    for (let i = targets.length - 1; i > 0; i--) this.draw(this.up, targets[i]!.texture, targets[i]!.width, targets[i]!.height, targets[i - 1]!);
    this.draw(this.composite, targets[0]!.texture, targets[0]!.width, targets[0]!.height, null, BLOOM.strength);
    renderer.autoClear = autoClear;
  }

  private release(): void {
    this.frame?.dispose();
    this.frame = null;
    for (const t of this.targets) t.dispose();
    this.targets = [];
  }

  dispose(): void {
    this.release();
    this.quad.geometry.dispose();
    for (const m of [this.prefilter, this.down, this.up, this.composite]) freeMaterial(m);
  }
}
