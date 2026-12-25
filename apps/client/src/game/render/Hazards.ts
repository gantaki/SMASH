// Arena hazards: sudden death's closing zone and its void, and a layout's rifts (cracks that erupt like geysers).

import * as THREE from "three";
import { lab, rules, type RiftDef } from "@smash/content";
import { arenaOf, arenaOutline, labFits, wallReach, type MatchState } from "@smash/sim";
import { FLOOR_MARK_ORDER, rgb } from "./gfx.ts";
import type { Particles } from "./Particles.ts";
import { ZONE, setVoid } from "./zone.ts";
import { ZoneFloor } from "./ZoneFloor.ts";

const TAU = Math.PI * 2;

interface RiftView {
  id: number;
  mesh: THREE.Mesh;
  heat: THREE.IUniform<number>;
  /** Carry fractional jets between frames. */
  jets: number;
  /** Points along the crack for emitting particles. */
  samples: { x: number; z: number }[];
}

const STEAM_A = rgb("#fff1c2");
const LAVA_A = rgb("#ffb347");
const LAVA_B = rgb("#c21a00");
const EMBER = rgb("#ff7a2b");
const SPARK = rgb("#fff0b8");
/** Sparks a second out of a rift that is about to erupt: as its warning starts, and just before it blows. */
const SPARKS = [26, 150] as const;
/** Jets per second along the erupting seam. Each throws molten drops and a wisp of steam. */
const JETS = 174;
const MAX_JETS_PER_FRAME = 12;

/** Charred lips, molten seam and spill share a strip. Heat follows the warning, with no moving pattern
 * or second area marker. The surrounding iron trough is still the only measure of the danger. */
function riftMaterial(heat: THREE.IUniform<number>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { heat },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      varying float across;
      void main() {
        across = uv.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float heat;
      varying float across;
      void main() {
        float d = abs(across);
        float aa = max(.012, fwidth(across));
        float lip = 1. - smoothstep(.34 - aa, .34 + aa, d);
        float flame = 1. - smoothstep(.04 + .13 * heat, .11 + .23 * heat + aa, d);
        float spill = heat * (1. - d) * (1. - d);
        vec3 hot = mix(vec3(.51, .07, .008), vec3(1., .83, .27), heat);
        vec3 rgb = mix(vec3(.008, .003, .002), hot, flame) + vec3(.78, .11, .006) * spill;
        gl_FragColor = vec4(rgb, max(lip, .87 * spill));
        #include <colorspace_fragment>
      }`,
  });
}

/** Small deterministic hash so a rift's jagged edge is stable from frame to frame. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * A ribbon of the given half-width along a polyline, lying on the ground: a crack that tapers to a point at both
 * ends and has jagged edges.
 */
function ribbon(points: readonly { x: number; z: number }[], halfWidth: number, jag: number, seed: number): THREE.BufferGeometry {
  const pts: { x: number; z: number }[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 0.7));
    for (let k = 0; k < n; k++) pts.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  pts.push(points[points.length - 1]!);
  const pos: number[] = [];
  const idx: number[] = [];
  const uv: number[] = [];
  pts.forEach((p, i) => {
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l;
    const nz = dx / l;
    // Taper to a point at both ends; jitter the edges.
    const taper = Math.min(1, i / 2, (pts.length - 1 - i) / 2);
    const wl = halfWidth * taper * (1 - jag * hash(seed + i * 2));
    const wr = halfWidth * taper * (1 - jag * hash(seed + i * 2 + 1));
    pos.push(p.x + nx * wl, 0, p.z + nz * wl, p.x - nx * wr, 0, p.z - nz * wr);
    uv.push(-1, 0, 1, 0);
    if (i > 0) {
      const o = (i - 1) * 2;
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Seconds sudden death's mark takes to come up. */
const ZONE_INTRO = 1.2;
/**
 * How the void comes in when sudden death starts: from this many metres further out, over this many seconds (eased),
 * eating the world round the arena on its way to where it stands.
 */
const VOID_FROM = 40;
const VOID_INTRO = 2.5;
/** Pale motes rising slowly out of the mist (a second), and violet sparks off the void's lip (a second per 10 m of it). */
const MOTES = 16;
const SPARKS_PER_10M = 30;
const MOTE_A = rgb("#b8aaff");
const MOTE_B = rgb("#1a1440");
const SPARK_A = rgb("#e0d8ff");
const SPARK_B = rgb("#4a2ad0");

export class Hazards {
  readonly group = new THREE.Group();
  private readonly rifts: RiftView[];
  private readonly labRifts: RiftView[];
  private readonly zone = new ZoneFloor();
  /** The void's radius as drawn (it comes in from further out when sudden death starts): World hides by it. */
  voidDrawn = Infinity;

  constructor(private readonly particles: Particles, state: MatchState, private readonly reducedMotion = false) {
    this.group.add(this.zone.mesh);
    // A layout keeps its paths across rounds, even though the sim assigns fresh event IDs.
    // Build both sets before the scene warm-up, including the lab when the arena can contain it.
    this.rifts = arenaOf(state).rifts.map((r, i) => this.makeRift(r, i));
    this.labRifts = labFits(arenaOutline(state)) ? lab.rifts.map((r, i) => this.makeRift(r, i)) : [];
  }

  private makeRift(r: RiftDef, seed: number): RiftView {
    const heat = { value: 0 };
    const mesh = new THREE.Mesh(ribbon(r.points, rules.rifts.halfWidth, 0.36, seed + 50), riftMaterial(heat));
    mesh.position.y = 0.03;
    mesh.renderOrder = FLOOR_MARK_ORDER;
    mesh.visible = false;
    this.group.add(mesh);
    const samples: { x: number; z: number }[] = [];
    for (let i = 0; i + 1 < r.points.length; i++) {
      const a = r.points[i]!;
      const b = r.points[i + 1]!;
      const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 0.6));
      for (let k = 0; k < n; k++) samples.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
    }
    return { id: -1, mesh, heat, jets: 0, samples };
  }

  /**
   * Sudden death: the floor's ring (ZoneFloor), the toon patch's uniforms (zone.ts) and the void's variant of every
   * program, the motes and sparks. Its clock is the round's, so a replay or a skipped frame draws it where it is.
   */
  private updateZone(state: MatchState, time: number, dt: number): void {
    const sd = state.suddenDeath;
    setVoid(sd.active);
    if (!sd.active) {
      this.zone.set(999, 999, 0, 0, time);
      ZONE.uZoneK.value = ZONE.uVoidK.value = 0;
      ZONE.uZoneR.value = ZONE.uVoidR.value = 999;
      this.voidDrawn = Infinity;
      return;
    }
    const since = Math.max(0, state.roundTime - sd.startedAt);
    const a = Math.min(1, since / ZONE_INTRO);
    const k = Math.min(1, since / VOID_INTRO);
    const voidR = sd.voidRadius + VOID_FROM * (1 - k) ** 3;
    this.voidDrawn = voidR;
    this.zone.set(sd.zoneRadius, voidR, a, a, time);
    ZONE.uZoneR.value = sd.zoneRadius;
    ZONE.uZoneK.value = a;
    ZONE.uZoneT.value = time;
    ZONE.uVoidR.value = voidR;
    ZONE.uVoidK.value = a;
    if (dt <= 0 || state.phase !== "fight") return;
    const reach = wallReach(arenaOutline(state));
    const r = sd.zoneRadius;
    // Motes in the ring between the zone and the void (and the arena's wall).
    const band = Math.min(voidR, reach) - r;
    if (band > 0.3) {
      for (let i = 0, n = Math.floor(MOTES * dt + Math.random()); i < n; i++) {
        const q = Math.random() * TAU;
        const rr = r + 0.3 + Math.random() * band;
        this.particles.emit(Math.cos(q) * rr, 0.1 + Math.random() * 0.7, Math.sin(q) * rr, { spd: 0.1, vy: 0.45, col: MOTE_A, col2: MOTE_B, life: 2.4, size: 0.14, jit: 0.3 });
      }
    }
    // Sparks off the void's lip, once it is over the arena.
    if (voidR < reach + 1) {
      for (let i = 0, n = Math.floor(((SPARKS_PER_10M * voidR) / 10) * dt + Math.random()); i < n; i++) {
        const q = Math.random() * TAU;
        const rr = voidR - Math.random() * 0.8;
        this.particles.emit(Math.cos(q) * rr, 0.1, Math.sin(q) * rr, { spd: 0.15, vy: 1.0, up: 0.3, col: SPARK_A, col2: SPARK_B, life: 1.6, size: 0.13, jit: 0.3 });
      }
    }
  }

  /** Burst along the whole crack when it erupts. */
  erupt(id: number): void {
    const v = this.rifts.find(r => r.id === id) ?? this.labRifts.find(r => r.id === id);
    if (!v) return;
    for (const s of v.samples) {
      this.particles.emit(s.x, 0.3, s.z, { n: this.reducedMotion ? 1 : 4, spd: 2.2, vy: 7, up: 1.5, col: LAVA_A, col2: LAVA_B, life: 0.56, size: 0.46, grav: 9, jit: 0.5 });
    }
  }

  update(state: MatchState, time: number, dt: number): void {
    this.updateZone(state, time, dt);
    // Between rounds the rifts' clocks stand still: one caught mid-eruption must not go on spouting.
    const live = state.phase === "fight";
    const active = state.training.lab ? this.labRifts : this.rifts;
    const hidden = state.training.lab ? this.rifts : this.labRifts;
    for (const v of hidden) {
      v.mesh.visible = false;
      v.id = -1;
    }
    for (const [i, v] of active.entries()) {
      const r = state.rifts[i];
      v.mesh.visible = !!r;
      v.id = r?.id ?? -1;
      if (!r) continue;
      const k = THREE.MathUtils.clamp(1 - r.time / r.total, 0, 1);
      if (!live || r.phase !== "erupt") v.jets = 0;
      if (!live || r.phase === "dormant") {
        v.heat.value = this.reducedMotion ? 0.06 : 0.06 + 0.04 * Math.sin(time * 3 + i);
      } else if (r.phase === "warn") {
        // The warning: sparks fly out of the crack, a few at first, a shower just before it blows, and the core
        // heats up. Nothing is drawn on the floor round it.
        v.heat.value = 0.25 + 0.53 * k;
        if (dt > 0) {
          const n = Math.floor((SPARKS[0] + (SPARKS[1] - SPARKS[0]) * k * k) * dt + Math.random());
          for (let i = 0; i < n; i++) {
            const s = v.samples[Math.floor(Math.random() * v.samples.length)]!;
            this.particles.emit(s.x, 0.1, s.z, { spd: 1.1 + 1.4 * k, vy: 2.2 + 3.2 * k, up: 1.2, col: SPARK, col2: EMBER, life: 0.45 + 0.3 * Math.random(), size: 0.13 + 0.07 * k, grav: 7, jit: 0.25 });
          }
        }
      } else if (r.phase === "erupt") {
        v.heat.value = 1;
        const sparse = this.reducedMotion || this.particles.crowded;
        v.jets += Math.min(MAX_JETS_PER_FRAME, JETS * dt * (sparse ? 0.35 : 1));
        while (v.jets >= 1) {
          v.jets--;
          const s = v.samples[Math.floor(Math.random() * v.samples.length)]!;
          this.particles.emit(s.x, 0.2, s.z, { n: 2, spd: 1.2, vy: 6, up: 1.2, col: LAVA_A, col2: LAVA_B, life: 0.54, size: 0.54, grav: 6, jit: 0.5 });
          if (!sparse) this.particles.emit(s.x, 1.0, s.z, { spd: 0.8, vy: 4.5, col: STEAM_A, col2: LAVA_A, life: 0.42, size: 0.58, jit: 0.6, drag: 1 });
        }
      }
    }
  }
}
