// Pyra's Flame Shield (code effect `pyra_flame_shield`): the blast is a ring of low flames rushing out from her
// (light.ts `flameNova`); while the shield holds, a shell of heat stands around her, bright on its rim with flames
// licking up its lower half and embers turning around it; when the shield goes it bursts into sparks.

import type { RGB } from "../gfx.ts";
import { sparkStep, type Kit } from "./kit.ts";
import { heatShell, ringWave, type Shell } from "./light.ts";

/** The shell: radius (m) around her middle, how much taller than wide, the height of its middle (m). */
const SHELL = { radius: 1.25, tall: 1.15, height: 1.0 };
/** Seconds the shell takes to flare up. */
const RISE = 0.15;

interface Held {
  sparkPhase: number;
  shell: Shell;
  /** Seconds it has stood. */
  t: number;
  frame: number;
  x: number;
  z: number;
  col: [RGB, RGB];
}

export class FlameShield {
  private readonly held = new Map<number, Held>();
  private frame = 0;

  constructor(private readonly kit: Kit) {}

  /** Champion `id` at (x, z) holds the shield. Every frame while it does. */
  hold(id: number, x: number, z: number, col: [RGB, RGB], dt: number): void {
    let h = this.held.get(id);
    if (!h) {
      const shell = heatShell(col);
      shell.scale.set(SHELL.radius, SHELL.radius * SHELL.tall, SHELL.radius);
      this.kit.group.add(shell);
      this.held.set(id, (h = { shell, sparkPhase: 0.5, t: 0, frame: this.frame, x, z, col }));
    }
    h.t += dt;
    Object.assign(h, { frame: this.frame, x, z });
    const time = this.kit.time;
    h.shell.position.set(x, SHELL.height, z);
    const u = h.shell.material.uniforms;
    u.uTime!.value = time;
    u.uA!.value = Math.min(1, h.t / RISE) * (0.96 + 0.04 * Math.sin(time * 5));
    if (sparkStep(h, dt)) {
      for (const q of [time * 2.3, time * 2.3 + Math.PI]) {
        this.kit.particles.emit(x + Math.cos(q) * SHELL.radius, SHELL.height + Math.sin(time * 3 + q) * 0.4, z + Math.sin(q) * SHELL.radius, { spd: 0.2, vy: 0.6, col: [1, 0.95, 0.78], col2: col[0], life: 0.35, size: 0.3 });
      }
    }
  }

  /** Champion `id` went out of sight: its shell goes without bursting (the burst would say where it is). */
  forget(id: number): void {
    const h = this.held.get(id);
    if (!h) return;
    this.held.delete(id);
    this.drop(h);
  }

  /** After every frame's draws: a shell not held this frame has gone (broken or run out), and bursts. */
  endFrame(): void {
    for (const [id, h] of this.held) {
      if (h.frame === this.frame) continue;
      this.held.delete(id);
      this.drop(h);
      this.kit.particles.emit(h.x, SHELL.height, h.z, { n: 50, spd: 4, up: 0.6, col: [1, 0.95, 0.78], col2: h.col[0], life: 0.5, size: 0.35, drag: 2, jit: SHELL.radius * 1.3 });
      ringWave(this.kit, h.x, h.z, SHELL.radius * 0.8, SHELL.radius * 1.6, 0.3, h.col, 0.2, 0.7);
    }
    this.frame++;
  }

  private drop(h: Held): void {
    this.kit.group.remove(h.shell);
    h.shell.geometry.dispose();
    h.shell.material.dispose();
  }

  clear(): void {
    for (const h of this.held.values()) this.drop(h);
    this.held.clear();
  }
}
