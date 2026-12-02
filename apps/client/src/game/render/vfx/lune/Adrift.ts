// Adrift: a small moon swells in her hand through the wind-up. The shot is a soft ball of light trailed by a few wisps
// that sway as in water, nearly transparent, dust rising behind it. The adrift hang in a bubble of moonlight over a
// halo on the floor whose one bright crescent turns slowly, dust rising from the floor to their feet: they do not
// stand, they float. When it ends the bubble pops softly.

import * as THREE from "three";
import type { Ability, AbilitySlot } from "@smash/content";
import { hasStatus, statusTime, type Projectile, type SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { LAMP, MoonGlow, SILVER, WHITE, P0, aim, drop, dust, flare, flowTrail, gather, halo, mats, set, shell, stain, under, wave, easeOut, type Fm, type Strip } from "./parts.ts";
import { aimDir, codeOf, count, hand, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_adrift";
const SLOT: AbilitySlot = "e";
const SHOT_Y = 1.15;
/** The ball: its glow (m) in flight, in her hand from `hand0` to `hand1` over the wind-up. */
const BALL = { size: 1.0, core: 0.35, hand0: 0.3, hand1: 0.9 };
/** Its wisps: width (m), gain, longest (m), the sway (m) and its frequency along the tail. */
const TAIL = { width: 0.45, gain: 0.35, len: 2.6, wave: 0.12, waveF: 2.6 };
/** The bubble: radius (m), stretched up, its middle's height, strength, fade in (s); the pop (s, growth). */
const BUBBLE = { r: 1.0, tall: 1.3, y: 1.05, a: 0.26, in: 0.1, pop: 0.12, grow: 0.36 };
/** The halo on the floor: radius (m), strength, its dark pass, fade in and out (s), turn (rad/s). */
/** The halo's ring stands `out` m outside the body, clear of its team ring (the ring is at 0.78 of the halo's radius). */
const HALO = { out: 0.45, ring: 0.78, a: 0.5, under: 0.9, in: 0.12, fade: 0.2, spin: 1.6 };

interface Shot {
  head: MoonGlow;
  tail: Strip;
  seen: boolean;
}

interface Float {
  bubble: Fm;
  halo: Fm;
  t: number;
  x: number;
  z: number;
}

export class Adrift implements Part {
  private readonly shots = new Map<number, Shot>();
  private readonly hands = new Map<number, { g: MoonGlow; seen: boolean }>();
  private readonly floats = new Map<number, Float>();
  private readonly v = new THREE.Vector3();
  private readonly d = new THREE.Vector3();

  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent): boolean {
    return (e.t === "abilityFire" || e.t === "projectileEnd") && codeOf(e.abilityId) === CODE;
  }

  event(e: SimEvent, c: FxCtx): void {
    const kit = this.kit;
    if (e.t === "abilityFire" && codeOf(e.abilityId) === CODE) {
      const u = unitOf(c.state, e.unit);
      if (!u || c.hidden.has(u.id)) return;
      const p = c.pos(u);
      const { dx, dz } = aimDir(u.x, u.z, e.aimX, e.aimZ);
      const h = hand(p.x, p.z, dx, dz);
      flare(kit, h.x, h.y, h.z, 1.1, 0.12);
    } else if (e.t === "projectileEnd" && codeOf(e.abilityId) === CODE) {
      const s = this.shots.get(e.id);
      if (s) this.dropShot(e.id, s);
      flare(kit, e.x, SHOT_Y, e.z, 1.6, 0.15);
      if (e.reason !== "hit") {
        dust(kit, e.x, SHOT_Y, e.z, { n: 10, spd: 1.6, life: 0.5, col: SILVER });
        return;
      }
      kit.flash(e.x, SHOT_Y, e.z, LAMP, 25, 0.3);
      wave(kit, e.x, e.z, 0.3, 1.4, 0.3, 0.2, 0.45);
      stain(kit, e.x, e.z, 0.75, 1.25, 0.22);
      kit.particles.emit(e.x, SHOT_Y, e.z, { n: 14, spd: 3, col: WHITE, col2: P0, life: 0.35, size: 0.18, drag: 2 });
    }
  }

  projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
    if (codeOf(p.abilityId) !== CODE) return false;
    let s = this.shots.get(p.id);
    if (!s) {
      const tail = flowTrail(TAIL.width, TAIL.gain, 0.25);
      tail.material.uniforms.uWave!.value = TAIL.wave;
      tail.material.uniforms.uWaveF!.value = TAIL.waveF;
      s = { head: new MoonGlow(BALL.size, BALL.core), tail, seen: true };
      this.kit.group.add(s.head.group, s.tail);
      this.shots.set(p.id, s);
    }
    s.seen = true;
    this.v.set(x, SHOT_Y, z);
    s.head.group.position.copy(this.v);
    aim(s.tail, this.v, this.d.set(dx, 0, dz), Math.min(p.dist, TAIL.len), p.dist, c.time);
    if (dt > 0 && count(60, dt)) dust(this.kit, x, SHOT_Y, z, { vy: 0.6, life: 0.6, size: 0.14, col: Math.random() < 0.5 ? SILVER : WHITE });
    return true;
  }

  /** The ball swelling in her hand. */
  cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
    if (a.vfx?.code !== CODE || c.hidden.has(unit) || !kitHas(unitOf(c.state, unit), SLOT, CODE)) return;
    let h = this.hands.get(unit);
    if (!h) {
      h = { g: new MoonGlow(BALL.hand0, BALL.core), seen: true };
      this.kit.group.add(h.g.group);
      this.hands.set(unit, h);
    }
    h.seen = true;
    const p = hand(x, z, dx, dz);
    h.g.group.position.set(p.x, p.y, p.z);
    h.g.size(BALL.hand0 + (BALL.hand1 - BALL.hand0) * k);
    if (dt > 0 && count(60, dt)) gather(this.kit, p.x, p.y, p.z, 0.45, 0.22, 0.13);
  }

  frame(c: FxCtx, dt: number): void {
    const kit = this.kit;
    for (const [id, s] of this.shots) {
      if (!s.seen) this.dropShot(id, s);
      else s.seen = false;
    }
    for (const [id, h] of this.hands) {
      if (!h.seen) {
        h.g.dispose();
        this.hands.delete(id);
      } else h.seen = false;
    }
    // The adrift: a bubble, a halo turning under them, dust rising to their feet.
    const on = new Set<number>();
    for (const u of c.state.units) {
      if (u.dead || !hasStatus(u, "adrift")) continue;
      on.add(u.id);
      let f = this.floats.get(u.id);
      if (!f) {
        f = { bubble: shell(), halo: under(halo((u.radius + HALO.out) / HALO.ring), HALO.under), t: 0, x: u.x, z: u.z };
        f.bubble.scale.set(BUBBLE.r, BUBBLE.r * BUBBLE.tall, BUBBLE.r);
        kit.group.add(f.bubble, f.halo);
        this.floats.set(u.id, f);
      }
      f.t += dt;
      const p = c.pos(u);
      f.x = p.x;
      f.z = p.z;
      const seen = !c.hidden.has(u.id);
      f.bubble.visible = f.halo.visible = seen;
      if (!seen) continue;
      const left = statusTime(u, "adrift");
      f.bubble.position.set(p.x, BUBBLE.y, p.z);
      set(f.bubble, "uA", BUBBLE.a * Math.min(1, f.t / BUBBLE.in));
      f.halo.position.set(p.x, 0.05, p.z);
      set(f.halo, "uA", HALO.a * Math.min(1, f.t / HALO.in) * Math.min(1, left / HALO.fade));
      set(f.halo, "uRot", f.t * HALO.spin);
      if (dt > 0 && count(42, dt)) {
        const a = rand(0, TAU);
        dust(kit, p.x + Math.cos(a) * 0.75, 0.08, p.z + Math.sin(a) * 0.75, { spd: 0, vy: 0.7, drag: 0.5, life: 0.7, size: 0.13, col: SILVER });
      }
    }
    for (const [id, f] of this.floats) {
      if (on.has(id)) continue;
      const seen = f.bubble.visible;
      drop(f.halo);
      this.floats.delete(id);
      if (!seen) {
        drop(f.bubble);
        continue;
      }
      // The bubble pops softly; they settle.
      const b = f.bubble;
      kit.fade(b, mats(b), BUBBLE.pop, (k) => {
        const s = 1 + BUBBLE.grow * easeOut(k);
        b.scale.set(BUBBLE.r * s, BUBBLE.r * BUBBLE.tall * s, BUBBLE.r * s);
        set(b, "uA", 0.45 * (1 - k));
      });
      wave(kit, f.x, f.z, 0.5, 1.6, 0.3, 0.2, 0.4);
      dust(kit, f.x, 1.2, f.z, { n: 18, spd: 2.5, vy: 0.4, life: 0.6, col: WHITE });
    }
  }

  private dropShot(id: number, s: Shot): void {
    s.head.dispose();
    drop(s.tail);
    this.shots.delete(id);
  }

  clear(): void {
    for (const [id, s] of this.shots) this.dropShot(id, s);
    for (const h of this.hands.values()) h.g.dispose();
    this.hands.clear();
    for (const f of this.floats.values()) {
      drop(f.bubble);
      drop(f.halo);
    }
    this.floats.clear();
  }

  warm(): void {
    const kit = this.kit;
    kit.group.add(new MoonGlow(BALL.size, BALL.core).group, flowTrail(TAIL.width, TAIL.gain, 0.25), shell(), under(halo(1), HALO.under));
    stain(kit, 0, 0, 0.75, 1.25, 0.22);
  }
}
