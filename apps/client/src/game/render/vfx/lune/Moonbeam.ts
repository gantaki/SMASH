// A silver cone descending onto a pool of light. The zones persist independently of the hidden caster.
import { moonlight } from "./Moonlight.ts";
import { spotlightBlink, spotlightOpacity } from "@smash/sim";
import type { SimEvent } from "@smash/sim";
import type { FxCtx } from "../kits.ts";
import { codeOf, count, type Kit, type Part } from "./own.ts";
import { drop, dust, SILVER, type Fm } from "./parts.ts";
import { TAU, rand } from "../../gfx.ts";

const CODE = "lune_moonbeam";

export class Moonbeam implements Part {
  private readonly beams = new Map<number, { cone: Fm; floor: Fm; seen: boolean }>();
  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent): boolean {
    return (e.t === "zoneSpawn" || e.t === "abilityFire") && codeOf(e.abilityId) === CODE;
  }

  private draw(id: number, x: number, z: number, radius: number, alpha: number, time: number, dt: number, pulse = 0): void {
    let beam = this.beams.get(id);
    if (!beam) {
      const cone = moonlight("beam");
      const floor = moonlight("pool");
      floor.scale.setScalar(radius);
      this.kit.group.add(cone, floor);
      beam = { cone, floor, seen: true };
      this.beams.set(id, beam);
    }
    beam.seen = true;
    const { cone, floor } = beam;
    cone.position.set(x, 0, z);
    cone.scale.set(radius, 7, radius);
    cone.material.uniforms.uTime!.value = time;
    cone.material.uniforms.uA!.value = alpha;
    floor.material.uniforms.uPhase!.value = pulse;
    floor.position.set(x, 0.04, z);
    floor.material.uniforms.uA!.value = alpha;
    floor.material.uniforms.uTime!.value = time;
    for (let i = count(25 * alpha, dt); i > 0; i--) {
      const a = rand(0, TAU);
      const r = rand(0.1, 0.7) * radius;
      dust(this.kit, x + r * Math.cos(a), rand(1, 3), z + r * Math.sin(a), { spd: 0, vy: -1.5, life: 0.65, size: 0.11, col: SILVER });
    }
  }

  frame(c: FxCtx, dt: number): void {
    for (const u of c.state.units) {
      if (u.kind !== "champion" || !u.cast || c.hidden.has(u.id)) continue;
      const a = spotlightBlink(u);
      if (a?.vfx?.code !== CODE || !a.spotlight) continue;
      const p = c.pos(u);
      this.draw(-1 - u.id, p.x, p.z, a.spotlight.radius, 1 - spotlightOpacity(u), c.time, dt);
    }
    for (const z of c.state.zones) {
      if (codeOf(z.abilityId) !== CODE) continue;
      const age = (z.duration - z.time) % z.tickInterval;
      const alpha = Math.min(1, z.time / 0.18) * (0.74 + 0.26 * Math.exp(-8 * age));
      this.draw(z.id, z.x, z.z, z.radius, alpha, c.time, dt, age / z.tickInterval);
    }
    for (const [id, beam] of this.beams) {
      if (beam.seen) beam.seen = false;
      else {
        drop(beam.cone);
        drop(beam.floor);
        this.beams.delete(id);
      }
    }
  }

  clear(): void {
    for (const { cone, floor } of this.beams.values()) { drop(cone); drop(floor); }
    this.beams.clear();
  }

  warm(): void { this.draw(0, 0, 0, 1, 1, 0, 0); }
}
