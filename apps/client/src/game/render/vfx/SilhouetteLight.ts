// Only the decorative light of broad effects uses this mask. The game still draws the
// original wave, projectile cores, ground boundaries, threads and ticks at their true reach.
import * as THREE from "three";

const CAPACITY = 8; // six players and room for doubles
export class SilhouetteLight {
  private readonly discs = Array.from({ length: CAPACITY }, () => new THREE.Vector4());
  private readonly count = { value: 0 };
  private readonly tmp = new THREE.Vector3();

  begin(): void { this.count.value = 0; }

  add(camera: THREE.PerspectiveCamera, width: number, height: number, at: THREE.Vector3, radius: number): void {
    if (this.count.value >= CAPACITY) return;
    const p = this.tmp.copy(at);
    p.y += 1.28;
    p.applyMatrix4(camera.matrixWorldInverse);
    if (p.z >= -camera.near) return;
    const pixels = height * 0.5 * camera.projectionMatrix.elements[5]! / -p.z;
    p.applyMatrix4(camera.projectionMatrix);
    this.discs[this.count.value++]!.set((1 + p.x) * 0.5 * width, (1 + p.y) * 0.5 * height,
      1 / (pixels * (radius + 0.78)), 1 / (pixels * 1.72));
  }

  /** Bind once at construction, including warm-up. All meshes read the same projected positions. */
  protect(material: THREE.ShaderMaterial, onlyBursts = false): void {
    material.uniforms.uActors = { value: this.discs };
    material.uniforms.uActorCount = this.count;
    // Premultiplied surfaces need their coverage reduced too. Additive light only needs RGB.
    const channels = material.premultipliedAlpha ? "rgba" : "rgb";
    material.fragmentShader = /* glsl */ `
#define main paintEffect
${material.fragmentShader}
#undef main
uniform int uActorCount;
uniform vec4 uActors[${CAPACITY}];
void main() {
  paintEffect();
  ${onlyBursts ? "if (uShape < 7.5) return;" : ""}
  float d = 1.0;
  for (int i = 0; i < ${CAPACITY}; i++) {
    if (i >= uActorCount) break;
    vec2 delta = (gl_FragCoord.xy - uActors[i].xy) * uActors[i].zw;
    d = min(d, dot(delta,delta));
  }
  gl_FragColor.${channels} *= mix(.095, 1., smoothstep(.18,1.,d));
}`;
  }
}
