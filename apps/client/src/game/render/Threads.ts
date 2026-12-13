// Ground strips share the sim's endpoints and width. The bright stroke fills as the warning runs out.
import * as THREE from "three";
import { abilityOf, reach, seamPath, type ChampionUnit, type MatchState } from "@smash/sim";
import { G, basic } from "./gfx.ts";

type Point = { x: number; z: number };
const GOLD = 0xffd464;
const ROSE = 0xff286c;

export class Threads {
  readonly group = new THREE.Group();
  private readonly marks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private used = 0;

  constructor(private team: number) {}

  private mark(shape: THREE.BufferGeometry, color: number, alpha: number, at: Point, y: number) {
    let m = this.marks[this.used++];
    if (!m) {
      m = new THREE.Mesh(shape, basic(color, 0.9));
      this.group.add(m);
      this.marks.push(m);
    }
    m.visible = true;
    m.geometry = shape;
    m.material.color.set(color);
    m.material.opacity = alpha;
    m.position.set(at.x, y, at.z);
    m.rotation.y = 0;
    return m;
  }

  private pin(p: Point, fade = 1, hot = false) {
    this.mark(G.ring, this.team, fade, p, 0.06).scale.setScalar(0.42);
    this.mark(G.oct, 0xfff3cd, fade, p, 0.47).scale.set(0.086, 0.53, 0.086);
    this.mark(G.oct, hot ? GOLD : ROSE, fade, p, 0.98).scale.set(0.19, 0.24, 0.19);
  }

  private thread(a: Point, b: Point, width: number, progress: number, color = GOLD, height = 0.07) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.001) {
      // A stationary cursor makes the loop a point. It still hits within half the strip width.
      this.mark(G.ring, this.team, 0.9, a, height).scale.setScalar(width / 2);
      this.mark(G.circle, color, 0.35, a, height + 0.01).scale.setScalar(width * progress / 2);
      return;
    }
    const face = Math.atan2(b.x - a.x, b.z - a.z);
    const strip = (w: number, d: number, c: number, alpha: number, y: number) => {
      const m = this.mark(G.line, c, alpha, a, height + y);
      m.scale.set(w, 1, d);
      m.rotation.y = face;
    };
    strip(width, len, this.team, 0.25, 0);
    strip(0.075, len, color, 0.95, 0.01);
    strip(0.16, len * Math.min(1, Math.max(0, progress)), color, 0.85, 0.02);
  }

  sync(state: MatchState, u: ChampionUnit, hidden: ReadonlySet<number>) {
    this.used = 0;
    const s = u.sewing!;
    for (const p of s.pins) this.pin(p, Math.min(1, p.left * 2));
    if (s.knot && !hidden.has(u.id)) {
      const t = state.units.find(t => t.id === s.knot!.target);
      if (t && !hidden.has(t.id)) {
        const tension = Math.hypot(t.x - u.x, t.z - u.z) / s.knot.limit;
        this.thread(u, t, 0.24, tension, tension > 0.9 ? ROSE : GOLD, 1);
      }
    }
    if (s.trip) {
      const a = abilityOf(u, s.trip.slot);
      if (a?.kind === "blink" && a.needleStep) this.thread(s.trip.from, s.trip.to, a.needleStep.radius * 2, s.trip.left / a.needleStep.duration, ROSE);
    }
    if (s.pull) {
      const { slot, left, points, to, returning } = s.pull;
      const a = abilityOf(u, slot);
      if (a?.kind === "groundAoe") {
        const delay = returning ? a.unravel!.returnCompanion!.delay : a.delay;
        for (const p of points) {
          this.pin(p, 1, true);
          this.thread(returning ? to : p, returning ? p : to, 2 * a.radius, 1 - left / delay, returning ? ROSE : GOLD);
        }
        this.mark(G.ring, GOLD, 1, to, 0.08).scale.setScalar(a.radius);
      }
    }
    if (s.seam) {
      const a = abilityOf(u, s.seam.slot);
      if (a?.kind === "groundAoe") {
        this.pin(s.seam.anchor, 1, true);
        const path = seamPath(state, u);
        for (let i = 1; i < path.length; i++) this.thread(path[i - 1]!, path[i]!, a.radius * 2, 1 - s.seam.left / a.delay);
      }
    }
    if (s.draw || s.pattern) {
      const slot = s.pattern?.slot ?? u.cast?.slot;
      const a = slot && abilityOf(u, slot);
      if (a?.kind === "groundAoe" && a.embroidery) {
        const points = s.pattern?.points ?? [...s.draw!, reach(state, u, u.aim, a.maxRange)];
        const progress = s.pattern ? 1 - s.pattern.left / a.delay : 0;
        for (const [i, p] of points.entries()) {
          this.pin(p, 1, true);
          if (i) this.thread(points[i - 1]!, p, 2 * a.radius, progress);
        }
        if (points.length === a.embroidery.count) this.thread(points[points.length - 1]!, points[0]!, 2 * a.radius, progress);
      }
    }
    for (let i = this.used; i < this.marks.length; i++) this.marks[i]!.visible = false;
  }
}
