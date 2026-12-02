// Collapse, her ultimate: the tide draws in and throws out, in moonlight. Through the wind-up light gathers in her
// hand; a beam goes from it to the point. While it drags (its delay): a spiral of moonlight turns inward on the floor,
// tighter and faster; a smooth wall of tide rises at the edge and closes in; a column of light rises at the eye (the
// tide growing); silver dust from the whole area spirals in. The collapse: a flash, the column falls into the floor, the
// wall flies out and dies, two rings, drops of light leap and fall, a lilac mist rolls out from the edge.
// A danger: never hidden by the fog.

import * as THREE from "three";
import type { Ability, AbilitySlot } from "@smash/content";
import type { GroundEffect, SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { smokeTexture } from "../light.ts";
import { GLOW, GLOWS, LUNE, MIST, P0, P1, SILVER, WHITE, drop, dust, easeOut, easeOut3, flare, mats, pillar, ringWall, set, setRing, tracer, under, vortex, wave, type Fm, type RingWall } from "./parts.ts";
import { codeOf, count, hand, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_collapse";
const SLOT: AbilitySlot = "ultimate";
/** The spiral: arms, twist, the eye (share), its dark pass, strength; how much it tightens, its turn (rad/s, at rest and gained). */
const SPIRAL = { arms: 3, twist: 1.6, eye: 0.16, under: 1.2, a: 0.4, tighten: 0.12, turn: 0.6, turnGain: 2.4 };
/** The wall: how far out its box reaches and how high (shares of the radius, m), steps marched; the share it closes to; its gain. */
const WALL = { reach: 1.55, h: 1.0, steps: 28, close: 0.74, gain: 0.12, w: 0.4 };
/** The column: radius and height (m), how fast its wisps rise. */
const COLUMN = { r: 0.55, h: 5, rise: 1.4 };
/** The collapse (s): the wall flying out to `out` × the radius, the spiral's fade, the column's fall. */
const BOOM = { wall: 0.4, wallOut: 0.35, out: 1.49, spiral: 0.3, column: 0.25 };

/** Silver dust spiralling in, a second. */
const DUST = 100;

interface Held {
  floor: Fm;
  wall: RingWall;
  column: Fm;
  t: number;
  r: number;
  x: number;
  z: number;
  seen: boolean;
}

export class Collapse implements Part {
  private readonly held = new Map<number, Held>();

  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent): boolean {
    return (e.t === "abilityFire" || e.t === "groundSpawn" || e.t === "groundBurst") && codeOf(e.abilityId) === CODE;
  }

  event(e: SimEvent, c: FxCtx): void {
    const kit = this.kit;
    if (e.t === "abilityFire" && codeOf(e.abilityId) === CODE) {
      const u = unitOf(c.state, e.unit);
      if (u && !c.hidden.has(u.id)) {
        const p = c.pos(u);
        const d = Math.hypot(e.aimX - u.x, e.aimZ - u.z) || 1;
        const h = hand(p.x, p.z, (e.aimX - u.x) / d, (e.aimZ - u.z) / d, 1.4);
        flare(kit, h.x, h.y, h.z, 1.1, 0.12);
      }
    } else if (e.t === "groundSpawn" && codeOf(e.abilityId) === CODE) {
      const g = c.state.grounds.find((x) => x.id === e.id);
      const o = g ? unitOf(c.state, g.owner) : undefined;
      // The beam from her hand only where she is seen (by the state now): it would point at her through the fog. The
      // warning on the ground shows either way.
      if (o && c.seen(o.id, o.x, o.z)) {
        const p = c.pos(o);
        const d = Math.hypot(e.x - p.x, e.z - p.z) || 1;
        const h = hand(p.x, p.z, (e.x - p.x) / d, (e.z - p.z) / d, 1.4);
        tracer(kit, new THREE.Vector3(h.x, h.y, h.z), new THREE.Vector3(e.x, 0.2, e.z), 0.16, 0.3, 0.8);
      }
      flare(kit, e.x, 0.4, e.z, 1.8, 0.15, GLOW.main);
      wave(kit, e.x, e.z, 0.3, e.radius * 1.03, 0.3, 0.25, 0.45, GLOWS);
    } else if (e.t === "groundBurst" && codeOf(e.abilityId) === CODE) this.burst(e.id, e.x, e.z, e.radius, c.time);
  }

  private make(x: number, z: number, r: number): Held {
    const floor = under(vortex(SPIRAL.arms, SPIRAL.twist, SPIRAL.eye, GLOWS), SPIRAL.under);
    floor.position.set(x, 0.05, z);
    const wall = ringWall(r * WALL.reach, WALL.h, WALL.steps, { rough: 0.5, rise: 1.0, pal: GLOWS });
    wall.position.set(x, 0, z);
    const column = pillar(COLUMN.rise);
    column.position.set(x, 0, z);
    this.kit.group.add(floor, wall, column);
    return { floor, wall, column, t: 0, r, x, z, seen: true };
  }

  /** Every frame of the drag, from the sim's ground effect. */
  private drag(g: GroundEffect, c: FxCtx, dt: number): void {
    let h = this.held.get(g.id);
    if (!h) this.held.set(g.id, (h = this.make(g.x, g.z, g.radius)));
    h.seen = true;
    // A local clock that follows the sim's, pulled back when it drifts (the sim moves in ticks, the picture must not).
    h.t += dt;
    if (Math.abs(h.t - g.t) > 0.1) h.t = g.t;
    const s = h.t;
    const k = Math.min(1, s / g.delay);
    const r = g.radius;
    h.floor.scale.setScalar(r * 1.03 * (1.05 - SPIRAL.tighten * k));
    h.floor.rotation.y += dt * (SPIRAL.turn + SPIRAL.turnGain * k);
    set(h.floor, "uA", SPIRAL.a * Math.min(1, s / 0.15));
    setRing(h.wall, r * (1 - (1 - WALL.close) * easeOut(k)), (0.45 + 0.55 * k) * Math.min(1, s / 0.15), WALL.w, WALL.gain, c.time);
    h.column.scale.set(COLUMN.r * (1 - 0.3 * k), COLUMN.h * (0.15 + 0.85 * easeOut(k)), COLUMN.r * (1 - 0.3 * k));
    set(h.column, "uA", 0.15 + 0.35 * k);
    set(h.column, "uTime", c.time);
    const kit = this.kit;
    if (dt > 0) {
      for (let i = count(DUST, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const rr = r * rand(0.6, 1.0);
        kit.particles.emit(g.x + Math.cos(a) * rr, rand(0.15, 1.0), g.z + Math.sin(a) * rr, { spd: 3 + 4 * k, dx: -Math.sin(a) - Math.cos(a) * 0.7, dz: Math.cos(a) - Math.sin(a) * 0.7, cone: 0.08, vy: 0.4, col: i % 3 ? SILVER : WHITE, col2: P0, life: 0.45, size: 0.16 });
      }
    }
  }

  /** The collapse at (x, z): the held drag (if it was drawn) is thrown out and dies. */
  private burst(id: number, x: number, z: number, r: number, time: number): void {
    const kit = this.kit;
    const h = this.held.get(id) ?? this.make(x, z, r);
    this.held.delete(id);
    const { floor, wall, column } = h;
    const f0 = floor.scale.x;
    kit.fade(floor, mats(floor), BOOM.spiral, (k) => {
      set(floor, "uA", SPIRAL.a * (1 - k));
      floor.scale.setScalar(f0 * (1 + 0.15 * k));
    });
    kit.fade(wall, mats(wall), BOOM.wall, (k) => {
      const b = k * BOOM.wall;
      setRing(wall, r * WALL.close + r * (BOOM.out - WALL.close) * easeOut3(b / BOOM.wallOut), Math.max(0, 1 - k), 0.45 + b, 0.2, time + b);
    }, [wall.geometry]);
    kit.fade(column, mats(column), BOOM.column, (k) => {
      column.scale.set(0.7 * COLUMN.r + k * 4 * BOOM.column * COLUMN.r, COLUMN.h * Math.max(0.01, 1 - k), 0.7 * COLUMN.r + k * 4 * BOOM.column * COLUMN.r);
      set(column, "uA", 0.6 * (1 - k));
      set(column, "uTime", time + k * BOOM.column);
    });
    kit.flash(x, 2, z, GLOW.main, 70, 0.45);
    flare(kit, x, 1.2, z, 3.6, 0.22, GLOW.main);
    flare(kit, x, 1.0, z, 1.6, 0.2, LUNE.hot);
    wave(kit, x, z, 0.6, r * 1.31, 0.4, 0.4, 0.6, GLOWS);
    wave(kit, x, z, 1.2, r * 1.71, 0.6, 0.3, 0.35);
    kit.particles.emit(x, 0.8, z, { n: 60, spd: 6, up: 1.4, vy: 5, grav: 12, drag: 0.6, col: WHITE, col2: P0, life: 1.0, size: 0.26, jit: 0.6 });
    kit.particles.emit(x, 0.4, z, { n: 40, spd: 10, up: 0.2, col: SILVER, col2: P1, life: 0.45, size: 0.22, drag: 2.5, jit: 1.0 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + rand(-0.2, 0.2);
      kit.puff(x + Math.cos(a) * r * 0.5, 0.4, z + Math.sin(a) * r * 0.5, { v: new THREE.Vector3(Math.cos(a) * 4, rand(0.4, 1.0), Math.sin(a) * 4), life: 0.9, s0: rand(0.6, 0.9), s1: 1.8, tint: MIST, opacity: 0.4, map: smokeTexture() });
    }
  }

  frame(c: FxCtx, dt: number): void {
    for (const g of c.state.grounds) if (codeOf(g.abilityId) === CODE) this.drag(g, c, dt);
    // A drag the sim no longer has, without its burst (the round was cut): dropped.
    for (const [id, h] of this.held) {
      if (h.seen) h.seen = false;
      else this.dropHeld(id, h);
    }
  }

  /** Light gathered in her hand through the wind-up, dust rising off it. */
  cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
    if (a.vfx?.code !== CODE || c.hidden.has(unit) || !kitHas(unitOf(c.state, unit), SLOT, CODE)) return;
    const h = hand(x, z, dx, dz, 1.4);
    if (dt > 0 && count(60, dt)) dust(this.kit, h.x, h.y, h.z, { vy: 0.8, life: 0.4 });
  }

  private dropHeld(id: number, h: Held): void {
    drop(h.floor);
    drop(h.wall);
    h.wall.geometry.dispose();
    drop(h.column);
    this.held.delete(id);
  }

  clear(): void {
    for (const [id, h] of this.held) this.dropHeld(id, h);
  }

  warm(c: FxCtx): void {
    this.make(0, 0, 3.5);
    this.burst(-1, 0, 0, 3.5, c.time);
    tracer(this.kit, new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(3, 0.2, 0), 0.16, 0.3, 0.8);
  }
}
