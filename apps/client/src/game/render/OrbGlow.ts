// The moving crystal's light. One camera-facing quad through its middle, behind the front
// faces of the model. Projecting velocity into the camera keeps the wake behind it from either side.
import * as THREE from "three";
import { rules } from "@smash/content";
import type { MatchState } from "@smash/sim";
import { G, TAU, rgb, share } from "./gfx.ts";
import { shader, type Kit } from "./vfx/kit.ts";

export const ORB_HOVER = 1.5;
const ice = ["#52adff", "#79ccff", "#95c2ff", "#ace5ff", "#cceaff", "#def7ff", "#f2fbff"].map(rgb);
export const ORB_SPARK = {
  col: () => ice[Math.floor(Math.random() * ice.length)]!,
  col2: rgb("#548fff"),
};

const quad = share(new THREE.PlaneGeometry(4.8, 4.8));
const vertex = /* glsl */ `
  uniform vec2 uVelocity;
  varying vec2 vPoint, vWake;
  void main() {
    vPoint = position.xy;
    vWake = (viewMatrix * vec4(uVelocity.x, 0.0, uVelocity.y, 0.0)).xy;
    vec4 center = modelViewMatrix[3];
    center.xy += vPoint;
    gl_Position = projectionMatrix * center;
  }
`;

const fragment = /* glsl */ `
  uniform float uPulse, uHit, uRam;
  uniform vec2 uAxis;
  varying vec2 vPoint, vWake;

  float soft(float d, float width) {
    float v = max(0.0, 1.0 - abs(d) / width);
    return v * v;
  }

  void main() {
    float r = length(vPoint);
    vec2 dir = vPoint / max(0.001, r);
    // Two tapered crescents and a soft blue pool behind the crystal.
    float tip = dot(dir, uAxis);
    float arc = tip * tip * soft(r - 0.82 - 0.12 * tip, 0.095);
    float mist = soft(r - 0.42, 1.32) * (0.64 + uPulse * 0.42);
    float wake = max(0.0, -dot(dir, vWake)) * soft(length(vPoint + vWake), 1.34);
    // A hit on the orb lights its core. Ramming a champion throws off a separate expanding rim.
    float shock = uRam * soft(r - (1.65 - uRam), 0.16);
    float flash = uHit * soft(vPoint.y, 0.17) * soft(vPoint.x, 2.3);
    float light = arc * (0.65 + uPulse) + shock + flash * 2.5;
    vec3 col = vec3(0.095, 0.21, 1.0) * (mist + wake)
             + vec3(0.45, 0.9, 1.0) * light + vec3(0.8, 0.95, 1.0) * mist * uHit;
    gl_FragColor = vec4(col, min(1.0, 0.78 * (mist + wake) + light));
  }
`;

export class OrbGlow {
  private readonly uniforms = {
    uAxis: { value: new THREE.Vector2() },
    uVelocity: { value: new THREE.Vector2() },
    uPulse: { value: 0 },
    uHit: { value: 0 },
    uRam: { value: 0 },
  };
  readonly mesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    uniforms: this.uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    toneMapped: false,
  }));

  private low = 0;

  constructor(private readonly reducedMotion: boolean) {}

  ram(): void {
    if (!this.reducedMotion) this.uniforms.uRam.value = 1;
  }

  update(orb: MatchState["orb"], speed: number, time: number, dt: number, hit: number): void {
    const u = this.uniforms;
    u.uRam.value = orb.alive ? Math.max(0, u.uRam.value - dt / 0.32) : 0;
    if (!orb.alive) {
      this.low = 0;
      u.uVelocity.value.set(0, 0);
      return;
    }
    const t = this.reducedMotion ? 0 : time;
    const low = 1 - THREE.MathUtils.smoothstep(orb.hp / orb.maxHp, 0.15, 0.48);
    this.low = THREE.MathUtils.damp(this.low, low, 12, dt);
    u.uAxis.value.set(Math.cos(t * 1.8), Math.sin(t * 1.8));
    u.uPulse.value = 0.18 + 0.14 * Math.sin(t * 3) + this.low * (0.48 + 0.36 * Math.sin(t * 10));
    u.uHit.value = this.reducedMotion ? hit * 0.25 : hit;
    // Only a flying orb can ram someone. Lose the wake as soon as it slows below that speed.
    const wake = this.reducedMotion ? 0 : THREE.MathUtils.smoothstep(speed, rules.orbPush.hitSpeed, 15);
    u.uVelocity.value.set(orb.vx, orb.vz).multiplyScalar(wake / Math.max(1, speed));
  }
}

// The centre flashes first. Its light travels out along a blue crest, leaving
// a short soft wake. All three fit on one disc at the crystal's height.
const burst = /* glsl */ `
  uniform float uAge;
  varying vec3 vP;
  void main() {
    float t = uAge;
    vec2 p = abs(vP.xz);
    float r = length(p);
    float flash = 1.0 - smoothstep(0.08, 0.52, t);
    float spread = 1.0 - (1.0 - t) * (1.0 - t);
    float fade = 1.0 - smoothstep(0.24, 1.0, t);
    float d = r - mix(0.16, 0.88, spread);
    float crest = 1.0 - smoothstep(0.0, mix(0.052, 0.015, t), abs(d));
    float wake = smoothstep(-0.23, 0.0, d) * (1.0 - smoothstep(0.0, 0.09, d));

    // A brief four-point glint. Keep the outer glow saturated on pale paving.
    float crossRay = min(p.x + p.y * 12.0, p.y * 1.45 + p.x * 10.0);
    float star = 1.0 - smoothstep(0.0, 1.0, crossRay);
    float core = 1.0 - smoothstep(0.0, 0.32, r);
    float halo = 1.0 - smoothstep(0.0, 0.61, r);
    // Opposite glints run along the crest. The inner edge lags behind each tip.
    vec2 dir = vP.xz / max(r, 0.001);
    float angle = spread * 3.95 + d * 5.5;
    float ray = abs(dot(dir, vec2(cos(angle), sin(angle))));
    float trail = smoothstep(0.65, 1.0, ray);
    float glint = smoothstep(0.98, 1.0, ray);
    float arc = 1.0 - smoothstep(0.0, 0.05, abs(d + 0.11 * (1.0 - glint)));
    float flicker = (1.3 * arc * trail + glint * (wake + crest)) * fade;
    float hot = (1.45 * star + core) * flash + crest * fade * 0.57 + flicker;
    float blue = (0.82 * halo + (0.36 + 0.74 * trail) * wake) * fade;
    vec3 tint = mix(vec3(0.025, 0.14, 1.0), vec3(0.35, 0.86, 1.0), min(1.0, hot));
    tint = mix(tint, vec3(1.0), smoothstep(1.0, 1.7, hot));
    float light = hot + blue;
    gl_FragColor = vec4(tint, min(1.0, 0.75 * light));
    #include <colorspace_fragment>
    gl_FragColor.rgb *= light;
  }
`;

const HALO = rgb("#246bff");

export function orbBurst(kit: Kit, x: number, z: number, reduced: boolean): void {
  const p = kit.particles;
  if (reduced || p.crowded) {
    p.emit(x, ORB_HOVER, z, { n: 10, spd: 3, jit: 0.6, life: 0.42, size: [0.16, 0.4], ...ORB_SPARK });
    p.emit(x, ORB_HOVER, z, { size: 1.6, size1: 0.8, life: 0.16, col: HALO });
    return;
  }

  // Small fans overtake the wave, then slow to a drift.
  const turn = Math.random() * TAU;
  for (let i = 0; i < 8; i++) {
    const a = turn + i * TAU / 8;
    p.emit(x, ORB_HOVER, z, {
      n: 5, dx: Math.cos(a), dz: Math.sin(a), cone: 0.22, spd: i % 2 ? 10 : 14,
      up: 0.22, jit: 0.36, life: 0.46, size: [0.18, 0.46], drag: 3.8, grav: 7, swirl: 0.3, ...ORB_SPARK,
    });
  }
  // Finer sparks arc up inside the wave and fall through the fading fans.
  p.emit(x, ORB_HOVER, z, {
    n: 18, spd: 4.6, jit: 0.7, vy: 0.65, up: 0.65, drag: 1.8, grav: 10,
    life: 0.82, size: [0.13, 0.29], size1: 0.1, swirl: 0.55, ...ORB_SPARK,
  });

  const age = { value: 0 };
  const mat = shader(burst, { uAge: age }, { transparent: true });
  mat.premultipliedAlpha = true;
  const mesh = new THREE.Mesh(G.circle, mat);
  mesh.position.set(x, ORB_HOVER, z);
  mesh.scale.setScalar(2.35);
  kit.fade(mesh, [mat], 0.32, (t) => { age.value = t; });
}
