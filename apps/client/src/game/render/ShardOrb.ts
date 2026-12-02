// A shard drawn as a small ball of light hovering over its spot: a translucent sphere with a slow swirl inside, a
// bright rim, a soft halo around it and a pool of its light on the floor under it (the pool, not the ball, is where it
// is taken). Presentation only.

import * as THREE from "three";
import type { ShardKind } from "@smash/content";
import { canvasTexture } from "./gfx.ts";
import { NOISE } from "./vfx/kit.ts";

export type OrbStyle = "glass" | "plasma" | "sign";

/** Per kind: light and dark of the inside, the rim, and the halo's colour. */
const LOOK: Record<ShardKind, { light: string; dark: string; rim: string; halo: string }> = {
  health: { light: "#d8ffe2", dark: "#0f8a3c", rim: "#7dffa8", halo: "#2fd46a" },
  energy: { light: "#fff4c2", dark: "#c96a06", rim: "#ffd25a", halo: "#ffb21f" },
};

/** Per style: how opaque the inside is, how much the swirl shows, how strong the halo is, and whether a sign floats inside. */
const STYLE: Record<OrbStyle, { fill: number; swirl: number; halo: number; sign: boolean }> = {
  glass: { fill: 0.15, swirl: 0.3, halo: 0.6, sign: false },
  plasma: { fill: 0.8, swirl: 0.7, halo: 0.9, sign: false },
  sign: { fill: 0.55, swirl: 0.5, halo: 0.8, sign: true },
};

const vertex = /* glsl */ `
varying vec3 vW; varying vec3 vN; varying vec3 vP;
void main() {
  vP = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragment = /* glsl */ `
uniform vec3 uLight, uDark, uRim;
uniform float uTime, uFill, uSwirl, uFade;
varying vec3 vW; varying vec3 vN; varying vec3 vP;
${NOISE}
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = normalize(vN);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  // How deep the eye looks into the ball here: 1 through its middle, 0 at its edge.
  float core = ndv * ndv * ndv;
  float fres = pow(1.0 - ndv, 2.2);
  // A slow swirl: noise in the ball's own space, warped by itself and drifting upward.
  vec3 q = vP * 2.4 + vec3(0.0, -uTime * 0.45, 0.0);
  float n = fbm(q + 1.6 * vec3(fbm(q + uTime * 0.18), fbm(q.zxy - uTime * 0.15), 0.0));
  float v = clamp(core * 1.15 + (n - 0.5) * uSwirl * 1.6, 0.0, 1.0);
  vec3 col = mix(uDark, uLight, v);
  // A hot heart that glows through the swirl.
  col += uLight * pow(core, 4.0) * 0.8;
  // The rim glows inward and fades out at the very edge, so it reads as light, not as an outline.
  float rim = fres * smoothstep(0.0, 0.6, ndv);
  col += uRim * rim * 1.4;
  // One highlight, up and to the left, as from the arena's key light.
  vec3 H = normalize(V + normalize(vec3(-0.45, 1.0, 0.35)));
  float spec = pow(max(dot(N, H), 0.0), 70.0);
  col += vec3(spec);
  float a = clamp(uFill * (0.35 + 0.65 * v) + rim * 0.7 + spec, 0.0, 1.0) * smoothstep(0.0, 0.25, ndv);
  gl_FragColor = vec4(col, a * uFade);
}`;

const haloTextures = new Map<string, THREE.CanvasTexture>();
export function haloTexture(color: string): THREE.CanvasTexture {
  let t = haloTextures.get(color);
  if (t) return t;
  t = canvasTexture(128, 128, (g, w) => {
    const c = w / 2;
    const grad = g.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0, `${color}ff`);
    grad.addColorStop(0.2, `${color}cc`);
    grad.addColorStop(0.5, `${color}44`);
    grad.addColorStop(1, `${color}00`);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, w);
  });
  haloTextures.set(color, t);
  return t;
}

const signTextures = new Map<ShardKind, THREE.CanvasTexture>();
function signTexture(kind: ShardKind): THREE.CanvasTexture {
  let t = signTextures.get(kind);
  if (t) return t;
  t = canvasTexture(128, 128, (g, w) => {
    const c = w / 2;
    const r = w * 0.42;
    g.fillStyle = "#ffffff";
    g.shadowColor = LOOK[kind].halo;
    g.shadowBlur = w * 0.08;
    g.beginPath();
    if (kind === "health") {
      const a = r * 0.7;
      const b = r * 0.22;
      for (const [x, y] of [[-b, -a], [b, -a], [b, -b], [a, -b], [a, b], [b, b], [b, a], [-b, a], [-b, b], [-a, b], [-a, -b], [-b, -b]] as const) g.lineTo(c + x, c + y);
    } else {
      for (const [x, y] of [[0.18, -0.8], [-0.42, 0.1], [-0.04, 0.1], [-0.22, 0.82], [0.44, -0.16], [0.06, -0.16]] as const) g.lineTo(c + x * r, c + y * r);
    }
    g.closePath();
    g.fill();
  });
  signTextures.set(kind, t);
  return t;
}

const sphere = new THREE.SphereGeometry(1, 40, 24);

export class ShardOrb {
  readonly group = new THREE.Group();
  private readonly ball: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly halo: THREE.Sprite;
  private readonly sign: THREE.Sprite | null;
  private readonly haloStrength: number;

  constructor(kind: ShardKind, style: OrbStyle, private readonly radius: number) {
    const look = LOOK[kind];
    const st = STYLE[style];
    this.haloStrength = st.halo;
    this.ball = new THREE.Mesh(
      sphere,
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uLight: { value: new THREE.Color(look.light) },
          uDark: { value: new THREE.Color(look.dark) },
          uRim: { value: new THREE.Color(look.rim) },
          uTime: { value: 0 },
          uFill: { value: st.fill },
          uSwirl: { value: st.swirl },
          uFade: { value: 1 },
        },
      }),
    );
    this.ball.renderOrder = 2;
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: haloTexture(look.halo), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
    );
    this.halo.renderOrder = 1;
    this.group.add(this.halo, this.ball);
    if (st.sign) {
      this.sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture(kind), transparent: true, depthWrite: false, depthTest: false, toneMapped: false, fog: false }));
      this.sign.renderOrder = 3;
      this.group.add(this.sign);
    } else this.sign = null;
  }

  /** `out`: 0 away, 1 shown; `y`: the ball's centre over the floor. */
  update(time: number, out: number, y: number, breath: number): void {
    this.group.visible = out > 0.02;
    this.group.position.y = y;
    const r = this.radius * out * (1 + 0.04 * breath);
    this.ball.scale.setScalar(r);
    this.ball.rotation.y = time * 0.4;
    this.ball.material.uniforms.uTime!.value = time;
    this.ball.material.uniforms.uFade!.value = Math.min(1, out * 1.5);
    this.halo.scale.setScalar(r * 4.6);
    this.halo.material.opacity = this.haloStrength * (0.85 + 0.15 * breath) * out;
    if (this.sign) {
      this.sign.scale.setScalar(r * 1.25);
      this.sign.material.opacity = out;
    }
  }

  dispose(): void {
    this.ball.material.dispose();
    this.halo.material.dispose();
    this.sign?.material.dispose();
  }
}
