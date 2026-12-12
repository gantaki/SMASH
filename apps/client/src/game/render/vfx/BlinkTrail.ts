// Pyra's Blink in flight (code effect `pyra_blink`, drawn beside the Spine flashes where she leaves and lands):
// three ribbons of fire braid along the jump, wound around its line and meeting at both ends. Their heads race from
// where she left to where she lands, then their tails are drawn in after her and fade. Embers fall along the path.
// Drawn as light (docs/VFX_GUIDE.md §0).

import * as THREE from "three";
import { TAU, rand, type RGB } from "../gfx.ts";
import type { Kit } from "./kit.ts";
import { aimRibbon, helixRibbon, ribbon } from "./light.ts";

/** Seconds: the heads crossing the jump, then the tails following them in. */
const TRAVEL = 0.12;
const FOLLOW = 0.34;
/** How high the braid runs (m): about her middle. */
const HEIGHT = 1.0;
/** The braid: how far out each ribbon winds at the middle of the jump (m), and how many turns over it. */
const AMP = 0.55;
const TWIST = 1.25;
/** Three ribbons, a little different in width, so the braid does not look stamped. */
const STRANDS = [{ width: 0.66, gain: 1.04 }, { width: 0.52, gain: 0.81 }, { width: 0.42, gain: 0.68 }];
/** The heads fade in over this many metres instead of ending in a hard edge. */
const HEAD_SOFT = 0.6;
/** Embers shed along the path, per metre of jump. */
const EMBERS = 4;

export class BlinkTrail {
  constructor(private readonly kit: Kit) {}

  /** The jump from (fx, fz) to (tx, tz). */
  play(fx: number, fz: number, tx: number, tz: number, col: [RGB, RGB]): void {
    const kit = this.kit;
    const from = new THREE.Vector3(fx, HEIGHT, fz);
    const dir = new THREE.Vector3(tx - fx, 0, tz - fz);
    const span = dir.length();
    if (span < 0.05) return;
    dir.divideScalar(span);
    const head = new THREE.Vector3();
    STRANDS.forEach(({ width, gain }, i) => {
      const r = ribbon(col, width, 0.45, gain, HEAD_SOFT);
      helixRibbon(r, from, span, AMP, (i / STRANDS.length) * TAU, TWIST);
      kit.fade(r, [r.material], TRAVEL + FOLLOW, (k) => {
        const t = k * (TRAVEL + FOLLOW);
        const reach = span * Math.min(1, t / TRAVEL);
        const follow = t < TRAVEL ? 0 : (t - TRAVEL) / FOLLOW;
        // Its tail is drawn in after it: the length shown shrinks to nothing at the landing.
        aimRibbon(r, head.copy(from).addScaledVector(dir, reach), dir, reach * (1 - follow), reach, kit.time);
        r.material.uniforms.uFade!.value = 1 - follow * follow;
      }, [r.geometry]);
    });
    const n = Math.ceil(span * EMBERS);
    for (let i = 0; i < n; i++) {
      const s = rand(0, span);
      kit.particles.emit(fx + dir.x * s, HEIGHT + rand(-0.3, 0.3), fz + dir.z * s, { spd: 0.6, vy: rand(0.5, 1.5), col: [1, 0.92, 0.7], col2: col[1], life: 0.45, size: 0.3, jit: 0.4, grav: 2 });
    }
  }
}
