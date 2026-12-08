// A guard drawn as shields circling the champion: four drawn shields (a heater shape of light: a bright rim, a pale
// fill, a boss in the middle), evenly spaced on one orbit, turning steadily. One ShaderMaterial for all four, made
// with the view and hidden, so the warm-up compiles it (warmHidden).
//
// PROTOTYPE: the orbit's way is chosen by `globalThis.__guardLook` while the looks are compared.

import * as THREE from "three";

/** How many shields, how far out (m), the orbit's middle (m), a shield's size (m), turns a second (radians). */
const COUNT = 4;
const RADIUS = 1.05;
const MIDDLE = 1.15;
const SIZE = 0.95;
const SPIN = 1.6;

export type GuardLook = "wheel" | "ring" | "tilt" | "face";
/** The game camera's angle above the floor (GameView CAMERA: 26.36 m up, 11.73 m back), for an orbit that faces it. */
const CAMERA_PITCH = Math.atan2(26.36, 11.73);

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

  /** Shows the shields at `alpha` (0 hides them) in `color`, turned to `time`. `look`: the orbit's way. */
  update(alpha: number, color: string, time: number, look: GuardLook): void {
    this.root.visible = alpha > 0;
    if (!this.root.visible) return;
    this.mat.uniforms.uC!.value.set(color);
    this.mat.uniforms.uA!.value = alpha;
    this.shields.forEach((s, i) => {
      const a = time * SPIN + (i / COUNT) * Math.PI * 2;
      if (look === "face") {
        // An upright orbit leaned back to face the camera: on screen a full circle of shields round the champion.
        const c = Math.cos(a) * RADIUS;
        const v = Math.sin(a) * RADIUS;
        s.position.set(c, MIDDLE + v * Math.cos(CAMERA_PITCH), -v * Math.sin(CAMERA_PITCH));
        s.rotation.set(-CAMERA_PITCH, 0, a - Math.PI / 2, "XYZ");
      } else if (look === "wheel") {
        // A vertical orbit across the view: the shields face the camera, each with its top turned outward.
        s.position.set(Math.cos(a) * RADIUS, MIDDLE + Math.sin(a) * RADIUS, 0);
        s.rotation.set(0, 0, a - Math.PI / 2);
      } else if (look === "tilt") {
        // A vertical orbit that turns slowly round the champion: a gyroscope's ring.
        const yaw = time * 0.5;
        const x = Math.cos(a) * RADIUS;
        s.position.set(x * Math.cos(yaw), MIDDLE + Math.sin(a) * RADIUS, -x * Math.sin(yaw));
        s.rotation.set(0, yaw, a - Math.PI / 2, "YXZ");
      } else {
        // A level ring round the chest: the shields stand facing outward, leaning back to be seen from above.
        s.position.set(Math.sin(a) * RADIUS, MIDDLE, Math.cos(a) * RADIUS);
        s.rotation.set(-0.5, a, 0, "YXZ");
      }
    });
  }
}
