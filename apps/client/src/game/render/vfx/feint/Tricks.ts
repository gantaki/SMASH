// Her tricks (the approved preview tools/vfx-preview/kits/feint.js, takes Switch, Fake Out, Double Bluff, Double):
// - Switch: a pane of mirror light flashes at both ends, a glint, feathers shaken off, and a streak between them; the
//   same whether she trades places with a double or blinks and leaves a still image (the image pops like any double).
//   Shown to her own team only, as the view has it (GameView, "swap"): to the other team two that look alike trade
//   places, and nothing marks it.
// - Fake Out: three diamond shards circle the chest of whoever plays her bluff, for as long as the stance lasts; by
//   the view's rule for the clip (figures.ts) and its secret (GameView hides the stance from the other team). Struck,
//   the one hit pops, exactly as a double pops; where she stands now nothing at all. With no double out, she steps
//   away under a veil: feathers shaken off and a short streak, for her own team (the other team sees only the pop).
// - Double Bluff: where the bluff popped, a cloud of feathers circling slowly down, a violet haze, a ring at its edge.
// - Double: summoned, a pane flashes where she stands (both stand there, so it tells neither), a glint, feathers.
// The shared pop is the engine's (engine.ts): every unit of hers that pops or goes is drawn by it.

import { getChampion } from "@smash/content";
import { abilityOf, type SimEvent } from "@smash/sim";
import { rand, TAU } from "../../gfx.ts";
import { smokeTexture } from "../light.ts";
import type { FxCtx } from "../kits.ts";
import { CHEST, V, type Engine } from "./engine.ts";
import { doublesPlaying } from "./figures.ts";
import { feintCode } from "./codes.ts";

/** The stance's shards: how many, radius and height round the chest (m), turns a second (rad), length, width, tint; how fast they come and go (s). */
const STANCE = { n: 3, r: 0.85, y: 1.15, bob: 0.18, spin: 3.2, len: 0.42, w: 0.19, tint: 0.15, ramp: 0.1 };
/** The cloud's feathers, haze puffs and rings (m, s). */
const CLOUD = { feathers: 30, puffs: 9, puffAt: 1.6, puffLife: 2, puffSize: [1.6, 2.8], puffOpacity: 0.32, edge: 2, edgeW: 0.1, edgeA: 0.45, rush: 0.35, rushW: 0.12, rushA: 0.7 } as const;

type Swap = Extract<SimEvent, { t: "swap" }>;
type FakeOut = Extract<SimEvent, { t: "fakeOut" }>;

const _a = V();
const _b = V();

export class Tricks {
  constructor(private readonly eng: Engine) {}

  /** The same at both ends of a Switch: a pane flashing, a glint, feathers shaken off, motes. */
  private flash(x: number, z: number): void {
    this.eng.pane(x, z);
    this.eng.glint(V(x, CHEST, z), 1.8, 0.24);
    this.eng.shake(x, z, 4);
    this.eng.motes(V(x, 1.1, z), 10, 3);
  }

  /** A Switch (a trade with a double, or a blink leaving an image), or a step from mirror to mirror in her hall. */
  swap(c: FxCtx, e: Swap): void {
    const u = c.state.units.find((x) => x.id === e.unit);
    if (!u || u.team !== c.viewerTeam) return;
    const hall = u.kind === "champion" && u.mirrors > 0;
    for (const [x, z] of [
      [e.x, e.z],
      [e.toX, e.toZ],
    ] as const) {
      if (hall) {
        this.eng.pane(x, z, { dur: 0.4 });
        this.eng.glint(V(x, CHEST, z), 1.6, 0.22);
      } else this.flash(x, z);
    }
    this.eng.streak(_a.set(e.x, CHEST, e.z), _b.set(e.toX, CHEST, e.toZ));
  }

  /** Every frame: the stance's shards on whoever plays her bluff. */
  stance(c: FxCtx): void {
    for (const u of c.state.units) {
      if (u.kind !== "champion" || !u.fakeOut || u.dead) continue;
      const a = abilityOf(u, u.fakeOut.slot);
      if (a?.kind !== "fakeOut" || feintCode(a.id) !== "feint_fake_out") continue;
      // A stance nobody sees: the other team is shown nothing of it (GameView, abilityFire).
      if (u.team !== c.viewerTeam) continue;
      const left = u.fakeOut.time;
      const k = Math.min(1, (a.duration - left) / STANCE.ramp, left / STANCE.ramp);
      if (!c.hidden.has(u.id)) {
        const p = c.pos(u);
        this.orbit(p.x, p.z, c.time, k);
      }
      doublesPlaying(c, u, u.fakeOut.slot, a, (x, z) => this.orbit(x, z, c.time, k));
    }
  }

  private orbit(x: number, z: number, t: number, a: number): void {
    for (let i = 0; i < STANCE.n; i++) {
      const q = t * STANCE.spin + (i * TAU) / STANCE.n;
      _a.set(x + Math.cos(q) * STANCE.r, STANCE.y + STANCE.bob * Math.sin(q * 2 + i), z + Math.sin(q) * STANCE.r);
      this.eng.sparkSet.put(_a, _b.set(-Math.sin(q), 0.25, Math.cos(q)), STANCE.len, STANCE.w, a, STANCE.tint);
    }
  }

  /** The stance was struck. With a double out it popped already (doublePop): nothing more, above all where she is now. */
  fakeOut(c: FxCtx, e: FakeOut): void {
    if (e.double >= 0) return;
    // She was the one that popped, to everyone's eye; she stepped away under a veil.
    this.eng.pop(e.x, e.z);
    const u = c.state.units.find((x) => x.id === e.unit);
    if (!u || u.team !== c.viewerTeam) return;
    this.eng.shake(e.x, e.z, 10);
    this.eng.glint(V(e.x, CHEST, e.z), 1.4, 0.2);
    this.eng.streak(_a.set(e.x, CHEST, e.z), _b.set(e.toX, CHEST, e.toZ), 0.2, 0.1, 0.45);
  }

  /** Double Bluff's cloud of feathers round (x, z), `radius` m (the pop is drawn by itself). */
  cloud(x: number, z: number, radius: number): void {
    const centre = { x, z };
    for (let i = 0; i < CLOUD.feathers; i++) {
      const a = rand(0, TAU);
      const r = Math.sqrt(Math.random()) * (radius - 0.2);
      this.eng.flut(V(x + Math.cos(a) * r * 0.3, rand(0.6, 2.2), z + Math.sin(a) * r * 0.3), V(Math.cos(a) * r * 1.6, rand(0.2, 1.2), Math.sin(a) * r * 1.6), rand(0.28, 0.42), rand(1.8, 2.2), { g: 0.35, swirl: centre, fade: 0.25 });
    }
    for (let i = 0; i < CLOUD.puffs; i++) {
      const a = (i / CLOUD.puffs) * TAU;
      const at = CLOUD.puffAt * (radius / 3);
      this.eng.kit.puff(x + Math.cos(a) * at, 0.9, z + Math.sin(a) * at, {
        v: V(Math.cos(a) * 0.6, 0.15, Math.sin(a) * 0.6),
        life: CLOUD.puffLife,
        s0: CLOUD.puffSize[0],
        s1: CLOUD.puffSize[1],
        tint: this.eng.pal.deep,
        opacity: CLOUD.puffOpacity,
        delay: rand(0, 0.1),
        map: smokeTexture(),
      });
    }
    this.eng.ring(x, z, radius, radius, CLOUD.edge, CLOUD.edgeW, CLOUD.edgeA);
    this.eng.ring(x, z, 0.5, radius, CLOUD.rush, CLOUD.rushW, CLOUD.rushA);
  }

  /**
   * Her Double is summoned: the same pane, glint and feathers at her and at the Double (which comes in beside her, not
   * where she stands), so neither figure is marked as the one that came second. Each is drawn only where the viewer
   * sees it.
   */
  summon(c: FxCtx, e: Extract<SimEvent, { t: "companionSummon" }>): void {
    const d = c.state.units.find((x) => x.id === e.unit);
    if (d?.kind !== "companion") return;
    const o = c.state.units.find((x) => x.id === d.owner);
    if (c.seen(d.owner, e.x, e.z)) this.summonAt(e.x, e.z);
    if (o && !c.hidden.has(o.id) && Math.hypot(o.x - e.x, o.z - e.z) > 0.3) this.summonAt(o.x, o.z);
  }

  private summonAt(x: number, z: number): void {
    this.eng.pane(x, z, { dur: 0.5 });
    this.eng.glint(V(x, CHEST, z), 1.8, 0.26);
    this.eng.shake(x, z, 6);
  }

  /** Whether unit `id` is one of the doubles of a champion whose kit is Feint's (her Double, an image, a Hall copy). */
  static feintDouble(c: FxCtx, id: number): boolean {
    const d = c.state.units.find((x) => x.id === id);
    if (d?.kind !== "companion") return false;
    const o = c.state.units.find((x) => x.id === d.owner);
    return o?.kind === "champion" && getChampion(o.champion).companion?.command.kind === "double" && feintCode(getChampion(o.champion).abilities.companion?.id) === "feint_double";
  }

  /** The cloud, the stance and the step once (the warm-up's kit). */
  warm(): void {
    this.cloud(0, 0, 3);
    this.orbit(0, 0, 0, 1);
    this.flash(0, 0);
  }
}
