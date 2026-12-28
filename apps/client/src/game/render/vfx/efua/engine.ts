// What Efua's effects do with their parts (parts.ts, faces.ts): what plays out by itself (an act), and the shapes
// several buttons share: a wind-up, faces let loose from a point, a coil of smoke, a front, a shower of light.
//
// Everything here is written into the frame's lists. A wind-up and a shot in flight write theirs before frame(), which
// adds what is held and what plays out, draws it all and starts the next frame's lists.

import * as THREE from "three";
import { TAU, rgb, type RGB } from "../../gfx.ts";
import type { EmitOptions } from "../../Particles.ts";
import type { Kit } from "../kit.ts";
import { tex } from "../kit.ts";
import type { FxCtx } from "../kits.ts";
import { flareAt } from "../light.ts";
import { Faces } from "./faces.ts";
import { EYE, FLOOR, Floors, Halos, Smoke, V, Walls, clamp01, easeOut, easeOut3, mix, ss } from "./parts.ts";

const HOT: RGB = rgb("#c9fffb");
const TEAL: RGB = rgb("#19d3da");
const SUN: RGB = rgb("#f7bd1e");
const FLARE = "#5fe9e6";

/** How tall a face is, metres (a champion stands about 1.9). */
export const SIZE = { spirit: 0.88, hand: 0.45, ring: 0.78, dread: 0.78, terror: 0.9, ward: 0.52, blink: 1.05, crowd: 0.95, mark: 0.85 } as const;

/** How close to her Masquerade's masks are drawn in before they are let go, metres. */
const GATHERED = 1.3;

interface Act {
  t: number;
  life: number;
  /** The unit it is seen on: fog hides it with them. */
  on: number;
  draw(k: number, c: FxCtx): void;
}

export class Engine {
  readonly smoke: Smoke;
  readonly floors: Floors;
  readonly walls: Walls;
  readonly halos: Halos;
  readonly faces: Faces;
  /** The view's time as of the frame being drawn. */
  time = 0;
  private acts: Act[] = [];
  private seeds = 0;

  constructor(readonly kit: Kit) {
    this.floors = new Floors(kit);
    this.walls = new Walls(kit);
    this.smoke = new Smoke(kit);
    this.halos = new Halos(kit);
    this.faces = new Faces(kit);
  }

  /** Another shape of the noise for each thing that plays. */
  seed(): number {
    return (this.seeds = (this.seeds + 3.7) % 31);
  }

  /** `draw(k)` every frame for `life` seconds, k from 0 to 1. */
  act(life: number, draw: Act["draw"], on = -1): void {
    this.acts.push({ t: 0, life, on, draw });
  }

  frame(c: FxCtx, dt: number): void {
    this.time = c.time;
    this.acts = this.acts.filter((a) => {
      if (!c.hidden.has(a.on)) a.draw(clamp01(a.t / a.life), c);
      a.t += dt;
      return a.t < a.life;
    });
    for (const part of [this.floors, this.walls, this.smoke, this.halos, this.faces]) part.flush(c.time);
  }

  clear(): void {
    this.acts = [];
    for (const part of [this.floors, this.walls, this.smoke, this.halos, this.faces]) part.flush(this.time);
    // Twice: the first may still have shown what a wind-up wrote since the last frame.
    for (const part of [this.floors, this.walls, this.smoke, this.halos, this.faces]) part.flush(this.time);
  }

  // ---------- what the buttons share ----------

  /**
   * A wind-up, read off its progress `k` alone, so that a cast cut short leaves nothing behind: a ring of spirit fire
   * closing on what is charging (it touches at the blow) and smoke drawn in to it. `r`: where the ring starts.
   */
  charge(x: number, y: number, z: number, k: number, r: number, streams: number, seed: number): void {
    if (k <= 0 || k >= 1) return;
    this.halos.add(V(x, y, z), r, k, 1, seed);
    for (let i = 0; i < streams; i++) {
      const t = (k * 1.7 + i / streams) % 1;
      const side = i % 2 ? 0.55 : -0.25;
      this.smoke.add(
        12,
        (u, out) => {
          const q = clamp01(t - u * 0.42);
          const e = 1.25 * r * (1 - q) ** 1.1;
          const a = i * 2.4 + 4.6 * q ** 1.6;
          out.set(x + Math.cos(a) * e, Math.max(0.12, y + side * r * (1 - q)), z + Math.sin(a) * e);
        },
        (u) => 0.34 * Math.sqrt(r) * (1 - 0.8 * u),
        { a: Math.sin(Math.PI * t) ** 0.6 * ss(0, 0.15, k), gain: 1.3, seed: seed + i * 1.9 },
      );
    }
  }

  spill(x: number, y: number, z: number, n: number, spd: number, o: Partial<EmitOptions> = {}, gold = false): void {
    this.kit.particles.emit(x, y, z, { n, spd, up: 0.7, vy: 1, col: gold ? SUN : HOT, col2: TEAL, life: 0.45, size: 0.26, drag: 2.5, ...o });
  }

  flare(x: number, y: number, z: number, size: number, dur: number): void {
    flareAt(this.kit, tex().glow, x, y, z, size, dur, FLARE);
  }

  /** A front of light run out over the floor to `r`. */
  front(x: number, z: number, r: number, dur: number, o: { gold?: boolean; delay?: number } = {}): void {
    const seed = this.seed();
    const wait = (o.delay ?? 0) / (dur + (o.delay ?? 0));
    this.act(dur + (o.delay ?? 0), (k) => {
      if (k >= wait) this.floors.add(FLOOR.front, x, z, r / 0.98, 0.06 + 0.92 * easeOut((k - wait) / (1 - wait)), 1, seed, o.gold ? 1 : 0);
    });
  }

  /** The wall of an area flaring up as it goes off. */
  wallUp(x: number, z: number, r: number, h: number, dur: number): void {
    const seed = this.seed();
    this.act(dur, (k) => this.walls.add(x, z, r, h, 0.7 + 0.5 * easeOut(k * 2), (1 - k) ** 1.3, seed));
  }

  /** `n` of the small spirits let loose from (x, z) out to `r`, a stream of smoke behind each. */
  loose(x: number, z: number, r: number, n: number, size: number, dur: number): void {
    const from = 0.45;
    const seed = this.seed();
    this.act(dur, (k) => {
      const at = (q: number): number => from + (r - from) * easeOut(q * 1.15);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + 0.2;
        const y = 1.05 + 0.16 * Math.sin(k * 6 + i);
        this.faces.add("small", x + Math.cos(a) * at(k), y, z + Math.sin(a) * at(k), size * (0.55 + 0.45 * easeOut(k * 1.8)), { a: 1 - k ** 3, eyes: 1.4, heat: 0.7 * (1 - k), yaw: Math.cos(a) + (1 - easeOut(k * 1.3)) * 3, seed: seed + i });
        this.smoke.add(
          7,
          (u, out) => {
            const e = Math.max(0.15, at(k) - u * 1.36);
            const b = a - u * 0.4;
            out.set(x + Math.cos(b) * e, y - 0.08, z + Math.sin(b) * e);
          },
          (u) => size * 0.75 * (1 - u),
          { a: (1 - k * k) * 0.8, seed: seed + i * 1.7 },
        );
      }
    });
  }

  /** Smoke wound round a body as it goes (`come` false) or comes. */
  coil(x: number, z: number, come: boolean, on: number): void {
    const seed = this.seed();
    this.act(
      0.46,
      (k) => {
        for (let i = 0; i < 4; i++) {
          this.smoke.add(
            12,
            (u, out) => {
              const b = (i / 4) * TAU + u * 3 + k * 5 * (come ? -1 : 1);
              const r = (0.2 + 0.5 * u) * (come ? 1 - 0.5 * k : 0.5 + k);
              out.set(x + Math.cos(b) * r, 0.2 + (1 - u) * 1.8 * (come ? 1 - 0.3 * k : 1) + (come ? 0 : k), z + Math.sin(b) * r);
            },
            () => 0.34 * (1 - k),
            { seed: seed + i * 2.3 },
          );
        }
      },
      on,
    );
  }

  /** Shroud: she goes into her mask; it shuts its eyes, turns away and rises, and mist is left on the floor (the slow). */
  gone(x: number, z: number, r: number, gold: boolean): void {
    const seed = this.seed();
    this.act(1.2, (k) => this.floors.add(FLOOR.mist, x, z, r * (0.5 + 0.5 * easeOut(k * 5)), 0.2 + 0.4 * k, 0.6 * (1 - k) ** 1.4, seed, gold ? 1 : 0));
    this.act(0.42, (k) => this.faces.add("spirit", x, 1.35 + 0.9 * easeOut(k), z, SIZE.blink * (0.75 + 0.35 * k), { a: 1 - k ** 1.6, eyes: 1 - k, yaw: 2.6 * k * k, seed }));
    this.coil(x, z, false, -1);
  }

  /** ...and out of it again where she comes to. */
  come(x: number, z: number, on: number): void {
    const seed = this.seed();
    this.act(0.4, (k) => this.faces.add("spirit", x, 1.95 - 0.3 * k, z + 0.1, SIZE.blink * (1.1 - 0.45 * k), { a: (1 - k) ** 1.2, eyes: 1.4, heat: 1 - k, yaw: -2.2 * (1 - easeOut(k * 2)), seed }), on);
    this.front(x, z, 1.3, 0.34);
    this.coil(x, z, true, on);
    this.spill(x, 1, z, 12, 2.6);
  }

  // ---------- Mask Circle ----------

  /** The area while she casts it (`cast` 0 to 1), then while it waits (`k`): six of them come up and catch light. */
  circle(x: number, z: number, r: number, cast: number, k: number, seed: number): void {
    this.floors.add(FLOOR.warn, x, z, r, k, 0.55 * ss(0, 0.5, cast) + 0.45 * clamp01(k * 5), seed);
    this.walls.add(x, z, r, 1, 0.18 * cast + 0.72 * k * k * (3 - 2 * k), 0.5 * cast + 0.5 * clamp01(k * 4), seed);
    for (let i = 0; i < 6; i++) {
      const up = easeOut3(clamp01(k * 1.9 - i * 0.05));
      const a = (i / 6) * TAU + 0.5 + k * 1.2;
      const e = r * (0.92 - 0.18 * k * k);
      this.faces.add("small", x + Math.cos(a) * e, -0.3 + 1.15 * up, z + Math.sin(a) * e, SIZE.ring * (0.6 + 0.4 * up) * (1 + 0.18 * k * k), { a: up, eyes: 1.4 * ss(0.3, 0.65, k), heat: ss(0.4, 1, k), yaw: -TAU * (1 - easeOut(clamp01(k * 1.4 - i * 0.04))) - Math.cos(a) * 0.55, seed: seed + i });
    }
  }

  /** It goes off: they close on the middle and fly up. */
  circleBurst(x: number, z: number, r: number, gold: boolean): void {
    const seed = this.seed();
    this.act(0.5, (k) => {
      this.floors.add(FLOOR.warn, x, z, r, 1, (1 - k) ** 1.3, seed);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 1.7 + k * 2.8;
        const q = easeOut(k * 1.5);
        this.faces.add("small", x + Math.cos(a) * r * 0.74 * (1 - q), 0.85 + 1.7 * q, z + Math.sin(a) * r * 0.74 * (1 - q), SIZE.ring * (1.18 + 0.2 * k), { a: 1 - k ** 2.2, eyes: 1.4, heat: 1 - k, yaw: -Math.cos(a) * 0.6 + k * 3, seed: seed + i });
      }
    });
    this.wallUp(x, z, r, 1.5, 0.38);
    this.front(x, z, r, 0.42);
    this.flare(x, 0.9, z, r * 1.3, 0.16);
    this.spill(x, 0.5, z, 34, 6, { vy: 3, size: 0.3 });
    if (!gold) return;
    this.front(x, z, r * 0.8, 0.5, { gold });
    this.spill(x, 0.8, z, 20, 4, { vy: 3 }, true);
  }

  // ---------- Masquerade ----------

  /**
   * Which way the i-th of the twelve goes from her, and the yaw (`yawAt`, a mask `e` metres out along it) that makes it
   * look out that way: FacePose.yaw is counted from the camera, wherever that is.
   */
  private spoke(x: number, z: number, i: number, turn = 0): { dx: number; dz: number; yawAt(e: number): number } {
    const a = ((i + 0.5) / 12) * TAU + turn;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    return { dx, dz, yawAt: (e) => Math.atan2(dx, dz) - Math.atan2(EYE.x - x - dx * e, EYE.z - z - dz * e) };
  }

  /**
   * She winds Masquerade up. Quiet, and quieter than the blow by far (docs/VFX_GUIDE.md §0, "Loud and quiet"): the edge
   * of what it will reach is a thin line; the masks, hardly there, and threads of their fire are drawn in to her from
   * half way out and stand round her looking outward. Only in its last moment do their eyes catch.
   */
  masque(x: number, z: number, r: number, k: number, seed: number): void {
    const { time } = this;
    const near = ss(0.05, 0.85, k);
    const tense = ss(0.8, 1, k);
    this.floors.add(FLOOR.hush, x, z, r, 0, ss(0, 0.2, k) * (0.6 + 0.4 * k), seed);
    for (let i = 0; i < 12; i++) {
      const p = this.spoke(x, z, i, (1 - near) * 1.5);
      const e = mix(r * 0.55, GATHERED, near) - 0.12 * tense;
      this.faces.add("small", x + p.dx * e, 1.2 + 0.05 * Math.sin(time * 4 + i), z + p.dz * e, SIZE.crowd * mix(0.6, 0.85, near), { a: ss(0, 0.35, k) * (0.45 + 0.2 * tense), eyes: 0.25 + 0.9 * tense, heat: 0.4 * tense, yaw: p.yawAt(e), seed: seed + i });
    }
    // What is drawn in: threads from out there to her chest, one after another.
    for (let i = 0; i < 9; i++) {
      const t = (k * 2.4 + i / 9) % 1;
      const a = i * 2.4;
      this.smoke.add(
        12,
        (u, out) => {
          const q = clamp01(t - u * 0.3);
          const e = r * 0.7 * (1 - q) ** 1.6;
          const b = a + 1.6 * q * q;
          out.set(x + Math.cos(b) * e, 0.25 + 0.95 * q, z + Math.sin(b) * e);
        },
        (u) => 0.3 * (1 - 0.8 * u),
        { a: 0.42 * Math.sin(Math.PI * t) * ss(0, 0.2, k), gain: 0.7, seed: seed + i * 1.9 },
      );
    }
    // And what has gathered: a pool at her feet and a coil round her, closer and thicker as it fills.
    this.floors.add(FLOOR.mist, x, z, 0.9 + 0.8 * near, 0.4 + 0.5 * k, 0.65 * near, seed);
    for (let i = 0; i < 4; i++) {
      this.smoke.add(
        14,
        (u, out) => {
          const b = (i / 4) * TAU + time * (2 + 3 * k) - u * 2.6;
          const e = mix(1.0, 0.55, near);
          out.set(x + Math.cos(b) * e, 0.35 + u * 1.3, z + Math.sin(b) * e);
        },
        (u) => 0.62 * near * Math.sin(Math.PI * (0.1 + 0.85 * u)),
        { a: 0.3 + 0.4 * near, gain: 0.8 + 0.6 * tense, seed: seed + i * 2.9 },
      );
    }
  }

  /**
   * The blow: what she gathered goes out of her all at once, at the wave's own pace (`run` seconds to `r`). Brightest as
   * it leaves her and on its front edge; from a quarter of the way it thins as the wave does, and nothing stays once it
   * has reached the edge. The masks ride just behind the front, each looking the way it flies.
   */
  masqueBurst(x: number, z: number, r: number, run: number): void {
    const seed = this.seed();
    const last = 0.16;
    this.act(run + last, (k) => {
      const t = Math.min(1, (k * (run + last)) / run);
      const left = 1 - ss(run / (run + last), 1, k);
      const loud = 1 - 0.72 * ss(0.25, 1, t);
      const reach = Math.max(GATHERED, r * t);
      const behind = Math.max(0.7, reach - 0.35);
      for (let i = 0; i < 12; i++) {
        const { dx, dz, yawAt } = this.spoke(x, z, i);
        this.faces.add("small", x + dx * behind, 1.2, z + dz * behind, SIZE.crowd * (1.35 - 0.5 * t), { a: left * loud ** 0.6, eyes: 1.6 * loud, heat: loud, yaw: yawAt(behind), seed: seed + i });
        const tail = Math.min(2.6, behind - 0.4) * (1 - 0.4 * t);
        this.smoke.add(
          12,
          (u, out) => {
            const e = behind - u * tail;
            const w = Math.sin(u * 7 - this.time * 12 + i) * 0.14 * u;
            out.set(x + dx * e - dz * w, 1.1 - 0.35 * u, z + dz * e + dx * w);
          },
          (u) => 0.9 * (1 - u) * (0.5 + 0.5 * loud),
          { a: 0.95 * left * loud, gain: 0.8 + 0.8 * loud, seed: seed + i * 1.3 },
        );
      }
      if (t < 1) this.floors.add(FLOOR.front, x, z, r / 0.98, 0.06 + 0.92 * t, loud, seed);
      this.walls.add(x, z, Math.max(0.6, r * t), 0.5 + 1.2 * loud, 0.35 + 0.6 * loud, left * loud, seed);
      this.floors.add(FLOOR.hush, x, z, r, 0, 0.8 * left, seed);
    });
    this.flare(x, 1.2, z, 5.2, 0.16);
    this.spill(x, 1.1, z, 46, 14, { size: 0.36, life: 0.38 });
  }
}
