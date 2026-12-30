// Team tint on the floor shows the hit area. The silk itself runs between needle eyes above it.
import * as THREE from "three";
import { abilityOf, companionOf, kitAbility, needlePosition, reach, seamPath, tripPath, type ChampionUnit, type MatchState, type NeedleFlight } from "@smash/sim";
import type { SilhouetteLight } from "./vfx/SilhouetteLight.ts";
import { Silk } from "./vfx/nagi/silk.ts";
import { G, basic } from "./gfx.ts";

type Point = { x: number; z: number };
const GOLD = 0xffd464;
const ROSE = 0xff286c;
const ease = (x: number) => x * x * (3 - 2 * x);

export class Threads {
  readonly group = new THREE.Group();
  private readonly silk: Silk;
  private readonly marks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private used = 0;
  // A returning needle and an ultimate pin already landed before the sim gave them new IDs.
  private readonly arrivals = new Set<number>();
  private readonly landing: Point[] = [];

  constructor(private team: number, silhouettes?: SilhouetteLight) {
    this.silk = new Silk(this.group, silhouettes);
  }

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

  private pin(p: Point, fade = 1, age = Infinity) {
    this.mark(G.ring, this.team, fade, p, .06).scale.setScalar(.42);
    this.silk.pin(p, age, fade);
  }

  private warning(a: Point, b: Point, width: number, progress: number, color: number) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < .001) {
      this.mark(G.ring, this.team, .9, a, .07).scale.setScalar(width / 2);
      this.mark(G.circle, color, .35, a, .08).scale.setScalar(width * progress / 2);
      return;
    }
    const fill = this.mark(G.line, this.team, .23, a, .07);
    fill.scale.set(width, 1, len);
    fill.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    if (progress > 0) {
      const charged = this.mark(G.line, color, .18, a, .078);
      charged.scale.set(width, 1, len * Math.min(1, progress));
      charged.rotation.y = fill.rotation.y;
    }
  }

  private thread(a: Point, b: Point, width: number, progress: number, color = GOLD, shuttle?: Point) {
    this.warning(a, b, width, progress, color);
    this.silk.thread(a, b, width, progress, 1, color === GOLD ? 1 : 0,
      a === shuttle ? Silk.shuttle : undefined, b === shuttle ? Silk.shuttle : undefined);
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
    const dive = f.returning ? ease(Math.max(0, (progress - .6) / .4)) : 0;
    const y = Silk.base + lift * (1 - dive) * 1.03 + .24 * Math.sin(Math.PI * progress);
    const turn = f.returning ? ease(Math.min(1, Math.max(0, (progress - .33) / .44))) : 0;
    const tilt = length < .001 ? Math.PI / 2 : (1 - lift * (1 - turn)) * Math.PI / 2;
    // A recall is a shot. Only the untravelled danger area is marked on the floor.
    this.warning(p, f.to, width, windup, color);
    this.silk.burst(f.from, 1.53, f.age, .66);
    this.mark(G.ring, color, 0.9, f.to, 0.095).scale.setScalar(width / 2);
    if (f.age < 0) {
      this.mark(G.ring, this.team, 1 - windup * 0.6, f.from, 0.09).scale.setScalar(0.42 + 0.22 * lift);
    }
    const dir = (landing > 0 ? -1 : 1) / (length || 1);
    this.silk.needle(p, y, dx * dir, dz * dir, length * progress,
      tilt, 1, f.returning ? 0 : 1);
  }

  sync(state: MatchState, u: ChampionUnit, hidden: ReadonlySet<number>, time = 0) {
    this.silk.begin(time);
    this.used = 0;
    const s = u.sewing!;
    const primary = kitAbility(u, "primary");
    const duration = primary?.kind === "projectile" ? primary.needle?.duration : undefined;
    for (const id of this.arrivals) if (!s.pins.some(p => p.id === id)) this.arrivals.delete(id);
    for (const p of s.pins) {
      const age = duration === undefined ? Infinity : duration - p.left;
      if (age < .1 && this.landing.some(q => Math.hypot(p.x - q.x, p.z - q.z) < .001)) this.arrivals.add(p.id);
      const settled = this.arrivals.has(p.id);
      this.pin(p, Math.min(1, p.left * 2), settled ? Infinity : age);
      if (settled) this.silk.burst(p, .09, age, .82);
    }
    this.landing.length = 0;
    if (s.knot && !hidden.has(u.id)) {
      const t = state.units.find(t => t.id === s.knot!.target);
      if (t && !hidden.has(t.id)) {
        const tension = Math.hypot(t.x - u.x, t.z - u.z) / s.knot.limit;
        this.silk.thread(u, t, .74, tension, 1, tension > .9 ? 0 : 1);
        this.silk.mark("knot", t, 1.25, 2.7 - .7 * tension, tension);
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
        if (f.returning) this.landing.push(f.to);
        this.flight(f, a.radius * 2, warning, a.unravel.travel);
      }
    }
    if (s.seam) {
      const a = abilityOf(u, s.seam.slot);
      if (a?.kind === "groundAoe") {
        this.pin(s.seam.anchor, 1, a.delay - s.seam.left);
        const shuttle = companionOf(state, u);
        const path = seamPath(state, u);
        for (let i = 1; i < path.length; i++) this.thread(path[i - 1]!, path[i]!, a.radius * 2, 1 - s.seam.left / a.delay, GOLD, shuttle);
      }
    }
    if (s.draw || s.pattern) {
      const slot = s.pattern?.slot ?? u.cast?.slot;
      const a = slot && abilityOf(u, slot);
      if (a?.kind === "groundAoe" && a.embroidery) {
        const points = s.pattern?.points ?? [...s.draw!, reach(state, u, u.aim, a.maxRange)];
        const progress = s.pattern ? 1 - s.pattern.left / a.delay : 0;
        if (s.pattern) this.landing.push(...points);
        const interval = (a.castTime ?? 0) / a.embroidery.count;
        const elapsed = s.pattern ? (a.castTime ?? 0) + a.delay - s.pattern.left : u.cast ? u.cast.total - u.cast.time : 0;
        for (const [i, p] of points.entries()) {
          const age = elapsed - interval * (i + 1);
          this.pin(p, 1, age < 0 ? Infinity : age);
          if (age >= 0 && age < .31) this.silk.mark("spool", p, .13, 1.83, age, 1 - age / .31);
          if (i) this.thread(points[i - 1]!, p, 2 * a.radius, progress);
        }
        if (points.length === a.embroidery.count) this.thread(points[points.length - 1]!, points[0]!, 2 * a.radius, progress);
      }
    }
    this.silk.end();
    for (let i = this.used; i < this.marks.length; i++) this.marks[i]!.visible = false;
  }
}
