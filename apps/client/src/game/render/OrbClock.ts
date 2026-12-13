// The orb's clock: a ring of runes carved round the middle of the arena that light up one by one, clockwise from
// the top of the screen, as the orb's spawn (or respawn) comes closer. All of them burn while the orb is out, they
// blink in the last seconds, and flare when it appears. Drawn from state (orb.nextAt, roundTime), so a rewind or a
// skipped snapshot always shows the sim's time.

import * as THREE from "three";
import { arena } from "@smash/content";
import { arenaOf, centerHold, layoutIdOf, orbHeld, type MatchState } from "@smash/sim";
import { ALLY, FOE, FLOOR_MARK_ORDER, TAU, share, shareTexture } from "./gfx.ts";

/** Runes round the ring. */
export const RUNES = 24;
/** Half the size of a rune (m), and how far inside the edge of the orb's ground their middle line runs. */
const RUNE_HALF = 0.34;
const RUNE_INSET = 0.68;
/** The last seconds before the orb appears: the lit runes blink. */
const WARN = 3;
/** How long the runes flare when the orb appears (s). */
const FLARE = 0.8;
const CAPTURE = 0.65;
/** The spent runes cool together while the next countdown is already running. */
const COOL = 0.45;
/** Drawn on the floor, under the ground telegraphs (which sit at 0.005 and up). */
const LIFT = 0.003;
const MASK_SIZE = 512;
// The shader blends directly into the display buffer, including when bloom is disabled.
const display = (hex: number) => new THREE.Color(hex).convertLinearToSRGB();
const IDLE = display(0xe8c98a);
const CONTESTED = display(0xfff2d6);
const FRIENDLY = display(ALLY);
const HOSTILE = display(FOE);
const masks = new Map<number, THREE.CanvasTexture>();
const disc = share(new THREE.CircleGeometry(1, 144).rotateX(-Math.PI / 2));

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
 * The runes as a mask over the square [-R, R]²: red = the strokes, green = a soft halo round them. Rune j sits
 * at facing angle (j + 0.5) / RUNES · TAU (0 = +z, toward +x), upright as read from the middle.
 */
function runeMask(R: number): THREE.CanvasTexture {
  const cached = masks.get(R);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = c.height = MASK_SIZE;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
  const k = MASK_SIZE / 2 / R;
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
  t.anisotropy = 4;
  masks.set(R, shareTexture(t));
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

// One premultiplied pass. Alpha gives the inlaid marks contrast on bright stone. Light spilling
// past the marks adds RGB without covering the grain, the champions or the telegraphs above it.
const fragment = /* glsl */ `
  #define TAU 6.2831853
  uniform sampler2D uMask;
  uniform float uRadius, uInner, uTurn, uTime, uCells, uFull, uWarn, uSpawn;
  uniform float uHeld, uContest, uCapture, uBeat;
  uniform vec3 uEdge;
  varying vec2 vXZ;

  float soft(float d, float width) {
    float x = max(0.0, 1.0 - abs(d) / width);
    return x * x;
  }

  void main() {
    float r = length(vXZ);
    float aa = max(0.012, fwidth(r));
    float edge = uRadius - r;
    float rail = r - uInner;
    // In steady play the middle is bare stone. Skip the angular work there.
    if (rail < -0.35 && uWarn + uSpawn + uCapture == 0.0) discard;
    float a = fract(atan(vXZ.x, -vXZ.y + 0.00001) / TAU + uTurn);
    // Eight inlaid diamonds where the radial joints meet the clock, linked by short arcs.
    float joint = abs(fract(a * 8.0) - 0.5);
    float seam = joint * r * (TAU / 8.0);
    float gem = abs(rail) + seam;
    float cut = 1.0 - smoothstep(0.10 - aa, 0.10 + aa, gem);
    float pulse = soft(fract(a * 4.0 - uTime * 0.35) - 0.5, 0.5);
    float power = uHeld + uContest * (0.86 + 0.14 * uBeat);
    float width = 0.046 + 0.045 * uContest;
    float line = 1.0 - smoothstep(width - aa, width + aa, abs(edge - 0.06));
    float trim = soft(rail, 0.055 + aa) * (1.0 - smoothstep(0.12, 0.44, joint));
    float arc = mix(0.72 + 0.28 * pulse, 1.35 * smoothstep(0.1, 0.15, joint), uContest);
    float spill = soft(edge - 0.06, 0.44) + 0.4 * soft(rail, 0.35);
    float rim = line * (0.2 + power * arc * 0.7) + power * (cut + trim * 0.62);
    // A short inward sweep when control changes. Contested light stays on the rim.
    float sweep = uHeld * uCapture * smoothstep(0.0, 0.16, 1.0 - uCapture) * soft(rail + (1.0 - uCapture) * (uInner - 0.85), 0.48);
    float glow = power * spill * (0.20 + 0.2 * pulse) + sweep * (0.23 + soft(seam, 0.18));
    // Dark backing under the broken ivory edge keeps it distinct on light paving.
    float backing = uContest * soft(edge - 0.06, 0.38);
    float alpha = rim * 0.87 + glow * 0.6 + backing;
    vec3 col = uEdge * (rim + glow) + vec3(cut * power * 0.45);

    // Light runs along the joints to the socket and spreads out at spawn. The break
    // belongs to the moving orb. Only its runes fade here, all at the same time.
    float path = smoothstep(0.8, 1.25, r) * (1.0 - smoothstep(-0.05, 0.18, rail));
    float bead = soft(fract((r - 0.85) / (uInner - 0.85) + uTime * 1.2) - 0.5, 0.18);
    float stream = soft(seam, 0.16) * path * uWarn * (0.8 + bead * 2.6);
    float focus = soft(r - 0.85, 0.66) * uWarn;
    float spawn = uSpawn * soft(r - mix(uRadius, 0.85, uSpawn), 0.62);
    float blue = focus + stream + spawn;
    col += vec3(0.16, 0.52, 1.0) * blue;
    alpha += blue * 0.6;

    // Only the narrow carved band samples the mask. Each rune kindles over its share of the wait.
    if (edge > 0.0 && rail > -0.18) {
      vec2 m = texture2D(uMask, 0.5 + vXZ / (2.0 * uRadius)).rg;
      float age = uCells - floor(a * ${RUNES}.0);
      float lit = mix(smoothstep(0.0, 1.0, age), 1.0, uFull);
      float newest = soft(age - 1.0, 1.0) * (1.0 - uFull);
      float glint = uFull * soft(fract(a - uTime * 0.22 + 0.5) - 0.5, 0.14);
      float heat = min(1.0, newest + glint + uWarn + uSpawn);
      vec3 ink = mix(vec3(0.19, 0.13, 0.11), vec3(0.23, 0.34, 0.66), lit);
      ink = mix(ink, vec3(0.11, 0.38, 1.0), uFull);
      ink = mix(ink, vec3(0.85, 1.0, 1.0), heat * lit);
      float stroke = m.r * mix(0.68, 1.0, lit);
      float halo = m.g * lit * (0.12 + 0.36 * uFull + 0.48 * heat);
      vec3 light = mix(vec3(0.08, 0.22, 1.0), vec3(0.25, 0.76, 1.0), heat);
      col = mix(col + light * halo, ink, stroke);
      alpha = mix(alpha + halo * 0.77, 1.0, stroke);
    }
    gl_FragColor = vec4(col, min(1.0, alpha));
  }
`;

/**
 * Where the clock goes on this layout: on the edge of the orb's dais (ArenaLayout.orbDais), a plate of dressed stone
 * in the middle of the arena. None where the layout has no dais, and none on the lab.
 */
export function clockRadius(state: MatchState): number | null {
  const layout = layoutIdOf(state);
  return layout === "lab" ? null : (arenaOf(state).orbDais ?? null);
}

/** The first wait starts with the round. Later waits start at the killing blow. */
export function orbProgress(state: MatchState, full = state.orb.alive || orbHeld(state)): number {
  if (full) return 1;
  const period = state.orb.nextAt <= arena.orb.spawnAt ? arena.orb.spawnAt : arena.orb.respawnDelay;
  return THREE.MathUtils.clamp(1 - (state.orb.nextAt - state.roundTime) / period, 0, 1);
}

/** nextAt stays at the spawn time while the orb is out, even when swallowed. Once broken,
 * it points to the next spawn, so we can recover both impulses from a single snapshot. */
export function orbTiming(state: MatchState) {
  const { orb, roundTime } = state;
  const full = orb.alive || orbHeld(state);
  const left = orb.nextAt - roundTime;
  const sinceBreak = arena.orb.respawnDelay - left;
  const cooling = !full && orb.nextAt > arena.orb.spawnAt && sinceBreak >= 0;
  const live = state.phase === "fight";
  const spawning = live && orb.alive && left <= 0;
  // Let the last light on the spokes die away into the outgoing spawn pulse.
  let warning = 0;
  if (live && !full) warning = THREE.MathUtils.smoothstep(WARN - left, 0, WARN);
  if (spawning) warning = 1 - THREE.MathUtils.smoothstep(-left, 0, 0.22);
  return {
    full,
    progress: orbProgress(state, full),
    warning,
    spawn: spawning ? Math.max(0, 1 + left / FLARE) : 0,
    afterglow: live && cooling ? 1 - THREE.MathUtils.smoothstep(sinceBreak, 0, COOL) : 0,
  };
}

export class OrbClock {
  private readonly uniforms = {
    uMask: { value: null as THREE.Texture | null },
    uRadius: { value: 0 },
    uInner: { value: 0 },
    uTurn: { value: 0 },
    uCells: { value: 0 },
    uTime: { value: 0 },
    uBeat: { value: 0 },
    uWarn: { value: 0 },
    uSpawn: { value: 0 },
    uFull: { value: 0 },
    uEdge: { value: IDLE.clone() },
    uHeld: { value: 0 },
    uContest: { value: 0 },
    uCapture: { value: 0 },
  };
  readonly mesh = new THREE.Mesh(disc, new THREE.ShaderMaterial({
    uniforms: this.uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    toneMapped: false,
  }));
  private owner = -1;
  private capture = 0;

  constructor(private readonly viewerTeam: 0 | 1, turned: boolean, private readonly reducedMotion: boolean) {
    this.mesh.position.y = LIFT;
    this.mesh.renderOrder = FLOOR_MARK_ORDER;
    this.mesh.visible = false;
    this.uniforms.uTurn.value = turned ? 0.5 : 0;
  }

  update(state: MatchState, time: number, dt: number): void {
    const r = clockRadius(state);
    this.mesh.visible = r !== null;
    if (r === null) {
      this.owner = -1;
      this.capture = 0;
      this.uniforms.uHeld.value = this.uniforms.uContest.value = 0;
      this.uniforms.uEdge.value.copy(IDLE);
      return;
    }
    const u = this.uniforms;
    if (r !== u.uRadius.value) {
      u.uRadius.value = r;
      u.uInner.value = runeBand(r).inner;
      u.uMask.value = runeMask(r);
      this.mesh.scale.setScalar(r + 0.4);
    }
    const hold = centerHold(state);
    const live = state.phase === "fight";
    const owner = live ? hold.team : -1;
    const contested = live && hold.contested;
    if (owner !== this.owner) {
      this.owner = owner;
      if (owner !== -1 && !this.reducedMotion) this.capture = 1;
    }
    const t = this.reducedMotion ? 0 : time;
    this.capture = Math.max(0, this.capture - dt / CAPTURE);
    u.uCapture.value = this.capture;
    const team = owner === this.viewerTeam ? FRIENDLY : HOSTILE;
    // Fade colour, brightness and the gaps in the edge together. Reversing mid-fade
    // starts from the current mix, including when a champion straddles the boundary.
    const blend = 1 - Math.exp(-dt * 12);
    u.uEdge.value.lerp(contested ? CONTESTED : owner === -1 ? IDLE : team, blend);
    u.uHeld.value += ((owner === -1 ? 0 : 1) - u.uHeld.value) * blend;
    u.uContest.value += ((contested ? 1 : 0) - u.uContest.value) * blend;

    const clock = orbTiming(state);
    u.uTime.value = t;
    u.uCells.value = clock.progress * RUNES;
    u.uFull.value = clock.full ? 1 : clock.afterglow;
    u.uBeat.value = Math.sin(t * 10);
    u.uWarn.value = clock.warning * (0.7 + 0.3 * u.uBeat.value);
    u.uSpawn.value = this.reducedMotion ? 0 : clock.spawn;
  }
}
