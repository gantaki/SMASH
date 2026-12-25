// The Crane's gates, her R (the approved preview tools/vfx-preview/kits/fold_kit.js, take B «Обруч», facing each other).
// Over each ring of a gate pair stands a hoop as tall as the ring is wide, the two turned toward each other: twelve of
// her darts nose to tail running round it, small motes of light running round the same way a little faster, a slow
// swirl of her colours inside. It opens out of the ring with a soft flash when the gate opens and widens out as it
// closes; what passes through lights both hoops. The ring on the floor stays the view's (Fx.ts): the gate is entered
// from any side, the hoop is only its picture.

import * as THREE from "three";
import type { MatchState, SimEvent } from "@smash/sim";
import { rand, TAU } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { DART, dartGeo, swirlMaterial } from "./parts.ts";
import { Flock, UP, V, easeOut, sideOf, type Paper } from "./engine.ts";

/** Darts round a hoop, their spin (rad/s), their scale; motes, their spin; how high the hoop's foot is off the floor (m). */
const HOOP = { n: 12, spin: 2.2, dart: 0.62 * DART.scale, motes: 22, moteSpin: 3.4, lift: 0.1 };
/** Opening and closing (s), the flash of a passage (s). */
const TIME = { open: 0.25, close: 0.25, flash: 0.35 };
/** Hoops drawn at once (two gate pairs: a mirror match). */
const MAX = 4;

interface End {
  c: THREE.Vector3;
  n: THREE.Vector3;
  u: THREE.Vector3;
  flash: number;
}
interface Pair {
  ends: [End, End];
  r: number;
  owner: number;
  /** 0..1 open. */
  o: number;
  /** Seconds since it closed, or null while it stands. */
  gone: number | null;
  open: boolean;
  seen: boolean;
}

const _c = V();
const _p = V();
const _t = V();

export class Hoops {
  private readonly rim: Flock;
  private readonly swirls: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>[] = [];
  private readonly pairs = new Map<number, Pair>();
  private readonly motes = Array.from({ length: HOOP.motes }, () => ({ a: rand(0, TAU), r: rand(0.9, 1.1), w: rand(0.85, 1.15), s: rand(0.06, 0.1) }));

  constructor(private readonly p: Paper) {
    this.rim = new Flock(p.kit, dartGeo, p.mats, HOOP.n * MAX);
    const circle = new THREE.CircleGeometry(1, 48);
    for (let i = 0; i < MAX; i++) {
      const m = new THREE.Mesh(circle, swirlMaterial());
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 5;
      p.kit.group.add(m);
      this.swirls.push(m);
    }
  }

  /** Something passed a gate: both hoops of its pair light up. */
  passed(e: Extract<SimEvent, { t: "portal" }>): void {
    for (const pr of this.pairs.values()) {
      const near = pr.ends.some((x) => Math.hypot(x.c.x - e.fromX, x.c.z - e.fromZ) < pr.r + 0.6 || Math.hypot(x.c.x - e.toX, x.c.z - e.toZ) < pr.r + 0.6);
      if (near) for (const x of pr.ends) x.flash = 0;
    }
  }

  /** The paper parts on a standing seam, then pinches back into it when the gate closes. */
  fold(e: Extract<SimEvent, { t: "gateOpen" | "gateClose" }>, c: FxCtx): void {
    const old = this.pairs.get(e.id);
    const owner = c.state.gates.find(g => g.id === e.id)?.owner ?? old?.owner;
    if (owner === undefined) return;
    const open = e.t === "gateOpen";
    const radius = open ? e.radius : old?.r ?? 1;
    const side = sideOf(V(e.bx - e.ax, 0, e.bz - e.az).normalize());
    for (const [x, z] of [[e.ax, e.az], [e.bx, e.bz]] as const) {
      if (!c.seen(owner, x, z)) continue;
      const pivot = V(x, radius, z);
      this.p.seamAt(pivot, { h: radius * 2.2, w: open ? 0.72 : 0.44 });
      if (open) this.p.pop(pivot, 1.18, 0.24, 0.78, 0.7);
      this.p.creaseAcross(x, z, side, 2 * radius, 0.28, 0.18);
      for (const sign of [-1, 1]) {
        const dir = side.clone().multiplyScalar(sign);
        const from = pivot.clone().addScaledVector(dir, open ? 0.08 : radius * 0.7);
        const edge = pivot.clone();
        this.p.live(0.26, k => {
          edge.copy(pivot).addScaledVector(dir, radius * easeOut(open ? k : 1 - k)).setY(radius * 0.24);
          const length = edge.distanceTo(pivot);
          this.p.seam.ax(_c.lerpVectors(edge, pivot, 0.5), _t.subVectors(edge, pivot), length, 0.24, 1 - k, 0.55);
        });
        this.p.tear(from, dir, this.p.sparse ? 1 : 5, open ? 4.8 : -4.8,
          { side: 0.75, up: [-1.6, 1.8], life: [0.28, 0.47], size: [0.14, 0.29] });
      }
    }
  }

  private place(x: End, c: { x: number; z: number }, to: { x: number; z: number }): void {
    x.c.set(c.x, 0, c.z);
    x.n.set(to.x - c.x, 0, to.z - c.z);
    if (x.n.lengthSq() < 1e-6) x.n.set(0, 0, 1);
    x.n.normalize();
    x.u.copy(sideOf(x.n));
  }

  private track(state: MatchState): void {
    for (const pr of this.pairs.values()) pr.seen = false;
    for (const g of state.gates) {
      const o = state.units.find((u) => u.id === g.owner);
      if (o?.kind !== "champion" || o.champion !== "fold") continue;
      let pr = this.pairs.get(g.id);
      if (!pr) {
        const end = (c: { x: number; z: number }, to: { x: number; z: number }): End => {
          const n = V(to.x - c.x, 0, to.z - c.z);
          if (n.lengthSq() < 1e-6) n.set(0, 0, 1);
          n.normalize();
          return { c: V(c.x, 0, c.z), n, u: sideOf(n), flash: 9 };
        };
        this.pairs.set(g.id, (pr = { ends: [end(g.a, g.b), end(g.b, g.a)], r: g.radius, owner: g.owner, o: 0, gone: null, open: false, seen: true }));
      }
      pr.seen = true;
      // The Crease sent again moves its ring under the same gate: the hoops go with it.
      this.place(pr.ends[0], g.a, g.b);
      this.place(pr.ends[1], g.b, g.a);
      pr.r = g.radius;
      pr.open = g.open;
    }
  }

  frame(c: FxCtx, dt: number): void {
    this.track(c.state);
    this.rim.begin();
    let used = 0;
    for (const [id, pr] of this.pairs) {
      if (!pr.seen && pr.gone == null) pr.gone = 0;
      if (pr.gone != null) pr.gone += dt;
      else if (pr.open) pr.o = Math.min(1, pr.o + dt / TIME.open);
      const gone = pr.gone == null ? 0 : Math.min(1, pr.gone / TIME.close);
      if (gone >= 1 || (pr.gone != null && pr.o <= 0)) {
        this.pairs.delete(id);
        continue;
      }
      if (pr.o <= 0) continue;
      const R = pr.r * (0.15 + 0.85 * pr.o) * (1 + 0.35 * easeOut(gone));
      const al = 1 - gone;
      for (const x of pr.ends) {
        x.flash += dt;
        if (!c.seen(pr.owner, x.c.x, x.c.z) || used >= MAX) continue;
        const fl = Math.max(0, 1 - x.flash / TIME.flash);
        const cen = _c.copy(x.c).setY(pr.r + HOOP.lift);
        const sw = this.swirls[used++]!;
        sw.visible = true;
        sw.position.copy(cen);
        sw.lookAt(_p.copy(cen).add(x.n));
        sw.scale.setScalar(R * 0.94);
        const u = sw.material.uniforms;
        u.uA!.value = 0.9 * Math.min(1, pr.o * 1.3) * al;
        u.uFlash!.value = fl;
        u.uTime!.value = c.time;
        // The darts, nose to tail round the hoop, their wings in its plane.
        for (let i = 0; i < HOOP.n; i++) {
          const a = (i / HOOP.n) * TAU + HOOP.spin * c.time;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          _p.copy(cen).addScaledVector(x.u, ca * R).addScaledVector(UP, sa * R);
          _t.copy(x.u).multiplyScalar(-sa).addScaledVector(UP, ca);
          this.rim.put(_p, _t, { up: x.n, s: HOOP.dart * Math.min(1, pr.o * 1.2) * al });
        }
        // Motes of light run round the same way, a little faster.
        for (const m of this.motes) {
          const a = m.a + HOOP.moteSpin * m.w * c.time;
          const rr = R * m.r;
          _p.copy(cen).addScaledVector(x.u, Math.cos(a) * rr).addScaledVector(UP, Math.sin(a) * rr);
          this.p.glow.bb(_p, m.s, m.s, 0.75 * pr.o * al, 0.5 + 0.6 * fl);
        }
        if (fl > 0) this.p.glow.bb(cen, R * 1.6, R * 1.6, 0.35 * fl, 0.6);
      }
    }
    for (let i = used; i < MAX; i++) this.swirls[i]!.visible = false;
    this.rim.end();
  }

  clear(): void {
    this.pairs.clear();
    for (const s of this.swirls) s.visible = false;
    this.rim.begin();
    this.rim.end();
  }

  /** Every hoop's swirl and a rim dart once on the warm-up's kit. */
  warm(): void {
    for (const s of this.swirls) {
      s.visible = true;
      s.material.uniforms.uA!.value = 0.5;
    }
    this.rim.begin();
    this.rim.put(V(0, 1, 0), V(0, 0, 1));
    this.rim.end();
  }
}
