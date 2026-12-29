// Gold shield bosses along the inside of the guard radius: a wave of light as the Standard is planted, then faint and
// still for as long as it stands, so the fight inside the ring is what is seen. The hairline at the real boundary belongs to the Standard's model.
import { standard } from "@smash/content";
import type { CompanionUnit, Unit } from "@smash/sim";
import { FLOOR_MARK_ORDER, G, rgb } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { HeldLayers, layer, pose } from "../layer.ts";

const GUARD = /* glsl */ `
void main() {
  vec2 p = vP.xz;
  float r = length(p);
  float angle = atan(p.y, p.x + .00001) * 1.909859;
  float x = abs(fract(angle + .5) - .5);
  float y = r - .84;
  float shield = max(x * .42 - .07, max(y - .067, -y - .095 + x * .21));
  float rim = soft(shield, .016);
  float boss = soft(abs(y) + x * .36, .047);
  float band = soft(y + .004, .014) * smoothstep(.2, .3, x);
  float beam = soft(r - .82, .15);
  float glint = .5 + .5 * cos(6.283185 * uTime);
  float v = sat(rim + boss + band * .74);
  float shadow = .32 * beam + .19 * (1. - smoothstep(-.02, .02, shield));
  float flash = soft(r - uAge, .09) * (1. - smoothstep(.88, 1., uAge));
  vec3 col = mix(uShade, uBody, sat(v + flash + .24 * beam));
  col = mix(col, uHot, sat(v * (.24 + .64 * glint) + flash));
  paint(col, shadow + .64 * v + .44 * flash, .17 * v + .05 * beam * glint + .32 * flash);
}`;

/** How bright the ring stays once the planting is over (a share of the wave's). */
const HELD = 0.35;
/** The bosses' glint, at rest. */
const STILL = 0.5;

export function isStandard(u: Unit | undefined): u is CompanionUnit {
  return u?.kind === "companion" && u.def === standard.id && standard.vfx?.code === "grakk_standard";
}

export class Standard {
  private readonly fields: HeldLayers;
  constructor(private readonly kit: Kit) {
    this.fields = new HeldLayers(kit, () => layer(GUARD, ["#fff3c4", standard.color, "#642315"], G.circle));
  }

  plant(x: number, z: number): void {
    this.kit.particles.emit(x, 0.16, z, { n: 26, spd: 4.4, vy: 2, up: 0.8, drag: 3, grav: 9, life: 0.53, size: 0.3, col: rgb("#fff3c4"), col2: rgb(standard.color) });
  }

  hold(u: CompanionUnit, x: number, z: number): void {
    const cmd = standard.command;
    if (cmd.kind !== "post" || !cmd.aura) return;
    const m = this.fields.draw(u.id);
    const k = Math.min(1, (cmd.coverTime - u.modeTime) / 0.38);
    pose(m, x, 0.046, z, cmd.aura.radius, 1 - (1 - k) ** 2, STILL, Math.min(1, u.modeTime / 0.25, 0.3 + 1.4 * k) * (1 - (1 - HELD) * k * k));
    m.renderOrder = FLOOR_MARK_ORDER;
  }

  endFrame(): void { this.fields.endFrame(); }
  clear(): void { this.fields.clear(); }
  warm(): void { this.fields.draw(0); }
}
