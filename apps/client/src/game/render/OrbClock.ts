// The orb's clock: a ring of runes carved round the middle of the arena that light up one by one, clockwise from
// the top of the screen, as the orb's spawn (or respawn) comes closer. All of them burn while the orb is out, they
// blink in the last seconds, and flare when it appears. Drawn from state (orb.nextAt, roundTime), so a rewind or a
// skipped snapshot always shows the sim's time.

import * as THREE from "three";
import { arena } from "@smash/content";
import { floorTiles, layoutIdOf, surfaceOfTile, type MatchState } from "@smash/sim";
import { TAU } from "./gfx.ts";

/** Runes round the ring. */
export const RUNES = 24;
/** Half the size of a rune (m), and how far inside the edge of the orb's ground their middle line runs. */
const RUNE_HALF = 0.34;
const RUNE_INSET = 0.68;
/** The last seconds before the orb appears: the lit runes blink. */
const WARN = 3;
/** How long the runes flare when the orb appears (s). */
const FLARE = 0.8;
/** Drawn on the floor, under the ground telegraphs (which sit at 0.005 and up). */
const LIFT = 0.003;
const MASK_SIZE = 1024;

/** Where the runes run, for a clock on ground of radius R: their middle line, and the inner edge of their band. */
export function runeBand(R: number): { mid: number; inner: number; outer: number } {
  const mid = R - RUNE_INSET;
  return { mid, inner: mid - RUNE_HALF * 1.6, outer: mid + RUNE_HALF * 1.6 };
}

/** Small deterministic hash, so the runes are the same marks every time. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * The runes as a mask over the square [-half, half]²: red = the strokes, green = a soft halo round them. Rune j sits
 * at facing angle (j + 0.5) / RUNES · TAU (0 = +z, toward +x), upright as read from the middle.
 */
function runeMask(R: number, half: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = MASK_SIZE;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
  const k = MASK_SIZE / 2 / half;
  const m = MASK_SIZE / 2;
  const { mid } = runeBand(R);
  const s = RUNE_HALF * k;
  const draw = (color: string, width: number, blur: number) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.shadowColor = color;
    g.shadowBlur = blur;
    for (let j = 0; j < RUNES; j++) {
      const a = ((j + 0.5) / RUNES) * TAU;
      g.save();
      // Canvas y runs toward -z.
      g.translate(m + Math.sin(a) * mid * k, m - Math.cos(a) * mid * k);
      g.rotate(a);
      g.beginPath();
      // A frame stroke and two marks from a small alphabet, the same every time.
      g.moveTo(-s * 0.55, -s);
      g.lineTo(-s * 0.55, s);
      for (let n = 0; n < 2; n++) {
        const h = hash(j * 13 + n * 5);
        const y = (hash(j * 3 + n) - 0.5) * s * 1.4;
        if (h < 0.3) {
          g.moveTo(-s * 0.55, y);
          g.lineTo(s * 0.6, y + (hash(j + n * 7) - 0.5) * s);
        } else if (h < 0.55) {
          g.moveTo(s * 0.15, -s * 0.9);
          g.lineTo(s * 0.15, s * 0.9);
        } else if (h < 0.8) {
          g.moveTo(s * 0.6, y - s * 0.3);
          g.arc(s * 0.15, y - s * 0.3, s * 0.45, 0, Math.PI);
        } else {
          g.moveTo(-s * 0.55, y);
          g.lineTo(s * 0.55, y - s * 0.5);
          g.lineTo(s * 0.55, y + s * 0.5);
        }
      }
      g.stroke();
      g.restore();
    }
  };
  g.globalCompositeOperation = "lighter";
  draw("#00ff00", s * 0.5, s * 0.6);
  draw("#ff0000", Math.max(2, s * 0.17), 0);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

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
  uniform sampler2D uMask;
  uniform float uHalf;
  uniform float uRunes;
  uniform float uProgress;
  uniform float uTime;
  uniform float uWarn;
  uniform float uFlare;
  uniform float uFull;
  uniform vec3 uFill;
  uniform vec3 uHot;
  uniform vec3 uCarved;
  uniform vec3 uQuiet;
  varying vec2 vXZ;
  void main() {
    vec2 m = texture2D(uMask, (vXZ + uHalf) / (2.0 * uHalf)).rg;
    float core = m.r;
    float halo = m.g;
    if (core + halo < 0.01) discard;
    // 0 at the top of the screen (-z), growing clockwise as seen from the camera (toward +x). Each rune has a cell.
    float a = fract(atan(vXZ.x, -vXZ.y) / TAU);
    float cell = floor(a * uRunes);
    // Lit runes are those whose turn has come; the one whose turn is coming kindles over its share of the wait.
    float lit = uFull > 0.5 ? 1.0 : clamp(uProgress * uRunes - cell, 0.0, 1.0);
    // The newest lit rune burns hottest; while the orb is out a glint runs round the ring.
    float newest = uFull > 0.5 ? 0.0 : lit * (1.0 - clamp(uProgress * uRunes - cell - 1.0, 0.0, 1.0));
    float glint = uFull * pow(max(0.0, cos((a - fract(uTime * 0.3)) * TAU)), 16.0);
    float blink = uWarn * (0.5 + 0.5 * sin(uTime * 16.0));
    float heat = clamp(newest * 0.3 + glint + blink * 0.7 + uFlare, 0.0, 1.0);
    vec3 glow = mix(uFill, uHot, heat) * (1.0 + 0.15 * uFull * sin(uTime * 2.4) + uFlare);
    // Unlit: a carved mark in the stone. Lit: the mark burns and a halo of light spills round it.
    // While the orb is coming the lit runes stay quiet (muted, little halo): a clock to glance at, not a light.
    // They get loud only in the last seconds, on the flare, and a little while the orb is out.
    float loud = clamp(max(uFull * 0.6, max(blink, uFlare)), 0.0, 1.0);
    glow = mix(uQuiet, glow, loud);
    vec3 col = mix(uCarved, glow, lit);
    float alpha = core * mix(0.6, mix(0.75, 1.0, loud), lit) + halo * lit * mix(0.15, 0.55 + 0.35 * heat, loud) * (1.0 - core);
    col = mix(glow, col, core);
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
    uMask: { value: null as THREE.Texture | null },
    uHalf: { value: 1 },
    uRunes: { value: RUNES },
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uWarn: { value: 0 },
    uFlare: { value: 0 },
    uFull: { value: 0 },
    uFill: { value: new THREE.Color(0x6a8cff) },
    uHot: { value: new THREE.Color(0xe2f0ff) },
    uCarved: { value: new THREE.Color(0x3a2a22) },
    /** A lit rune while the orb is coming: a muted slate blue, plain against the brown carving, no glare. */
    uQuiet: { value: new THREE.Color(0x5f74a8) },
  };
  private radius = -1;
  private wasAlive = false;
  private flare = 0;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 1, 8, 1),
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
      const band = runeBand(r);
      this.mesh.geometry.dispose();
      this.mesh.geometry = new THREE.RingGeometry(band.inner - 0.2, band.outer + 0.2, 128, 1);
      this.uniforms.uMask.value?.dispose();
      this.uniforms.uMask.value = runeMask(r, r);
      this.uniforms.uHalf.value = r;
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
