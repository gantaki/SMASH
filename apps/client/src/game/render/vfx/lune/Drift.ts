// Drift: a weightless glide. A soft ring and a flare where she leaves; on the way a faint tide on the floor behind her,
// its streaks pinned to the ground and flowing on, fading toward where she left and away once she is gone; silver dust
// left hanging in the air and rising slowly. While she is unstoppable a thin bubble of moonlight with a bright rim holds
// her: nothing can shove her. A soft ring where she arrives. (No ribbon in the air follows her: a trail dragged behind
// a moving body reads as a static sticker; the floor's tide is the trace, nearly transparent, moved by its noise.)

import type { AbilitySlot } from "@smash/content";
import { abilityOf, hasStatus, statusTime, type SimEvent } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { SILVER, P1, drop, dust, flare, set, shell, tideStrip, under, wave, type Fm } from "./parts.ts";
import { codeOf, count, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_drift";
const SLOT: AbilitySlot = "mobility";
/** The tide behind her: half width (m), strength while she glides, its dark pass, how fast its streaks flow on (m/s), its fade once she is gone (s). */
const PATH = { half: 0.5, a: 0.24, under: 0.3, flow: 2, fade: 0.8 };
/** The unstoppable bubble: radius (m), stretched up, height of its middle, strength, its fade in and out (s). */
const BUBBLE = { r: 0.95, tall: 1.25, y: 1.0, a: 0.3, in: 0.08, out: 0.2 };

interface Glide {
  path: Fm;
  ox: number;
  oz: number;
  /** Seconds since the glide ended (−1 while it goes on). */
  gone: number;
  len: number;
}

export class Drift implements Part {
  private readonly glides = new Map<number, Glide>();
  private readonly starts = new Map<number, { x: number; z: number }>();
  private readonly bubbles = new Map<number, { m: Fm; t: number }>();

  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent, c: FxCtx): boolean {
    if (e.t === "abilityFire") return codeOf(e.abilityId) === CODE;
    return e.t === "companionCarry" && kitHas(unitOf(c.state, e.unit), SLOT, CODE);
  }

  event(e: SimEvent, c: FxCtx): void {
    const kit = this.kit;
    if (e.t === "abilityFire" && codeOf(e.abilityId) === CODE) {
      this.starts.set(e.unit, { x: e.x, z: e.z });
      if (c.hidden.has(e.unit)) return;
      wave(kit, e.x, e.z, 0.3, 1.5, 0.32, 0.22, 0.45);
      flare(kit, e.x, 1, e.z, 1.2, 0.14);
      dust(kit, e.x, 0.3, e.z, { n: 8, spd: 1.5, vy: 0.3, life: 0.6, col: SILVER });
    } else if (e.t === "companionCarry" && kitHas(unitOf(c.state, e.unit), SLOT, CODE) && !c.hidden.has(e.unit)) {
      // Carried on through her Moon's pull: a breath of light, the glide goes on.
      flare(kit, e.x, 1, e.z, 1.0, 0.14);
      wave(kit, e.x, e.z, 0.2, 1.2, 0.3, 0.2, 0.35);
      dust(kit, e.x, 0.6, e.z, { n: 8, spd: 1.6, life: 0.5, col: SILVER });
    }
  }

  frame(c: FxCtx, dt: number): void {
    const kit = this.kit;
    const gliding = new Set<number>();
    for (const u of c.state.units) {
      if (u.kind !== "champion" || u.dead || !u.scurry || abilityOf(u, u.scurry.slot)?.vfx?.code !== CODE) continue;
      gliding.add(u.id);
      const p = c.pos(u);
      let g = this.glides.get(u.id);
      if (!g || g.gone >= 0) {
        if (g) this.drop(u.id, g);
        const o = this.starts.get(u.id) ?? p;
        g = { path: under(tideStrip(1, PATH.half), PATH.under), ox: o.x, oz: o.z, gone: -1, len: 0 };
        g.path.material.uniforms.uTaper!.value = 1;
        g.path.material.uniforms.uK1!.value = 1;
        g.path.position.set(o.x, 0.04, o.z);
        kit.group.add(g.path);
        this.glides.set(u.id, g);
      }
      this.starts.delete(u.id);
      const dx = p.x - g.ox;
      const dz = p.z - g.oz;
      g.len = Math.hypot(dx, dz);
      if (g.len > 0.01) g.path.rotation.y = Math.atan2(dx, dz);
      g.path.scale.z = Math.max(0.01, g.len);
      const pu = g.path.material.uniforms;
      pu.uL!.value = Math.max(0.01, g.len);
      pu.uOff!.value += PATH.flow * dt;
      pu.uA!.value = PATH.a;
      g.path.visible = !c.hidden.has(u.id);
      if (dt > 0 && g.path.visible && count(60, dt)) dust(kit, p.x + rand(-0.4, 0.4), rand(0.3, 1.6), p.z + rand(-0.4, 0.4), { spd: 0.2, vy: 0.4, drag: 2.5, life: 1.0, size: 0.13, col: SILVER, col2: P1 });
    }
    for (const [id, g] of this.glides) {
      if (gliding.has(id)) continue;
      if (g.gone < 0) {
        // She has arrived: a soft ring and dust.
        g.gone = 0;
        const u = unitOf(c.state, id);
        if (u && !c.hidden.has(id)) {
          const p = c.pos(u);
          wave(kit, p.x, p.z, 0.2, 1.2, 0.3, 0.2, 0.4);
          dust(kit, p.x, 0.3, p.z, { n: 10, spd: 2, vy: 0.4, life: 0.6, col: SILVER });
        }
      }
      g.gone += dt;
      set(g.path, "uA", PATH.a * Math.max(0, 1 - g.gone / PATH.fade));
      g.path.material.uniforms.uOff!.value += PATH.flow * dt;
      if (g.gone >= PATH.fade) this.drop(id, g);
    }

    // Unstoppable: a thin bubble of moonlight, bright at its rim.
    const held = new Set<number>();
    for (const u of c.state.units) {
      if (u.dead || c.hidden.has(u.id) || !hasStatus(u, "unstoppable") || !kitHas(u, SLOT, CODE)) continue;
      held.add(u.id);
      let b = this.bubbles.get(u.id);
      if (!b) {
        b = { m: shell(), t: 0 };
        b.m.scale.set(BUBBLE.r, BUBBLE.r * BUBBLE.tall, BUBBLE.r);
        kit.group.add(b.m);
        this.bubbles.set(u.id, b);
      }
      b.t += dt;
      const p = c.pos(u);
      b.m.position.set(p.x, BUBBLE.y, p.z);
      set(b.m, "uA", BUBBLE.a * Math.min(1, b.t / BUBBLE.in) * Math.min(1, statusTime(u, "unstoppable") / BUBBLE.out));
    }
    for (const [id, b] of this.bubbles) {
      if (held.has(id)) continue;
      drop(b.m);
      this.bubbles.delete(id);
    }
  }

  private drop(id: number, g: Glide): void {
    drop(g.path);
    this.glides.delete(id);
  }

  clear(): void {
    for (const [id, g] of this.glides) this.drop(id, g);
    for (const b of this.bubbles.values()) drop(b.m);
    this.bubbles.clear();
    this.starts.clear();
  }

  warm(): void {
    this.kit.group.add(under(tideStrip(1, PATH.half), PATH.under), shell());
    wave(this.kit, 0, 0, 0.3, 1.5, 0.32, 0.22, 0.45);
  }
}
