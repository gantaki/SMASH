// The Bog (the approved preview tools/vfx-preview/kits/gulp_kit.js, take «Bog»; the owner's calls: lighter and clean,
// no outline, an irregular edge). A glob swells at his lips through the wind-up; he lobs it high to the point, it lands
// and spreads into the bog through the delay (the spread is the count, under the game's own circle). The bog is his
// jelly over the floor with soft patches of pale mud in it, pale swirls turning slowly on its film, its edge lobed and
// bayed; bubbles rise in it and pop. An enemy standing in it is stuck: jelly quivering round its feet, strings from its
// feet back to the floor that snap on each tick and catch again. At its end it dries and goes.

import type { ChampionUnit, SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, UP, V, clamp01, easeOut, fwdOf, type Pooled } from "./engine.ts";
import { lay, type Bog as Mesh, type Strip } from "./parts.ts";

/** The lob (s, its height in m), how long the landed glob takes to spread into the bog (s), how long it dries (s). */
const LOB = { dur: 0.28, h: 2.2, spread: 0.22, dry: 0.5 };
/** Bubbles rising in it (a second, for a bog of radius 3), their size (m). */
const BUBBLES = { rate: 5, size: [0.12, 0.26] as const };
/** Its zone's clock (content: gulp.ts, the Bog's tickInterval): the strings at a stuck foe's feet snap on each tick. */
const TICK = 0.5;
/** How long it waits for its zone after the delay before it dries anyway (a cast that left none). */
const GRACE = 0.4;

interface Bogging {
  /** The ground the cast made (groundSpawn), then the zone it left. */
  ground: number;
  zone: number;
  x: number;
  z: number;
  r: number;
  team: 0 | 1;
  delay: number;
  m: Pooled<Mesh> | null;
  age: number;
  /** Since it began to dry (s); -1 while it holds. */
  dry: number;
  seed: number;
}

const _a = V();
const _b = V();

export class Bog {
  private readonly bogs: Bogging[] = [];
  /** Strings at the feet of the foes stuck in a bog, by foe. */
  private readonly feet = new Map<number, (Strip | null)[]>();
  /** Who cast the Bog last, by ability (its groundSpawn names no caster). */
  private readonly casters = new Map<string, number>();

  constructor(private readonly e: Engine) {}

  /** A wind-up: a glob swelling at his lips. */
  cast(u: ChampionUnit, k: number): void {
    const m = this.e.mouth(u, _a).addScaledVector(fwdOf(u.face, _b), 0.1 * k);
    this.e.goo.bb(m, 0.12 + 0.4 * easeOut(k), Math.min(1, k * 5), 2.7, 1);
  }

  fire(ev: Extract<SimEvent, { t: "abilityFire" }>): void {
    this.casters.set(ev.abilityId, ev.unit);
  }

  /** The cast lands its ground: the lob to it, the spread, then the bog (held while its zone lasts). */
  spawn(ev: Extract<SimEvent, { t: "groundSpawn" }>, c: FxCtx): void {
    const { e } = this;
    const caster = this.casters.get(ev.abilityId) ?? -1;
    const cu = c.state.units.find((u) => u.id === caster);
    const g = c.state.grounds.find((x) => x.id === ev.id);
    const b: Bogging = { ground: ev.id, zone: -1, x: ev.x, z: ev.z, r: ev.radius, team: cu?.team ?? g?.team ?? 0, delay: g?.delay ?? 0.5, m: null, age: 0, dry: -1, seed: rand(0, 40) };
    this.bogs.push(b);
    const from = cu && cu.kind === "champion" && e.unit(cu.id) ? e.mouth(cu) : null;
    if (!from) {
      this.land(b);
      return;
    }
    const to = V(ev.x, 0.2, ev.z);
    const p = V();
    const prev = from.clone();
    const seed = rand(0, 9);
    e.live(
      Math.min(LOB.dur, b.delay * 0.6),
      (k) => {
        prev.copy(p);
        p.copy(from).lerp(to, k);
        p.y += Math.sin(Math.PI * k) * LOB.h;
        const v = _a.copy(p).sub(prev);
        e.goo.ax(p, v.lengthSq() > 1e-6 ? v : UP, 0.62, 0.48, 1, seed, 1);
        if (Math.random() < 0.4) e.fling(p, V(rand(-0.3, 0.3), -1, rand(-0.3, 0.3)), 0.06);
      },
      0,
      () => this.land(b),
    );
  }

  /** The glob lands: a splash, flecks, and the bog begins to spread. */
  private land(b: Bogging): void {
    const { e } = this;
    const at = V(b.x, 0.03, b.z);
    e.splat(at, 1.4, { life: 0.4 });
    e.flecks(V(b.x, 0.3, b.z), 10, { spd: [2, 4] });
    const m = e.bogs.find((x) => !x.busy) ?? null;
    if (!m) return;
    m.busy = true;
    const u = m.o.material.uniforms;
    m.o.position.set(b.x, 0.03, b.z);
    m.o.scale.setScalar(b.r);
    u.uSeed!.value = b.seed;
    u.uDry!.value = 0;
    u.uR!.value = 0;
    u.uA!.value = 1;
    m.o.visible = true;
    b.m = m;
    b.age = 0;
  }

  /** Its zone appears (SimEvent zoneSpawn): the bog is held while it lasts. */
  zone(ev: Extract<SimEvent, { t: "zoneSpawn" }>): void {
    let best: Bogging | null = null;
    let bd = 0.6;
    for (const b of this.bogs) {
      const d = Math.hypot(b.x - ev.x, b.z - ev.z);
      if (b.zone < 0 && d < bd) {
        bd = d;
        best = b;
      }
    }
    if (best) best.zone = ev.id;
  }

  frame(c: FxCtx, dt: number): void {
    const { e } = this;
    const stuck = new Set<number>();
    for (let i = this.bogs.length - 1; i >= 0; i--) {
      const b = this.bogs[i]!;
      if (!b.m) {
        // Still in the air: a ground that is gone before it lands leaves nothing.
        if (!c.state.grounds.some((g) => g.id === b.ground) && b.zone < 0 && b.age > b.delay + GRACE) this.bogs.splice(i, 1);
        b.age += dt;
        continue;
      }
      b.age += dt;
      const zone = b.zone >= 0 ? c.state.zones.find((z) => z.id === b.zone) : undefined;
      if (b.dry < 0 && ((b.zone >= 0 && !zone) || (b.zone < 0 && b.age > LOB.spread + b.delay + GRACE))) b.dry = 0;
      if (b.dry >= 0) b.dry += dt;
      const u = b.m.o.material.uniforms;
      const dry = clamp01(b.dry / LOB.dry);
      u.uR!.value = easeOut(Math.min(1, b.age / LOB.spread)) * (1 - 0.04 * Math.sin(b.age * 2));
      u.uDry!.value = b.dry >= 0 ? dry : 0;
      u.uA!.value = 1 - dry * dry;
      if (b.dry >= LOB.dry) {
        b.m.o.visible = false;
        b.m.busy = false;
        this.bogs.splice(i, 1);
        continue;
      }
      if (b.dry >= 0 || !zone) continue;
      // Life in it: bubbles rising and popping.
      if (Math.random() < dt * BUBBLES.rate * (b.r / 3) ** 2) this.bubble(b);
      // A foe stuck in it.
      for (const t of c.state.units) {
        if (t.kind !== "champion" || t.team === b.team || !e.unit(t.id)) continue;
        const p = c.pos(t);
        if (Math.hypot(p.x - b.x, p.z - b.z) > b.r) continue;
        stuck.add(t.id);
        // Use uninterrupted time on the actual target. Leaving resets the warning, even for a late entry.
        const held = zone.inside.find(v => v.unit === t.id)?.time ?? 0;
        const sink = zone.sink && !zone.sunk.includes(t.id) ? clamp01(held / zone.sink.after) : 0;
        this.stuck(t.id, p, t.face, zone.time, sink);
      }
    }
    for (const [id, st] of this.feet) {
      if (stuck.has(id)) continue;
      for (const s of st) e.strands.give(s);
      this.feet.delete(id);
    }
  }

  /** A bubble rising out of the bog and popping: a thin ring, two flecks that leave tiny blots. */
  private bubble(b: Bogging): void {
    const { e } = this;
    const a = rand(0, TAU);
    const r = Math.sqrt(Math.random()) * Math.max(0.3, b.r - 0.5);
    const at = V(b.x + Math.cos(a) * r, 0.06, b.z + Math.sin(a) * r);
    const sz = rand(BUBBLES.size[0], BUBBLES.size[1]);
    const seed = rand(0, 9);
    const p = V();
    e.live(
      rand(0.35, 0.6),
      (k) => e.goo.bb(p.copy(at).setY(0.04 + sz * 0.4 * k), sz * 2 * easeOut(k), 1, seed, 0.4, sz * 1.6 * easeOut(k)),
      0,
      () => {
        e.ring(at.clone().setY(0.1), sz * 0.6, sz * 1.6, 0.14, { w: 0.02, a: 0.35 });
        e.flecks(at, 2, { spd: [0.6, 1.2], up: [1, 2], size: [0.03, 0.05], blot: [0.1, 0.16] });
      },
    );
  }

  /** A foe stuck in the bog: jelly round its feet, strings from its feet to the floor snapping on each tick. */
  private stuck(id: number, p: { x: number; z: number }, face: number, zoneTime: number, sink: number): void {
    const { e } = this;
    const rise = sink * sink;
    const sx = Math.cos(face);
    const sz = -Math.sin(face);
    for (let i = 0; i < 2; i++) {
      const side = i ? 0.16 : -0.16;
      e.goo.bb(_a.set(p.x + sx * side, 0.16 + 0.24 * rise, p.z + sz * side), 0.42 + 0.35 * rise, 1, 6 + i + id, 1, 0.3);
    }
    let st = this.feet.get(id);
    if (!st) {
      st = [e.strands.take(), e.strands.take()];
      this.feet.set(id, st);
    }
    const ph = (((zoneTime % TICK) + TICK) % TICK) / TICK;
    const back = fwdOf(face, V()).negate();
    st.forEach((s, i) => {
      if (!s) return;
      const side = i ? 0.16 : -0.16;
      const foot = _a.set(p.x + sx * side, 0.12, p.z + sz * side);
      const anchor = _b.copy(foot).addScaledVector(back, 0.25 + 0.9 * ph).add(V(sx * side * 0.6, -0.1, sz * side * 0.6));
      lay(s, foot, anchor, { w: 0.05 + 0.09 * rise, sag: 0.04, neck: ph > 0.8 ? (ph - 0.8) / 0.2 : 0 });
    });
  }

  clear(): void {
    for (const b of this.bogs) {
      if (!b.m) continue;
      b.m.o.visible = false;
      b.m.busy = false;
    }
    this.bogs.length = 0;
    for (const st of this.feet.values()) for (const s of st) this.e.strands.give(s);
    this.feet.clear();
    this.casters.clear();
  }
}
