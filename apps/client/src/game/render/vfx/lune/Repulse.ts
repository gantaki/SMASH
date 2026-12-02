// Repulse: instant, no wind-up. A low smooth wall of tide rushes out from her to the blast's edge, two rings run on the
// floor, silver dust flies out. A low dome of moonlight stands round her for as long as it turns shots away; a shot
// that reaches it flares on it and leaves along its new way with a lilac glint behind it.

import * as THREE from "three";
import { kitAbility, type Projectile, type SimEvent } from "@smash/sim";
import type { AbilitySlot } from "@smash/content";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { GLOW, GLOWS, LAMP, P1, PG, SILVER, WHITE, aim, beam, drop, dust, flare, mats, ringWall, set, setRing, shell, stain, wave, easeOut3, type Fm, type Strip } from "./parts.ts";
import { codeOf, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_repulse";
const SLOT: AbilitySlot = "q";
/** The tide's wall: height (m), steps marched, its run out and its whole life (s), width and gain. */
const WALL = { h: 0.85, steps: 26, out: 0.22, life: 0.4, w: 0.35, gain: 0.3 };
/** The dome: flattened to this share of its radius, its strength at rest and when a shot strikes it, fade in and out (s). */
const DOME = { flat: 0.55, a: 0.13, pulse: 0.3, pulseDur: 0.2, in: 0.06, out: 0.15 };
/** A turned shot's glint: how long it follows the shot (s), its length (m). */
const GLINT = { dur: 0.5, len: 1.4 };

interface Dome {
  m: Fm;
  t: number;
  /** Seconds since its deflector ran out (−1 while it holds). */
  gone: number;
  pulse: number;
  owner: number;
}

export class Repulse implements Part {
  private readonly domes = new Map<number, Dome>();
  private readonly glints = new Map<number, { b: Strip; t: number; seen: boolean }>();
  private readonly v = new THREE.Vector3();
  private readonly d = new THREE.Vector3();

  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent, c: FxCtx): boolean {
    if (e.t === "nova") return codeOf(e.abilityId) === CODE;
    return e.t === "deflect" && kitHas(unitOf(c.state, e.unit), SLOT, CODE);
  }

  event(e: SimEvent, c: FxCtx): void {
    if (e.t === "nova" && codeOf(e.abilityId) === CODE) this.blast(e.x, e.z, e.radius, c.time);
    else if (e.t === "deflect" && kitHas(unitOf(c.state, e.unit), SLOT, CODE)) {
      const kit = this.kit;
      flare(kit, e.x, 1.15, e.z, 1.6, 0.16);
      kit.flash(e.x, 1.15, e.z, LAMP, 20, 0.25);
      kit.particles.emit(e.x, 1.15, e.z, { n: 16, spd: 4, up: 0.4, col: WHITE, col2: PG, life: 0.32, size: 0.2, drag: 2 });
      for (const d of this.domes.values()) if (d.owner === e.unit) d.pulse = DOME.pulseDur;
      let g = this.glints.get(e.id);
      if (!g) {
        g = { b: beam(0.2, 0.4, 0.9, 1.0), t: 0, seen: true };
        kit.group.add(g.b);
        this.glints.set(e.id, g);
      }
      g.t = 0;
    }
  }

  /** The tide rushing out from (x, z) to `radius`. A damaging blast: never hidden. */
  private blast(x: number, z: number, radius: number, time: number): void {
    const kit = this.kit;
    const w = ringWall(radius + 0.6, WALL.h, WALL.steps, { rough: 0.5, rise: 1.2, pal: GLOWS });
    w.position.set(x, 0, z);
    kit.fade(w, mats(w), WALL.life, (k) => {
      const s = k * WALL.life;
      setRing(w, 0.6 + (radius - 0.5) * easeOut3(s / WALL.out), Math.max(0, 1 - s / WALL.life) ** 0.7, WALL.w, WALL.gain, time + s);
    }, [w.geometry]);
    kit.flash(x, 1.2, z, GLOW.main, 35, 0.3);
    flare(kit, x, 1.0, z, 2.0, 0.15, GLOW.main);
    wave(kit, x, z, 0.4, radius + 0.2, 0.3, 0.3, 0.6, GLOWS);
    wave(kit, x, z, 0.3, radius * 0.73, 0.4, 0.2, 0.35);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU;
      kit.particles.emit(x + Math.cos(a) * 0.6, rand(0.3, 1.2), z + Math.sin(a) * 0.6, { spd: 9, dx: Math.cos(a), dz: Math.sin(a), cone: 0.1, col: WHITE, col2: P1, life: 0.35, size: 0.18, drag: 3.5 });
    }
    stain(kit, x, z, radius + 0.1, 0.5, 0.18);
  }

  projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
    const g = this.glints.get(p.id);
    if (!g) return false;
    g.seen = true;
    this.v.set(x, 1.15, z);
    aim(g.b, this.v, this.d.set(dx, 0, dz), Math.min(g.t * p.speed, GLINT.len), g.t * p.speed, c.time);
    set(g.b, "uFade", Math.max(0, 1 - g.t / GLINT.dur));
    if (dt > 0 && Math.random() < 0.6) dust(this.kit, x, 1.15, z, { life: 0.3, size: 0.12, col: SILVER });
    return false;
  }

  frame(c: FxCtx, dt: number): void {
    const kit = this.kit;
    for (const [id, g] of this.glints) {
      g.t += dt;
      if (!g.seen || g.t > GLINT.dur) {
        drop(g.b);
        this.glints.delete(id);
      } else g.seen = false;
    }
    const live = new Set<number>();
    for (const d of c.state.deflectors) {
      const o = unitOf(c.state, d.owner);
      if (!o || o.kind !== "champion" || !kitHas(o, SLOT, CODE)) continue;
      live.add(d.id);
      let dome = this.domes.get(d.id);
      if (!dome) {
        dome = { m: shell(GLOWS), t: 0, gone: -1, pulse: 0, owner: o.id };
        kit.group.add(dome.m);
        this.domes.set(d.id, dome);
      }
      const a = kitAbility(o, SLOT);
      const total = a?.kind === "nova" && a.deflect ? a.deflect.duration : d.time;
      dome.t = Math.max(0, total - d.time);
      dome.m.scale.set(d.radius, d.radius * DOME.flat, d.radius);
    }
    for (const [id, dome] of this.domes) {
      if (!live.has(id)) dome.gone = dome.gone < 0 ? 0 : dome.gone + dt;
      if (dome.gone > DOME.out) {
        drop(dome.m);
        this.domes.delete(id);
        continue;
      }
      const o = unitOf(c.state, dome.owner);
      if (!o || o.dead) {
        dome.m.visible = false;
        continue;
      }
      const p = c.pos(o);
      dome.m.position.set(p.x, 0, p.z);
      dome.m.visible = !c.hidden.has(o.id);
      dome.pulse = Math.max(0, dome.pulse - dt);
      const fade = Math.min(1, dome.t / DOME.in) * (dome.gone < 0 ? 1 : Math.max(0, 1 - dome.gone / DOME.out));
      set(dome.m, "uA", (DOME.a + DOME.pulse * (dome.pulse / DOME.pulseDur)) * fade);
    }
  }

  clear(): void {
    for (const d of this.domes.values()) drop(d.m);
    this.domes.clear();
    for (const g of this.glints.values()) drop(g.b);
    this.glints.clear();
  }

  warm(c: FxCtx): void {
    this.blast(0, 0, 3, c.time);
    this.kit.group.add(shell(GLOWS), beam(0.2, 0.4, 0.9, 1.0));
  }
}
