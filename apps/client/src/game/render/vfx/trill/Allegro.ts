// Allegro, his Q (the approved preview tools/vfx-preview/kits/trill_kit.js, take «Пассаж»).
// Instant, so the brightness is in the press: over his head a flash and a ring (the Fork flung up), and a run of five
// notes, fast, from him to the friend on an arc, each flashing as it arrives. On the friend: shards of slate fly off
// (what weighed it down is gone), a flash, a ring, haste on its legs. The shield, while it holds: the owner's pick,
// «клетка стана», five rings of the stave opening from its middle and three great circles turning round the friend,
// almost no skin, flashing as it appears; three notes circle inside it. It fades softly when the shield goes. The view
// draws no bubble on top (the `shell` hook, codeEffects.ts shellOn).

import type { SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, UP, V, arc, chestAt, easeOut, tail, takeFrom, type Pooled } from "./engine.ts";
import { GLYPH, type Volume } from "./parts.ts";
import { shellOn } from "../codeEffects.ts";

/** Over his head (m); the run of notes: how many, how long they fly (s), a beat between them. */
const RUN = { top: 2.15, n: 5, fly: 0.16, beat: 0.03 };
/** The shell: its middle (m), its shape, how long it fades when the shield goes (s), the notes inside. */
const SHELL = { y: 0.95, scale: [0.95, 1.12], fade: 0.35, notes: 3, orbit: 0.75 } as const;
/** Shards of slate thrown off the friend. */
const SHARDS = { n: 10, life: 0.35, r: 0.55 };

interface Shell {
  shell: Pooled<Volume> | null;
  age: number;
  /** Since the shield went (s), fading; -1 while it holds. */
  gone: number;
  /** Held this frame. */
  held: boolean;
}

const _a = V();
const _b = V();

export class Allegro {
  private readonly shells = new Map<number, Shell>();

  constructor(private readonly e: Engine) {}

  /** The press (its buff): the flash over his head, the run of notes to the friend, then the weight coming off. */
  buff(ev: Extract<SimEvent, { t: "buff" }>, c: FxCtx): void {
    const { e } = this;
    const target = ev.target ?? ev.unit;
    const caster = c.state.units.find((u) => u.id === ev.unit);
    if (!caster) return;
    const seenCaster = !c.hidden.has(caster.id);
    const at = c.pos(caster);
    const top = V(at.x, RUN.top, at.z);
    if (seenCaster) {
      e.pop(top, 2.4, 0.22, { rosin: true });
      e.ring(top, 0.2, 1.1, 0.22, { w: 0.06, a: 0.9, hot: 0.5 });
    }
    // The run flies to the friend where it is now, each frame.
    const P = V();
    const ch = V();
    for (let i = 0; i < RUN.n; i++) {
      const side = (i - 2) * 0.18;
      e.live(
        RUN.fly,
        (k) => {
          const p = e.at(target, P);
          if (!p || !seenCaster) return;
          chestAt(p.x, p.z, ch);
          const q = arc(top, ch, easeOut(k), 0.9 + side, _a);
          q.x += side * Math.sin(Math.PI * k);
          e.note(q, 0.42, 1, 0.4 * (1 - k), 0.3 * Math.sin(k * 8 + i), i % 2 ? GLYPH.sixteenth : GLYPH.eighth);
          e.glow.own.bb(q, 0.9, 0.45, 0.3);
        },
        i * RUN.beat,
        () => {
          const p = e.at(target, P);
          if (p) e.pop(chestAt(p.x, p.z, ch).add(V(rand(-0.2, 0.2), rand(-0.1, 0.3), 0)), 1.1, 0.18, { rosin: true });
        },
      );
    }
    e.live(RUN.fly, () => {}, 0, () => this.free(target));
  }

  /** The weight comes off the friend: slate shards thrown out, a flash, a ring, haste. */
  private free(unit: number): void {
    const { e } = this;
    const p = e.at(unit, V());
    if (!p) return;
    for (let i = 0; i < SHARDS.n; i++) {
      const ang = (i / SHARDS.n) * TAU;
      const q = V(p.x + Math.cos(ang) * SHARDS.r, rand(0.55, 0.95), p.z + Math.sin(ang) * SHARDS.r);
      const v = V(Math.cos(ang), rand(0.2, 0.8), Math.sin(ang)).multiplyScalar(rand(4, 6));
      e.live(SHARDS.life, (k, _age, dt) => {
        v.multiplyScalar(Math.exp(-5 * dt));
        v.y -= 6 * dt;
        q.addScaledVector(v, dt);
        e.stl.ax(q, v, 0.3 * (1 - 0.5 * k), 0.12, tail(k, 0.2), 0.3);
      });
    }
    const ch = chestAt(p.x, p.z);
    e.pop(ch, 2.4, 0.22, { rosin: true });
    e.ring(ch, 0.2, 1.4, 0.25, { w: 0.07, a: 1, hot: 0.6 });
    e.haste(unit, 0.05);
  }

  breakShield(unit: number): void {
    const s = this.shells.get(unit);
    if (s) this.give(s);
    this.shells.delete(unit);
  }

  /** Every frame: a shell round each body whose shield an Allegro gave, fading when it goes. */
  frame(c: FxCtx, dt: number): void {
    for (const u of c.state.units) {
      if (u.dead || shellOn(c.state, u) !== "trill_allegro") continue;
      let s = this.shells.get(u.id);
      // A new shield, or one given again while the last was fading: it appears afresh.
      if (!s || s.gone >= 0) this.shells.set(u.id, (s = { shell: s?.shell ?? null, age: 0, gone: -1, held: true }));
      s.held = true;
    }
    for (const [id, s] of this.shells) {
      s.age += dt;
      if (s.held) s.gone = -1;
      else s.gone = Math.max(0, s.gone) + dt;
      s.held = false;
      const out = s.gone < 0 ? 1 : 1 - s.gone / SHELL.fade;
      const u = c.state.units.find((q) => q.id === id);
      if (out <= 0 || !u) {
        this.give(s);
        this.shells.delete(id);
        continue;
      }
      s.shell ??= takeFrom(this.e.shells);
      if (c.hidden.has(id)) {
        if (s.shell) s.shell.o.visible = false;
        continue;
      }
      this.draw(s, c.pos(u), out);
    }
  }

  private draw(s: Shell, at: { x: number; z: number }, out: number): void {
    const { e } = this;
    const age = s.age;
    if (s.shell) {
      const m = s.shell.o;
      const pop = age < 0.12 ? 0.7 + 0.45 * easeOut(age / 0.12) : 1.15 - 0.15 * Math.min(1, (age - 0.12) / 0.15);
      const u = m.material.uniforms;
      m.visible = true;
      m.position.set(at.x, SHELL.y, at.z);
      m.rotation.y = age * 0.5;
      m.scale.set(SHELL.scale[0] * pop, SHELL.scale[1] * pop, SHELL.scale[0] * pop);
      u.uHit!.value = age < 0.15 ? 0.21 * (1 - age / 0.15) : 0;
      u.uA!.value = (age < 0.1 ? 1.03 - 0.35 * (age / 0.1) : 0.68) * out ** 1.4;
      u.uOpen!.value = Math.min(1, age / 0.25);
      u.uTime!.value = age;
    }
    for (let i = 0; i < SHELL.notes; i++) {
      const ang = age * 4.2 + (i / SHELL.notes) * TAU;
      _b.set(at.x + Math.cos(ang) * SHELL.orbit, 1.0 + 0.25 * Math.sin(ang * 1.5 + i), at.z + Math.sin(ang) * SHELL.orbit);
      e.note(_b, 0.3, 0.9 * out * Math.min(1, age / 0.15), 0, 0.2 * Math.sin(ang), GLYPH.eighth);
    }
  }

  private give(s: Shell): void {
    if (!s.shell) return;
    s.shell.o.visible = false;
    s.shell.busy = false;
    s.shell = null;
  }

  clear(): void {
    for (const s of this.shells.values()) this.give(s);
    this.shells.clear();
  }

  /** Every part once: a shell and its notes, a shard. */
  warm(): void {
    const s: Shell = { shell: takeFrom(this.e.shells), age: 0.05, gone: -1, held: true };
    this.draw(s, { x: 0, z: 0 }, 1);
    this.e.stl.ax(V(0, 1, 0), UP, 0.3, 0.12, 1, 0.3);
    s.shell!.busy = false;
  }
}
