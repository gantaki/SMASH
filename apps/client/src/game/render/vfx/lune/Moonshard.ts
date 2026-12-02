// Moonshard: moon dust gathers in her hand through the wind-up; three thin needles of light with a moon-white head fly,
// silver dust left hanging behind each; a hit is a small flash and a spray. Every stack of light on a target is a
// silver spark on a slow orbit around it, and dust rises from its feet: it has been made lighter.

import * as THREE from "three";
import type { Ability, AbilitySlot } from "@smash/content";
import { statusStrength, statusTime, type Projectile, type SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { LAMP, LUNE, MoonGlow, SILVER, WHITE, P0, aim, beam, dust, flare, gather, spray, type Strip } from "./parts.ts";
import { aimDir, codeOf, count, hand, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_moonshard";
const SLOT: AbilitySlot = "primary";
/** The needle: width, taper, gain, white-hot core; its longest (m) behind the head; the head's glow (m). */
const NEEDLE = { width: 0.2, taper: 0.5, gain: 0.6, hot: 0.6, len: 1.5, head: 0.6 };
/** A spark of light orbiting a lit target: its glow (m), how far outside its body and how high it circles (m), turn (rad/s). */
const ORB = { size: 0.62, out: 0.35, y: 1.45, spin: 1.9 };
/** The status fades out over its last seconds. */
const ORB_FADE = 0.3;
const SHOT_Y = 1.15;

interface Shot {
  needle: Strip;
  head: MoonGlow;
  dx: number;
  dz: number;
  seen: boolean;
}

export class Moonshard implements Part {
  private readonly shots = new Map<number, Shot>();
  private readonly orbs = new Map<number, MoonGlow[]>();
  private readonly v = new THREE.Vector3();
  private readonly d = new THREE.Vector3();

  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent): boolean {
    return (e.t === "abilityFire" || e.t === "burstShot" || e.t === "projectileEnd") && codeOf(e.abilityId) === CODE;
  }

  event(e: SimEvent, c: FxCtx): void {
    const kit = this.kit;
    if ((e.t === "abilityFire" || e.t === "burstShot") && codeOf(e.abilityId) === CODE) {
      const u = unitOf(c.state, e.unit);
      if (!u || c.hidden.has(u.id)) return;
      const p = c.pos(u);
      const { dx, dz } = aimDir(u.x, u.z, e.aimX, e.aimZ);
      const h = hand(p.x, p.z, dx, dz);
      flare(kit, h.x, h.y, h.z, 0.7, 0.1);
      kit.flash(h.x, h.y, h.z, LAMP, 4, 0.12);
    } else if (e.t === "projectileEnd" && codeOf(e.abilityId) === CODE) {
      const s = this.shots.get(e.id);
      const dx = s?.dx ?? 0;
      const dz = s?.dz ?? 0;
      if (e.reason === "hit") {
        flare(kit, e.x, SHOT_Y, e.z, 1.1, 0.12);
        spray(kit, e.x, SHOT_Y, e.z, 8, dx, dz, { spd: 3, grav: 2, life: 0.3, size: 0.16 });
      } else dust(kit, e.x, SHOT_Y, e.z, { n: 6, spd: 1.2, life: 0.4, col: SILVER });
      if (s) this.drop(e.id, s);
    } else if (e.t === "lighten") {
      const u = unitOf(c.state, e.unit);
      if (u && !c.hidden.has(u.id)) {
        const p = c.pos(u);
        flare(kit, p.x, ORB.y, p.z, 0.7, 0.15);
      }
    }
  }

  projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
    if (codeOf(p.abilityId) !== CODE) return false;
    let s = this.shots.get(p.id);
    if (!s) {
      s = { needle: beam(NEEDLE.width, NEEDLE.taper, NEEDLE.gain, NEEDLE.hot), head: new MoonGlow(NEEDLE.head), dx, dz, seen: true };
      this.kit.group.add(s.needle, s.head.group);
      this.shots.set(p.id, s);
    }
    s.seen = true;
    s.dx = dx;
    s.dz = dz;
    this.v.set(x, SHOT_Y, z);
    aim(s.needle, this.v, this.d.set(dx, 0, dz), Math.min(p.dist, NEEDLE.len), p.dist, c.time);
    s.head.group.position.copy(this.v);
    if (dt > 0 && count(42, dt)) dust(this.kit, x, SHOT_Y, z, { life: 0.45, size: 0.12, col: SILVER });
    return true;
  }

  frame(c: FxCtx, dt: number): void {
    for (const [id, s] of this.shots) {
      if (!s.seen) this.drop(id, s);
      else s.seen = false;
    }
    // The light stacks: a silver spark each on a slow orbit, dust rising from the feet.
    const lit = new Set<number>();
    for (const u of c.state.units) {
      const stacks = u.dead ? 0 : Math.round(statusStrength(u, "light"));
      if (stacks <= 0 || c.hidden.has(u.id)) continue;
      lit.add(u.id);
      let orbs = this.orbs.get(u.id);
      if (!orbs) {
        orbs = [0, 1, 2].map(() => new MoonGlow(ORB.size, 0.4, 0.9, 0.4));
        for (const o of orbs) this.kit.group.add(o.group);
        this.orbs.set(u.id, orbs);
      }
      const p = c.pos(u);
      const fade = Math.min(1, statusTime(u, "light") / ORB_FADE);
      orbs.forEach((o, i) => {
        o.group.visible = i < stacks;
        if (!o.group.visible) return;
        const a = c.time * ORB.spin + (i * TAU) / 3;
        const r = u.radius + ORB.out;
        const x = p.x + Math.cos(a) * r;
        const y = ORB.y + 0.1 * Math.sin(a);
        const z = p.z + Math.sin(a) * r;
        o.group.position.set(x, y, z);
        o.alpha(fade);
        if (dt > 0 && fade > 0.5 && count(40, dt)) this.kit.particles.emit(x, y, z, { spd: 0, col: WHITE, col2: P0, life: 0.3, size: 0.16 });
      });
      if (dt > 0 && fade > 0.5 && count(15 * stacks, dt)) dust(this.kit, p.x + rand(-0.4, 0.4), 0.15, p.z + rand(-0.4, 0.4), { vy: 0.9, life: 0.8, col: SILVER, size: 0.13 });
    }
    for (const [id, orbs] of this.orbs) {
      if (lit.has(id)) continue;
      for (const o of orbs) o.dispose();
      this.orbs.delete(id);
    }
  }

  /** Moon dust drawn into her hand while she winds up. */
  cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
    if (a.vfx?.code !== CODE || c.hidden.has(unit) || !kitHas(unitOf(c.state, unit), SLOT, CODE)) return;
    const h = hand(x, z, dx, dz);
    if (dt > 0 && count(60, dt)) gather(this.kit, h.x, h.y, h.z, 0.5, 0.2, 0.14);
  }

  private drop(id: number, s: Shot): void {
    s.needle.removeFromParent();
    s.needle.material.dispose();
    s.head.dispose();
    this.shots.delete(id);
  }

  clear(): void {
    for (const [id, s] of this.shots) this.drop(id, s);
    for (const orbs of this.orbs.values()) for (const o of orbs) o.dispose();
    this.orbs.clear();
  }

  warm(): void {
    const kit = this.kit;
    const s = { needle: beam(NEEDLE.width, NEEDLE.taper, NEEDLE.gain, NEEDLE.hot), head: new MoonGlow(NEEDLE.head) };
    kit.group.add(s.needle, s.head.group, new MoonGlow(ORB.size, 0.4, 0.9, 0.4).group);
    flare(kit, 0, 1, 0, 1, 0.1, LUNE.main);
  }
}
