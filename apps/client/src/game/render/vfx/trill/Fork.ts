// The Fork, his R (the approved preview tools/vfx-preview/kits/trill_kit.js, take «Гул»). Its model, its flight end over
// end and its shake after a pulse are Units.ts's; the reach of its pulse (the shove's warning, in its side's colour)
// is Fx.ts's. Drawn here: the throw, a violet streak behind it; standing, a soft wave of sound out to the hum's reach,
// tempo's band up each friend inside. While it stands, the bead between its prongs glows, and on every beat of its aura
// (0.5 s) a soft ring of tempo goes out over the floor, a note rising now and then. Rung: the prongs flash, rings of
// sound off them, a strong soft wave over the floor to the pulse's reach, a burst, a crown of ten notes, a flash on each
// enemy struck; for the 1.5 s before it can be rung again the bead's glow dies away and small rings go off it.

import * as THREE from "three";
import { onField, type CompanionUnit, type MatchState, type SimEvent } from "@smash/sim";
import { getChampion, type CompanionDef } from "@smash/content";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { FORK_BEAD, FORK_HEIGHT, stakeArcHeight } from "../../thrown.ts";
import { Engine, V, easeOut, tail } from "./engine.ts";

/** How bright the bead's ring is while it can't be rung (a power of what is left of its lock), and its small rings' beat (s). */
const RINGING = { fade: 1.6, beat: 0.3 };
/** The hum's rings: how long each lives (s), where it starts and how far inside the hum's edge it ends (m), every other beat a note. */
const HUM = { life: 1.1, r0: 0.4, inset: 0.55, w: [0.2, 0.32], a: 0.62 } as const;

/** A Fork on the field: where its throw began, what it has drawn. */
interface Standing {
  from: { x: number; z: number } | null;
  prev: THREE.Vector3 | null;
  /** Standing since (s), the last beat a ring went off, the last small ring, its pulse's last moment (view seconds). */
  up: number;
  beat: number;
  small: number;
  rung: number;
  seen: boolean;
}

const _a = V();

/** The `fork` command of the Fork owner `u`'s companion, when it is drawn by this module. */
function forkDef(state: MatchState, c: CompanionUnit): CompanionDef | undefined {
  const owner = state.units.find((u) => u.id === c.owner);
  const def = owner?.kind === "champion" ? getChampion(owner.champion).companion : undefined;
  return def?.vfx?.code === "trill_fork" && def.command.kind === "fork" && c.def === def.id ? def : undefined;
}

export class ForkFx {
  private readonly forks = new Map<number, Standing>();
  private clock = 0;

  constructor(private readonly e: Engine) {}

  /** Whether `unit` is a Fork this module draws. */
  owns(state: MatchState, unit: number): boolean {
    const c = state.units.find((u) => u.id === unit);
    return c?.kind === "companion" && !!forkDef(state, c);
  }

  /** It lands and starts to hum. */
  stand(ev: Extract<SimEvent, { t: "companionStand" }>, c: FxCtx): void {
    const s = this.forks.get(ev.unit);
    if (s) {
      s.up = this.clock;
      s.beat = -1;
    }
    if (c.hidden.has(ev.unit)) return;
    const { e } = this;
    const fork = c.state.units.find((u) => u.id === ev.unit);
    e.pop(_a.set(ev.x, 0.4, ev.z), 2.0, 0.22, { rosin: true });
    e.ring(_a.set(ev.x, 1.2, ev.z), 0.2, 1.4, 0.25, { w: 0.05, a: 0.9 });
    e.floor(ev.x, ev.z, { r0: 0.3, r1: ev.radius, n: 2, gap: 0.6, w: 0.3, dur: 0.6, a: 1.3, soft: 1 });
    if (!fork) return;
    for (const u of c.state.units) {
      if (u.team !== fork.team || u.kind !== "champion" || !onField(u) || c.hidden.has(u.id) || Math.hypot(u.x - ev.x, u.z - ev.z) > ev.radius) continue;
      e.body(u, true);
    }
  }

  /** Rung: always drawn, it is a shove. */
  pulse(ev: Extract<SimEvent, { t: "companionPulse" }>, c: FxCtx): void {
    const s = this.forks.get(ev.unit);
    if (s) s.rung = this.clock;
    const { e } = this;
    const top = V(ev.x, FORK_HEIGHT * FORK_BEAD, ev.z);
    e.pop(top, 2.6, 0.24, { rosin: true });
    e.pop(_a.set(ev.x, 0.6, ev.z), 4.2, 0.4, { hot: 0, a: 0.4 });
    for (let i = 0; i < 3; i++) e.ring(top, 0.2, 2.0 + i * 0.6, 0.3, { w: 0.07 - i * 0.015, a: 1 - i * 0.22, delay: i * 0.06, hot: 0.5 - i * 0.15 });
    e.floor(ev.x, ev.z, { r0: 0.3, r1: ev.radius, n: 3, gap: 0.5, w: 0.34, dur: 0.5, a: 1.8, soft: 1 });
    e.blast(top, 1.4);
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * TAU;
      e.loosen(top, V(Math.cos(ang) * rand(3.5, 5), rand(0.5, 2), Math.sin(ang) * rand(3.5, 5)), rand(0.26, 0.36), rand(0.8, 1.0), { g: 4, drag: 2.6 });
    }
    const team = c.state.units.find((u) => u.id === ev.unit)?.team;
    for (const u of c.state.units) {
      if (u.team === team || !onField(u) || c.hidden.has(u.id) || Math.hypot(u.x - ev.x, u.z - ev.z) > ev.radius + u.radius) continue;
      const at = c.pos(u);
      e.blast(V(at.x, 1.15, at.z), 0.7, V(at.x - ev.x, 0, at.z - ev.z).normalize());
    }
  }

  frame(c: FxCtx, dt: number): void {
    this.clock += dt;
    for (const u of c.state.units) {
      if (u.kind !== "companion" || u.dead) continue;
      const def = forkDef(c.state, u);
      if (!def || def.command.kind !== "fork") continue;
      let s = this.forks.get(u.id);
      if (!s) this.forks.set(u.id, (s = { from: null, prev: null, up: this.clock, beat: -1, small: -1, rung: -Infinity, seen: true }));
      s.seen = true;
      if (c.hidden.has(u.id)) continue;
      if (u.mode === "go") this.thrown(c, u, s, dt);
      else if (u.mode === "stand") this.standing(c, u, s, def.command);
    }
    for (const [id, s] of this.forks) {
      if (!s.seen) this.forks.delete(id);
      else s.seen = false;
    }
  }

  /** In the air: a streak and a glow behind it, on the arc its model flies (Units.ts). */
  private thrown(c: FxCtx, u: CompanionUnit, s: Standing, dt: number): void {
    const { e } = this;
    const at = c.pos(u);
    s.from ??= { x: at.x, z: at.z };
    s.up = this.clock;
    s.beat = -1;
    const total = Math.hypot(u.tx - s.from.x, u.tz - s.from.z);
    const left = Math.hypot(u.tx - at.x, u.tz - at.z);
    const p = total > 0.05 ? Math.min(1, Math.max(0, 1 - left / total)) : 1;
    const y = 4 * stakeArcHeight(total) * p * (1 - p) + FORK_HEIGHT / 2;
    const q = V(at.x, y, at.z);
    if (s.prev && dt > 0) {
      const d = q.clone().sub(s.prev);
      if (d.lengthSq() > 1e-6) e.sparkSet.ax(q, d, 0.9, 0.5, 0.8, 0.4);
    }
    e.glow.own.bb(q, 1.2, 0.4, 0.2);
    s.prev = q;
  }

  /** Standing: the bead's glow, small rings while it can't be rung, the hum's beat. */
  private standing(c: FxCtx, u: CompanionUnit, s: Standing, cmd: Extract<CompanionDef["command"], { kind: "fork" }>): void {
    const { e } = this;
    s.from = null;
    s.prev = null;
    const at = c.pos(u);
    const top = V(at.x, FORK_HEIGHT * FORK_BEAD, at.z);
    const r = this.clock - s.rung;
    const again = cmd.pulse.cooldown;
    const ringing = r >= 0 && r < again ? (1 - r / again) ** RINGING.fade : 0;
    e.rosin.bb(top, 0.32 + 0.35 * ringing, 1, 0.6 + 0.4 * ringing);
    e.glow.own.bb(top, 1.1 + 1.2 * ringing, 0.55, 0.15);
    const small = Math.floor(r / RINGING.beat);
    if (ringing > 0.05 && small !== s.small) {
      s.small = small;
      e.ring(top, 0.15, 0.5 + 0.8 * ringing, 0.3, { w: 0.03, a: 0.9 * ringing });
    }
    const beat = Math.floor((this.clock - s.up) / cmd.aura.interval);
    if (beat === s.beat) return;
    s.beat = beat;
    const x = at.x;
    const z = at.z;
    const hum = cmd.aura.radius;
    e.staveFor("tempo", HUM.life, (k) => ({ x, z, r: HUM.r0 + (hum - HUM.inset - HUM.r0) * easeOut(k), n: 1, w: HUM.w[0] + (HUM.w[1] - HUM.w[0]) * k, a: HUM.a * (k < 0.1 ? k / 0.1 : tail(k, 0.3)) }));
    if (beat % 2 === 0) e.loosen(top, V(rand(-0.4, 0.4), 1.2, rand(-0.4, 0.4)), 0.22, 1.1, { g: -0.2, drag: 1, sway: 0.15, alpha: 0.6, pal: "tempo" });
  }

  clear(): void {
    this.forks.clear();
  }

  /** Every part once: the streak, the bead, a hum ring. */
  warm(): void {
    const { e } = this;
    e.sparkSet.ax(V(0, 1, 0), V(0, 0, 1), 0.9, 0.5, 0.8, 0.4);
    e.staveFor("tempo", HUM.life, () => ({ x: 0, z: 0, r: 2, n: 1, w: 0.3, a: 1 }));
  }
}
