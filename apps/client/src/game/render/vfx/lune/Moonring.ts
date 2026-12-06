// Moonring: a small moon swells in her hand through the wind-up. The shot is a soft ball of light trailed by a few
// wisps that sway as in water, nearly transparent, dust rising behind it. Where it lands a low wall of moonlight rises
// in a ring round the enemy (state.rings): what holds them in, drawn where it stands, dust rising along its foot. It
// sinks away when the hold is over.

import * as THREE from "three";
import type { Ability, AbilitySlot } from "@smash/content";
import { statusTime, unitById, type Projectile, type SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { GLOWS, MoonGlow, SILVER, WHITE, P0, aim, drop, dust, flare, flowTrail, gather, ringWall, setRing, stain, wave, type RingWall, type Strip } from "./parts.ts";
import { aimDir, codeOf, count, hand, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_moonring";
const SLOT: AbilitySlot = "e";
const SHOT_Y = 1.15;
/** The ball: its glow (m) in flight, in her hand from `hand0` to `hand1` over the wind-up. */
const BALL = { size: 1.0, core: 0.35, hand0: 0.3, hand1: 0.9 };
/** Its wisps: width (m), gain, longest (m), the sway (m) and its frequency along the tail. */
const TAIL = { width: 0.45, gain: 0.35, len: 2.6, wave: 0.12, waveF: 2.6 };
/**
 * The ring's wall: how far out its box reaches past the ring (m), how high (m), steps marched (Collapse's: one program
 * for both), its width (m), gain, roughness and rise; how long it takes to rise and to sink (s).
 */
const WALL = { pad: 0.5, h: 0.8, steps: 28, w: 0.35, gain: 0.26, rough: 0.35, rise: 0.8, up: 0.15, down: 0.2 };

interface Shot {
  head: MoonGlow;
  tail: Strip;
  seen: boolean;
}

interface Held {
  wall: RingWall;
  t: number;
  x: number;
  z: number;
  r: number;
  seen: boolean;
}

export class Moonring implements Part {
  private readonly shots = new Map<number, Shot>();
  private readonly hands = new Map<number, { g: MoonGlow; seen: boolean }>();
  private readonly rings = new Map<number, Held>();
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
    // The rings: a wall of moonlight round where each stands, rising, held, sinking as the hold runs out.
    for (const ring of c.state.rings) {
      let h = this.rings.get(ring.id);
      if (!h) {
        const wall = ringWall(ring.radius + WALL.pad, WALL.h, WALL.steps, { rough: WALL.rough, rise: WALL.rise, pal: GLOWS });
        wall.position.set(ring.x, 0, ring.z);
        kit.group.add(wall);
        h = { wall, t: 0, x: ring.x, z: ring.z, r: ring.radius, seen: true };
        this.rings.set(ring.id, h);
        wave(kit, ring.x, ring.z, ring.radius * 0.4, ring.radius, 0.3, 0.3, 0.6);
      }
      h.seen = true;
      h.t += dt;
      const t = unitById(c.state, ring.target);
      const left = t ? statusTime(t, "ringed") : 0;
      setRing(h.wall, ring.radius, Math.min(1, h.t / WALL.up) * Math.min(1, left / WALL.down), WALL.w, WALL.gain, c.time);
      if (dt > 0 && count(36, dt)) {
        const a = rand(0, TAU);
        dust(kit, ring.x + Math.cos(a) * ring.radius, 0.08, ring.z + Math.sin(a) * ring.radius, { spd: 0, vy: 0.8, drag: 0.5, life: 0.6, size: 0.13, col: SILVER });
      }
    }
    for (const [id, h] of this.rings) {
      if (h.seen) {
        h.seen = false;
        continue;
      }
      this.dropRing(id, h);
      dust(kit, h.x, 0.3, h.z, { n: 12, spd: 1.8, vy: 0.4, life: 0.5, col: WHITE });
    }
  }

  private dropRing(id: number, h: Held): void {
    drop(h.wall);
    h.wall.geometry.dispose();
    this.rings.delete(id);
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
    for (const [id, h] of this.rings) this.dropRing(id, h);
  }

  warm(): void {
    const kit = this.kit;
    kit.group.add(new MoonGlow(BALL.size, BALL.core).group, flowTrail(TAIL.width, TAIL.gain, 0.25), ringWall(1, WALL.h, WALL.steps, { rough: WALL.rough, rise: WALL.rise, pal: GLOWS }));
    stain(kit, 0, 0, 0.75, 1.25, 0.22);
  }
}
