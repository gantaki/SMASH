// Paper Frog, her E (the approved preview tools/vfx-preview/kits/fold_kit.js, take A «Лягушка»).
// Through the wind-up a green square turns into a paper frog in her hand. Let go, it hops to the circle in three hops,
// sits in the middle and gathers itself while the circle glows green under it; when the circle closes it leaps and is
// gone in a green flash. An enemy it turns is drawn as a large green paper frog in his place (his body hidden through
// `presence`): folded down into it with a flash and green paper torn off him, then hopping where he goes, a soft green
// pool under him; broken or run out, the frog unfolds flat and he stands up out of it.
// Presentation only: the frog goes where the sim has him; each hop lands on him (a short hop, so he is never far off).

import * as THREE from "three";
import { abilityById } from "@smash/content";
import { hasStatus, onField, type MatchState, type SimEvent } from "@smash/sim";
import type { FxCtx } from "../kits.ts";
import { greenMaterials } from "./parts.ts";
import { Flock, UP, V, ZZ, arc, clamp01, easeOut, frogGeo, seg, smooth, tail, type Paper } from "./engine.ts";

/** The frog she throws: its scale, where her hand is (m: to her side, in front, high). */
/** A delayed ability's own delay, for when its thing is not in the state the event came with. */
const delayOf = (id: string): number => {
  const a = abilityById(id);
  return a && "delay" in a && typeof a.delay === "number" ? a.delay : 0;
};

const SMALL = { s: 2.2, side: 0.3, fwd: 0.45, y: 1.2 };
/** Its way to the circle: three hops over this long (s), their heights (m), how far short of the middle it sits (m), the gather before the leap (s). */
const TO = { time: 0.45, hops: [0.9, 0.6, 0.35], seat: 0.7, gather: 0.16, leap: 0.12 };
/** An enemy turned into a frog: its scale, the fold into it and out of it (s), a hop (s), the share of it in the air, its height (m). */
const BIG = { s: 4.4, turn: 0.14, back: 0.16, hop: 0.32, air: 0.75, h: 0.3 };
/** How far behind him the frog may be before it hops (m). */
const STILL = 0.06;

interface Hand {
  x: number;
  z: number;
  dx: number;
  dz: number;
  k: number;
  seen: boolean;
}
interface Thrown {
  owner: number;
  from: THREE.Vector3;
  seat: THREE.Vector3;
  centre: THREE.Vector3;
  r: number;
  t: number;
  /** Seconds since the circle closed, or null before. */
  leap: number | null;
  /** The circle's time to close (s, the ability's delay). */
  delay: number;
}
interface Frogged {
  /** Seconds since he was turned. */
  t: number;
  /** Seconds since he came back, or null while a frog. */
  back: number | null;
  at: THREE.Vector3;
  from: THREE.Vector3;
  head: THREE.Vector3;
  /** Seconds into the hop in progress, or null while sitting. */
  hop: number | null;
  /** Seconds sat since the last landing. */
  sat: number;
}

const _a = V();
const _b = V();
const _d = V();

export class Frog {
  private readonly small: Flock;
  private readonly big: Flock;
  private readonly hands = new Map<number, Hand>();
  private readonly thrown = new Map<number, Thrown>();
  private readonly frogs = new Map<number, Frogged>();

  constructor(private readonly p: Paper) {
    const mats = greenMaterials("back");
    this.small = new Flock(p.kit, frogGeo, mats, 4);
    this.big = new Flock(p.kit, frogGeo, mats, 8);
  }

  /** Every frame of her wind-up (k 0..1): the frog folded in her hand. */
  cast(unit: number, x: number, z: number, dx: number, dz: number, k: number): void {
    const h = this.hands.get(unit);
    if (h) Object.assign(h, { x, z, dx, dz, k, seen: true });
    else this.hands.set(unit, { x, z, dx, dz, k, seen: true });
  }

  private handAt(x: number, z: number, dx: number, dz: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(x - dz * SMALL.side + dx * SMALL.fwd, SMALL.y, z + dx * SMALL.side + dz * SMALL.fwd);
  }

  /** The circle is marked: the frog leaves her hand for it. */
  spawn(e: Extract<SimEvent, { t: "groundSpawn" }>, state: MatchState): void {
    const g = state.grounds.find((x) => x.id === e.id);
    const o = g ? state.units.find((u) => u.id === g.owner) : undefined;
    const centre = V(e.x, 0, e.z);
    const from = o ? this.handAt(o.x, o.z, Math.sin(o.face), Math.cos(o.face), V()) : centre.clone().setY(SMALL.y);
    _d.copy(from).sub(centre).setY(0);
    const len = _d.length();
    const seat = len > 1e-3 ? centre.clone().addScaledVector(_d, Math.min(TO.seat, len) / len) : centre.clone();
    if (o) this.hands.delete(o.id);
    this.thrown.set(e.id, { owner: g?.owner ?? -1, from, seat, centre, r: e.radius, t: 0, leap: null, delay: g?.delay ?? delayOf(e.abilityId) });
  }

  /** The circle closes: the frog leaps and is gone. */
  burst(e: Extract<SimEvent, { t: "groundBurst" }>): void {
    const f = this.thrown.get(e.id);
    if (f) f.leap = 0;
  }

  /** An enemy turned: a flash on him and green paper torn off. */
  turned(unit: number, c: FxCtx): void {
    const u = c.state.units.find((x) => x.id === unit);
    if (!u || c.hidden.has(unit)) return;
    const at = c.pos(u);
    const p = V(at.x, 1.1, at.z);
    this.p.pop(p, 1.7, 0.26, 1.2, 1.4, true);
    this.p.pop(p, 2.6, 0.32, 0.5, 0.3, true);
    this.p.tear(p, UP, 13, 4, { green: true, up: [1, 2.5] });
  }

  /** How much of his body shows: none while he is a frog. */
  presence(unit: number): number | undefined {
    const f = this.frogs.get(unit);
    if (!f) return undefined;
    if (f.back != null) return easeOut(f.back / BIG.back);
    return 1 - clamp01(f.t / BIG.turn / 0.9);
  }

  frame(c: FxCtx, dt: number): void {
    this.small.begin();
    this.big.begin();
    this.drawHands();
    this.drawThrown(c, dt);
    this.drawFrogs(c, dt);
    this.small.end();
    this.big.end();
  }

  private drawHands(): void {
    for (const [unit, h] of this.hands) {
      if (!h.seen) {
        this.hands.delete(unit);
        continue;
      }
      h.seen = false;
      const hand = this.handAt(h.x, h.z, h.dx, h.dz, _a);
      const a = Math.atan2(h.dx, h.dz) + (1 - h.k) * 3;
      this.small.put(hand, _d.set(Math.sin(a), 0, Math.cos(a)), { s: SMALL.s * (0.3 + 0.7 * easeOut(h.k)) });
      if (h.k > 0.7) this.p.greenGlow.bb(hand, 0.55, 0.55, 0.5 * ((h.k - 0.7) / 0.3), 0.3);
    }
  }

  private drawThrown(c: FxCtx, dt: number): void {
    for (const [id, f] of this.thrown) {
      f.t += dt;
      if (f.leap != null) f.leap += dt;
      const seen = c.seen(f.owner, f.centre.x, f.centre.z);
      // The circle glows green under it while it waits, and fades as it leaps.
      const glow = f.leap == null ? 0.14 + 0.2 * seg(f.t, TO.time, f.delay) : 0.34 * (1 - f.leap / 0.25);
      if (seen && glow > 0) this.p.greenRegion.ax(f.centre.clone().setY(0.03), ZZ, f.r * 2, f.r * 2, glow);
      _d.copy(f.seat).sub(f.from).setY(0);
      const dir = _d.lengthSq() > 1e-6 ? _d.normalize() : _d.set(0, 0, 1);
      if (f.leap == null) {
        if (!seen) continue;
        const q = f.t / TO.time;
        if (q < 1) {
          // Three hops to the middle of the circle, nose down on the way down.
          const j = Math.min(2, Math.floor(q * 3));
          const k = q * 3 - j;
          _a.copy(f.from).lerp(f.seat, j / 3).setY(j ? 0 : f.from.y);
          _b.copy(f.from).lerp(f.seat, (j + 1) / 3).setY(0);
          const pos = arc(_a, _b, k, TO.hops[j]!);
          this.small.put(pos, _d.set(dir.x, 0.5 * Math.cos(Math.PI * k), dir.z), { s: SMALL.s });
        } else {
          // Sitting, gathering itself for the leap.
          const g = seg(f.t, f.delay - TO.gather, f.delay) ** 2;
          this.small.put(f.seat, dir, { s: SMALL.s, sxz: 1 + 0.32 * g, sy: 1 - 0.53 * g });
        }
      } else if (f.leap < TO.leap) {
        if (!seen) continue;
        const k = f.leap / TO.leap;
        const pos = arc(f.seat, f.centre.clone().setY(1.1), k, 0.4);
        this.small.put(pos, _d.set(dir.x, 0.6, dir.z), { s: SMALL.s * (1 - 0.4 * k) });
      } else {
        if (seen && f.leap - dt < TO.leap) {
          const p = f.centre.clone().setY(1.0);
          this.p.pop(p, 1.3, 0.22, 1.0, 0.9, true);
          this.p.tear(p, UP, 6, 3, { green: true });
        }
        if (f.leap > 0.3) this.thrown.delete(id);
      }
    }
  }

  private drawFrogs(c: FxCtx, dt: number): void {
    for (const u of c.state.units) {
      if (u.kind !== "champion" || this.frogs.has(u.id) || !onField(u) || !hasStatus(u, "frog")) continue;
      const at = c.pos(u);
      this.frogs.set(u.id, { t: 0, back: null, at: V(at.x, 0, at.z), from: V(at.x, 0, at.z), head: V(Math.sin(u.face), 0, Math.cos(u.face)), hop: null, sat: 1 });
    }
    for (const [id, f] of this.frogs) {
      const u = c.state.units.find((x) => x.id === id);
      const live = u && onField(u) ? c.pos(u) : null;
      f.t += dt;
      if (f.back == null && (!u || !live || !hasStatus(u, "frog"))) {
        f.back = 0;
        if (live && !c.hidden.has(id)) {
          // Broken or run out: the frog unfolds flat and he stands up out of it; green paper torn off.
          const p = V(live.x, 0.6, live.z);
          this.p.live(0.24, (k) => {
            const s = 1.6 * (0.55 + 0.6 * easeOut(Math.min(1, k * 2.5)));
            this.p.greenGlow.bb(p, s, s, tail(k, 0), 1.2 * (1 - k));
          });
          this.p.tear(p, UP, 14, 3.5, { green: true, up: [0.8, 2] });
        }
      }
      if (f.back != null) f.back += dt;
      if (f.back != null && f.back >= BIG.back) {
        this.frogs.delete(id);
        continue;
      }
      if (live) this.follow(f, live, dt);
      if (!live || c.hidden.has(id)) continue;
      // A soft green pool under him, so it reads as him under a status, not a creature of hers.
      const on = f.back == null ? Math.min(1, f.t / BIG.turn) : 1 - f.back / BIG.back;
      this.p.greenRegion.ax(_a.set(f.at.x, 0.03, f.at.z), ZZ, 1.6, 1.6, 0.55 * on);
      this.drawBig(f);
    }
  }

  /** The frog hops after him: a hop starts when he is a little ahead and lands where he is then. */
  private follow(f: Frogged, live: { x: number; z: number }, dt: number): void {
    _b.set(live.x, 0, live.z);
    if (f.hop == null) {
      f.sat += dt;
      if (f.t > BIG.turn && f.sat >= BIG.hop * (1 - BIG.air) && f.at.distanceTo(_b) > STILL) {
        f.hop = 0;
        f.from.copy(f.at);
      } else if (f.t <= BIG.turn) f.at.copy(_b);
    }
    if (f.hop != null) {
      f.hop += dt;
      const k = clamp01(f.hop / (BIG.hop * BIG.air));
      f.at.copy(f.from).lerp(_b, smooth(k));
      _d.copy(_b).sub(f.from).setY(0);
      if (_d.lengthSq() > 1e-4) f.head.copy(_d.normalize());
      if (k >= 1) {
        f.hop = null;
        f.sat = 0;
        f.at.copy(_b);
      }
    }
  }

  private drawBig(f: Frogged): void {
    const pos = _a.copy(f.at);
    if (f.back != null) {
      // Unfolding flat as he stands up out of it.
      const k = f.back / BIG.back;
      this.big.put(pos, f.head, { s: BIG.s, sxz: 1 + 0.5 * k, sy: Math.max(0.02, 1 - k) });
      return;
    }
    if (f.t < BIG.turn) {
      // He is folded down into it: the frog opens out of him, a little over its size.
      const g = clamp01((f.t / BIG.turn - 0.3) / 0.7);
      this.big.put(pos, f.head, { s: BIG.s * g * (1 + 0.25 * Math.sin(Math.PI * g)) });
      return;
    }
    if (f.hop != null) {
      const ka = clamp01(f.hop / (BIG.hop * BIG.air));
      pos.y = 4 * BIG.h * ka * (1 - ka);
      this.big.put(pos, _d.set(f.head.x, 0.45 * Math.cos(Math.PI * ka), f.head.z), { s: BIG.s });
      return;
    }
    // Landed: a squash, then sitting.
    const sq = Math.sin(Math.PI * clamp01(f.sat / (BIG.hop * (1 - BIG.air))));
    this.big.put(pos, f.head, { s: BIG.s, sxz: 1 + 0.1 * sq, sy: 1 - 0.22 * sq });
  }

  clear(): void {
    this.hands.clear();
    this.thrown.clear();
    this.frogs.clear();
    for (const f of [this.small, this.big]) {
      f.begin();
      f.end();
    }
  }

  /** Each frog once on the warm-up's kit. */
  warm(): void {
    for (const f of [this.small, this.big]) {
      f.begin();
      f.put(V(0, 1, 0), V(0, 0, 1));
      f.end();
    }
  }
}
