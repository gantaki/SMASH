// The two hits of Aria happen on the same tick. Show the full stave immediately,
// then send a highlight along it toward the champion who received the second hit.
import type { SimEvent } from "@smash/sim";
import type { FxCtx } from "../kits.ts";
import { layer } from "../layer.ts";

const STAVE = /* glsl */ `
void main() {
  float t = vP.z * .5 + .5;
  float x = vP.x - sin(3.141593 * t) * .48;
  float gate = smoothstep(.0,.13,min(t,1. - t));
  float staff = stroke(min(abs(x), abs(abs(x) - .21)), .028);
  float note = soft(length(vec2(x, 8. * (t - uAge))), .29);
  float light = soft(x, .45) * soft(t - uAge, .33);
  float op = sat(.83 * staff + note + .33 * light) * gate;
  paint(mix(uBody, uHot, sat(light + note)), op, (.25 * staff + .66 * light + note) * gate);
}`;

function stave(ally: boolean) {
  const m = layer(STAVE, ally ? ["#ffffe1", "#4ceac5", "#225757"] : ["#fff4ca", "#ca8aff", "#532e86"]);
  m.renderOrder = 4;
  return m;
}

export function jump(e: Extract<SimEvent, { t: "shotJump" }>, c: FxCtx): void {
  const endpoint = (id: number) => {
    if (id === -1) return c.state.orb;
    const u = c.state.units.find(unit => unit.id === id);
    if (u && !c.hidden.has(id) && c.seen(id, u.x, u.z)) return c.pos(u);
  };
  const from = endpoint(e.from), to = endpoint(e.to);
  if (!from || !to) return;
  const dx = to.x - from.x, dz = to.z - from.z, len = Math.hypot(dx, dz);
  if (len < .4) return;
  const m = stave(e.ally);
  m.rotation.y = Math.atan2(dx, dz);
  m.scale.set(Math.min(.76, len * .22), 1, len * .5);
  m.position.set(from.x + dx * .5, 1.48, from.z + dz * .5);
  c.kit.fade(m, [m.material], .32, k => {
    m.material.uniforms.uAge!.value = k;
    m.material.uniforms.uFade!.value = 1 - k ** 3;
  });
}

export function warmChord(c: FxCtx): void { c.kit.group.add(stave(true)); }
