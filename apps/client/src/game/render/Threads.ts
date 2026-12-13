// Ground strips share the sim's endpoints and width. The bright stroke fills as the warning runs out.
import * as THREE from "three";
import { abilityOf, kitAbility, needlePosition, reach, seamPath, tripPath, type ChampionUnit, type MatchState, type NeedleFlight } from "@smash/sim";
import { G, basic } from "./gfx.ts";

type Point = { x: number; z: number };
const GOLD = 0xffd464;
const ROSE = 0xff286c;
const UP = new THREE.Vector3(0, 1, 0);
const ease = (x: number) => x * x * (3 - 2 * x);

export class Threads {
  readonly group = new THREE.Group();
  private readonly marks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private used = 0;
  private readonly axis = new THREE.Vector3();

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
    m.rotation.set(0, 0, 0);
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

  /** The needle rises point down, tips into the flight and dives back into its socket
   * on the return. The thin floor line is the remaining danger, the streak is in the air. */
  private flight(f: NeedleFlight, width: number, warning: number, travel: number) {
    const color = f.returning ? ROSE : GOLD;
    const p = needlePosition(f, travel);
    const progress = Math.max(0, Math.min(1, f.age / travel));
    const windup = Math.max(0, Math.min(1, 1 + f.age / warning));
    const dx = f.to.x - f.from.x, dz = f.to.z - f.from.z;
    const length = Math.hypot(dx, dz);
    // Shuttle reverses the path at impact. Keep the incoming heading while the
    // needle dips point-first into the ground, then pull it up for the next leg.
    const landing = f.returning ? 1 - ease(Math.min(1, windup / 0.3)) : 0;
    const rise = f.returning ? Math.max(0, (windup - 0.3) / 0.7) : windup;
    const lift = landing + ease(rise);
    const dive = f.returning ? ease(Math.max(0, (progress - 0.6) / 0.4)) : 0;
    const y = 0.47 + lift * (1 - dive) * 1.15 + 0.24 * Math.sin(Math.PI * progress);
    const tilt = length < 0.001 ? 0 : (ease(Math.max(0, (rise - 0.3) / 0.7)) - landing) * (1 - dive) * Math.PI / 2;
    const lean = Math.sin(tilt) / (length || 1);
    this.axis.set(dx * lean, -Math.cos(tilt), dz * lean);
    this.thread(p, f.to, width, windup, color);
    this.mark(G.ring, color, 0.9, f.to, 0.095).scale.setScalar(width / 2);
    if (f.age < 0) {
      this.mark(G.ring, this.team, 1 - windup * 0.6, f.from, 0.09).scale.setScalar(0.42 + 0.22 * lift);
    } else if (length > 0.001) {
      const trail = this.mark(G.line, color, 0.8, p, y);
      trail.rotation.y = Math.atan2(-dx, -dz);
      trail.scale.set(0.11, 1, Math.min(length * progress, 1.9));
    }
    const shaft = this.mark(G.oct, 0xfff5cd, 1, p, y);
    shaft.quaternion.setFromUnitVectors(UP, this.axis);
    shaft.scale.set(0.095, 0.57, 0.095);
    const eye = this.mark(G.oct, color, 1, p, y);
    eye.position.addScaledVector(this.axis, -0.49);
    eye.quaternion.copy(shaft.quaternion);
    eye.scale.set(0.17, 0.215, 0.17);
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
      const line = tripPath(s);
      if (line && a?.kind === "blink" && a.needleStep) this.thread(line.from, line.to, a.needleStep.radius * 2, s.trip.left / a.needleStep.duration, ROSE);
    }
    if (s.recalls) for (const recall of s.recalls) {
      const a = kitAbility(u, recall.slot, recall.ex);
      if (a?.kind !== "groundAoe" || !a.unravel) continue;
      for (const f of recall.flights) {
        const warning = f.returning ? a.unravel.returnCompanion!.delay : a.delay;
        this.flight(f, a.radius * 2, warning, a.unravel.travel);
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
