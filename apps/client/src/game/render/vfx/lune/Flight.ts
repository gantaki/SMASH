// Flight lets her steer freely. Two revolving crescents lift with her feet, shedding silver
// motes that stay where she passed. No straight strip back to a take-off point through walls.
import { onField, stanceAbility, statusTime, type SimEvent } from "@smash/sim";
import { TAU } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { HeldLayers, layer, pose } from "../layer.ts";
import { SAT, SILVER, P1, dust, wave, easeOut } from "./parts.ts";
import { count, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const MOONS = /* glsl */ `
float glint(vec2 q) {
  q = abs(q);
  return soft(q.x + q.y + 22. * q.x * q.y, .135);
}
void main() {
  vec2 p = vP.xz;
  float r = length(p);
  // The displaced inner limb cuts two concave sails from the moon.
  float d = length(vec2(abs(p.x) + .23, p.y)) - .91;
  float outside = r - .84;
  float moon = smoothstep(-.03, .022, d) * (1. - smoothstep(-.027, .015, outside));
  float light = soft(outside, .056) * smoothstep(.01, .13, d);
  float orbit = soft(r - .67, .025) * smoothstep(.29, .68, abs(p.y));
  vec2 q = vec2(p.x, abs(p.y) - .68);
  float star = glint(q);
  float haze = soft(outside, .16) * abs(p.x) + soft(length(q), .24);
  vec3 col = mix(uShade, uBody, sat(.38 + moon * .55 + .38 * haze));
  col = mix(col, uHot, sat(light + star + .36 * moon));
  paint(col, .9 * moon + star + .62 * orbit + .37 * haze, .26 * haze + .22 * light + .46 * star);
}`;

export class Flight implements Part {
  private readonly moons: HeldLayers;
  constructor(private readonly kit: Kit) {
    this.moons = new HeldLayers(kit, () => layer(MOONS, [SAT.hot, SAT.main, SAT.deep]));
  }

  claims(e: SimEvent, c: FxCtx): boolean {
    return e.t === "status" && e.status === "hover" && kitHas(unitOf(c.state, e.unit), "mobility", "lune_flight");
  }

  event(e: SimEvent, c: FxCtx): void {
    if ((e.t !== "status" && e.t !== "statusEnd") || e.status !== "hover") return;
    const u = unitOf(c.state, e.unit);
    if (!kitHas(u, "mobility", "lune_flight") || !onField(u) || !c.seen(u.id, u.x, u.z)) return;
    const lift = e.t === "status";
    wave(this.kit, u.x, u.z, lift ? 0.28 : 1.42, lift ? 1.6 : 0.24, 0.32, 0.24, 0.48);
    dust(this.kit, u.x, 0.34, u.z, { n: 14, spd: 1.9, vy: lift ? 1.8 : 0.35, life: 0.55, col: SILVER });
  }

  frame(c: FxCtx, dt: number): void {
    for (const u of c.state.units) {
      if (!onField(u) || c.hidden.has(u.id)) continue;
      const a = stanceAbility(u, "hover");
      if (a?.vfx?.code !== "lune_flight") continue;
      const left = statusTime(u, "hover");
      const age = a.duration - left;
      const lift = easeOut(Math.min(age / 0.16, left / 0.2));
      const m = this.moons.draw(u.id);
      const p = c.pos(u);
      const angle = age * 2.45;
      pose(m, p.x, 0.13 + 0.55 * lift, p.z, 1.22 + 0.54 * lift, age, c.time, 0.36 + 0.64 * lift);
      m.rotation.set(0.15 * Math.sin(angle), angle, 0.16, "YXZ");
      const n = count(38, dt);
      for (let i = 0; i < n; i++) {
        const t = angle + (Math.random() < 0.5 ? 0 : TAU / 2);
        dust(this.kit, p.x + 1.16 * Math.cos(t), m.position.y, p.z - 1.16 * Math.sin(t), { life: 0.56, col: SILVER, col2: P1 });
      }
    }
    this.moons.endFrame();
  }

  clear(): void { this.moons.clear(); }
  warm(): void {
    this.moons.draw(0);
    wave(this.kit, 0, 0, 0.28, 1.6, 0.32, 0.24, 0.48);
  }
}
