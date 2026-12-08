// Her Hex Candle's doom (the approved preview tools/vfx-preview/kits/wick.js, take «Воск»): the candle over a head is
// drawn by Units.ts (it grows in, burns down, its flame bigger for every feed); this module draws the wax round it.
// - Lit: wax flies up off the body and gathers into the candle, which grows up out of it; a glow as the wick catches.
// - Burning: a drip runs down its side now and then and sets on the floor.
// - Fed (a drip, or her seal filling it): drops thrown up into the candle, its flame jumps, a ring and embers.
// - The burst: the candle melts down all at once. Its flame flares and is gone, a ring, embers; molten wax runs down
//   the body into a pool round the feet that sets, a splash of drops. She is made of wax: the wax comes back to her
//   as glowing drops in arcs, her heal, and the more the candle was fed the more of it there is (BURST, by its feeds).
// - Outlived (invulnerable as it went off, ADR 0047): the candle only goes out, its wax falling as a few cold drops.

import * as THREE from "three";
import { getChampion } from "@smash/content";
import { onField, statusOf, type SimEvent, type Unit } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import { lookOf } from "../../arenaLook.ts";
import { turnedView } from "../../turnedView.ts";
import { DOOM_CANDLE, candleFlame, candleTall } from "../../doomCandle.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, UP, V, type Target } from "./engine.ts";
import { SHOT_Y } from "./parts.ts";

/** Wax thrown up into a new candle: drops (count, size range), how long they fly (s), how high they rise (m); the glow as the wick catches (m, s, alpha). */
const LIT = { drops: 6, size: [0.06, 0.1], dur: 0.2, lift: 0.4, glow: 0.9, glowLife: 0.25, glowA: 0.8 } as const;
/** A drip down a burning candle every this long (s), its size and how long it lies (s). */
const BURN = { every: [0.35, 0.6], size: 0.04, set: 1 } as const;
/** A feed: drops thrown up into the candle (count, size range, flight s, lift m), the flame's jump (× its size, s), the ring (m, s), embers. */
const FEED = { drops: 4, size: [0.06, 0.09], dur: 0.26, lift: 0.35, glow: 0.35, jump: 1, jumpLife: 0.3, ring: [0.12, 0.6, 0.25], embers: 6 } as const;
/**
 * The burst, by the candle's feeds n (0 to 3): [at 0, more for each feed]. drain: drops back to her (her heal); runs:
 * wax down the body; splash: drops thrown out; pool: the pool's radius (m). As approved: 3 drops back unfed, 12 fed
 * three times, each a little bigger (`grow` a feed).
 */
const BURST = { drain: [3, 3], runs: [7, 2], splash: [4, 2], pool: [0.8, 0.1], grow: 0.12 } as const;
/** The burst's flare (× the flame's size: at 0 and more a feed; s), flash (m, s), ring (m, s), embers. */
const FLARE = { peak: 2.2, peakFed: 0.4, life: 0.28, flash: 2.4, flashLife: 0.35, ring: [0.2, 1.4, 0.28], embers: 12 } as const;
/** The drain's drops: size range (m), flight (s range), lift (m range), when the first leaves (s) and over how long the rest follow (s). */
const DRAIN = { size: [0.07, 0.1], dur: [0.45, 0.6], lift: [1.1, 2.2], start: 0.16, spread: 0.32, glow: 0.55 } as const;
/** Where on her the drain's drops end: her hat's candles and her shoulders' (m: up, to the side, forward). */
const HER = [
  { y: 2.0, side: -0.14, fwd: 0 },
  { y: 2.0, side: 0.15, fwd: 0 },
  { y: 1.5, side: -0.42, fwd: 0 },
  { y: 1.5, side: 0.42, fwd: 0 },
] as const;
/** A drop's arrival on her: a glow (m, s, alpha). */
const ARRIVE = { glow: 0.6, life: 0.2, a: 0.7 } as const;
/** Runs of wax: how far round from the side facing the camera they may start (rad), how low they end (m range), how wide (m range), how soon they stop (share of life). */
const RUNS = { spread: 1.3, y1: [0.25, 1.1], w: [0.07, 0.12], sp: [0.5, 0.8], delay: 0.12 } as const;
/** The pool: when it starts spreading (s), how long it lies (s). */
const POOL = { delay: 0.28, life: 1.6 } as const;
/** The most times a candle can be fed (content: the Drip's feedsDoom). */
const DRIP = getChampion("wick").abilities.primary;
const MAX_FED = DRIP?.kind === "projectile" ? (DRIP.onHit.feedsDoom?.times ?? 0) : 0;
/** Outlived: cold drops falling off where the candle hung. */
const OUT = { drops: 4 } as const;

/** What the module knows of a burning candle from the frames before (a burst comes after the doom is gone). */
interface Candle {
  tall: number;
  fed: number;
  seed: number;
  nextDrip: number;
  seen: boolean;
}

const _a = V();
const _b = V();

export class Doom {
  private readonly candles = new Map<number, Candle>();
  private t = 0;
  /** After a clear: the candles burning now are recorded on the next frame, not lit again. */
  private quiet = true;

  constructor(private readonly e: Engine) {}

  /** The candle's foot (on the head) and top (its wick) over unit `u` as drawn now. */
  private foot(c: FxCtx, u: Unit, out: THREE.Vector3): THREE.Vector3 {
    const p = c.pos(u);
    return out.set(p.x, DOOM_CANDLE.y, p.z);
  }

  /** Every frame: candles lit since the last, drips down the burning ones, and forgets those gone. */
  frame(c: FxCtx, dt: number): void {
    this.t += dt;
    for (const x of this.candles.values()) x.seen = false;
    for (const u of c.state.units) {
      const doom = u.dead || !onField(u) ? undefined : statusOf(u, "doom");
      if (!doom) continue;
      let x = this.candles.get(u.id);
      if (!x) {
        x = { tall: candleTall(doom), fed: doom.fed ?? 0, seed: rand(0, 9), nextDrip: this.t + rand(BURN.every[0], BURN.every[1]) + DOOM_CANDLE.growDelay + DOOM_CANDLE.grow, seen: true };
        this.candles.set(u.id, x);
        if (!this.quiet && !c.hidden.has(u.id)) this.lit(c, u);
      }
      x.seen = true;
      x.tall = candleTall(doom);
      x.fed = doom.fed ?? 0;
      if (this.t >= x.nextDrip) {
        x.nextDrip = this.t + rand(BURN.every[0], BURN.every[1]);
        if (!c.hidden.has(u.id)) {
          const a = rand(0, TAU);
          const at = this.foot(c, u, _a).add(_b.set(Math.cos(a) * 0.09, x.tall * 0.6, Math.sin(a) * 0.09));
          this.e.fling(at, V(Math.cos(a) * 0.3, -0.2, Math.sin(a) * 0.3), BURN.size, { hot: 0.5, set: BURN.set });
        }
      }
    }
    // A candle not seen this frame is gone: its burst (an event, drawn before this frame) has read it already.
    for (const [id, x] of this.candles) if (!x.seen) this.candles.delete(id);
    this.quiet = false;
  }

  /** A new candle: wax flies up off the body into it; it grows in (Units.ts) and its wick catches. */
  private lit(c: FxCtx, u: Unit): void {
    const p = c.pos(u);
    const to: Target = { unit: u.id, y: DOOM_CANDLE.y + 0.1 };
    for (let i = 0; i < LIT.drops; i++) {
      const from = V(p.x + rand(-0.25, 0.25), SHOT_Y + rand(-0.1, 0.2), p.z + rand(-0.25, 0.25));
      this.e.arc(from, to, LIT.dur, LIT.lift, { size: rand(LIT.size[0], LIT.size[1]), delay: i * 0.02 });
    }
    this.e.pop(V(p.x, DOOM_CANDLE.y + DOOM_CANDLE.tall, p.z), LIT.glow, LIT.glowLife, { a: LIT.glowA, delay: DOOM_CANDLE.growDelay + DOOM_CANDLE.grow });
  }

  /** A feed (doomFed): drops thrown up from `from` (where the drip struck, or the body) into the candle; its flame jumps. */
  feed(c: FxCtx, ev: Extract<SimEvent, { t: "doomFed" }>, from: THREE.Vector3 | null): void {
    const u = c.state.units.find((x) => x.id === ev.unit);
    if (!u || c.hidden.has(u.id)) return;
    const x = this.candles.get(u.id);
    const tall = x?.tall ?? DOOM_CANDLE.tall;
    const p = c.pos(u);
    const start = from ?? V(p.x, SHOT_Y, p.z);
    const fed = ev.fed;
    for (let i = 0; i < FEED.drops; i++) {
      const a = start.clone().add(V(rand(-0.2, 0.2), rand(-0.1, 0.2), rand(-0.2, 0.2)));
      this.e.arc(a, { unit: u.id, y: DOOM_CANDLE.y + tall * 0.5 }, FEED.dur, FEED.lift, {
        size: rand(FEED.size[0], FEED.size[1]),
        glow: FEED.glow,
        delay: i * 0.03,
        arrive:
          i === 0
            ? (c: FxCtx) => {
                const now = c.state.units.find((w) => w.id === u.id);
                if (!now || !onField(now) || c.hidden.has(now.id)) return;
                const top = this.foot(c, now, V()).addScaledVector(UP, this.candles.get(now.id)?.tall ?? tall);
                this.e.flareAt(top, candleFlame(fed), FEED.jump, FEED.jumpLife, x?.seed ?? 0, 1.8);
                this.e.ring(top, FEED.ring[0], FEED.ring[1], FEED.ring[2], { w: 0.04, a: 0.8 });
                this.e.ember(top, FEED.embers, { spd: [1.5, 3], up: 1.2 });
              }
            : undefined,
      });
    }
  }

  /** The candle went off (doomBurst). */
  burst(c: FxCtx, ev: Extract<SimEvent, { t: "doomBurst" }>): void {
    const u = c.state.units.find((x) => x.id === ev.unit);
    if (u && c.hidden.has(u.id)) return;
    const x = this.candles.get(ev.unit);
    this.candles.delete(ev.unit);
    const at = u && onField(u) ? c.pos(u) : { x: ev.x, z: ev.z };
    const top = V(at.x, DOOM_CANDLE.y + (x?.tall ?? DOOM_CANDLE.stub), at.z);
    const { e } = this;
    if (ev.outlived) {
      // Only gone out: its wax falls off cold, a few drops.
      for (let i = 0; i < OUT.drops; i++) e.fling(top, V(rand(-0.8, 0.8), rand(0.2, 0.8), rand(-0.8, 0.8)), rand(0.05, 0.07), { hot: 0.1 });
      return;
    }
    const n = Math.max(0, Math.min(MAX_FED, ev.fed));
    const size = candleFlame(n);
    e.flareAt(top, size, FLARE.peak + FLARE.peakFed * n, FLARE.life, x?.seed ?? 0, 2.2);
    e.pop(top, FLARE.flash, FLARE.flashLife, { a: 0.9 });
    e.ring(_a.copy(top).addScaledVector(UP, -0.1), FLARE.ring[0], FLARE.ring[1], FLARE.ring[2], { w: 0.07, a: 1 });
    e.ember(top, FLARE.embers, { up: 0.3 });
    // Runs of molten wax down the body, on the side the camera sees.
    if (u && onField(u)) {
      const front = turnedView(c.viewerTeam, lookOf(c.state)) ? Math.PI : 0;
      for (let i = 0; i < BURST.runs[0] + BURST.runs[1] * n; i++) {
        e.run(u, at, front + rand(-RUNS.spread, RUNS.spread), rand(RUNS.y1[0], RUNS.y1[1]), rand(RUNS.w[0], RUNS.w[1]), rand(RUNS.sp[0], RUNS.sp[1]), rand(0, RUNS.delay));
      }
    }
    e.spill(at.x, at.z, BURST.pool[0] + BURST.pool[1] * n, POOL.life, ev.unit, POOL.delay);
    for (let i = 0; i < BURST.splash[0] + BURST.splash[1] * n; i++) {
      e.fling(top, V(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)).normalize().multiplyScalar(rand(1.5, 3.5)), rand(0.06, 0.1));
    }
    // The drain: glowing drops in arcs back to her, as many as the candle was fed for (her heal is the heal event's number).
    const her = c.state.units.find((w) => w.id === ev.source);
    if (!her || !onField(her) || her.dead) return;
    const back = BURST.drain[0] + BURST.drain[1] * n;
    const grow = 1 + BURST.grow * n;
    for (let i = 0; i < back; i++) {
      const spot = HER[i % HER.length]!;
      const to: Target = { unit: her.id, ...spot };
      e.arc(top.clone().add(V(rand(-0.25, 0.25), rand(-0.1, 0.1), rand(-0.25, 0.25))), to, rand(DRAIN.dur[0], DRAIN.dur[1]), rand(DRAIN.lift[0], DRAIN.lift[1]), {
        size: rand(DRAIN.size[0], DRAIN.size[1]) * grow,
        hot: 1,
        glow: DRAIN.glow * grow,
        delay: DRAIN.start + (i * DRAIN.spread) / back,
        arrive: (c: FxCtx) => {
          const now = c.state.units.find((w) => w.id === her.id);
          if (!now || !onField(now) || c.hidden.has(now.id)) return;
          e.pop(e.at(to, V()), ARRIVE.glow, ARRIVE.life, { a: ARRIVE.a });
        },
      });
    }
  }

  clear(): void {
    this.candles.clear();
    this.quiet = true;
  }
}
