// Long Quill (RMB), and every slam his quills drive in. Through the wind-up the long quill is held back over the paw,
// its tip lighting and dripping venom; the release flares. Its tracer and its glint are Flight.ts's.
// A foe thrown into something solid by one of his blows (the `slam` event that drives his stuck quills in): the quill
// is nailed through them into the wall, venom veins spread through the stone from the point, chips and dust fly, and
// each quill that was stuck in them flares as it is driven in. The nail stays for as long as they are stunned and
// then sinks into the stone.

import * as THREE from "three";
import type { ProjectileAbility } from "@smash/content";
import { hasStatus, type SimEvent, type Unit } from "@smash/sim";
import { chipMaterial, chips, dustRing } from "../earth.ts";
import type { FxCtx } from "../kits.ts";
import { flare, flash, glow, motes, paw, ringWave, splinters, veins, type Q } from "./parts.ts";

/** The held quill: how high over the paw, how far it is drawn back over the wind-up (m); the tip's glow; drip chance. */
const HOLD = { up: 0.45, rise: 0.1, back: 0.1, draw: 0.35, glow: 10, drip: [0.3, 0.5] as const };
/** Seconds: veins in the stone fade over; the nail sinks in once the stun is over; the longest it is held. */
const VEINS = { dur: 1.1, peak: 1.5 };
const NAIL = { sink: 0.15, longest: 4 };
/** The nail: its root stands this far (m) out of the body on the thrower's side, so it reads; its point this deep in the wall; the height it is driven in at. */
const NAIL_OUT = 0.4;
const NAIL_DEPTH = 0.15;
const NAIL_Y = 1.2;
/** A blow remembered for the slam it may cause: seconds it is good for. */
const BLOW_LIFE = 1.5;

interface Nail {
  unit: number;
  tip: THREE.Vector3;
  dir: THREE.Vector3;
  len: number;
  r: number;
  t0: number;
  /** When it began to sink (the clock), or -1 while it holds. */
  sinkT: number;
}

const _c = new THREE.Vector3();
const _d = new THREE.Vector3();

export class LongQuill {
  /** The way each unit was last struck by him: where a slam throws it. */
  private readonly blows = new Map<number, { dx: number; dz: number; t: number }>();
  private readonly nails: Nail[] = [];

  constructor(private readonly q: Q) {}

  /** The wind-up, `k` filled, drawn at (x, z) aiming (dx, dz). */
  cast(a: ProjectileAbility, x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    const { kit, pal, qs } = this.q;
    const len = a.visual.length ?? 1.5;
    const draw = 1 - (1 - k) ** 2;
    const tip = paw(x, z, dx, dz, 1.15 + HOLD.up + HOLD.rise * k).addScaledVector(_d.set(dx, 0, dz), -(HOLD.back + HOLD.draw * draw));
    qs.quill(_c.copy(tip).addScaledVector(_d, -len / 2), _d, len, a.visual.size);
    glow(kit, pal, tip.x, tip.y, tip.z, HOLD.glow * k);
    if (dt > 0 && Math.random() < HOLD.drip[0] + HOLD.drip[1] * k) kit.particles.emit(tip.x, tip.y, tip.z, { spd: 0.2, vy: -0.6, col: pal.hot, col2: pal.main, life: 0.35, size: 0.18 + 0.12 * k, grav: 5 });
  }

  /** The release, from (x, z) toward (dx, dz). */
  fire(x: number, z: number, dx: number, dz: number): void {
    const { kit, pal } = this.q;
    const hand = paw(x, z, dx, dz);
    flare(kit, pal, hand.x, hand.y, hand.z, 1.4, 0.12);
    flash(kit, pal, hand.x, hand.y, hand.z, 50, 0.22);
  }

  /** A blow of his landed on a unit (a damage event he is credited with): which way it throws. */
  blow(e: Extract<SimEvent, { t: "damage" }>): void {
    if (e.fromX === undefined || e.fromZ === undefined) return;
    const dx = e.x - e.fromX;
    const dz = e.z - e.fromZ;
    const d = Math.hypot(dx, dz);
    if (d > 1e-3) this.blows.set(e.target, { dx: dx / d, dz: dz / d, t: this.q.t });
  }

  /** The way unit `id` was thrown by his last blow, if it is recent. */
  thrown(id: number): { dx: number; dz: number } | undefined {
    const b = this.blows.get(id);
    return b && this.q.t - b.t < BLOW_LIFE ? b : undefined;
  }

  /** Unit `u` was slammed into something solid along (dx, dz), `stacks` of his quills driven in; `nail`: the quill's length and thickness. */
  slam(u: Unit, x: number, z: number, dx: number, dz: number, stacks: number, nail: { len: number; r: number }): void {
    const { kit, pal } = this.q;
    const face = new THREE.Vector3(x + dx * u.radius, NAIL_Y, z + dz * u.radius);
    veins(kit, pal, _c.copy(face).addScaledVector(_d.set(dx, 0, dz), -0.03), -dx, -dz, VEINS.dur, VEINS.peak);
    flash(kit, pal, face.x - dx * 0.6, face.y, face.z - dz * 0.6, 55, 0.3);
    flare(kit, pal, face.x - dx * 0.2, face.y, face.z - dz * 0.2, 1.3, 0.18);
    splinters(kit, pal, face.x - dx * 0.3, face.y, face.z - dz * 0.3, 16, -dx, -dz, 6, 1.4);
    chips(kit, face.x - dx * 0.3, face.y, face.z - dz * 0.3, 6, chipMaterial(), { dir: new THREE.Vector3(-dx, 0, -dz), cone: 0.9, speed: [2, 5], up: [3, 6], size: [0.07, 0.15], life: [0.6, 0.9] });
    dustRing(kit, face.x - dx * 0.4, face.z - dz * 0.4, 0.4, 5, { speed: 1.6, opacity: 0.25, life: 0.8, size: [0.5, 1.2] });
    ringWave(kit, pal, x, z, 0.4, 1.6, 0.3, 0.18, 0.7);
    this.driven(u, x, z, stacks);
    // A body wider than the quill is long would swallow it: the nail is drawn as long as it takes to come out.
    const len = Math.max(nail.len, 2 * u.radius + NAIL_DEPTH + NAIL_OUT);
    this.nails.push({ unit: u.id, tip: face.clone().addScaledVector(_d.set(dx, 0, dz), NAIL_DEPTH), dir: new THREE.Vector3(dx, 0, dz), len, r: nail.r, t0: this.q.t, sinkT: -1 });
  }

  /** His quills stuck in unit `u` are driven in: one flare each about its chest, motes. */
  driven(u: Unit, x: number, z: number, stacks: number): void {
    const { kit, pal } = this.q;
    for (let i = 0; i < stacks; i++) {
      const a = (i / Math.max(1, stacks)) * Math.PI * 2 + u.face;
      const px = x + Math.sin(a) * u.radius * 0.45;
      const pz = z + Math.cos(a) * u.radius * 0.45;
      const py = 1.0 + 0.25 * ((i * 0.37) % 1);
      flare(kit, pal, px, py, pz, 1.2, 0.18);
      motes(kit, pal, px, py, pz, 5, 2);
    }
  }

  /** Every frame: the nails, held while their unit is stunned, then sinking into the stone. */
  frame(c: FxCtx): void {
    const { qs } = this.q;
    for (let i = this.nails.length - 1; i >= 0; i--) {
      const n = this.nails[i]!;
      const u = c.state.units.find((o) => o.id === n.unit);
      const held = !!u && !u.dead && hasStatus(u, "stun") && this.q.t - n.t0 < NAIL.longest;
      if (!held && n.sinkT < 0) n.sinkT = this.q.t;
      const k = n.sinkT < 0 ? 0 : (this.q.t - n.sinkT) / NAIL.sink;
      if (k >= 1) {
        this.nails.splice(i, 1);
        continue;
      }
      if (u && c.hidden.has(u.id)) continue;
      // Driven in point first: what is left of it sticks out of the wall back through the body.
      qs.quill(_c.copy(n.tip).addScaledVector(n.dir, -n.len / 2 + n.len * 0.9 * k), n.dir, n.len, n.r);
    }
  }

  clear(): void {
    this.blows.clear();
    this.nails.length = 0;
  }
}
