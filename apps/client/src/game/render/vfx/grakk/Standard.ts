// The Standard's ring: a low curtain of gold light that rises straight up out of the floor along its edge as it is planted,
// then sinks to a faint glow at the outline for as long as it stands. The outline on the floor belongs to the Standard's model.
import * as THREE from "three";
import { standard } from "@smash/content";
import type { CompanionUnit, Unit } from "@smash/sim";
import { rgb, share } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { HeldLayers, layer, pose } from "../layer.ts";

/** An open wall round the edge, foot on the floor: scaled to the ring's radius and the curtain's height. */
const WALL = share(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true).translate(0, 0.5, 0));
/** The curtain: its height (m), seconds to rise and to sink back, and what is left of its light and height while it stands. */
const CURTAIN = { height: 1.7, rise: 0.16, sink: 0.6, held: 0.22, low: 0.35 };

/** Brightest at the floor, gone at its top. */
const LIGHT = /* glsl */ `
void main() {
  float up = 1. - clamp(vP.y, 0., 1.);
  float body = pow(up, 1.6);
  float foot = pow(up, 12.);
  vec3 col = mix(uBody, uHot, foot * .6);
  paint(col, .2 * body + .1 * foot, .5 * body + .2 * foot);
}`;

export function isStandard(u: Unit | undefined): u is CompanionUnit {
  return u?.kind === "companion" && u.def === standard.id && standard.vfx?.code === "grakk_standard";
}

export class Standard {
  private readonly curtains: HeldLayers;
  constructor(private readonly kit: Kit) {
    this.curtains = new HeldLayers(kit, () => {
      const m = layer(LIGHT, ["#fff3c4", standard.color, "#642315"], WALL);
      // Both the near and the far side of the ring are seen, from inside and out.
      m.material.side = THREE.DoubleSide;
      return m;
    });
  }

  plant(x: number, z: number): void {
    this.kit.particles.emit(x, 0.16, z, { n: 26, spd: 4.4, vy: 2, up: 0.8, drag: 3, grav: 9, life: 0.53, size: 0.3, col: rgb("#fff3c4"), col2: rgb(standard.color) });
  }

  hold(u: CompanionUnit, x: number, z: number): void {
    const cmd = standard.command;
    if (cmd.kind !== "post" || !cmd.aura) return;
    const t = Math.max(0, cmd.coverTime - u.modeTime);
    const up = 1 - (1 - Math.min(1, t / CURTAIN.rise)) ** 2;
    const s = Math.min(1, Math.max(0, (t - CURTAIN.rise) / CURTAIN.sink));
    const sunk = s * s * (3 - 2 * s);
    const m = this.curtains.draw(u.id);
    pose(m, x, 0.03, z, cmd.aura.radius, 0, 0, up * (1 - (1 - CURTAIN.held) * sunk) * Math.min(1, u.modeTime / 0.25));
    m.scale.y = CURTAIN.height * up * (1 - (1 - CURTAIN.low) * sunk);
  }

  endFrame(): void { this.curtains.endFrame(); }
  clear(): void { this.curtains.clear(); }
  warm(): void { this.curtains.draw(0); }
}
