import * as THREE from "three";
import { onField, stanceAbility, unitById, type SimEvent } from "@smash/sim";
import { share } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { HeldLayers, layer, pose } from "../layer.ts";
import { V, type Engine } from "./engine.ts";

// Open cylinder. The visible arc is clipped to the live stance. No extra floor
// sector: the common block telegraph in Fx already supplies that information.
const shell = share(new THREE.CylinderGeometry(1, 1, 1.7, 32, 1, true, -Math.PI / 2, Math.PI));
const WAX = /* glsl */ `
uniform float uHalf;
void main() {
  float a = atan(vP.x, vP.z) / uHalf;
  float y = vP.y;
  float bead = pow(.5 + .5 * cos(19. * a + .5 * sin(7. * a)), 4.);
  float lower = -.37 - bead * (.29 + .08 * sin(uTime * 3. + a * 8.));
  float top = .42 + .21 * pow(1. - sat(abs(a)), 3.);
  float edge = min(1. - abs(a), min(y - lower, top - y));
  if (edge < 0.) discard;
  float rim = soft(edge, .082);
  float stamp = length(vec2(a * 1.16, y));
  float gold = stroke(stamp - .28, .027);
  float wick = stroke(a, .032) * soft(y, .26);
  float shine = sat(gold + wick + rim + .32 * soft(y - top + .12, .09));
  vec3 wax = mix(uBody, uHot, sat(.59 + .32 * y + shine));
  wax = mix(wax, uShade, (1. - smoothstep(.24,.28,stamp)) * (1. - wick));
  paint(wax, sat(.51 + shine + .46 * soft(stamp,.58)), .37 * shine);
}`;
function build() {
  const m = layer(WAX, ["#fff7d8", "#ffa637", "#8f321c"], shell);
  m.material.side = THREE.DoubleSide;
  m.material.forceSinglePass = true;
  m.material.uniforms.uHalf = { value: 1 };
  return m;
}
type Block = Extract<SimEvent, { t: "shieldBlock" }>;

export class Seal {
  private readonly arcs: HeldLayers;
  constructor(private readonly engine: Engine) { this.arcs = new HeldLayers(engine.kit, build); }

  block(e: Block, c: FxCtx): void {
    const u = unitById(c.state, e.unit);
    if (u?.kind !== "champion" || u.champion !== "wick" || !c.seen(u.id, u.x, u.z)) return;
    const by = unitById(c.state, e.attacker);
    const angle = by && c.seen(by.id, by.x, by.z) ? Math.atan2(by.x - u.x, by.z - u.z) : u.face;
    const normal = V(Math.sin(angle), 0, Math.cos(angle));
    const hit = V(u.x, 1.13, u.z).addScaledVector(normal, 1.1);
    this.engine.pop(hit, .66, .21, { hot: 1 });
    this.engine.ember(hit, e.blow ? 9 : 5, { away: normal });
    for (const i of [-1, 0, 1]) this.engine.fling(hit, V(normal.x - i * normal.z, 1.8 + i * .65, normal.z + i * normal.x), .094);
  }

  frame(c: FxCtx): void {
    for (const u of c.state.units) {
      if (u.kind !== "champion" || u.champion !== "wick" || !onField(u) || c.hidden.has(u.id)) continue;
      const block = stanceAbility(u, "block");
      if (!block) continue;
      const m = this.arcs.draw(u.id);
      const at = c.pos(u);
      m.material.uniforms.uHalf!.value = block.halfAngleDeg * Math.PI / 180;
      m.rotation.y = u.face;
      pose(m, at.x, 1.05, at.z, u.radius + .42, 0, c.time);
    }
    this.arcs.endFrame();
  }
  clear(): void { this.arcs.clear(); }
  warm(): void { this.engine.kit.group.add(build()); }
}
