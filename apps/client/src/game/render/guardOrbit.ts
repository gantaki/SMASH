// A guard drawn as shields circling the champion: four drawn shields (a heater shape of light: a bright rim, a pale
// fill, a boss in the middle), evenly spaced on a level ring round the chest, standing face out and leaning back a
// little to be seen from the game's high camera, turning steadily. One ShaderMaterial for all four, made with the view
// and hidden, so the warm-up compiles it (warmHidden). Light, not ink: no outlines, nothing flickers.
//
// Chosen over an upright orbit (seen from above it squashes to a line, its shields edge on) and one leaned back to
// face the camera (ADR 0057).

import * as THREE from "three";

/**
 * How many shields, how far out (m), the ring's height (m), a shield's size (m), turns a second (radians), and how far
 * a shield leans back (radians).
 */
const COUNT = 4;
const RADIUS = 1.05;
const MIDDLE = 1.15;
const SIZE = 0.95;
const SPIN = 1.6;
const LEAN = 0.3;


const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const FRAG = /* glsl */ `uniform vec3 uC; uniform float uA; varying vec2 vUv;
void main(){ vec2 p=(vUv-0.5)*2.2;
  // A heater shield: a flat top, sides that curve in to a point at the bottom.
  float sd=max(length(vec2(abs(p.x)+0.75,p.y-0.2))-1.45, p.y-0.8);
  float inside=1.0-smoothstep(-0.02,0.02,sd);
  float rim=exp(-pow(sd/0.1,2.0));
  float inner=exp(-pow((sd+0.2)/0.035,2.0))*inside;
  float boss=exp(-pow(length(p-vec2(0.0,0.15))/0.2,2.0));
  float glow=exp(-max(sd,0.0)/0.12)*(1.0-inside)*0.5;
  float a=inside*0.5+rim*1.0+inner*0.5+boss*0.8+glow;
  vec3 col=mix(uC,vec3(1.0),clamp(rim*0.6+boss*0.7+inner*0.3,0.0,1.0));
  gl_FragColor=vec4(col,clamp(a,0.0,1.0)*uA);
  #include <colorspace_fragment>
}`;

export class GuardOrbit {
  readonly root = new THREE.Group();
  private readonly shields: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private readonly mat: THREE.ShaderMaterial;

  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uC: { value: new THREE.Color() }, uA: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const geo = new THREE.PlaneGeometry(SIZE, SIZE);
    for (let i = 0; i < COUNT; i++) {
      const m = new THREE.Mesh(geo, this.mat);
      m.renderOrder = 6;
      this.root.add(m);
      this.shields.push(m);
    }
    this.root.visible = false;
    this.root.name = "status-guard-orbit";
    parent.add(this.root);
  }

  /** Shows the shields at `alpha` (0 hides them) in `color`, turned to `time` (seconds). */
  update(alpha: number, color: string, time: number): void {
    this.root.visible = alpha > 0;
    if (!this.root.visible) return;
    this.mat.uniforms.uC!.value.set(color);
    this.mat.uniforms.uA!.value = alpha;
    this.shields.forEach((s, i) => {
      const a = time * SPIN + (i / COUNT) * Math.PI * 2;
      s.position.set(Math.sin(a) * RADIUS, MIDDLE, Math.cos(a) * RADIUS);
      s.rotation.set(-LEAN, a, 0, "YXZ");
    });
  }
}
