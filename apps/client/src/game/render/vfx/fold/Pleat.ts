// Pleat and Return to Sender, her Q and Shift+Q (the approved preview tools/vfx-preview/kits/fold_kit.js, take B «Веер»).
// A pleated paper fan of fourteen folds opens out over the fold (as wide as it is), standing on its middle and tipped
// away from her toward whoever shoots at her; its ribs are lit. A shot that flies into it is folded in: a light runs
// down its pleat to the fan's pivot. After 2 s it shuts into a slat. Return to Sender: its ribs burn brighter the whole
// time (it will give back), it snaps shut, and what it swallowed flies back out as her darts (Dart.ts draws those).
// The shield she has meanwhile is drawn round her by its status look.

import * as THREE from "three";
import type { GravityWell, SimEvent } from "@smash/sim";
import type { FxCtx } from "../kits.ts";
import { foldCode } from "./codes.ts";
import { Tris, UP, V, easeIn, easeOut, sideOf, tail, type Paper } from "./engine.ts";

/** The fan: folds, how far past the fold's own radius it reaches (m), how far it tips away from her (rad), the depth of a pleat (m), the pivot's height (m). */
const FAN = { n: 14, over: 0.05, tilt: 0.95, depth: 0.13, y: 0.15 };
/** Opening (s); shutting (s), and snapping shut when it gives back (s). */
const TIME = { open: 0.18, shut: 0.2, snap: 0.1 };
/** The ribs: width (m), alpha and heat, plain and giving back. */
const RIB = { w: 0.1, a: 0.3, heat: 0.15, aEx: 0.7, heatEx: 0.6 };
/** A shot folded in: how near the fan counts (m beyond its radius), the light down its pleat (m, s). */
const SWALLOW = { near: 0.6, len: 0.7, w: 0.16, life: 0.26 };

interface Fan {
  tris: Tris;
  pivot: THREE.Vector3;
  side: THREE.Vector3;
  up: THREE.Vector3;
  normal: THREE.Vector3;
  r: number;
  returns: boolean;
  age: number;
  /** Seconds since it closed, or -1 while it is open. */
  shut: number;
  seen: boolean;
}

const _d = V();
const _c = V();

export class Pleat {
  private readonly free: Tris[] = [];
  private readonly fans = new Map<number, Fan>();

  constructor(private readonly p: Paper) {
    this.free.push(new Tris(FAN.n, p.sheetMats));
  }

  private take(): Tris {
    const t = this.free.pop() ?? new Tris(FAN.n, this.p.sheetMats);
    this.p.kit.group.add(t.group);
    return t;
  }

  private give(t: Tris): void {
    t.group.visible = false;
    this.p.kit.group.remove(t.group);
    this.free.push(t);
  }

  private open(w: GravityWell, c: FxCtx): Fan {
    const owner = c.state.units.find((u) => u.id === w.owner);
    const from = owner ? c.pos(owner) : { x: w.x, z: w.z + 1 };
    const f = V(w.x - from.x, 0, w.z - from.z);
    if (f.lengthSq() < 1e-6) f.set(0, 0, 1);
    f.normalize();
    const side = sideOf(f).normalize();
    const up = UP.clone().multiplyScalar(Math.cos(FAN.tilt)).addScaledVector(f, Math.sin(FAN.tilt));
    const fan: Fan = { tris: this.take(), pivot: V(w.x, FAN.y, w.z), side, up, normal: side.clone().cross(up).normalize(), r: w.radius + FAN.over, returns: w.returns, age: 0, shut: -1, seen: true };
    this.p.pop(V(from.x, 1.25, from.z), w.returns ? 1.1 : 0.8, 0.18, w.returns ? 1.4 : 1, 0.9);
    return fan;
  }

  /** Whether a shot that ended was folded into one of her fans (it is then this module's to draw). */
  takes(ev: Extract<SimEvent, { t: "projectileEnd" }>): boolean {
    if (ev.reason !== "swallowed") return false;
    for (const f of this.fans.values()) if (f.shut < 0 && Math.hypot(ev.x - f.pivot.x, ev.z - f.pivot.z) <= f.r + SWALLOW.near) return true;
    return false;
  }

  /** A shot folded in: a light runs down its pleat to the pivot. */
  swallow(ev: Extract<SimEvent, { t: "projectileEnd" }>): void {
    let fan: Fan | undefined;
    for (const f of this.fans.values()) if (f.shut < 0 && Math.hypot(ev.x - f.pivot.x, ev.z - f.pivot.z) <= f.r + SWALLOW.near) fan = f;
    if (!fan) return;
    const q = V(ev.x, 1.15, ev.z);
    const piv = fan.pivot.clone();
    this.p.live(SWALLOW.life, (k) => {
      _d.copy(piv).sub(q);
      _c.copy(q).addScaledVector(_d, 0.15 + 0.7 * easeOut(k));
      this.p.seam.ax(_c, _d, SWALLOW.len, SWALLOW.w, tail(k, 0.3), 1 - k);
    });
    this.p.pop(q, 0.7, 0.16, 1, 0.85);
  }

  /** Follow a single returning dart or fan out the stored shots from the last pivot. */
  release(e: Extract<SimEvent, { t: "wellPass" | "wellReturn" }>, c: FxCtx): void {
    if (!c.seen(e.unit, e.x, e.z)) return;
    const pivot = V(e.x, 0.92, e.z);
    const pass = e.t === "wellPass";
    const side = pass ? sideOf(V(e.dx, 0, e.dz)) : this.fans.get(e.id)?.side ?? V(1, 0, 0);
    const dir = pass ? V(e.dx, 0, e.dz) : V(side.z, 0, -side.x);
    const n = pass ? 1 : Math.min(this.p.sparse ? 3 : 7, e.count);
    if (!n) return;
    this.p.seamAt(pivot, { h: 1.75, w: pass ? 0.42 : 0.73, life: 0.23 });
    this.p.creaseAcross(e.x, e.z, side, pass ? 1.45 : 2.8, 0.26);
    for (let i = 0; i < n; i++) {
      const ray = dir.clone().applyAxisAngle(UP, n === 1 ? 0 : (i / (n - 1) - 0.5) * 1.68);
      const tip = pivot.clone();
      const start = pivot.clone();
      this.p.live(0.26, k => {
        const travel = easeOut(k);
        tip.copy(pivot).addScaledVector(ray, 0.44 + travel * 1.35);
        this.p.seam.ax(tip, ray, 1.82 - k, 0.32, tail(k, 0.18), 1 - k);
        start.copy(pivot).addScaledVector(ray, travel * 0.68);
        this.p.floorLine(start, tip, 0.18, tail(k, 0.16), 0.7 - k * 0.5);
      });
      this.p.tear(pivot, ray, this.p.sparse ? 1 : pass ? 6 : 3, 6.4,
        { up: [-0.24, 1.3], side: 0.9, size: [0.22, 0.39], life: [0.26, 0.46] });
    }
  }

  frame(c: FxCtx, dt: number): void {
    for (const f of this.fans.values()) f.seen = false;
    for (const w of c.state.wells) {
      if (foldCode(w.abilityId) !== "fold_pleat") continue;
      let f = this.fans.get(w.id);
      if (!f) this.fans.set(w.id, (f = this.open(w, c)));
      f.seen = true;
    }
    for (const [id, f] of this.fans) {
      if (!f.seen && f.shut < 0) {
        f.shut = 0;
        this.p.pop(f.pivot.clone().setY(0.6), f.returns ? 1.5 : 0.9, 0.2, f.returns ? 1.3 : 0.8, 0.8);
      }
      f.age += dt;
      let o: number;
      if (f.shut < 0) o = easeOut(f.age / TIME.open);
      else {
        f.shut += dt;
        o = 1 - easeIn(f.shut / (f.returns ? TIME.snap : TIME.shut));
      }
      if (o <= 0.001) {
        this.give(f.tris);
        this.fans.delete(id);
        continue;
      }
      this.draw(f, o);
    }
  }

  private draw(f: Fan, o: number): void {
    const r = f.r * (0.6 + 0.4 * Math.min(1, o * 1.5));
    const rim: THREE.Vector3[] = [];
    for (let i = 0; i <= FAN.n; i++) {
      const a = Math.PI / 2 + (i / FAN.n - 0.5) * Math.PI * o;
      rim.push(
        f.pivot
          .clone()
          .addScaledVector(f.side, Math.cos(a) * r)
          .addScaledVector(f.up, Math.sin(a) * r)
          .addScaledVector(f.normal, i % 2 ? FAN.depth : -FAN.depth),
      );
    }
    const list: THREE.Vector3[] = [];
    for (let i = 0; i < FAN.n; i++) list.push(f.pivot, rim[i]!, rim[i + 1]!);
    f.tris.group.visible = true;
    f.tris.set(list);
    for (let i = 1; i < FAN.n; i += 2) {
      _d.copy(rim[i]!).sub(f.pivot);
      const len = _d.length();
      _c.copy(f.pivot).addScaledVector(_d, 0.5);
      this.p.seam.ax(_c, _d, len * 0.95, RIB.w, (f.returns ? RIB.aEx : RIB.a) * o, f.returns ? RIB.heatEx : RIB.heat);
    }
  }

  clear(): void {
    for (const f of this.fans.values()) this.give(f.tris);
    this.fans.clear();
  }

  /** A fan once on the warm-up's kit (left on it, so its materials compile). */
  warm(): void {
    const t = this.take();
    t.group.visible = true;
    t.set([V(), V(1, 0, 0), V(0, 1, 0)]);
  }
}
