// His shots (the approved preview tools/vfx-preview/kits/gulp.js, take «Слюна»): the Spitball, the Tongue, and what
// he spits back after Open Wide, all in the hand, in flight and where they strike.
// Spitball: a glob swelling at his lips, let go on a string of spit that stretches and snaps; in flight a glob stretched
// along its way with two smaller drops after it, a drop falling off now and then (a blot where it lands); on a body it
// flattens and sticks for its slow, slides down and drips, flecks flying back as blots that dry.
// Tongue: a drop forming at his lips as it winds up; then his tongue from his mouth to its tip, narrow at the lips, its
// tip a round wet blob; on an enemy it sticks (a blot round the tip), strings of spit hang between the tongue and his
// mouth as it pulls the enemy in, then it snaps back; what it catches is carried in (Mouth.ts).
// The Spitball is twice as broad as any other basic shot (its radius in content), so its glob is twice their size too.
// Spat back: a glob of his spit with the light of the shot inside it, drops falling off; it bursts on what it hits.

import type { ChampionUnit, Projectile, SimEvent } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { Engine, SHOT_Y, UP, V, clamp01, easeOut, fwdOf, tail } from "./engine.ts";
import { STYLE, lay, type Strip } from "./parts.ts";

/** His numbers (packages/content/src/champions/gulp.ts) a shot's drawing reads: the tongue's drag (s), its way back (s). */
const TONGUE = { drag: 0.3, back: 0.16, carry: 0.24 };
/** How far a drop falls off a glob in flight (m between them): his spitball's, a shot spat back's. */
const DRIP = { spit: 1.6, back: 1.2 };
/** How far from where a shot ends a body may stand to be the one it struck (m). */
const STRUCK = 2;
/** How far from a body's middle the Spitball sticks to it (m): a wide shot ends well beside whom it caught. */
const STICKS = 0.6;

type Kind = "spit" | "tongue" | "back";
interface Shot {
  kind: Kind;
  owner: number;
  dir: THREE_V;
  head: THREE_V;
  last: number;
  dist: number;
  strip: Strip | null;
  seen: boolean;
}
type THREE_V = ReturnType<typeof V>;

const _a = V();
const _b = V();
const _c = V();

export class Spit {
  private readonly shots = new Map<number, Shot>();
  /** Champions whose tongue has dropped its drop this wind-up. */
  private readonly dripped = new Set<number>();

  constructor(private readonly e: Engine) {}

  // ---------- in the hand ----------

  /** A wind-up: the glob swelling at his lips (Spitball), a drop forming and falling (Tongue). */
  cast(u: ChampionUnit, kind: "spit" | "tongue", k: number, focus?: THREE_V): void {
    const { e } = this;
    const m = focus ? _a.copy(focus) : e.mouth(u, _a);
    if (kind === "spit") {
      e.shot.bb(m.addScaledVector(UP, -0.08 * k), 0.1 + 0.4 * easeOut(k), Math.min(1, k * 5), 2.1, 1);
      return;
    }
    if (k < 0.2) this.dripped.delete(u.id);
    else if (!this.dripped.has(u.id)) {
      this.dripped.add(u.id);
      e.fling(m.addScaledVector(UP, -0.05), V(0, -0.2, 0), 0.06, { land: (at) => e.splat(at, 0.18) });
    }
  }

  /** Let go: a string of spit from his lips to the glob, stretching along the aim, then snapping. */
  release(u: ChampionUnit, size = 1): void {
    const { e } = this;
    const st = e.strands.take();
    if (!st) return;
    const a0 = e.mouth(u).setY(SHOT_Y);
    const dir = fwdOf(u.face);
    const id = u.id;
    e.live(
      0.2,
      (k) => {
        const c = e.unit(id);
        if (!c || c.kind !== "champion") {
          st.visible = false;
          return;
        }
        const m = e.mouth(c, _b);
        const b = _c.copy(a0).addScaledVector(dir, Math.min(0.9, k * 6) * size);
        lay(st, m, b, { w: 0.06 * STYLE.strand * size, sag: 0.1 * Math.min(1, k * 3), neck: clamp01((k - 0.35) / 0.4), alpha: k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25 });
      },
      0,
      () => e.strands.give(st),
    );
  }

  // ---------- in flight ----------

  /** A shot in flight, every frame: head at (x, SHOT_Y, z), flying along (dx, dz). */
  fly(kind: Kind, p: Projectile, x: number, z: number, dx: number, dz: number, distance = p.dist): void {
    const { e } = this;
    let s = this.shots.get(p.id);
    if (!s) {
      s = { kind, owner: p.owner, dir: V(), head: V(), last: 0, dist: 0, strip: kind === "tongue" ? e.tongues.take() : null, seen: true };
      this.shots.set(p.id, s);
    }
    s.seen = true;
    s.dir.set(dx, 0, dz);
    s.head.set(x, SHOT_Y, z);
    if (distance < s.dist) s.last = 0;
    s.dist = distance;
    const head = s.head;
    const dir = s.dir;
    if (kind === "spit" || kind === "back") {
      const back = kind === "back";
      const quads = back ? e.goo : e.shot;
      quads.ax(head, dir, back ? 0.6 : 1.12, back ? 0.42 : 0.72, 1, back ? 3.3 : 1.7, back ? 1 : 0.9);
      if (back) e.glow.bb(head, 0.42, 0.8, 0.5);
      if (distance > (back ? 0.45 : 0.8)) quads.ax(_a.copy(head).addScaledVector(dir, back ? -0.45 : -0.8), dir, back ? 0.18 : 0.36, back ? 0.12 : 0.25, 1, back ? 6.1 : 2.9, 0.6);
      if (!back && distance > 1.2) quads.ax(_a.copy(head).addScaledVector(dir, -1.2), dir, 0.22, 0.15, 1, 4.1, 0.4);
      const step = DRIP[kind];
      while (s.last + step < distance) {
        s.last += step;
        const behind = distance - s.last;
        e.fling(_a.copy(head).addScaledVector(dir, -behind), V(rand(-0.4, 0.4), -0.5, rand(-0.4, 0.4)).addScaledVector(dir, 3), back ? 0.06 : rand(0.08, 0.11), {
          of: quads,
          land: (at) => e.splat(at, back ? 0.24 : 0.42, { life: 1.1 }),
        });
      }
      return;
    }
    // The tongue: from his mouth to the tip, a wet drop on the tip.
    const owner = e.unit(p.owner);
    if (!owner || owner.kind !== "champion" || !s.strip) return;
    const m = e.mouth(owner, _b);
    lay(s.strip, m, head, { w: 0.26, taper: 0.4, wave: 0.04, ph: p.dist * 0.8 });
    e.tip.bb(head, 0.45, 1, 1.6, 0.36);
    e.goo.bb(_a.copy(head).addScaledVector(dir, 0.06).addScaledVector(UP, 0.03), 0.12, 1, 5.5, 0.6);
  }

  // ---------- where they end ----------

  /** A shot of his ended: where it struck, and what it struck (the nearest body of the other side). */
  end(ev: Extract<SimEvent, { t: "projectileEnd" }>, c: FxCtx): void {
    const s = this.shots.get(ev.id);
    if (!s) return;
    this.shots.delete(ev.id);
    const { e } = this;
    const at = V(ev.x, SHOT_Y, ev.z);
    const struck = ev.reason === "hit" ? this.struck(c, ev) : null;
    if (s.kind === "tongue") return this.tongueEnd(s, at, ev.reason === "hit" ? struck : null, ev.reason === "swallowed");
    if (ev.reason === "swallowed") return;
    if (s.kind === "back") e.pop(at, 0.8, 0.18, { a: 0.6 });
    if (struck !== null) this.hit(at, s.dir, struck, s.kind);
    else {
      e.pop(at, s.kind === "spit" ? 0.9 : 0.5, 0.12, { a: 0.4 });
      e.flecks(at, 5, { away: s.dir.clone().negate().multiplyScalar(0.6), blot: [0.2, 0.32] });
    }
  }

  /** The glob flattens on the body and sticks for its slow, slides down and drips; flecks fly back and land as blots. */
  private hit(at: THREE_V, dir: THREE_V, unit: number, kind: Kind): void {
    const { e } = this;
    const quads = kind === "spit" ? e.shot : e.goo;
    const h = at.clone().addScaledVector(dir, -0.15);
    const body = e.unit(unit);
    if (body) {
      const m = e.at(body, 0, _a);
      const off = Math.hypot(h.x - m.x, h.z - m.z);
      if (off > STICKS) h.set(m.x + ((h.x - m.x) * STICKS) / off, h.y, m.z + ((h.z - m.z) * STICKS) / off);
    }
    e.pop(h, 1.1, 0.12, { a: 0.55 });
    e.stick(unit, h, 0.55 * STYLE.drip, 0.7, quads);
    e.live(0.0001, () => {}, 0.25 * STYLE.drip, () => {
      const u = e.unit(unit);
      if (u) e.fling(e.at(u, 0.8).add(V(h.x - u.x, 0, h.z - u.z).multiplyScalar(0.6)), V(0, -0.5, 0), 0.06, { of: quads, land: (p) => e.splat(p, 0.2) });
    });
    for (let i = 0; i < 6; i++) {
      const v = V(rand(-1, 1), rand(0.3, 1.4), rand(-1, 1))
        .normalize()
        .multiplyScalar(rand(2.2, 4))
        .addScaledVector(dir, -rand(0.5, 2));
      e.fling(h, v, rand(0.08, 0.14), { of: quads, land: (p) => e.splat(p, rand(0.26, 0.42)) });
    }
  }

  /**
   * The tongue's end: on an enemy it sticks (a blot round the tip, strings of spit sagging between it and his mouth as
   * it pulls them in), then it snaps back; on what it swallows it carries it in; on nothing it simply comes back.
   */
  private tongueEnd(s: Shot, at: THREE_V, foe: number | null, swallowed: boolean): void {
    const { e } = this;
    const strip = s.strip;
    s.strip = null;
    const owner = s.owner;
    const tip = at.clone();
    const dir = s.dir.clone();
    const mouthOf = (out: THREE_V): THREE_V | null => {
      const u = e.unit(owner);
      return u && u.kind === "champion" ? e.mouth(u, out) : null;
    };
    const draw = (p: THREE_V, o: { sag?: number }): void => {
      const m = mouthOf(_b);
      if (!m || !strip) {
        if (strip) strip.visible = false;
        return;
      }
      lay(strip, m, p, { w: 0.2, taper: 0.4, sag: o.sag ?? 0 });
      e.tip.bb(p, 0.26, 1, 1.3, 0.25);
    };
    // Back into his mouth from where its tip is.
    const back = (from: THREE_V, dur: number): void => {
      const f = from.clone();
      const p = V();
      e.live(
        dur,
        (k) => {
          const m = mouthOf(_c);
          if (!m) return;
          draw(p.copy(f).lerp(m, easeOut(k)), {});
        },
        0,
        () => e.tongues.give(strip),
      );
    };
    if (foe === null) {
      back(tip, swallowed ? TONGUE.carry : TONGUE.back);
      return;
    }
    // It sticks: a splat of spit round the tip, strings between the tongue and his mouth as it pulls.
    e.pop(tip, 0.8, 0.12, { a: 0.5 });
    for (let i = 0; i < 5; i++) e.fling(tip, V(rand(-1, 1), rand(0.4, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(1.8, 3)), rand(0.05, 0.08), { land: (p) => e.splat(p, 0.22) });
    const u0 = e.unit(foe);
    const off = u0 ? V(tip.x - c0(e, u0).x, 0, tip.z - c0(e, u0).z) : V();
    const strands = [e.strands.take(), e.strands.take()];
    const p = tip.clone();
    const seed = rand(0, 9);
    e.live(
      TONGUE.drag,
      (k) => {
        const u = e.unit(foe);
        if (u) {
          const q = c0(e, u);
          p.set(q.x + off.x, SHOT_Y - 0.03, q.z + off.z);
        }
        draw(p, { sag: 0.08 });
        e.goo.bb(_a.copy(p).addScaledVector(dir, 0.18), 0.36, 1, seed, 1, 0.3);
        const m = mouthOf(_c);
        if (!m) return;
        strands.forEach((st, i) => {
          if (!st) return;
          const a = _a.copy(m).addScaledVector(UP, -0.04 - 0.05 * i);
          const b = _b.copy(p).lerp(m, 0.15 + 0.25 * i).addScaledVector(UP, -0.03);
          lay(st, a, b, { w: (0.04 - 0.01 * i) * STYLE.strand, sag: 0.18 + 0.1 * i, neck: k > 0.85 ? (k - 0.85) / 0.15 : 0 });
        });
      },
      0,
      () => {
        for (const st of strands) e.strands.give(st);
        e.fling(p, V(0, -0.5, 0), 0.07, { land: (q) => e.splat(q, 0.24) });
        back(p, TONGUE.back);
      },
    );
  }

  /** The body of the other side nearest where a shot ended (the one it struck), if one is close enough. */
  private struck(c: FxCtx, ev: Extract<SimEvent, { t: "projectileEnd" }>): number | null {
    let best: number | null = null;
    let bd = STRUCK;
    for (const u of c.state.units) {
      if (u.team === ev.team || !this.e.unit(u.id)) continue;
      const p = c.pos(u);
      const d = Math.hypot(p.x - ev.x, p.z - ev.z);
      if (d < bd) {
        bd = d;
        best = u.id;
      }
    }
    return best;
  }

  /** Every frame, after the shots were drawn: a shot gone without an end (a rewind) gives back what it held. */
  frame(): void {
    for (const [id, s] of this.shots) {
      if (s.seen) {
        s.seen = false;
        continue;
      }
      if (s.strip) this.e.tongues.give(s.strip);
      this.shots.delete(id);
    }
  }

  clear(): void {
    for (const s of this.shots.values()) if (s.strip) this.e.tongues.give(s.strip);
    this.shots.clear();
    this.dripped.clear();
  }
}

/** Where a unit is drawn (its middle on the floor). */
const c0 = (e: Engine, u: Parameters<Engine["at"]>[0]): THREE_V => e.at(u, 0, V());
