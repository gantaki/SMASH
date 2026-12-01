// Aim lines on the Carom table, for the viewer only: where the basic attack would send what it reaches now (an enemy
// thrown, a ball rolled off the cushions), red where that ends in a pocket; and Bank Shot's path off the cushions while
// it is ready. All of it comes from the sim's own read-only forecasts (preview.ts), so the line is what then happens.

import * as THREE from "three";
import {
  ballPath,
  caromOn,
  cueSpeed,
  isReady,
  kitAbility,
  shotPath,
  shoveOutcome,
  visibleTo,
  type ChampionUnit,
  type MatchState,
  type PathForecast,
} from "@smash/sim";
import { G, basic } from "./gfx.ts";
import { Ribbon } from "./ribbon.ts";

const MAX_LINES = 8;
const LINE_POINTS = 8;
/** A line's width, and how far its end marker is drawn (times its own radius). */
const LINE_WIDTH = 0.16;
const SHOT_WIDTH = 0.09;
/** Into a pocket; into something solid (a slam) or an enemy; anything else. */
const POCKET = 0xff4a3d;
const PAYS = 0xffd28a;
const PLAIN = 0xf4efe3;
const SHOT = 0xffd27a;
const DEG = Math.PI / 180;

interface Line {
  points: { x: number; z: number }[];
  color: number;
  alpha: number;
  width: number;
  /** A ring at the end: the pocket or the body it ends on. */
  mark: number;
}

export class AimLines {
  readonly group = new THREE.Group();
  private readonly ribbons: Ribbon[] = [];
  private readonly rings: THREE.Mesh[] = [];

  constructor() {
    for (let i = 0; i < MAX_LINES; i++) {
      const r = new Ribbon(LINE_POINTS, PLAIN, 0.07);
      r.mesh.visible = false;
      this.ribbons.push(r);
      this.group.add(r.mesh);
      const ring = new THREE.Mesh(G.ring, basic(PLAIN, 0.8));
      ring.position.y = 0.08;
      ring.visible = false;
      this.rings.push(ring);
      this.group.add(ring);
    }
  }

  update(state: MatchState, me: ChampionUnit, time: number): void {
    const lines = caromOn(state) && !me.dead && state.phase === "fight" ? this.lines(state, me) : [];
    this.ribbons.forEach((r, i) => {
      const l = lines[i];
      if (!l) {
        r.mesh.visible = false;
        this.rings[i]!.visible = false;
        return;
      }
      r.setColor(l.color);
      // A line into a pocket pulses.
      const pulse = l.color === POCKET ? 0.75 + 0.25 * Math.sin(time * 14) : 1;
      r.set(l.points.map((p, k) => ({ x: p.x, z: p.z, width: l.width, alpha: l.alpha * pulse * (k === 0 ? 0.3 : 1) })));
      const ring = this.rings[i]!;
      ring.visible = l.mark > 0;
      if (l.mark > 0) {
        const end = l.points[l.points.length - 1]!;
        ring.position.set(end.x, 0.08, end.z);
        ring.scale.setScalar(l.mark);
        (ring.material as THREE.MeshBasicMaterial).color.set(l.color);
      }
    });
  }

  private lines(state: MatchState, me: ChampionUnit): Line[] {
    const out: Line[] = [];
    let ax = me.aim.x - me.x;
    let az = me.aim.z - me.z;
    const al = Math.hypot(ax, az);
    if (al < 0.05) return out;
    ax /= al;
    az /= al;
    const primary = kitAbility(me, "primary");
    if (primary?.kind === "cone") {
      const half = primary.halfAngleDeg * DEG;
      const inCone = (x: number, z: number, r: number): { nx: number; nz: number } | null => {
        const dx = x - me.x;
        const dz = z - me.z;
        const d = Math.hypot(dx, dz);
        if (d < 1e-3 || d > primary.range + r) return null;
        const cos = (dx * ax + dz * az) / d;
        if (Math.acos(Math.max(-1, Math.min(1, cos))) > half + Math.atan2(r, d)) return null;
        return { nx: dx / d, nz: dz / d };
      };
      const kb = primary.onHit.knockback;
      if (kb) {
        for (const u of state.units) {
          if (u.dead || u.team === me.team || !visibleTo(state, me.team, u)) continue;
          const way = inCone(u.x, u.z, u.radius);
          if (!way) continue;
          const o = shoveOutcome(state, u, way.nx, way.nz, kb.distance);
          const color = o.pocket ? POCKET : o.slam ? PAYS : PLAIN;
          out.push({ points: [{ x: u.x, z: u.z }, { x: o.x, z: o.z }], color, alpha: color === PLAIN ? 0.35 : 0.85, width: LINE_WIDTH, mark: o.pocket ? 1.2 : 0 });
        }
      }
      for (const o of state.obstacles) {
        if (o.kind !== "ball" || !o.alive || o.heldBy >= 0) continue;
        const way = inCone(o.x, o.z, o.radius);
        if (!way) continue;
        const path = ballPath(state, o, way.nx, way.nz, cueSpeed(o, primary.cratePush ?? 0));
        out.push(this.pathLine(state, me, path, LINE_WIDTH, 0.4));
      }
    }
    const secondary = kitAbility(me, "secondary");
    if (secondary?.kind === "projectile" && secondary.ricochet && isReady(me, "secondary")) {
      const path = shotPath(state, me, ax, az, secondary.range, secondary.radius, secondary.ricochet.bounces);
      const line = this.pathLine(state, me, path, SHOT_WIDTH, 0.3);
      if (line.color === PLAIN) line.color = SHOT;
      out.push(line);
    }
    return out.slice(0, MAX_LINES);
  }

  /** A forecast path drawn: red into a pocket, gold onto an enemy, plain otherwise. */
  private pathLine(state: MatchState, me: ChampionUnit, path: PathForecast, width: number, alpha: number): Line {
    const enemy = path.end === "unit" && state.units.some((u) => u.id === path.unit && u.team !== me.team);
    const color = path.end === "pocket" ? POCKET : enemy ? PAYS : PLAIN;
    return { points: path.points, color, alpha: color === PLAIN ? alpha : 0.85, width, mark: path.end === "pocket" ? 1 : enemy ? 0.9 : 0 };
  }
}
