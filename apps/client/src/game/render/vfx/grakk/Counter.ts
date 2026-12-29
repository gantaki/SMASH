// Grakk's Counter (a hybrid: the Spine stance and answer stay). For the stance a ward of gold plates stands round him,
// bright at its seams and rim, a soft light going slowly round it, a ring at his feet as it goes up. It is a whole dome:
// the sim's counter catches a direct hit from any side. When a hit is caught, every plate flares, the ward bursts in a
// ring of gold and sparks, and a gold cut flies to the attacker, a flare and sparks where it arrives (the Spine answer
// and the stun follow).

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { tex } from "../kit.ts";
import { earthRing, mats } from "../earth.ts";
import { flareAt } from "../light.ts";
import { aimLine, beam, dim, grakkPal, steel, ward } from "./parts.ts";

/** The ward's radius (m), how much taller than wide, its strength while held; seconds it takes to go up and to fade. */
const WARD = { r: 1.45, tall: 1.25, a: 0.35, rise: 0.12, fade: 0.15 };
/** How much brighter the ward stands with all it can store (Shield Wall's `stores`). */
const STORED = 1.3;
/** The burst: seconds, how much the ward swells as it bursts. */
const BURST = { dur: 0.25, swell: 1.2, a: 0.55, hit: 0.5 };
/** The cut: width (m), seconds it takes to reach the attacker, seconds it then fades. */
const CUT = { width: 0.5, reach: 0.12, fade: 0.3 };
interface Hold {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  t: number;
  seen: boolean;
}

export class Counter {
  private readonly holds = new Map<number, Hold>();

  constructor(private readonly kit: Kit) {}

  /** Unit `id` holds the stance, drawn at (x, z). Every frame of it. `stored` 0 to 1: how full what it stores is. */
  hold(id: number, x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, time: number, dt: number, stored = 0): void {
    const kit = this.kit;
    let h = this.holds.get(id);
    if (!h) {
      const pal = grakkPal(col, hex);
      const mesh = ward(pal);
      mesh.scale.set(WARD.r, WARD.r * WARD.tall, WARD.r);
      kit.group.add(mesh);
      this.holds.set(id, (h = { mesh, t: 0, seen: true }));
      earthRing(kit, x, z, 0.3, 1.5, 0.3, pal, 0.22, 0.7, 0.45);
      flareAt(kit, tex().glow, x, 1, z, 2, 0.15, dim(hex));
    }
    h.t += dt;
    h.seen = true;
    h.mesh.position.set(x, 0, z);
    const u = h.mesh.material.uniforms;
    u.uA!.value = Math.min(1, h.t / WARD.rise) * WARD.a * (1 + STORED * stored);
    u.uTime!.value = time;
  }

  /** The raised shield is down and leaves him what it stored: a ring closes on him, a flare at his chest. */
  bank(x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    earthRing(kit, x, z, 2.4, 0.7, 0.3, grakkPal(col, hex), 0.25, 0.8, 0.45);
    flareAt(kit, tex().glow, x, 1.1, z, 2.4, 0.18, dim(hex));
  }

  /** Unit `id`'s stance caught a hit from `by` (drawn at bx, bz): the ward bursts, a cut flies to the attacker. */
  trigger(id: number, x: number, z: number, bx: number, bz: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const pal = grakkPal(col, hex);
    const h = this.holds.get(id);
    if (h) {
      this.holds.delete(id);
      const m = h.mesh;
      kit.fade(m, mats(m), BURST.dur, (k) => {
        const u = m.material.uniforms;
        u.uA!.value = BURST.a * (1 - k);
        u.uHit!.value = BURST.hit * (1 - k);
        u.uTime!.value = kit.time;
        const s = WARD.r * (1 + k * BURST.swell);
        m.scale.set(s, WARD.tall * s, s);
      });
    }
    const dx = bx - x;
    const dz = bz - z;
    const d = Math.hypot(dx, dz) || 1;
    const nx = dx / d;
    const nz = dz / d;
    const ix = x + nx * 1.3;
    const iz = z + nz * 1.3;
    flareAt(kit, tex().glow, ix, 1.15, iz, 2.2, 0.15, dim(hex));
    earthRing(kit, x, z, 0.8, 3, 0.35, pal, 0.25, 0.45, 0.45);
    kit.particles.emit(ix, 1.15, iz, { n: 30, spd: 9, dx: nx, dz: nz, cone: 1.4, up: 0.4, vy: 1.5, col: steel(col), col2: col[1], life: 0.35, size: 0.22, drag: 3, grav: 6 });
    // The cut: from the ward's edge to the attacker, its head reaching them, then fading.
    const cut = beam(pal, CUT.width, { taper: 0.2, gain: 1 });
    const a = new THREE.Vector3(x + nx, 1.15, z + nz);
    const b = new THREE.Vector3(bx - nx * 0.3, 1.15, bz - nz * 0.3);
    const dir = new THREE.Vector3(nx, 0, nz);
    const head = new THREE.Vector3();
    const total = CUT.reach + CUT.fade;
    let arrived = false;
    kit.fade(cut, mats(cut), total, (k) => {
      const t = k * total;
      const r = Math.min(1, t / CUT.reach);
      head.copy(a).lerp(b, r);
      aimLine(cut, head, dir, a.distanceTo(head), 0, kit.time);
      cut.material.uniforms.uFade!.value = t < CUT.reach ? 1 : Math.max(0, 1 - (t - CUT.reach) / CUT.fade);
      if (r >= 1 && !arrived) {
        arrived = true;
        flareAt(kit, tex().glow, bx, 1.2, bz, 2.6, 0.16, dim(hex));
        kit.particles.emit(bx, 1.2, bz, { n: 20, spd: 7, dx: nx, dz: nz, cone: 1, up: 0.4, vy: 1.5, col: steel(col), col2: col[1], life: 0.35, size: 0.22, drag: 3, grav: 6 });
      }
    });
  }

  /** Every frame, after the stances: a stance not held this frame ran out, its ward fades. */
  frame(): void {
    const kit = this.kit;
    for (const [id, h] of this.holds) {
      if (h.seen) {
        h.seen = false;
        continue;
      }
      this.holds.delete(id);
      const m = h.mesh;
      const a0 = m.material.uniforms.uA!.value as number;
      kit.fade(m, mats(m), WARD.fade, (k) => (m.material.uniforms.uA!.value = a0 * (1 - k)));
    }
  }

  clear(): void {
    for (const h of this.holds.values()) {
      h.mesh.removeFromParent();
      h.mesh.material.dispose();
    }
    this.holds.clear();
  }
}
