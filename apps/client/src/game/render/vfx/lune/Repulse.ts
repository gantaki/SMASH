import { moonlight } from "./Moonlight.ts";
// Repulse: moonlight bursting at a point (a ground circle: its closing ring is the telegraph). As it goes off, a low
// smooth wall of tide rushes out from that point to the burst's edge, two rings run on the floor and silver dust
// flies out: the tide going out, where she put it.

import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import type { SimEvent } from "@smash/sim";
import { GLOW, GLOWS, P1, WHITE, flare, mats, set, ringWall, setRing, stain, wave, easeOut3 } from "./parts.ts";
import { codeOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_repulse";
/** The tide's wall: height (m), steps marched, its run out and its whole life (s), width and gain. */
const WALL = { h: 0.85, steps: 26, out: 0.22, life: 0.4, w: 0.35, gain: 0.3 };

export class Repulse implements Part {
  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent): boolean {
    return (e.t === "groundSpawn" || e.t === "groundBurst") && codeOf(e.abilityId) === CODE;
  }

  event(e: SimEvent, c: FxCtx): void {
    if (e.t === "groundSpawn" && codeOf(e.abilityId) === CODE) wave(this.kit, e.x, e.z, .25, e.radius, .28, .14, .48);
    if (e.t === "groundBurst" && codeOf(e.abilityId) === CODE) this.blast(e.x, e.z, e.radius, c.time);
  }

  /** The tide rushing out from (x, z) to `radius`. A damaging blast: never hidden. */
  private blast(x: number, z: number, radius: number, time: number): void {
    const kit = this.kit;
    const pulse = moonlight("burst");
    pulse.position.set(x, 0.07, z);
    pulse.scale.setScalar(radius);
    kit.fade(pulse, mats(pulse), WALL.life, (k) => {
      set(pulse, "uPhase", 0.15 + 0.78 * easeOut3(k * WALL.life / WALL.out));
      set(pulse, "uA", Math.min(1, (1 - k) * 1.8));
      set(pulse, "uTime", time + k * WALL.life);
    });
    const w = ringWall(radius + 0.6, WALL.h, WALL.steps, { rough: 0.5, rise: 1.2, pal: GLOWS });
    w.position.set(x, 0, z);
    kit.fade(w, mats(w), WALL.life, (k) => {
      const s = k * WALL.life;
      setRing(w, 0.6 + (radius - 0.5) * easeOut3(s / WALL.out), Math.max(0, 1 - s / WALL.life) ** 0.7, WALL.w, WALL.gain, time + s);
    }, [w.geometry]);
    flare(kit, x, 1.0, z, 2.0, 0.15, GLOW.main);
    wave(kit, x, z, 0.4, radius + 0.2, 0.3, 0.3, 0.6, GLOWS);
    wave(kit, x, z, 0.3, radius * 0.73, 0.4, 0.2, 0.35);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU;
      kit.particles.emit(x + Math.cos(a) * 0.6, rand(0.3, 1.2), z + Math.sin(a) * 0.6, { spd: 9, dx: Math.cos(a), dz: Math.sin(a), cone: 0.1, col: WHITE, col2: P1, life: 0.35, size: 0.18, drag: 3.5 });
    }
    stain(kit, x, z, radius + 0.1, 0.5, 0.18);
  }

  frame(): void {}

  clear(): void {}

  warm(c: FxCtx): void {
    this.blast(0, 0, 3, c.time);
  }
}
