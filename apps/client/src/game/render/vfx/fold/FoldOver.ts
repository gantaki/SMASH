// Fold Over, her X (the approved preview tools/vfx-preview/kits/fold_kit.js, take C «Гармошка», lit as an ultimate).
// The wind-up: a column of light on her, eight darts circling up round her, and the crease drawn out from the point
// both ways, a dart riding each end. The 0.8 s: a page of her paper lies over the far side, pleated like an accordion,
// its ridges lit and hotter as they rise, its rim (the fold's reach) lit, sparks going up off the crease. The fold: the
// page turns over the crease, a blade of light on its free edge and a band standing on the crease; whoever it carries
// is out of sight on the way (his body hidden through `presence` for the 0.22 s turn: the sim has put him down already,
// stunned). Landing: a big flash on each, flashes at the crease's ends, a wave of light rolling over the near side, a
// burst of darts and a storm of scraps; the page lies on the near side and fades out over 0.8 s.
// The view's plain telegraph (Fx.makeFold: the shaded far side in the team colour, the arrow) stays under it.

import * as THREE from "three";
import { abilityById, type FoldOverAbility } from "@smash/content";
import { reach, type MatchState, type SimEvent } from "@smash/sim";
import { rand, TAU } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { DART, Quads, dartGeo, paperMaterials } from "./parts.ts";
import { Flock, Sheet, UP, V, clamp01, easeIn, easeOut, seg, tail, type Paper } from "./engine.ts";

/** The page's pleats: their height (m), a metre apart; the turn over the crease (s); its fade once it has landed (s);
 * how far in from the fold's outline its edges stay (m: the view's team-coloured outline shows round it); the height
 * its lights are drawn at, over the page (m). */
/** A delayed ability's own delay, for when its thing is not in the state the event came with. */
const delayOf = (id: string): number => {
  const a = abilityById(id);
  return a && "delay" in a && typeof a.delay === "number" ? a.delay : 0;
};

const PAGE = { amp: 0.32, flip: 0.22, fade: 0.8, inset: 0.12, over: 0.07 };
/** Darts circling her in the wind-up, darts thrown out where each lands, sparks off the crease (one every so many s). */
const UB = { orbit: 8, burst: 14, spark: 0.022 };

type Spawn = Extract<SimEvent, { t: "foldSpawn" }>;
type Burst = Extract<SimEvent, { t: "foldBurst" }>;

interface Line {
  c: THREE.Vector3;
  u: THREE.Vector3;
  n: THREE.Vector3;
  h: number;
  depth: number;
}
/** A page: its sheet and its own two materials (it fades on its own). */
interface Page {
  sheet: Sheet;
  mats: THREE.MeshStandardMaterial[];
}
interface Winding {
  line: Line;
  /** The wind-up's share done (0..1), and since it ended (s), null while it runs. */
  k: number;
  after: number | null;
  at: THREE.Vector3;
  seen: boolean;
}
interface Folding {
  line: Line;
  owner: number;
  delay: number;
  /** Since the crease was laid (s). */
  t: number;
  /** Since it folded (s), null before. */
  burst: number | null;
  /** Who it carried over, and where each landed. */
  moved: { unit: number; to: THREE.Vector3; slam: boolean }[];
  page: Page;
  acc: number;
  landed: boolean;
}

const _a = V();
const _b = V();
const _p = V();
const _d = V();

/** A crease line from an event or a wind-up: its middle, along it, toward its far side. */
const lineOf = (x: number, z: number, ux: number, uz: number, nx: number, nz: number, h: number, depth: number): Line => ({
  c: V(x, 0, z),
  u: V(ux, 0, uz),
  n: V(nx, 0, nz),
  h,
  depth,
});
/** A point of a line: s along it (m), d toward its far side (m), y up. */
const at = (l: Line, s: number, d: number, y: number, out: THREE.Vector3): THREE.Vector3 =>
  out.copy(l.c).addScaledVector(l.u, s).addScaledVector(l.n, d).setY(y);
/** The triangle wave of the pleats: 0 at the crease, 1 a metre out, 0 at two. */
const tri1 = (d: number): number => 1 - Math.abs((d % 2) - 1);

export class FoldOver {
  private readonly darts: Flock;
  /** The lights on the page and its edge: drawn over it (it is solid, and they stand in its folds and on its edge). */
  private readonly lit: Quads;
  private readonly winds = new Map<number, Winding>();
  private readonly folds = new Map<number, Folding>();
  private readonly burstDirs = Array.from({ length: UB.burst }, (_, i) => {
    const a = (i / UB.burst) * Math.PI + rand(-0.1, 0.1);
    return { side: Math.cos(a) * rand(5, 8), up: rand(3, 6), out: Math.sin(a) * rand(4, 7), r: rand(-2, 2) };
  });
  /** Pages not in use: each has its own paper, so one can fade out while another stands. */
  private readonly free: Page[] = [];
  /** The fold that turned over this frame: the foldMoves after its foldBurst are its. */
  private last: Folding | null = null;

  constructor(private readonly p: Paper) {
    this.darts = new Flock(p.kit, dartGeo, p.mats, UB.orbit + 2 + UB.burst * 2);
    this.free.push(this.makePage());
    this.lit = new Quads(p.kit, "seam", 8, { order: 8, depthTest: false });
  }

  private makePage(): Page {
    const mats = paperMaterials();
    // The paper sits above other warnings. It must never cut their pixels out of the depth buffer.
    for (const m of mats) {
      m.transparent = true;
      m.depthWrite = false;
    }
    return { sheet: new Sheet(14, 12, mats), mats };
  }

  private take(): Page {
    const pg = this.free.pop() ?? this.makePage();
    for (const m of pg.mats) m.opacity = 1;
    this.p.kit.group.add(pg.sheet.group);
    return pg;
  }

  private give(pg: Page): void {
    this.p.kit.group.remove(pg.sheet.group);
    this.free.push(pg);
  }

  /** Every frame of her wind-up (k 0..1): the crease she draws, through the point she aims at. */
  cast(c: FxCtx, unit: number, a: FoldOverAbility, dx: number, dz: number, k: number): void {
    const u = c.state.units.find((x) => x.id === unit);
    if (!u || u.kind !== "champion") return;
    const pt = reach(c.state, u, u.aim, a.maxRange);
    const line = lineOf(pt.x, pt.z, dz, -dx, dx, dz, a.halfLength, a.depth);
    const w = this.winds.get(unit);
    if (w) Object.assign(w, { line, k, after: null, seen: true }).at.set(u.x, 0, u.z);
    else this.winds.set(unit, { line, k, after: null, at: V(u.x, 0, u.z), seen: true });
  }

  /** The crease is laid: the page comes down over its far side. */
  spawn(e: Spawn, state: MatchState): void {
    const f = state.folds.find((x) => x.id === e.id);
    const page = this.take();
    page.sheet.group.visible = false;
    this.folds.set(e.id, {
      line: lineOf(e.x, e.z, e.ux, e.uz, e.nx, e.nz, e.halfLength, e.depth),
      owner: e.unit,
      delay: f?.delay ?? delayOf(e.abilityId),
      t: 0,
      burst: null,
      moved: [],
      page,
      acc: 0,
      landed: false,
    });
    const w = this.winds.get(e.unit);
    if (w) w.after = 0;
  }

  /** It folds over. */
  burst(e: Burst): void {
    const f = this.folds.get(e.id);
    if (!f) return;
    f.burst = 0;
    this.last = f;
  }

  /** One it carries over. */
  move(e: Extract<SimEvent, { t: "foldMove" }>): void {
    this.last?.moved.push({ unit: e.unit, to: V(e.toX, 0, e.toZ), slam: e.slam });
  }

  /** Whether a fold has just turned over: a foldMove now is one it carried. */
  carries(): boolean {
    return this.last != null;
  }

  /** Whoever the page carries is out of sight while it turns. */
  presence(unit: number): number | undefined {
    for (const f of this.folds.values()) if (f.burst != null && f.burst < PAGE.flip && f.moved.some((m) => m.unit === unit)) return 0;
    return undefined;
  }

  frame(c: FxCtx, dt: number): void {
    this.darts.begin();
    this.lit.begin();
    for (const [unit, w] of this.winds) {
      if (w.after == null && !w.seen) {
        this.winds.delete(unit);
        continue;
      }
      w.seen = false;
      if (w.after != null) w.after += dt;
      if (w.after != null && w.after > 0.15) {
        this.winds.delete(unit);
        continue;
      }
      if (!c.hidden.has(unit)) this.drawWindUp(c, w);
    }
    for (const [id, f] of this.folds) {
      f.t += dt;
      if (f.burst != null) f.burst += dt;
      if (f.burst != null && f.burst > PAGE.flip + PAGE.fade) {
        this.give(f.page);
        this.folds.delete(id);
        continue;
      }
      this.drawFold(c, f, dt);
    }
    this.last = null;
    this.lit.end();
    this.darts.end();
  }

  private drawWindUp(c: FxCtx, w: Winding): void {
    const { line, k } = w;
    const out = w.after == null ? 1 : 1 - w.after / 0.15;
    const t = c.time;
    // The column on her and the darts circling up round her.
    this.p.seam.ax(_a.copy(w.at).setY(2.2), UP, 4.6 * (0.4 + 0.6 * easeOut(k)), 1.5, out, 0.5 + 0.7 * k);
    this.p.glow.bb(_a.copy(w.at).setY(1.0), 2.6, 2.6, 0.55 * out, 0.4 * k);
    this.p.glow.bb(_a.copy(w.at).setY(1.9), 1.6, 1.6, (0.7 + 0.3 * k) * out, 0.8 * k);
    for (let i = 0; i < UB.orbit; i++) {
      const a = (i / UB.orbit) * TAU + 7 * t;
      const r = 1.25 - 0.3 * k;
      const y = 0.4 + 2.0 * ((i / UB.orbit + k) % 1);
      _p.set(w.at.x + Math.cos(a) * r, y, w.at.z + Math.sin(a) * r);
      this.darts.put(_p, _d.set(-Math.sin(a), 0.25, Math.cos(a)), { up: UP, s: 0.85 * DART.scale * out });
    }
    // The crease drawn out both ways, a dart riding each end.
    const half = line.h * easeOut(k);
    this.p.floorLine(at(line, -half, 0, 0.02, _a), at(line, half, 0, 0.02, _b), 0.22, 0.95 * out, 0.8);
    for (const sg of [-1, 1]) {
      at(line, sg * half, 0, 0.35, _p);
      _d.copy(line.u).multiplyScalar(sg);
      this.darts.put(_p, _d, { roll: sg * 0.4, s: 0.8 * DART.scale * out });
      this.p.seam.ax(_a.copy(_p).addScaledVector(_d, -0.9), _d, 1.8, 0.16, 0.9 * out, 0.7);
      this.p.glow.bb(_p, 0.7, 0.7, 0.5 * out, 0.6);
    }
  }

  private drawFold(c: FxCtx, f: Folding, dt: number): void {
    const { line } = f;
    const seen = c.seen(f.owner, line.c.x, line.c.z);
    const L = line.h;
    const before = f.burst == null;
    const k = before ? seg(f.t, 0.05, f.delay) : 1;
    const flip = before ? 0 : clamp01(f.burst! / PAGE.flip);
    const after = before ? 0 : f.burst! - PAGE.flip;
    // The pleats stand up over the wait and drop flat as it lands.
    const amp = before || after < 0 ? PAGE.amp * easeOut(k) : PAGE.amp * (1 - Math.min(1, after / 0.08));
    // How far round the crease the page is (0 lying on the far side, π on the near), and how much of it is out.
    const th = Math.PI * easeIn(flip);
    const ds = before ? easeOut(seg(f.t, 0, 0.25)) : 1;
    // Landed, it lies on the near side and fades out.
    const alpha = before ? 0.28 : (0.28 + 0.57 * easeOut(flip)) * (1 - seg(after, 0, PAGE.fade));
    for (const m of f.page.mats) m.opacity = alpha;
    f.page.sheet.group.visible = seen && ds > 0.002 && alpha > 0.01;
    if (f.page.sheet.group.visible) {
      const ca = Math.cos(th);
      const sa = Math.sin(th);
      f.page.sheet.set((u, v, o) => {
        const d = v * (line.depth - PAGE.inset) * ds;
        const lift = 0.035 + amp * tri1(d);
        // Along the page: toward the far side turned up by θ; its normal turned with it.
        at(line, (u - 0.5) * (L - PAGE.inset) * 2, d * ca - lift * sa, d * sa + lift * ca, o);
        if (o.y < 0.02) o.y = 0.02;
      });
    }
    // The crease: lit, hotter as the fold comes; it fades once it has landed.
    const fade = after > 0 ? tail(seg(after, 0, PAGE.fade), 0) : 1;
    const heat = before ? 0.4 + 0.6 * k : 1;
    if (seen) this.p.floorLine(at(line, -L, 0, PAGE.over, _a), at(line, L, 0, PAGE.over, _b), 0.22, 0.95 * fade, heat * fade);
    if (!seen) return;
    if (before) {
      // Ridges lit at 1, 3, 5 m out, as high as the pleats stand; the page's rim (the fold's reach) lit; sparks.
      for (const d of [1, 3, 5]) if (d < line.depth) this.lit.ax(at(line, 0, d, 0.035 + amp, _a), line.u, (L - PAGE.inset) * 2, 0.18 + 0.15 * k, 0.37 + 0.25 * k, 0.2 + 0.42 * k);
      const rim = 0.35 + 0.5 * k;
      const r = PAGE.inset;
      this.p.floorLine(at(line, -L + r, line.depth - r, PAGE.over, _a), at(line, L - r, line.depth - r, PAGE.over, _b), 0.22, rim, 0.3 + 0.6 * k);
      for (const sg of [-1, 1]) this.p.floorLine(at(line, sg * (L - r), 0, PAGE.over, _a), at(line, sg * (L - r), line.depth - r, PAGE.over, _b), 0.22, rim, 0.3 + 0.6 * k);
      f.acc += dt;
      while (f.acc > UB.spark) {
        f.acc -= UB.spark;
        const sp = at(line, rand(-L, L), 0, 0.1, V());
        const v = rand(1.6, 2.8);
        const sz = rand(0.12, 0.22);
        this.p.live(rand(0.4, 0.6), (q) => this.p.glow.bb(_p.copy(sp).setY(0.1 + v * q * 0.5), sz, sz, 0.9 * tail(q, 0.4), 0.6 * (1 - q)));
      }
      return;
    }
    if (flip < 1 || f.burst! < PAGE.flip + 0.05) {
      // The blade of light on the free edge, the band standing on the crease.
      this.bar(at(line, 0, line.depth * Math.cos(th), Math.max(0.1, line.depth * Math.sin(th)), _a), line.u, L * 2 + 1, 1.0, 1, 1.4);
      this.bar(at(line, 0, 0, 0.7, _a), line.u, L * 2, 2.6, 0.8, 0.8);
    }
    if (after >= 0 && !f.landed) {
      f.landed = true;
      this.land(f);
    }
    if (after >= 0 && after < 0.6) {
      // The burst of darts from where each lands.
      const q = after / 0.6;
      for (const m of f.moved.slice(0, 2)) {
        for (const b of this.burstDirs) {
          _d.copy(line.u).multiplyScalar(b.side).addScaledVector(line.n, -b.out).setY(b.up - 4.4 * after);
          _p.copy(line.u).multiplyScalar(b.side * after).addScaledVector(line.n, -b.out * after).add(m.to).setY(1.0 + b.up * after - 2.2 * after * after);
          this.darts.put(_p, _d, { roll: b.r * after * 4, s: 0.7 * DART.scale * tail(q, 0.5) });
        }
      }
    }
  }

  /** A long line of light, pointed at both ends. */
  private bar(c: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, a: number, heat: number): void {
    this.lit.ax(c, dir, len, w, a, heat);
  }

  /** Landing: a big flash on each it carried, flashes at the crease's ends, a wave over the near side, a storm of scraps. */
  private land(f: Folding): void {
    const { line } = f;
    for (const m of f.moved) {
      const c = m.to.clone().setY(1.0);
      this.p.pop(c, 3.8, 0.34, 1.8, 1);
      this.p.pop(c, 6, 0.45, 0.5, 0.5);
      this.p.tear(c, line.n.clone().negate(), 10, 4);
    }
    for (const sg of [-1, 1]) this.p.pop(at(line, sg * line.h, 0, 0.5, V()), 1.8, 0.3, 1.2, 0.8);
    // The flash along the whole crease, and a crease of light rolling from it over the near side.
    this.p.live(0.34, (k) => this.p.floorLine(at(line, -line.h, 0, 0.02, _a), at(line, line.h, 0, 0.02, _b), 0.4 * (1 + k), tail(k, 0.2), 1.4 * (1 - k)));
    this.p.live(0.4, (k) => {
      const d = -line.depth * easeOut(k);
      this.p.floorLine(at(line, -line.h, d, 0.02, _a), at(line, line.h, d, 0.02, _b), 0.5, tail(k, 0.3), 1.2 * (1 - k));
    });
    for (let i = 0; i < 30; i++) {
      const s = at(line, rand(-line.h, line.h), -rand(0, line.depth), 0.1, V());
      const v = V().addScaledVector(line.u, rand(-1.5, 1.5)).addScaledVector(line.n, -rand(-1, 1.5)).setY(rand(2.5, 5.5));
      this.p.scrap(s, v, { size: [0.2, 0.34], life: [1.0, 1.5] });
    }
  }

  clear(): void {
    for (const f of this.folds.values()) this.give(f.page);
    this.folds.clear();
    this.winds.clear();
    this.last = null;
    this.darts.begin();
    this.darts.end();
    this.lit.begin();
    this.lit.end();
  }

  /** A dart and the page once on the warm-up's kit (the page left out, so it compiles). */
  warm(): void {
    this.darts.begin();
    this.darts.put(V(0, 1, 0), V(0, 0, 1));
    this.darts.end();
    this.lit.begin();
    this.lit.ax(V(0, 1, 0), V(1, 0, 0), 1, 0.3);
    this.lit.end();
    const pg = this.take();
    pg.sheet.set((u, v, o) => o.set(u, 0.05, v));
  }
}
