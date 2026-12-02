// Every quill of his kit in flight (Quill Spray, Long Quill, the Bristle's answers, Quillburst and the Hoglet's echo):
// the view draws the quill itself (Fx.makeProjectile, `shape: "quill"`); here a thin tracer of venom light trails it,
// short and fast, and catches up once it stops. Where it strikes: a glint of venom, bone splinters, motes; a heavy quill
// lights the lamp. One instanced draw for every tracer at once (parts.ts QuillSet).

import * as THREE from "three";
import type { Projectile, SimEvent } from "@smash/sim";
import { CATCH_UP, glint, motes, type Q } from "./parts.ts";

/** A tracer is this many times its quill's length, at most this long (m). */
const TRAIL = { perLen: 1.8, max: 2.6 };
/** The width of a quill's tracer: 1 for the spray's thin quill (its thickness), the heaviest at most this. */
const WIDTH = { per: 0.065, max: 1.8 };
/** Quills of a volley that shares its targets (a ring of sixteen, the echo): each tracer dimmer and thinner. */
const VOLLEY = { fade: 0.65, width: 0.8 };
/** The height quills fly at (the view's projectile height). */
const Y = 1.15;

interface Flying {
  x: number;
  z: number;
  dx: number;
  dz: number;
  len: number;
  tl: number;
  w: number;
  fade: number;
  dist: number;
  heavy: boolean;
  /** The frame it was last drawn in. */
  seen: number;
}

interface Fading {
  head: THREE.Vector3;
  dir: THREE.Vector3;
  len: number;
  w: number;
  fade: number;
  t0: number;
}

const _h = new THREE.Vector3();
const _d = new THREE.Vector3();

export class Flight {
  private readonly flying = new Map<number, Flying>();
  private readonly fading: Fading[] = [];
  private frameNo = 0;

  constructor(private readonly q: Q) {}

  /** A quill of his in flight, drawn at (x, z), along (dx, dz): its tracer this frame. */
  fly(p: Projectile, x: number, z: number, dx: number, dz: number): void {
    let f = this.flying.get(p.id);
    if (!f) {
      const len = p.visual.length ?? 1;
      const volley = p.volley >= 0;
      f = {
        x,
        z,
        dx,
        dz,
        len,
        tl: Math.min(TRAIL.max, len * TRAIL.perLen),
        w: Math.min(WIDTH.max, p.visual.size / WIDTH.per) * (volley ? VOLLEY.width : 1),
        fade: volley ? VOLLEY.fade : 1,
        dist: 0,
        heavy: !!p.visual.heavy,
        seen: 0,
      };
      this.flying.set(p.id, f);
    }
    Object.assign(f, { x, z, dx, dz, dist: p.dist, seen: this.frameNo });
    // The view's quill is centred on the projectile, its root half a length behind: the tracer starts inside its root.
    _d.set(dx, 0, dz);
    _h.set(x, Y, z).addScaledVector(_d, -f.len * 0.35);
    this.q.qs.trail(_h, _d, Math.min(f.dist, f.tl), f.fade, f.w);
  }

  /** A quill of his ended: a glint where it struck, a few motes where it fell short. */
  end(e: Extract<SimEvent, { t: "projectileEnd" }>): void {
    const f = this.flying.get(e.id);
    const dx = f?.dx ?? 0;
    const dz = f?.dz ?? 1;
    const { kit, pal } = this.q;
    if (e.reason === "hit") glint(kit, pal, e.x, Y, e.z, dx, dz, e.heavy);
    else if (e.reason === "blocked") glint(kit, pal, e.x, Y, e.z, dx, dz, false);
    else motes(kit, pal, e.x, Y, e.z, 2, 0.6, 0.25);
  }

  /** After the frame's flights: a quill no longer flying leaves its tracer to catch up; the fading ones drawn. */
  frame(): void {
    for (const [id, f] of this.flying) {
      if (f.seen === this.frameNo) continue;
      this.flying.delete(id);
      const dir = new THREE.Vector3(f.dx, 0, f.dz);
      this.fading.push({ head: new THREE.Vector3(f.x, Y, f.z).addScaledVector(dir, -f.len * 0.35), dir, len: Math.min(f.dist, f.tl), w: f.w, fade: f.fade, t0: this.q.t });
    }
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const f = this.fading[i]!;
      const k = (this.q.t - f.t0) / CATCH_UP;
      if (k >= 1) this.fading.splice(i, 1);
      else this.q.qs.trail(f.head, f.dir, f.len * (1 - k), f.fade * (1 - k), f.w);
    }
    this.frameNo++;
  }

  clear(): void {
    this.flying.clear();
    this.fading.length = 0;
  }
}
