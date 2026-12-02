// Tumble (Space). The view curls him up and tumbles the body; here the light around it. Through the spin a venom whirl
// turns under him, faster as it builds, sparks fly off the quills along the way it turns, and a pale shell of guard
// (the `guard` status) closes round the ball. Off he goes: a ring and dust where he leaves, the shell held all along,
// bone grit kicked up under the ball. No trail follows him: a strip dragged behind a moving body reads as a sticker.
// The first foe in his way: a big glint and a ring. A curled Hoglet he rolls into is sent off with a flare.

import * as THREE from "three";
import type { RollAbility } from "@smash/content";
import type { ChampionUnit, Unit } from "@smash/sim";
import { dust, dustRing } from "../earth.ts";
import type { FxCtx } from "../kits.ts";
import { disposeMesh, flare, flash, glint, glow, ringWave, setU, shellMesh, splinters, vortexMesh, type Q } from "./parts.ts";
import type { FloorMesh } from "../earth.ts";

/** The whirl under the spin: radius (m), its arms, twist, turn speed, eye; strength at the end of the spin. */
const WHIRL = { r: 1.5, arms: 3, twist: 1.6, spin: 7, eye: 0.3, a: 0.22 };
/** Seconds the whirl takes to go once he rolls, the shell once he stops. */
const WHIRL_OUT = 0.2;
const SHELL_OUT = 0.08;
/** The shell of guard: radius (m), the height of its centre (the middle of the curled body), strength spinning, rolling. */
const SHELL = { r: 1.0, y: 0.95, spin: 0.14, roll: 0.24 };
/** Sparks off the quills through the spin: a frame's worth, how far out (m), how fast at the end of the spin. */
const SPARKS = { n: 2, r: 1.1, spd: [3, 5] as const };
/** The ball's glow, spinning up (lamp intensity): from, plus at the end. */
const GLOW = { from: 4, add: 8 };
/** Bone grit kicked up under the rolling ball a frame, the chance a frame of a puff of dust. */
const GRIT = { n: 2, dust: 0.3 };

interface Roll {
  whirl: FloorMesh;
  shell: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  /** Seconds since it began to roll (-1 spinning), since it was over (-1 while it lasts). */
  rolled: number;
  gone: number;
  x: number;
  z: number;
}

export class Tumble {
  private readonly rolls = new Map<number, Roll>();

  constructor(private readonly q: Q) {}

  /** Off he goes from (x, z): a ring and dust, a flash. */
  go(x: number, z: number): void {
    const { kit, pal } = this.q;
    ringWave(kit, pal, x, z, 0.4, 1.8, 0.3, 0.2, 0.8);
    dustRing(kit, x, z, 0.6, 7, { speed: 2.5, opacity: 0.28, life: 0.8, size: [0.5, 1.3] });
    flash(kit, pal, x, 0.8, z, 30, 0.2);
  }

  /** He ran into `t`: a big glint where they met, a ring. */
  hit(t: Unit, x: number, z: number): void {
    const { kit, pal } = this.q;
    const d = Math.hypot(t.x - x, t.z - z) || 1;
    const dx = (t.x - x) / d;
    const dz = (t.z - z) / d;
    glint(kit, pal, t.x - dx * t.radius * 0.6, 0.8, t.z - dz * t.radius * 0.6, dx, dz, true);
    ringWave(kit, pal, t.x, t.z, 0.3, 1.5, 0.3, 0.18, 0.8);
  }

  /** The roll is over at (x, z). */
  end(x: number, z: number): void {
    dustRing(this.q.kit, x, z, 0.5, 6, { speed: 2, opacity: 0.25, life: 0.7, size: [0.5, 1.2] });
  }

  /** His curled Hoglet at (x, z) is knocked on along (dx, dz). */
  launch(x: number, z: number, dx: number, dz: number): void {
    const { kit, pal } = this.q;
    flare(kit, pal, x, 0.6, z, 1.8, 0.14);
    flash(kit, pal, x, 0.6, z, 50, 0.22);
    ringWave(kit, pal, x, z, 0.3, 1.3, 0.25, 0.16, 0.7);
    splinters(kit, pal, x, 0.6, z, 10, dx, dz, 6, 0.8);
  }

  /** Every frame: the whirl, the shell, the sparks and the grit of each of his rolls. */
  frame(c: FxCtx, dt: number, mine: (u: ChampionUnit) => RollAbility | undefined): void {
    const { kit, pal } = this.q;
    const live = new Set<number>();
    for (const u of c.state.units) {
      if (u.kind !== "champion" || u.dead || !u.roll) continue;
      const a = mine(u);
      if (!a) continue;
      live.add(u.id);
      const p = c.pos(u);
      let r = this.rolls.get(u.id);
      if (!r) {
        const whirl = vortexMesh(pal, WHIRL.r, WHIRL);
        const shell = shellMesh(pal);
        shell.scale.setScalar(SHELL.r);
        kit.group.add(whirl, shell);
        r = { whirl, shell, rolled: -1, gone: -1, x: p.x, z: p.z };
        this.rolls.set(u.id, r);
      }
      const hidden = c.hidden.has(u.id);
      r.whirl.visible = r.shell.visible = !hidden;
      const spin = u.roll.phase === "spin";
      const k = spin ? Math.min(1, Math.max(0, 1 - u.roll.time / a.windup)) : 1;
      if (!spin) r.rolled = r.rolled < 0 ? 0 : r.rolled + dt;
      // The whirl stays where the spin was.
      if (spin) r.whirl.position.set(p.x, 0.04, p.z);
      setU(r.whirl, "uTime", c.time);
      setU(r.whirl, "uA", spin ? WHIRL.a * k : WHIRL.a * Math.max(0, 1 - r.rolled / WHIRL_OUT));
      r.shell.position.set(p.x, SHELL.y, p.z);
      setU(r.shell, "uA", spin ? SHELL.spin * (1 - (1 - k) ** 2) : SHELL.roll);
      r.x = p.x;
      r.z = p.z;
      if (hidden || dt <= 0) continue;
      if (spin) {
        for (let i = 0; i < SPARKS.n; i++) {
          const ang = Math.random() * Math.PI * 2;
          kit.particles.emit(p.x + Math.cos(ang) * SPARKS.r, 0.3 + Math.random() * 0.8, p.z + Math.sin(ang) * SPARKS.r, {
            spd: SPARKS.spd[0] + SPARKS.spd[1] * k,
            dx: -Math.sin(ang),
            dz: Math.cos(ang),
            cone: 0.1,
            col: pal.hot,
            col2: pal.main,
            life: 0.25,
            size: 0.18,
            drag: 3,
          });
        }
        glow(kit, pal, p.x, 1, p.z, GLOW.from + GLOW.add * k);
      } else {
        const sp = Math.hypot(u.roll.vx, u.roll.vz) || 1;
        const bx = p.x - (u.roll.vx / sp) * 0.4;
        const bz = p.z - (u.roll.vz / sp) * 0.4;
        kit.particles.emit(bx, 0.1, bz, { n: GRIT.n, spd: 2, up: 0.6, col: pal.bone, col2: pal.main, life: 0.3, size: 0.18, jit: 0.5 });
        if (Math.random() < GRIT.dust) dust(kit, bx + (Math.random() - 0.5) * 0.6, 0.3, bz, new THREE.Vector3(-u.roll.vx * 0.05, 0.6, -u.roll.vz * 0.05), 0.6, 0.4, 1, 0.22);
      }
    }
    for (const [id, r] of this.rolls) {
      if (live.has(id)) continue;
      r.gone = r.gone < 0 ? 0 : r.gone + dt;
      setU(r.shell, "uA", SHELL.roll * Math.max(0, 1 - r.gone / SHELL_OUT));
      setU(r.whirl, "uA", 0);
      if (r.gone >= SHELL_OUT) {
        disposeMesh(r.whirl);
        disposeMesh(r.shell);
        this.rolls.delete(id);
      }
    }
  }

  clear(): void {
    for (const r of this.rolls.values()) {
      disposeMesh(r.whirl);
      disposeMesh(r.shell);
    }
    this.rolls.clear();
  }

  /** Builds one of each (warm-up). */
  warm(x: number, z: number): void {
    const { kit, pal } = this.q;
    const whirl = vortexMesh(pal, WHIRL.r, WHIRL);
    const shell = shellMesh(pal);
    whirl.position.set(x, 0.04, z);
    shell.position.set(x, SHELL.y, z);
    kit.group.add(whirl, shell);
    this.go(x, z);
    this.end(x, z);
    this.launch(x, z, 0, 1);
  }
}
