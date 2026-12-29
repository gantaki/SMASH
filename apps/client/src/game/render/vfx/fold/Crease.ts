// Crease, her RMB (the approved preview tools/vfx-preview/kits/fold_kit.js, take A «Лист»).
// Through the wind-up her palms are driven apart and a sheet of paper (1.6 × 1 m) opens out between them from a folded
// strip, its middle crease lighting up. In flight (this module draws the projectile: no core) the sheet stands across
// the flight, folded down its middle into a shallow V, the crease lit; under it the floor is creased along the flight,
// a line that lasts 3 m behind it. Through a gate it folds shut along its crease before the ring and opens out of the
// other, a seam at both rings. Where it ends:
// - an enemy: it wraps round the body as the body is thrown, then is torn off it in a flash and scraps; if the throw
//   ends in a wall, a flash on the wall where the body struck it, a standing crease of light there, scraps thrown back;
// - a wall (or a crate): crumpled against it, a flash, scraps thrown back;
// - out of range: it loses its way, tips forward and falls flat, slides on a little and is gone.

import * as THREE from "three";
import type { Projectile, SimEvent } from "@smash/sim";
import type { FxCtx } from "../kits.ts";
import { fromShooter, normalAt, ringNear, struck, toRing } from "./Dart.ts";
import { Sheets, UP, V, easeIn, easeOut, lerp, sideOf, tail, type Paper, type Sheet } from "./engine.ts";
import { SHOT_Y } from "./parts.ts";

/** The sheet: half its width and its height (m), the height of its middle, how far ahead of her it opens (m). */
const SHEET = { hw: 0.82, h: 1.22, y: 1.0, ahead: 0.7 };
/** How far its halves are folded back in flight (rad), when shut through a gate, and wrapped forward round a body. */
const FOLD = { open: 0.35, shut: 1.5, wrapped: -0.95 };
/** The crease on the floor behind it: how far back it reaches (m), its width (m), alpha, heat. */
const TRAIL = { len: 3.2, w: 0.29, a: 0.86, heat: 0.48 };
/** A jump between two drawn positions longer than this (m) is a gate passed. */
const JUMP = 1.5;
/** It folds shut over this much flight (m) before a ring takes it, and opens over as much after. */
const SHUT = 1.0;
/** The release (m, s); a body struck: the wrap (s), the flash and bloom (m, s), the scraps (count, speed m/s). */
const HIT = { release: 1.0, releaseLife: 0.18, wrap: 0.13, flash: 1.6, flashLife: 0.24, bloom: 2.5, bloomLife: 0.3, scraps: 14, speed: 6 } as const;
/** The wall slam after a throw: how long after the hit a slam counts as this throw's (s), the crease (m, s), the scraps. */
const SLAM = { within: 0.6, h: 2.1, w: 0.45, life: 0.32, flash: 1.7, bloom: 2.6, scraps: 9, speed: 4.5 } as const;
/** A wall struck by the sheet itself: the flash (m, s), the scraps. */
const WALL = { flash: 1.3, life: 0.22, scraps: 9, speed: 4 } as const;
/** Out of range: how long it takes to fall (s), how far it slides (m), how long it lies (s). */
const SPENT = { fall: 0.38, slide: 0.9, life: 0.8, y: 0.5 } as const;

interface Run {
  start: number;
  end: number | null;
  /** Where the run began, and its direction (a run is straight). */
  from: THREE.Vector3;
  dir: THREE.Vector3;
}
interface Flying {
  sheet: Sheet;
  dir: THREE.Vector3;
  last: THREE.Vector3;
  dist: number;
  out: number;
  runs: Run[];
  seen: boolean;
}

const _a = V();
const _b = V();
const _c = V();
const _up = V();
const _fwd = V();
const _side = V();

/** Places the sheet: its middle c, the flight dir; a how far its halves are folded back; lean tipped forward about its bottom edge. */
function put(sh: Sheet, c: THREE.Vector3, dir: THREE.Vector3, o: { a?: number; hw?: number; h?: number; lean?: number } = {}): void {
  const a = o.a ?? FOLD.open;
  const hw = o.hw ?? SHEET.hw;
  const h = o.h ?? SHEET.h;
  const lean = o.lean ?? 0;
  _side.copy(sideOf(dir));
  _up.copy(UP).multiplyScalar(Math.cos(lean)).addScaledVector(dir, Math.sin(lean));
  _fwd.copy(dir).multiplyScalar(Math.cos(lean)).addScaledVector(UP, -Math.sin(lean));
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  sh.set((u, v, p) => {
    const s = u * 2 - 1;
    p.copy(c)
      .addScaledVector(_side, s * hw * ca)
      .addScaledVector(_fwd, -Math.abs(s) * hw * sa - (v - 0.5) * 0.16)
      .addScaledVector(_up, (v - 0.5) * h);
  });
}

export class Crease {
  private readonly sheets: Sheets;
  private readonly flying = new Map<number, Flying>();
  private readonly hands = new Map<number, { sheet: Sheet; seen: boolean }>();
  /** Bodies this wave threw, for a while: a slam that follows is drawn on the wall. */
  private readonly thrown = new Map<number, number>();

  constructor(private readonly p: Paper) {
    this.sheets = new Sheets(p.kit, 8, 4, p.sheetMats, 3);
  }

  // ---------- the wind-up ----------

  cast(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, k: number): void {
    if (c.hidden.has(unit)) return;
    let h = this.hands.get(unit);
    if (!h) this.hands.set(unit, (h = { sheet: this.sheets.take(), seen: true }));
    h.seen = true;
    const dir = _a.set(dx, 0, dz);
    const mid = _b.set(x + dx * SHEET.ahead, SHEET.y + 0.05, z + dz * SHEET.ahead);
    const ee = easeOut(k);
    const tall = lerp(0.45, SHEET.h, ee);
    put(h.sheet, mid, dir, { hw: lerp(0.08, SHEET.hw, ee), a: lerp(FOLD.shut, FOLD.open, ee), h: tall });
    this.p.seam.ax(mid, UP, tall * 0.95, 0.22, 0.25 + 0.75 * k * k, 0.2 + 0.7 * k);
  }

  // ---------- in flight ----------

  fly(c: FxCtx, pr: Projectile, x: number, z: number, dx: number, dz: number): void {
    const head = V(x, SHOT_Y, z);
    let f = this.flying.get(pr.id);
    if (!f) {
      f = { sheet: this.sheets.take(), dir: V(dx, 0, dz), last: head.clone(), dist: Math.max(0, pr.dist), out: -Infinity, runs: [], seen: true };
      f.runs.push({ start: f.dist, end: null, dir: f.dir.clone(), from: V(x, 0, z) });
      this.flying.set(pr.id, f);
      this.p.pop(V(x, SHEET.y, z), HIT.release, HIT.releaseLife, 1, 0.8);
    }
    f.seen = true;
    const turned = f.dir.x * dx + f.dir.z * dz < 0.9;
    f.dir.set(dx, 0, dz);
    const step = head.distanceTo(f.last);
    if (step > JUMP || turned) this.passed(c, f, head, step > JUMP);
    else f.dist += step;
    f.last.copy(head);
    const d = f.dist;

    let shut = 0;
    const after = d - f.out;
    if (after >= 0 && after < SHUT) shut = 1 - after / SHUT;
    const before = toRing(c.state, head, f.dir);
    if (before >= 0 && before < SHUT) shut = Math.max(shut, 1 - before / SHUT);
    const mid = _b.set(x, SHEET.y, z);
    put(f.sheet, mid, f.dir, { a: lerp(FOLD.open, FOLD.shut, shut), hw: SHEET.hw * (1 - 0.25 * shut) });
    this.p.seam.ax(mid, UP, SHEET.h * 0.95, 0.3, 0.9 * (1 - 0.5 * shut), 0.5);
    this.p.shadow.ax(_c.set(x, 0.03, z), sideOf(f.dir), SHEET.hw * 2, 0.6, 0.6);

    // The floor creased where it passed: the last few metres of each run it has flown.
    for (const r of f.runs) {
      const to = r.end ?? d;
      const from = Math.max(r.start, d - TRAIL.len);
      if (to - from < 0.05) continue;
      const a = r.from.clone().addScaledVector(r.dir, from - r.start);
      const b = r.from.clone().addScaledVector(r.dir, to - r.start);
      this.p.floorLine(a, b, TRAIL.w, TRAIL.a, TRAIL.heat);
    }
    if (f.runs.length > 1 && (f.runs[0]!.end ?? d) < d - TRAIL.len) f.runs.shift();
  }

  private passed(c: FxCtx, f: Flying, head: THREE.Vector3, gate: boolean): void {
    const run = f.runs[f.runs.length - 1];
    if (run) run.end = f.dist;
    f.runs.push({ start: f.dist, end: null, dir: f.dir.clone(), from: V(head.x, 0, head.z) });
    if (!gate) return;
    f.out = f.dist;
    const side = sideOf(f.dir);
    this.p.seamAt(f.last, { w: 0.7 });
    this.p.seamAt(head, { w: 0.7 });
    for (const ring of [ringNear(c.state, f.last), ringNear(c.state, head)]) if (ring) this.p.creaseAcross(ring.x, ring.z, side, ring.r * 2);
  }

  // ---------- where it ends ----------

  end(ev: Extract<SimEvent, { t: "projectileEnd" }>, c: FxCtx): void {
    const f = this.flying.get(ev.id);
    const at = V(ev.x, SHEET.y, ev.z);
    const dir = f ? f.dir.clone() : fromShooter(c, at, ev.team);
    if (f) this.flying.delete(ev.id);
    const sh = f?.sheet ?? this.sheets.take();
    if (ev.reason === "swallowed") return this.sheets.give(sh);
    if (ev.reason === "hit") {
      const foe = struck(c.state, ev.x, ev.z, ev.team);
      if (foe) return this.onFoe(c, sh, foe.id, dir);
    }
    if (ev.reason === "hit" || ev.reason === "blocked") return this.onWall(c, sh, at, dir);
    this.spent(sh, at, dir);
  }

  private onFoe(c: FxCtx, sh: Sheet, unit: number, dir: THREE.Vector3): void {
    this.thrown.set(unit, SLAM.within);
    const body = (): THREE.Vector3 => {
      const u = c.state.units.find((x) => x.id === unit);
      const q = u ? c.pos(u) : { x: 0, z: 0 };
      return V(q.x, SHEET.y, q.z);
    };
    // Wrapped round the body as it is thrown, then torn off it.
    this.p.live(
      HIT.wrap,
      (k) => put(sh, body().addScaledVector(dir, -0.5), dir, { a: lerp(FOLD.open, FOLD.wrapped, easeOut(k)), hw: SHEET.hw * (1 - 0.15 * k) }),
      () => {
        this.sheets.give(sh);
        const at = body().setY(SHEET.y + 0.05);
        this.p.pop(at, HIT.flash, HIT.flashLife, 1.5, 1);
        this.p.pop(at, HIT.bloom, HIT.bloomLife, 0.4, 0.5);
        this.p.tear(at, dir, HIT.scraps, HIT.speed);
      },
    );
  }

  private onWall(c: FxCtx, sh: Sheet, at: THREE.Vector3, dir: THREE.Vector3): void {
    // Crumpled flat against it for an instant, then gone in scraps.
    const n = normalAt(c.state, at.x, at.z, dir);
    const p0 = at.clone();
    this.p.live(
      0.08,
      (k) => put(sh, p0, dir, { a: lerp(FOLD.open, FOLD.shut, k), hw: SHEET.hw * (1 - 0.6 * k), h: SHEET.h * (1 - 0.4 * k) }),
      () => this.sheets.give(sh),
    );
    this.p.pop(at, WALL.flash, WALL.life, 1.4, 1);
    this.p.tear(at, n, WALL.scraps, WALL.speed);
  }

  private spent(sh: Sheet, at: THREE.Vector3, dir: THREE.Vector3): void {
    // It stalls, tips forward and falls flat, slides a little, and is gone.
    const p0 = at.clone().setY(0);
    const base = V();
    const up = V();
    this.p.live(
      SPENT.life,
      (k, age) => {
        const g = Math.min(1, age / SPENT.fall);
        const lean = (Math.PI / 2) * easeIn(g);
        base.copy(p0).addScaledVector(dir, SPENT.slide * easeOut(g)).setY(lerp(SPENT.y, 0.04, easeIn(g)));
        up.copy(UP).multiplyScalar(Math.cos(lean)).addScaledVector(dir, Math.sin(lean));
        put(sh, base.clone().addScaledVector(up, SHEET.h / 2), dir, { lean, hw: SHEET.hw * tail(k, 0.6) });
      },
      () => this.sheets.give(sh),
    );
  }

  /** A body this wave threw struck something hard: the flash and crease on what it struck. */
  slam(ev: Extract<SimEvent, { t: "slam" }>, c: FxCtx): void {
    if (!this.thrown.has(ev.unit)) return;
    this.thrown.delete(ev.unit);
    const u = c.state.units.find((x) => x.id === ev.unit);
    const q = u ? c.pos(u) : { x: ev.x, z: ev.z };
    const back = V(q.x - ev.x, 0, q.z - ev.z);
    if (back.lengthSq() < 1e-6) back.set(0, 0, 1);
    back.normalize();
    const at = V(ev.x, SHEET.y, ev.z).addScaledVector(back, 0.1);
    this.p.pop(at, SLAM.flash, 0.26, 1.5, 1);
    this.p.pop(at, SLAM.bloom, 0.32, 0.35, 0.5);
    const mid = at.clone().setY(SLAM.h / 2 + 0.1);
    this.p.live(SLAM.life, (k) => this.p.seam.ax(mid, UP, SLAM.h * (0.6 + 0.4 * easeOut(k * 3)), SLAM.w, tail(k, 0.3), 0.7 * (1 - k)));
    this.p.tear(at, back, SLAM.scraps, SLAM.speed);
  }

  // ---------- every frame ----------

  frame(dt: number): void {
    for (const [id, f] of this.flying) {
      if (!f.seen) {
        this.sheets.give(f.sheet);
        this.flying.delete(id);
      } else f.seen = false;
    }
    for (const [unit, h] of this.hands) {
      if (!h.seen) {
        this.sheets.give(h.sheet);
        this.hands.delete(unit);
      } else h.seen = false;
    }
    for (const [unit, t] of this.thrown) {
      if (t - dt <= 0) this.thrown.delete(unit);
      else this.thrown.set(unit, t - dt);
    }
  }

  clear(): void {
    for (const f of this.flying.values()) this.sheets.give(f.sheet);
    this.flying.clear();
    for (const h of this.hands.values()) this.sheets.give(h.sheet);
    this.hands.clear();
    this.thrown.clear();
  }

  /** A sheet once on the warm-up's kit (left on it, so its materials compile). */
  warm(): void {
    put(this.sheets.take(), V(0, SHEET.y, 0), V(0, 0, 1));
  }
}
