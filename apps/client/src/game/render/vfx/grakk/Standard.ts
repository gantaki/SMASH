// Gold shield bosses along the inside of the guard radius. They catch light together on
// each refresh. The hairline at the real boundary belongs to the Standard's model.
// The chain: gold links from the pole to the waist of each enemy it holds (`tied`), dim while there is slack, bright
// as it runs out; sparks where it snaps.
import * as THREE from "three";
import { standard } from "@smash/content";
import type { CompanionUnit, Unit } from "@smash/sim";
import { FLOOR_MARK_ORDER, G, rgb, type RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { HeldLayers, layer, pose } from "../layer.ts";
import { aimLine, beam, grakkPal, type Strip } from "./parts.ts";

/**
 * The chain: width and link length (m), the height it leaves the pole and that of the held one's waist (m), its gain
 * with slack to spare and at its end, and the share of its length from which it starts to brighten.
 */
const CHAIN = { width: 0.24, link: 0.34, pole: 1.3, waist: 1, slackGain: 0.65, tautGain: 1.7, warm: 0.6 };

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

export function isStandard(u: Unit | undefined): u is CompanionUnit {
  return u?.kind === "companion" && u.def === standard.id && standard.vfx?.code === "grakk_standard";
}

interface Chain {
  strip: Strip;
  seen: boolean;
}

export class Standard {
  /** The chain on each champion a Standard holds, by that champion's id. */
  private readonly chains = new Map<number, Chain>();
  private readonly head = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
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
    pose(m, x, 0.046, z, cmd.aura.radius, 1 - (1 - k) ** 2, u.attackTimer / cmd.aura.interval, Math.min(1, u.modeTime / 0.25, 0.3 + 1.4 * k));
    m.renderOrder = FLOOR_MARK_ORDER;
  }

  /** Champion `id`, drawn at `to`, is chained to the Standard at `from` by `length` meters. Every frame of it. */
  chain(id: number, from: { x: number; z: number }, to: { x: number; z: number }, length: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, time: number): void {
    let c = this.chains.get(id);
    if (!c) {
      const strip = beam(grakkPal(col, hex), CHAIN.width, { chain: true, link: CHAIN.link, taper: 0, gain: CHAIN.slackGain });
      this.kit.group.add(strip);
      this.chains.set(id, (c = { strip, seen: true }));
    }
    c.seen = true;
    this.head.set(to.x, CHAIN.waist, to.z);
    this.dir.set(to.x - from.x, CHAIN.waist - CHAIN.pole, to.z - from.z);
    const len = this.dir.length();
    this.dir.divideScalar(len || 1);
    aimLine(c.strip, this.head, this.dir, len, 0, time);
    const share = length > 0 ? Math.hypot(to.x - from.x, to.z - from.z) / length : 0;
    const taut = Math.min(1, Math.max(0, (share - CHAIN.warm) / (1 - CHAIN.warm)));
    c.strip.material.uniforms.uGain!.value = CHAIN.slackGain + (CHAIN.tautGain - CHAIN.slackGain) * taut;
  }

  /** The chain on champion `id` (drawn here) broke at its end: links fly where it stands. */
  snap(id: number, x: number, z: number): void {
    if (!this.chains.has(id)) return;
    this.kit.particles.emit(x, CHAIN.waist, z, { n: 18, spd: 4.5, vy: 1.5, grav: 8, drag: 2, col: rgb("#fff3c4"), col2: rgb(standard.color), life: 0.4, size: 0.24 });
  }

  private drop(id: number, c: Chain): void {
    c.strip.removeFromParent();
    c.strip.material.dispose();
    this.chains.delete(id);
  }

  endFrame(): void {
    this.fields.endFrame();
    for (const [id, c] of this.chains) {
      if (c.seen) c.seen = false;
      else this.drop(id, c);
    }
  }

  clear(): void {
    this.fields.clear();
    for (const [id, c] of this.chains) this.drop(id, c);
  }

  warm(col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    this.fields.draw(0);
    this.chain(0, { x: 0, z: 0 }, { x: 2, z: 0 }, 4, col, hex, 0);
  }
}
