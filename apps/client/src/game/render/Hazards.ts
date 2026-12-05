// Arena hazards: sudden death's closing zone and its void, and a layout's rifts (cracks that erupt like geysers).

import * as THREE from "three";
import { rules } from "@smash/content";
import { arenaOutline, wallReach, type MatchState, type Rift } from "@smash/sim";
import { FLOOR_MARK_ORDER, basic, discard, rgb } from "./gfx.ts";
import type { Particles } from "./Particles.ts";
import { ZONE, setVoid } from "./zone.ts";
import { ZoneFloor } from "./ZoneFloor.ts";

const TAU = Math.PI * 2;

interface RiftView {
  group: THREE.Group;
  crack: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  core: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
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
/** The dark crack and the hot core down its middle, as shares of the rift's half-width. */
const CRACK_WIDTH = 0.36;
const CORE_WIDTH = 0.14;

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
    if (i > 0) {
      const o = (i - 1) * 2;
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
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
  private readonly rifts = new Map<number, RiftView>();
  private readonly zone = new ZoneFloor();
  /** The void's radius as drawn (it comes in from further out when sudden death starts): World hides by it. */
  voidDrawn = Infinity;

  constructor(private readonly particles: Particles) {
    this.group.add(this.zone.mesh);
  }

  private makeRift(r: Rift): RiftView {
    const hw = rules.rifts.halfWidth;
    const group = new THREE.Group();
    // The dark crack and the hot core down its middle. Where it burns is not drawn here: a look frames its rifts
    // (the Forge's iron troughs, Floor.ts), and the warning is sparks.
    const crack = new THREE.Mesh(ribbon(r.points, hw * CRACK_WIDTH, 0.55, r.id + 50), basic(0x120805, 0.92));
    crack.position.y = 0.03;
    const core = new THREE.Mesh(ribbon(r.points, hw * CORE_WIDTH, 0.5, r.id + 90), basic(0xffb347, 0.8, true));
    core.position.y = 0.036;
    // Over the fog, under the telegraphs.
    crack.renderOrder = core.renderOrder = FLOOR_MARK_ORDER;
    group.add(crack, core);
    this.group.add(group);
    const samples: { x: number; z: number }[] = [];
    for (let i = 0; i + 1 < r.points.length; i++) {
      const a = r.points[i]!;
      const b = r.points[i + 1]!;
      const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 0.6));
      for (let k = 0; k < n; k++) samples.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
    }
    return { group, crack, core, samples };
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
    const v = this.rifts.get(id);
    if (!v) return;
    for (const s of v.samples) {
      this.particles.emit(s.x, 0.3, s.z, { n: 5, spd: 2.2, vy: 9, up: 1.5, col: LAVA_A, col2: LAVA_B, life: 0.7, size: 0.7, grav: 9, jit: 0.5 });
    }
  }

  update(state: MatchState, time: number, dt: number): void {
    this.updateZone(state, time, dt);
    // Between rounds the rifts' clocks stand still: one caught mid-eruption must not go on spouting.
    const live = state.phase === "fight";
    const seen = new Set<number>();
    for (const r of state.rifts) {
      seen.add(r.id);
      let v = this.rifts.get(r.id);
      if (!v) this.rifts.set(r.id, (v = this.makeRift(r)));
      const k = 1 - r.time / r.total;
      let core = 0.35 + 0.1 * Math.sin(time * 3 + r.id);
      if (!live) {
        // Quiet: just the crack and a dim core.
      } else if (r.phase === "warn") {
        // The warning: sparks fly out of the crack, a few at first, a shower just before it blows, and the core
        // heats up. Nothing is drawn on the floor round it.
        core = 0.55 + 0.45 * k;
        if (dt > 0) {
          const n = Math.floor((SPARKS[0] + (SPARKS[1] - SPARKS[0]) * k * k) * dt + Math.random());
          for (let i = 0; i < n; i++) {
            const s = v.samples[Math.floor(Math.random() * v.samples.length)]!;
            this.particles.emit(s.x, 0.1, s.z, { spd: 1.1 + 1.4 * k, vy: 2.2 + 3.2 * k, up: 1.2, col: SPARK, col2: EMBER, life: 0.45 + 0.3 * Math.random(), size: 0.13 + 0.07 * k, grav: 7, jit: 0.25 });
          }
        }
      } else if (r.phase === "erupt") {
        core = 1;
        if (dt > 0) {
          for (let i = 0; i < 10; i++) {
            const s = v.samples[Math.floor(Math.random() * v.samples.length)]!;
            this.particles.emit(s.x, 0.2, s.z, { n: 2, spd: 1.2, vy: 7, up: 1.2, col: LAVA_A, col2: LAVA_B, life: 0.6, size: 0.75, grav: 6, jit: 0.5 });
            this.particles.emit(s.x, 1.2, s.z, { spd: 0.8, vy: 4.5, col: STEAM_A, col2: LAVA_A, life: 0.5, size: 1.0, jit: 0.6, drag: 1 });
          }
        }
      }
      v.core.material.opacity = core;
    }
    for (const [id, v] of this.rifts) {
      if (seen.has(id)) continue;
      discard(this.group, v.group);
      this.rifts.delete(id);
    }
  }
}
