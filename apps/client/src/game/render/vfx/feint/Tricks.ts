// Her tricks (the approved preview tools/vfx-preview/kits/feint.js, takes Switch, Fake Out, Double Bluff, Double):
// - Switch: a pane of mirror light flashes at both ends, a glint, feathers shaken off, and a streak between them; the
//   same whether she trades places with a double or blinks and leaves a still image (the image pops like any double).
//   Shown to her own team only, as the view has it (GameView, "swap"): to the other team two that look alike trade
//   places, and nothing marks it.
// - Fake Out: a ring of feathers circles whoever plays her bluff, at two heights, for as long as the stance lasts;
//   by the view's rule for the clip (figures.ts) and its secret (GameView hides the stance from the other team).
//   Struck, the ring flies apart where she stood (her own team only, as the stance: to the other team the one hit
//   pops exactly as a double pops); where she stands now nothing at all. With no double out, she steps away under a
//   veil: feathers shaken off and a short streak, for her own team (the other team sees only the pop).
// - Double Bluff: where the bluff popped, a cloud of feathers circling slowly down, a violet haze, a ring at its edge.
// - Double: summoned, the same entrance at her and at the Double (so it tells neither): a tall pane over a narrow
//   one, a big glint and flare, a spiral of feathers rising, diamond sparks thrown out, a ring on the floor, a diamond standing in front.
// The shared pop is the engine's (engine.ts): every unit of hers that pops or goes is drawn by it.
// Over each, the Spine effect its ability names (spineManifest.ts, FxCtx.spine): Switch's `fire` (a slit of mirror
// light) at both ends, the Double's `fire` (its pane splitting in two) at her and at it, the Double's `end` (glass
// cracking) over every pop, hers in a Fake Out too.

import type * as THREE from "three";
import { getChampion } from "@smash/content";
import { abilityOf, type SimEvent } from "@smash/sim";
import { rand, TAU } from "../../gfx.ts";
import { smokeTexture } from "../light.ts";
import type { FxCtx } from "../kits.ts";
import { CHEST, V, type Engine } from "./engine.ts";
import { doublesPlaying } from "./figures.ts";
import { feintCode, slotVfx } from "./codes.ts";

/**
 * The stance's feathers: how many, the ring's radius (m), the two heights they alternate between and how far they
 * bob (m), turns a second (rad), the feather's length (m), its width as a share of it, its tint, its halo's alpha;
 * how fast the ring opens and closes (s); how hard it flies apart when struck (m/s out, up) and how long those last.
 */
const STANCE = { n: 10, r: 1.0, y: [0.75, 1.45], bob: 0.12, spin: 3.4, len: 0.55, w: 0.27, tint: 0.35, halo: 0.5, ramp: 0.15, out: [4.5, 7.5], up: [1.2, 3], life: [1.0, 1.4] } as const;
/** The Double's entrance at each figure: the panes (m, s), glints and flare (m), feathers, sparks, motes, the ring on the floor (m, s). */
const SUMMON = { paneH: 3.4, paneW: 1.9, paneDur: 0.6, paneA: 1.3, slitH: 4, slitW: 0.6, slitDur: 0.3, glint: 3.4, accent: 1.7, flare: 4, feathers: 16, sparks: 18, motes: 32, ring: 2.8, ringDur: 0.5, diamond: 1.5 } as const;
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
    const slit = slotVfx(c, u.id, "mobility", "fire");
    for (const [x, z] of [
      [e.x, e.z],
      [e.toX, e.toZ],
    ] as const) {
      c.spine(slit, x, z);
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

  /** Where feather `i` of a ring round (x, z) is at time `t` (the ring opened to share `k`), into `p`; its heading into `d`. */
  private feather(x: number, z: number, t: number, i: number, k: number, p: THREE.Vector3, d: THREE.Vector3): void {
    // Alternate feathers on the two heights, the upper tier a little ahead of the lower; each bobs slowly as a whole.
    const q = t * STANCE.spin + (i * TAU) / STANCE.n;
    const r = STANCE.r * (0.35 + 0.65 * k);
    p.set(x + Math.cos(q) * r, STANCE.y[i % 2]! + STANCE.bob * Math.sin(t * 2.2 + i * 1.7), z + Math.sin(q) * r);
    // Tip forward along the circle, leaning a little up the way it climbs.
    d.set(-Math.sin(q), 0.18 * Math.cos(t * 2.2 + i * 1.7), Math.cos(q)).normalize();
  }

  private orbit(x: number, z: number, t: number, a: number): void {
    for (let i = 0; i < STANCE.n; i++) {
      this.feather(x, z, t, i, a, _a, _b);
      // The flat of the feather turns to the eye and back, slowly, each at its own phase.
      const flat = 0.55 + 0.45 * Math.abs(Math.cos(t * 1.6 + i));
      this.eng.feathers.put(_a, _b, STANCE.len, STANCE.len * STANCE.w * flat, a, STANCE.tint);
      this.eng.glows.put(_a, _b, STANCE.len * 1.7, STANCE.len * 0.75, a * STANCE.halo, 0.2);
    }
  }

  /** The ring round (x, z) flies apart: each feather from where it circles, out and up, then flutters down. */
  private scatter(x: number, z: number, t: number): void {
    for (let i = 0; i < STANCE.n; i++) {
      this.feather(x, z, t, i, 1, _a, _b);
      const ox = (_a.x - x) / STANCE.r;
      const oz = (_a.z - z) / STANCE.r;
      const out = rand(STANCE.out[0], STANCE.out[1]);
      // Out from the middle and on along the circle, as a ring let go would.
      const v = V(ox * out + _b.x * STANCE.spin * STANCE.r, rand(STANCE.up[0], STANCE.up[1]), oz * out + _b.z * STANCE.spin * STANCE.r);
      this.eng.flut(_a, v, STANCE.len * rand(0.95, 1.15), rand(STANCE.life[0], STANCE.life[1]), { g: 1.6, fade: 0.35 });
    }
    this.eng.glint(_a.set(x, CHEST, z), 2.2, 0.22);
    this.eng.ring(x, z, 0.4, STANCE.r * 2.4, 0.4, 0.12, 0.9);
  }

  /** The stance was struck: where she stood, the ring flies apart (her own team only). With a double out it popped already (doublePop). */
  fakeOut(c: FxCtx, e: FakeOut): void {
    const u = c.state.units.find((x) => x.id === e.unit);
    const own = !!u && u.team === c.viewerTeam;
    if (own) this.scatter(e.x, e.z, c.time);
    if (e.double >= 0) return;
    // She was the one that popped, to everyone's eye; she stepped away under a veil.
    this.eng.pop(e.x, e.z);
    c.spine(slotVfx(c, e.unit, "companion", "end"), e.x, e.z);
    if (!own) return;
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
    const pane = slotVfx(c, d.owner, "companion", "fire");
    if (c.seen(d.owner, e.x, e.z)) {
      this.summonAt(e.x, e.z);
      c.spine(pane, e.x, e.z);
    }
    if (o && !c.hidden.has(o.id) && Math.hypot(o.x - e.x, o.z - e.z) > 0.3) {
      this.summonAt(o.x, o.z);
      c.spine(pane, o.x, o.z);
    }
  }

  private summonAt(x: number, z: number): void {
    const S = SUMMON;
    this.eng.pane(x, z, { h: S.paneH, w: S.paneW, dur: S.paneDur, a: S.paneA });
    this.eng.pane(x, z, { h: S.slitH, w: S.slitW, dur: S.slitDur, a: S.paneA });
    const c = V(x, CHEST, z);
    this.eng.glint(c, S.glint, 0.32);
    this.eng.glint(V(x, CHEST + 0.4, z), S.accent, 0.26, this.eng.pal.accent);
    this.eng.flare(c, S.flare, 0.3);
    // A spiral of feathers rising round the figure, then drifting down.
    const centre = { x, z };
    for (let i = 0; i < S.feathers; i++) {
      const a = (i / S.feathers) * TAU + rand(-0.2, 0.2);
      const r = rand(0.35, 0.7);
      this.eng.flut(V(x + Math.cos(a) * r, rand(0.2, 0.9), z + Math.sin(a) * r), V(Math.cos(a) * rand(1.5, 3) - Math.sin(a) * 2.5, rand(3, 5.5), Math.sin(a) * rand(1.5, 3) + Math.cos(a) * 2.5), rand(0.32, 0.44), rand(1.1, 1.5), { g: 1.4, swirl: centre, fade: 0.35 });
    }
    // Diamond sparks thrown out low, round the feet and the chest.
    for (let i = 0; i < S.sparks; i++) {
      const a = (i / S.sparks) * TAU;
      const v = V(Math.cos(a), rand(0.1, 0.7), Math.sin(a)).normalize().multiplyScalar(rand(6, 10));
      this.eng.spark(V(x, rand(0.4, 1.6), z), v, rand(0.3, 0.5), rand(0.12, 0.18), rand(0.3, 0.45), 0.7, i % 3 === 0 ? rand(6, 10) : 0);
    }
    this.eng.motes(c, S.motes, 5, 0.5);
    this.eng.ring(x, z, 0.3, S.ring, S.ringDur, 0.16, 1.3);
    this.eng.diamond(V(x, CHEST, z), S.diamond, 1.4, 0.45);
  }

  /** Whether unit `id` is one of the doubles of a champion whose kit is Jana's (her Double, an image, a Hall copy). */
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
    this.scatter(0, 0, 0);
    this.flash(0, 0);
    this.summonAt(0, 0);
  }
}
