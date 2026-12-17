// Krom's Maul: a blow into the ground (the `smash` event). The ground in its circle splits in thin cracks of his light
// from the middle out, which cool and stay as dark lines for a moment; shards of stone heave up round the edge and sink
// back; a ring, a ring of sandstone dust, a little grit thrown up, motes of his light.
// The charged blow (approved from the preview's `cairn.maulCharged`) is announced through its longer
// wind-up: a ring of runes fades in round the edge of its wider circle, pebbles in the circle lift off the ground and
// tremble, sparks of his light are drawn in to the maul overhead. It lands harder: wider, brighter cracks that cool
// longer, a double ring, tall fangs round the edge and small ones inside, a column of dust, twice the grit, and stone
// fangs closing round the feet of each foe it roots, for as long as the root holds.

import * as THREE from "three";
import { FANG, JADE_MAT } from "./jade.ts";
import { TAU, rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { tex } from "./kit.ts";
import { ROCK, chipMaterial, chips, dust, dustRing, earthPalette, earthRing, heave, mats, motes, runeRing, shardMaterial, split, type FloorMesh, type HeaveItem } from "./earth.ts";
import { flareAt } from "./light.ts";

/** The cracks reach a little past the circle the blow hit (radius share). */
const SPLIT_SIZE = 1.1;
/** Seconds: the cracks open, cool, and are gone. */
const SPLIT = { dur: 0.95, open: 0.08, cool: 0.5 };
/** Shards heaving up round the edge: how many, how tall (m). */
const SHARDS = { n: 8, h: [0.32, 0.5] as const };

/** The charged blow's wind-up: the runes (radius share of its circle, how many, seconds to fade in and to go after the blow). */
const RUNES = { r: 0.93, n: 12, fade: 0.15, out: 0.45 };
/** Pebbles lifting in the circle on the wind-up: how many, how high (m). */
const PEBBLES = { n: 12, up: [0.3, 0.6] as const };
/** Where the sparks gather: the maul's head, raised behind his shoulders (m back along the aim, m up). */
const OVERHEAD = { back: 0.35, up: 2.5 };
/** The charged blow's cracks, and its fangs: round the edge, inside, and round a rooted foe's feet. */
const CHARGED_SPLIT = { size: 1.15, dur: 1.3, open: 0.06, cool: 0.75 };
const FANGS = { n: 12, h: [0.55, 0.85] as const };
const INNER = { n: 5, h: [0.25, 0.4] as const };
const CUFFS = { n: 4, r: 0.42, h: 0.42 };

interface WindUp {
  runes: FloorMesh;
  pebbles: THREE.InstancedMesh;
  pp: { a: number; r: number; s: number; ph: number; up: number }[];
  t: number;
  flared: number;
}

const O = new THREE.Object3D();

export class Maul {
  private readonly winds = new Map<number, WindUp>();

  constructor(private readonly kit: Kit) {}

  /**
   * Unit `id` winds up a charged blow on the circle of radius `r` around (cx, cz), standing at (x, z) and aiming along
   * (dx, dz); `k` is how far the wind-up has come (0 to 1). Call every frame of the wind-up.
   */
  windUp(id: number, x: number, z: number, dx: number, dz: number, cx: number, cz: number, r: number, k: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number): void {
    const kit = this.kit;
    let w = this.winds.get(id);
    if (!w) {
      const runes = runeRing(earthPalette(col, hex), r * RUNES.r, RUNES.n, 0.7);
      const pebbles = new THREE.InstancedMesh(ROCK, chipMaterial(), PEBBLES.n);
      pebbles.frustumCulled = false;
      kit.group.add(runes, pebbles);
      const pp = Array.from({ length: PEBBLES.n }, () => ({ a: rand(0, TAU), r: Math.sqrt(rand(0.05, 1)) * r * 0.86, s: rand(0.08, 0.15), ph: rand(0, TAU), up: rand(...PEBBLES.up) }));
      this.winds.set(id, (w = { runes, pebbles, pp, t: 0, flared: 0 }));
    }
    w.t += dt;
    const u = w.runes.material.uniforms;
    w.runes.position.set(cx, 0.05, cz);
    u.uOn!.value = Math.min(1, w.t / RUNES.fade);
    u.uRot!.value = 0.25 * w.t;
    u.uA!.value = 0.55 + 0.45 * k * k;
    // Pebbles lift and tremble, harder as the blow comes.
    const time = kit.time;
    w.pp.forEach((q, i) => {
      const tremble = 0.04 * k * Math.sin(time * 23 + q.ph);
      O.position.set(cx + Math.cos(q.a) * q.r + tremble, 0.06 + q.up * (1 - (1 - Math.min(1, k * 1.2)) ** 2) + 0.03 * Math.sin(time * 5 + q.ph), cz + Math.sin(q.a) * q.r);
      O.rotation.set(q.ph + time * 1.2, q.ph, 0);
      O.scale.setScalar(q.s * Math.min(1, k * 4));
      O.updateMatrix();
      w.pebbles.setMatrixAt(i, O.matrix);
    });
    w.pebbles.instanceMatrix.needsUpdate = true;
    // Sparks drawn in to the maul overhead, more and nearer as it gathers; a glow gathers there.
    const tx = x - dx * OVERHEAD.back;
    const tz = z - dz * OVERHEAD.back;
    const ty = OVERHEAD.up;
    if (dt > 0 && Math.random() < 0.4 + 0.6 * k) {
      const a = rand(0, TAU);
      const d = 0.9 - 0.5 * k;
      const px = tx + Math.cos(a) * d;
      const py = ty + rand(-0.3, 0.3);
      const pz = tz + Math.sin(a) * d;
      const l = Math.hypot(tx - px, tz - pz) || 1;
      kit.particles.emit(px, py, pz, { spd: l * 3.2, dx: (tx - px) / l, dz: (tz - pz) / l, cone: 0, vy: (ty - py) * 3.2, col: col[0], col2: col[1], life: 0.28, size: 0.14 + 0.1 * k });
    }
    if (w.flared === 0 && k >= 0.33) {
      w.flared = 1;
      flareAt(kit, tex().glow, tx, ty, tz, 0.5, 0.4, hex);
    }
    if (w.flared === 1 && k >= 0.73) {
      w.flared = 2;
      flareAt(kit, tex().glow, tx, ty, tz, 0.8, 0.2, new THREE.Color(...col[0]));
    }
  }

  /** The charged wind-ups still running (by unit id); the others are dropped (a blow fades its runes out, see play). */
  retain(alive: Set<number>): void {
    for (const [id, w] of this.winds) if (!alive.has(id)) this.drop(id, w, false);
  }

  /**
   * The blow of unit `id` landed on the circle of radius `r` around (x, z). A charged one (`charged`) lands harder and
   * closes stone round the feet of each foe in `rooted` for `rootFor` seconds.
   */
  play(id: number, x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, charged = false, rooted: readonly { x: number; z: number }[] = [], rootFor = 0): void {
    const w = this.winds.get(id);
    if (w) this.drop(id, w, true);
    if (charged) return this.playCharged(x, z, r, col, hex, rooted, rootFor);
    const kit = this.kit;
    const pal = earthPalette(col, hex);
    split(kit, x, z, r * SPLIT_SIZE, pal, { ...SPLIT, darkPass: 0.55 });
    earthRing(kit, x, z, r * 0.3, r * 1.25, 0.3, pal, 0.22, 0.55);
    const items: HeaveItem[] = [];
    for (let i = 0; i < SHARDS.n; i++) {
      const a = (i / SHARDS.n) * TAU + rand(-0.25, 0.25);
      const d = r * rand(0.62, 0.97);
      items.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, h: rand(...SHARDS.h), w: rand(0.16, 0.24), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.3, 0.55), t0: (d / r - 0.6) * 0.1 });
    }
    heave(kit, items, ROCK, shardMaterial(hex, 0.9), { rise: 0.06, hold: 0.1, sink: 0.28 });
    dustRing(kit, x, z, r * 0.7, 7, { speed: 3, life: 0.72, size: [0.6, 1.4], opacity: 0.32 });
    chips(kit, x, 0.2, z, 9, chipMaterial(), { r: r * 0.38, speed: [1.5, 3.5], up: [4, 7], size: [0.06, 0.13], life: [0.6, 0.9] });
    motes(kit, x, 0.25, z, 16, col, { spd: 5, up: 0.25, life: 0.35, jit: r * 0.5 });
  }

  private playCharged(x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, rooted: readonly { x: number; z: number }[], rootFor: number): void {
    const kit = this.kit;
    const pal = earthPalette(col, hex);
    const shard = shardMaterial(hex, 0.9);
    split(kit, x, z, r * CHARGED_SPLIT.size, pal, { ...CHARGED_SPLIT, darkPass: 0.6 });
    earthRing(kit, x, z, 0.3, r * 1.2, 0.25, pal, 0.3, 0.9, 0.6);
    earthRing(kit, x, z, 0.6, r * 1.55, 0.5, pal, 0.45, 0.6, 0.5);
    const outer: HeaveItem[] = [];
    for (let i = 0; i < FANGS.n; i++) {
      const a = (i / FANGS.n) * TAU + rand(-0.15, 0.15);
      const d = r * rand(0.78, 0.98);
      outer.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, h: rand(...FANGS.h), w: rand(0.22, 0.32), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.35, 0.6), t0: (d / r - 0.75) * 0.12 });
    }
    const inner: HeaveItem[] = [];
    for (let i = 0; i < INNER.n; i++) {
      const a = (i / INNER.n) * TAU + rand(-0.4, 0.4);
      const d = r * rand(0.2, 0.41);
      inner.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, h: rand(...INNER.h), w: rand(0.14, 0.2), yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: rand(0.2, 0.4), t0: 0 });
    }
    heave(kit, outer, FANG, JADE_MAT, { rise: 0.07, hold: 0.22, sink: 0.38 });
    heave(kit, inner, ROCK, shard, { rise: 0.05, hold: 0.12, sink: 0.3 });
    // The root: stone fangs close round each held foe's feet and go back into the ground as it ends.
    if (rooted.length && rootFor > 0) {
      const cuffs: HeaveItem[] = [];
      for (const f of rooted) {
        for (let i = 0; i < CUFFS.n; i++) {
          const a = (i / CUFFS.n) * TAU + 0.4;
          cuffs.push({ x: f.x + Math.cos(a) * CUFFS.r, z: f.z + Math.sin(a) * CUFFS.r, h: CUFFS.h, w: 0.16, yaw: Math.atan2(Math.cos(a), Math.sin(a)), tilt: -0.45, t0: 0.05 });
        }
      }
      heave(kit, cuffs, ROCK, shard, { rise: 0.08, hold: Math.max(0, rootFor - 0.2), sink: 0.12 });
    }
    dustRing(kit, x, z, r * 0.73, 16, { speed: 3.6, life: 1.0, size: [0.9, 2.2], opacity: 0.4 });
    // A column of dust thrown straight up from the middle.
    for (let i = 0; i < 6; i++) dust(kit, x + rand(-0.3, 0.3), 0.3, z + rand(-0.3, 0.3), new THREE.Vector3(rand(-0.3, 0.3), rand(2.5, 4.5), rand(-0.3, 0.3)), 0.6, 0.6, 1.4, 0.4);
    chips(kit, x, 0.2, z, 18, chipMaterial(), { r: r * 0.27, speed: [2, 4.5], up: [5, 9], size: [0.07, 0.16], life: [0.7, 1.0] });
    flareAt(kit, tex().glow, x, 0.35, z, 2.0, 0.16, hex);
    flareAt(kit, tex().glow, x, 0.3, z, 1.1, 0.1, new THREE.Color(...col[0]));
    motes(kit, x, 0.25, z, 30, col, { spd: 6.5, up: 0.3, life: 0.45, jit: r * 0.5 });
  }

  /** Drops a wind-up: its pebbles at once; its runes fade out over a moment after a blow, or at once. */
  private drop(id: number, w: WindUp, fadeOut: boolean): void {
    w.pebbles.removeFromParent();
    w.pebbles.dispose();
    this.winds.delete(id);
    if (fadeOut) {
      const u = w.runes.material.uniforms;
      const a0 = u.uA!.value as number;
      w.runes.removeFromParent();
      this.kit.fade(w.runes, mats(w.runes), RUNES.out, (k) => (u.uA!.value = a0 * (1 - k)));
    } else {
      w.runes.removeFromParent();
      for (const m of mats(w.runes)) m.dispose();
    }
  }

  clear(): void {
    for (const [id, w] of this.winds) this.drop(id, w, false);
  }
}
