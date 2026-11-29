// The orb's clock: a ring set into the floor round the middle of the arena that fills up, clockwise from the top of
// the screen, as the orb's spawn (or respawn) comes closer. Full and breathing while the orb is out; a flash when
// it appears. Drawn from state (orb.nextAt, roundTime), so a rewind or a skipped snapshot always shows the sim's time.

import * as THREE from "three";
import { arena } from "@smash/content";
import { floorTiles, layoutIdOf, surfaceOfTile, type MatchState } from "@smash/sim";

/** Width of the band, and how far inside the edge of the orb's ground it sits (m). */
const BAND = 0.5;
const INSET = 0.14;
/** Notches round the ring: one for every second of the first spawn reads as a clock. */
const NOTCHES = arena.orb.spawnAt * 2;
/** The last seconds before the orb appears: the ring flashes. */
const WARN = 3;
/** How long the ring flares when the orb appears (s). */
const FLARE = 0.8;
/** Drawn on the floor, under the ground telegraphs (which sit at 0.005 and up). */
const LIFT = 0.003;

const vertex = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vXZ = w.xz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const fragment = /* glsl */ `
  #define TAU 6.2831853
  uniform float uR0;
  uniform float uR1;
  uniform float uProgress;
  uniform float uTime;
  uniform float uWarn;
  uniform float uFlare;
  uniform float uFull;
  uniform float uNotches;
  uniform vec3 uFill;
  uniform vec3 uHot;
  uniform vec3 uGroove;
  varying vec2 vXZ;
  void main() {
    float r = length(vXZ);
    float across = (r - uR0) / (uR1 - uR0);
    if (across < 0.0 || across > 1.0) discard;
    // 0 at the top of the screen (-z), growing clockwise as seen from the camera (toward +x).
    float a = fract(atan(vXZ.x, -vXZ.y) / TAU);
    float cell = fract(a * uNotches);
    // Each notch is an inlaid block with a gap of bare stone round it.
    float gapA = smoothstep(0.0, 0.07, cell) * smoothstep(1.0, 0.93, cell);
    float gapR = smoothstep(0.0, 0.16, across) * smoothstep(1.0, 0.84, across);
    float block = gapA * gapR;
    // Thin carved lines along both edges of the band.
    float rim = 1.0 - smoothstep(0.0, 0.06, min(across, 1.0 - across));

    float filled = uFull > 0.5 ? 1.0 : step(a, uProgress);
    // The front of the fill burns brighter.
    float front = uFull > 0.5 ? 0.0 : filled * smoothstep(uProgress - 0.06, uProgress, a);
    // While the orb is out a slow glint runs round the ring.
    float glint = uFull * pow(max(0.0, cos((a - fract(uTime * 0.25)) * TAU)), 24.0);
    float blink = uWarn * (0.5 + 0.5 * sin(uTime * 18.0));

    vec3 lit = mix(uFill, uHot, clamp(front + glint + blink * 0.6 + uFlare, 0.0, 1.0));
    float litAlpha = 0.78 + 0.22 * (front + uFlare);
    float breathe = uFull * (0.12 * sin(uTime * 2.4));
    vec3 col = mix(uGroove, lit * (1.0 + breathe + uFlare * 1.5), filled);
    float alpha = mix(0.5, litAlpha, filled) * block + rim * 0.55;
    col = mix(col, uGroove * 0.7, rim * (1.0 - block));
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

/**
 * Where the clock goes on this layout: on the edge of the orb's ground. That is the dais where the layout has one
 * (the classic arena), else the edge of the middle's own surface (the glass hall's island); none on the lab.
 */
export function clockRadius(state: MatchState): number | null {
  const layout = layoutIdOf(state);
  if (layout === "lab") return null;
  let dais = 0;
  floorTiles.forEach((t, i) => {
    if (surfaceOfTile(state, i) === "dais") dais = Math.max(dais, t.r1);
  });
  if (dais > 0) return dais;
  const middle = surfaceOfTile(state, 0);
  let edge = floorTiles[0]!.r1;
  for (let i = 1; i < floorTiles.length; i++) {
    const t = floorTiles[i]!;
    if (surfaceOfTile(state, i) !== middle) break;
    edge = t.r1;
  }
  return edge < arena.radius ? edge : null;
}

/** Share of the wait for the orb that has gone by: 0 when the round (or the respawn) starts, 1 when it appears. */
export function orbProgress(state: MatchState): number {
  const orb = state.orb;
  if (orb.alive) return 1;
  // Before the first spawn the wait is spawnAt long; after a break it is respawnDelay.
  const period = orb.nextAt > arena.orb.spawnAt ? arena.orb.respawnDelay : arena.orb.spawnAt;
  const left = orb.nextAt - state.roundTime;
  return Math.min(1, Math.max(0, 1 - left / period));
}

export class OrbClock {
  readonly mesh: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial>;
  private readonly uniforms = {
    uR0: { value: 0 },
    uR1: { value: 1 },
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uWarn: { value: 0 },
    uFlare: { value: 0 },
    uFull: { value: 0 },
    uNotches: { value: NOTCHES },
    uFill: { value: new THREE.Color(0x6a8cff) },
    uHot: { value: new THREE.Color(0xd8ecff) },
    uGroove: { value: new THREE.Color(0x2a2230) },
  };
  private radius = -1;
  private wasAlive = false;
  private flare = 0;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 1, 128, 1),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = LIFT;
    this.mesh.renderOrder = -2;
    this.mesh.visible = false;
  }

  update(state: MatchState, time: number, dt: number): void {
    const r = clockRadius(state);
    this.mesh.visible = r !== null;
    if (r === null) return;
    if (r !== this.radius) {
      this.radius = r;
      const r1 = r - INSET;
      const r0 = r1 - BAND;
      this.mesh.geometry.dispose();
      this.mesh.geometry = new THREE.RingGeometry(r0 - 0.02, r1 + 0.02, 128, 1);
      this.uniforms.uR0.value = r0;
      this.uniforms.uR1.value = r1;
    }
    const alive = state.orb.alive;
    if (alive && !this.wasAlive && state.roundTime > 0) this.flare = FLARE;
    this.wasAlive = alive;
    this.flare = Math.max(0, this.flare - dt);
    const left = state.orb.nextAt - state.roundTime;
    const u = this.uniforms;
    u.uProgress.value = orbProgress(state);
    u.uFull.value = alive ? 1 : 0;
    u.uWarn.value = !alive && left <= WARN ? 1 : 0;
    u.uFlare.value = this.flare / FLARE;
    u.uTime.value = time;
  }
}
