// A shard drawn as a small ball of light hovering over its spot: a translucent sphere with a slow swirl inside, a
// bright rim, a soft halo around it and a pool of its light on the floor under it (the pool, not the ball, is where it
// is taken). A fallen champion's essence is the same ball, amber with a green rim (energy and health), grey when it is
// the other team's, and larger the more energy it holds. Presentation only.

import * as THREE from "three";
import type { ShardKind } from "@smash/content";
import { canvasTexture, share, shareTexture } from "./gfx.ts";
import { NOISE } from "./vfx/kit.ts";

/** What a ball stands for: a shard of either kind, or a fallen champion's essence. */
export type OrbLook = ShardKind | "essence" | "essenceFoe";

/** Per look: light and dark of the inside, the rim, and the halo's colour. */
export const LOOK: Record<OrbLook, { light: string; dark: string; rim: string; halo: string }> = {
  health: { light: "#d8ffe2", dark: "#0f8a3c", rim: "#7dffa8", halo: "#2fd46a" },
  energy: { light: "#fff4c2", dark: "#c96a06", rim: "#ffd25a", halo: "#ffb21f" },
  essence: { light: "#fff8d8", dark: "#b8740a", rim: "#7dffa8", halo: "#ffc94a" },
  // The other team's essence: the same ball without colour, since it is nothing to the one looking at it.
  essenceFoe: { light: "#e4e4e4", dark: "#4c4c4c", rim: "#b4b4b4", halo: "#8c8c8c" },
};
/** How opaque the inside is, how much the swirl shows, how strong the halo is and how wide (in ball radii). */
const FILL = 0.8;
const SWIRL = 0.7;
const HALO = 0.9;
const HALO_SIZE = 4.6;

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
uniform float uTime, uFill, uSwirl;
varying vec3 vW; varying vec3 vN; varying vec3 vP;
${NOISE}
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = normalize(vN);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  // How deep the eye looks into the ball here: 1 through its middle, 0 at its edge.
  float core = ndv * ndv * ndv;
  float fres = pow(1.0 - ndv, 2.2);
  // A slow swirl: noise in the ball's own space, bent by two plain noises and drifting upward.
  vec3 q = vP * 2.4 + vec3(0.0, -uTime * 0.45, 0.0);
  float n = fbm(q + 1.6 * vec3(noise(q + uTime * 0.18), noise(q.zxy - uTime * 0.15), 0.0));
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
  gl_FragColor = vec4(col, a);
}`;

const haloTextures = new Map<string, THREE.CanvasTexture>();
/** A soft round spot of `color`: the halo round the ball and the pool of its light on the floor. */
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
  haloTextures.set(color, shareTexture(t));
  return t;
}

const sphere = share(new THREE.SphereGeometry(1, 32, 18));

export class ShardOrb {
  readonly group = new THREE.Group();
  private readonly ball: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly halo: THREE.Sprite;

  /** `radius`: the ball's, meters. */
  constructor(kind: OrbLook, private readonly radius: number) {
    const look = LOOK[kind];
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
          uFill: { value: FILL },
          uSwirl: { value: SWIRL },
        },
      }),
    );
    this.ball.renderOrder = 2;
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: haloTexture(look.halo), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
    );
    this.halo.renderOrder = 1;
    this.group.add(this.halo, this.ball);
  }

  /** `out`: 0 away, 1 shown (it grows in and shrinks out); `y`: the ball's centre over the floor; `breath`: -1 to 1. */
  update(time: number, out: number, y: number, breath: number): void {
    this.group.visible = out > 0.02;
    if (!this.group.visible) return;
    this.group.position.y = y;
    const r = this.radius * out * (1 + 0.04 * breath);
    this.ball.scale.setScalar(r);
    this.ball.rotation.y = time * 0.4;
    this.ball.material.uniforms.uTime!.value = time;
    this.halo.scale.setScalar(r * HALO_SIZE);
    this.halo.material.opacity = HALO * (0.85 + 0.15 * breath) * out;
  }
}
