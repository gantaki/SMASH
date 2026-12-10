// The shields he gives (Spit Out's friend, Hitchhiker's riders and himself, Big Gulp's allies; the approved preview
// tools/vfx-preview/kits/gulp_kit.js, its `shell`): a round shell of his jelly closed round whoever holds one, round and
// never an oval, marbled with slow clouds of denser jelly and pale folds (the owner's calls). It springs open and
// settles fast, quivers while it holds, takes a dent where a hit lands on it, and at its end melts down the body, or,
// broken, bursts into drops that are gone at the floor. The view draws no bubble on top (the `shell` hook,
// codeEffects.ts shellOn). Big Gulp's own thick shell round him while he holds everyone is drawn here too.

import { statusOf, type SimEvent, type Unit } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import { shellOn } from "../codeEffects.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, V, clamp01, type Pooled } from "./engine.ts";
import { isGulpCode } from "./codes.ts";
import type { Shell as Mesh } from "./parts.ts";

/** How it springs open and settles (per s), how fast a dent fills back (per s), how long it melts at its end (s). */
const FEEL = { open: 18, ring: 24, dent: 7, melt: 0.22 };
/** Its size round a champion: the radius of the sphere (m) and the height of its middle, for a body of radius 0.75. */
const FIT = { r: 1.02, y: 0.95 };
/** Round the squat toad himself. */
const TOAD = { r: 0.95, y: 0.7 };
/** Time left on a shield (s) when it went that reads as broken (it bursts) rather than run out (it melts). */
const BROKEN = 0.12;

/** One shell on a body. */
interface On {
  s: Pooled<Mesh>;
  unit: number;
  age: number;
  /** Since it went (s); -1 while it holds. */
  gone: number;
  /** Seconds left on the shield last frame. */
  left: number;
  /** Shrunk by draining hits (Big Gulp's), 1 whole. */
  size: number;
  /** Big Gulp's: thicker, its size a share of his swollen body. */
  thick: number;
  grow: number;
  burst: boolean;
  /** The last place it was drawn (its middle), its radius. */
  at: ReturnType<typeof V>;
  r: number;
}

export class Shells {
  private readonly on = new Map<number, On>();
  private readonly gulps = new Map<number, On>();
  /** Units whose shell waits: they are still flying out of his mouth in a glob (Mouth.ts). */
  readonly held = new Set<number>();

  constructor(private readonly e: Engine) {}

  /** A hit taken on a shield: the shell dents where it came from. */
  damage(ev: Extract<SimEvent, { t: "damage" }>, c: FxCtx): void {
    if (ev.absorbed <= 0) return;
    const on = this.on.get(ev.target) ?? this.gulps.get(ev.target);
    if (!on || on.gone >= 0) return;
    const src = c.state.units.find((u) => u.id === ev.source);
    const d = src ? V(src.x - ev.x, 0.2, src.z - ev.z) : V(rand(-1, 1), 0.2, rand(-1, 1));
    if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
    const u = on.s.o.material.uniforms;
    (u.uDent!.value as ReturnType<typeof V>).copy(d.normalize());
    u.uDentK!.value = 1;
  }

  /** Big Gulp's thick shell round him, from the swallow until he lets go (end: it bursts). */
  gulp(unit: number, on: boolean): void {
    const cur = this.gulps.get(unit);
    if (on && !cur) {
      const s = this.e.takeShell();
      if (s) this.gulps.set(unit, this.make(s, unit, 0.6, 0.86));
    } else if (!on && cur && cur.gone < 0) {
      cur.gone = 0;
      cur.burst = true;
    }
  }

  /** Big Gulp's shell quivers on each tick (a dent from below, nothing drained). */
  tick(unit: number): void {
    const on = this.gulps.get(unit);
    if (!on) return;
    const u = on.s.o.material.uniforms;
    (u.uDent!.value as ReturnType<typeof V>).set(rand(-1, 1), -0.2, rand(-1, 1)).normalize();
    u.uDentK!.value = 0.6;
  }

  private make(s: Pooled<Mesh>, unit: number, thick: number, grow: number): On {
    s.o.material.uniforms.uThick!.value = thick;
    return { s, unit, age: 0, gone: -1, left: 1, size: 1, thick, grow, burst: false, at: V(), r: 1 };
  }

  frame(c: FxCtx, dt: number): void {
    const { e } = this;
    const state = c.state;
    // Who holds a shield of his.
    for (const u of state.units) {
      if (u.kind !== "champion" || !e.unit(u.id) || this.held.has(u.id)) continue;
      const code = shellOn(state, u);
      if (!isGulpCode(code)) continue;
      let on = this.on.get(u.id);
      if (on && on.gone >= 0) {
        // A new shield before the last one finished melting: the old shell goes, a new one opens.
        e.giveShell(on.s);
        this.on.delete(u.id);
        on = undefined;
      }
      if (!on) {
        const s = e.takeShell();
        if (!s) continue;
        on = this.make(s, u.id, 0, 1);
        this.on.set(u.id, on);
      }
      on.left = statusOf(u, "shield")?.time ?? 0;
    }
    this.step(this.on, dt, (on, u) => !!u && isGulpCode(shellOn(state, u)) && !this.held.has(on.unit));
    this.step(this.gulps, dt, (on) => !on.burst);
  }

  private step(map: Map<number, On>, dt: number, holds: (on: On, u: Unit | null) => boolean): void {
    const { e } = this;
    for (const [id, on] of map) {
      const u = e.unit(id);
      if (on.gone < 0 && !holds(on, u)) {
        on.gone = 0;
        on.burst = on.burst || on.left > BROKEN;
      }
      const m = on.s.o;
      const uni = m.material.uniforms;
      on.age += dt;
      if (on.gone >= 0) on.gone += dt;
      // Burst: gone at once in drops; melted: down the body over FEEL.melt.
      if (on.gone >= 0 && (on.burst || on.gone >= FEEL.melt || !u)) {
        if (on.burst && on.gone > 0) this.burst(on);
        e.giveShell(on.s);
        map.delete(id);
        continue;
      }
      if (!u) continue;
      const toad = u.kind === "champion" && u.champion === "gulp";
      const fit = toad ? TOAD : FIT;
      // Its body's size (Big Gulp swells him: the sim's own radius says by how much).
      const body = u.radius / 0.75;
      const open = 1 - Math.exp(-on.age * FEEL.open) * Math.cos(on.age * FEEL.ring);
      const melt = on.gone >= 0 ? clamp01(on.gone / FEEL.melt) : 0;
      uni.uDentK!.value = Math.max(0, uni.uDentK!.value - dt * FEEL.dent);
      const r = fit.r * (toad ? body : Math.max(1, body)) * open * on.size * on.grow;
      e.at(u, fit.y * (toad ? body : 1) * (1 - 0.55 * melt), on.at);
      on.r = r;
      m.position.copy(on.at);
      m.scale.set(r * (1 + 0.15 * melt), r * (1 - 0.7 * melt), r * (1 + 0.15 * melt));
      uni.uA!.value = Math.min(1, on.age * 10) * (1 - melt * melt);
      m.visible = true;
      // Melting, it drips down the body.
      if (melt > 0 && Math.random() < 0.6) {
        const a = rand(0, TAU);
        e.fling(V(on.at.x + Math.cos(a) * r * 0.8, on.at.y, on.at.z + Math.sin(a) * r * 0.8), V(0, -1, 0), rand(0.05, 0.08));
      }
    }
  }

  /** A shell broken: drops thrown off all round it, a flash. */
  private burst(on: On): void {
    const { e } = this;
    for (let i = 0; i < 12; i++) {
      const v = V(rand(-1, 1), rand(0, 1.2), rand(-1, 1))
        .normalize()
        .multiplyScalar(rand(2, 3.8));
      e.fling(on.at.clone().addScaledVector(v.clone().normalize(), on.r * 0.8), v, rand(0.06, 0.1));
    }
    e.pop(on.at, 1.0, 0.14, { a: 0.4 });
  }

  clear(): void {
    for (const on of [...this.on.values(), ...this.gulps.values()]) this.e.giveShell(on.s);
    this.on.clear();
    this.gulps.clear();
    this.held.clear();
  }
}
