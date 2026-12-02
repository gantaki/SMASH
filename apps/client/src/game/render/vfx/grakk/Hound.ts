// Grakk's Hound (a hybrid: the model, the Spine bite and pin stay). Sent: dust where it pushes off, and a faint flow of
// gold air behind its run (noise pinned to the ground it covers, fading along its length). The pin: a flare, a ring,
// sparks; then a gold collar on the floor round the one it pinned for as long as the root holds, and the scent: a thin
// column of gold light over them for as long as they are revealed, seen through smoke.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { tex } from "../kit.ts";
import { dustRing, earthRing, mats } from "../earth.ts";
import { flareAt } from "../light.ts";
import { aimLine, collar, dim, grakkPal, pillar, type Pal, setU, steel, streak, type Strip } from "./parts.ts";

/** The run's flow of air: height (m), width, gain, longest (m), seconds it fades. */
const TRAIL = { y: 0.55, width: 0.75, gain: 0.3, len: 3, fade: 0.25, headSoft: 0.4 };
/** The collar: its radius (m), studs, how fast it turns (rad/s), how far it closes in as it bites, seconds it fades. */
const COLLAR = { r: 1, a: 0.75, n: 10, spin: 0.8, close: 0.2, bite: 0.15, fade: 0.2 };
/** The column of scent: radius and height (m), strength, seconds it comes up and goes. */
const COLUMN = { r: 0.35, h: 4, a: 0.85, rise: 0.2, fall: 0.4 };

interface Run {
  trail: Strip;
  x: number;
  z: number;
  run: number;
  seen: boolean;
}

interface Mark {
  mesh: THREE.Mesh;
  t: number;
  seen: boolean;
}

export class Hound {
  private readonly runs = new Map<number, Run>();
  private readonly collars = new Map<number, Mark>();
  private readonly columns = new Map<number, Mark>();
  private readonly pals = new Map<string, Pal>();
  private readonly head = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  constructor(private readonly kit: Kit) {}

  private pal(col: [RGB, RGB], hex: THREE.ColorRepresentation): Pal {
    const key = `${new THREE.Color(hex).getHexString()}`;
    let p = this.pals.get(key);
    if (!p) this.pals.set(key, (p = grakkPal(col, hex)));
    return p;
  }

  /** Sent from (x, z): dust where it pushes off. */
  pushOff(x: number, z: number): void {
    dustRing(this.kit, x, z, 0.4, 6, { speed: 2, life: 0.6, size: [0.5, 1.2], opacity: 0.28 });
  }

  /** Hound `id` runs at what it was sent at, drawn at (x, z). Every frame of the run. */
  run(id: number, x: number, z: number, hidden: boolean, col: [RGB, RGB], hex: THREE.ColorRepresentation, time: number): void {
    let r = this.runs.get(id);
    if (!r) {
      const trail = streak(this.pal(col, hex), TRAIL.width, { taper: 0.7, gain: TRAIL.gain, headSoft: TRAIL.headSoft });
      this.kit.group.add(trail);
      this.runs.set(id, (r = { trail, x, z, run: 0, seen: true }));
    }
    const dx = x - r.x;
    const dz = z - r.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4) {
      r.run += d;
      this.dir.set(dx / d, 0, dz / d);
    }
    r.x = x;
    r.z = z;
    r.seen = true;
    r.trail.visible = !hidden && r.run > 0;
    aimLine(r.trail, this.head.set(x, TRAIL.y, z), this.dir, Math.min(r.run, TRAIL.len), r.run, time);
  }

  /** It pinned someone at (x, z). */
  pin(x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    flareAt(kit, tex().glow, x, 0.9, z, 2.4, 0.15, dim(hex));
    kit.flash(x, 1, z, hex, 20, 0.3);
    earthRing(kit, x, z, 0.3, 1.4, 0.3, this.pal(col, hex), 0.22, 0.7, 0.45);
    kit.particles.emit(x, 0.8, z, { n: 16, spd: 5, col: steel(col), col2: col[1], life: 0.3, size: 0.24, drag: 3 });
  }

  /** Unit `id`, drawn at (x, z), is rooted by the hound. Every frame of the root. */
  collar(id: number, x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number): void {
    let m = this.collars.get(id);
    if (!m) {
      const mesh = collar(this.pal(col, hex), COLLAR.r, COLLAR.n);
      this.kit.group.add(mesh);
      this.collars.set(id, (m = { mesh, t: 0, seen: true }));
    }
    m.t += dt;
    m.seen = true;
    m.mesh.position.set(x, 0.05, z);
    m.mesh.scale.setScalar((COLLAR.r + 0.3) * (1 + COLLAR.close * (1 - Math.min(1, m.t / COLLAR.bite))));
    setU(m.mesh, "uRot", m.t * COLLAR.spin);
    setU(m.mesh, "uA", COLLAR.a);
  }

  /** Unit `id`, drawn at (x, z), is revealed by the hound's scent, `left` of its seconds to go. Every frame of it. */
  column(id: number, x: number, z: number, left: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, time: number, dt: number): void {
    let m = this.columns.get(id);
    if (!m) {
      const mesh = pillar(this.pal(col, hex), COLUMN.r, COLUMN.h);
      this.kit.group.add(mesh);
      this.columns.set(id, (m = { mesh, t: 0, seen: true }));
    }
    m.t += dt;
    m.seen = true;
    m.mesh.position.set(x, 0, z);
    setU(m.mesh, "uA", COLUMN.a * Math.min(1, m.t / COLUMN.rise) * Math.min(1, left / COLUMN.fall));
    setU(m.mesh, "uTime", time);
  }

  /** Every frame, after the runs and marks: what was not drawn this frame has ended and fades. */
  frame(): void {
    const kit = this.kit;
    for (const [id, r] of this.runs) {
      if (r.seen) {
        r.seen = false;
        continue;
      }
      this.runs.delete(id);
      const tr = r.trail;
      kit.fade(tr, mats(tr), TRAIL.fade, (k) => {
        tr.material.uniforms.uFade!.value = 1 - k;
        tr.material.uniforms.uTime!.value = kit.time;
      });
    }
    for (const [map, dur] of [[this.collars, COLLAR.fade], [this.columns, 0.15]] as const) {
      for (const [id, m] of map) {
        if (m.seen) {
          m.seen = false;
          continue;
        }
        map.delete(id);
        const mesh = m.mesh;
        const u = (mesh.material as THREE.ShaderMaterial).uniforms;
        const a0 = u.uA!.value as number;
        kit.fade(mesh, mats(mesh), dur, (k) => (u.uA!.value = a0 * (1 - k)));
      }
    }
  }

  clear(): void {
    for (const r of this.runs.values()) {
      r.trail.removeFromParent();
      r.trail.material.dispose();
    }
    for (const map of [this.collars, this.columns]) {
      for (const m of map.values()) {
        m.mesh.removeFromParent();
        for (const mat of mats(m.mesh)) mat.dispose();
      }
      map.clear();
    }
    this.runs.clear();
  }
}
