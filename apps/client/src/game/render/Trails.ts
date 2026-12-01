// Motion trails on the Carom table: a fading ribbon behind every fast ball and every body being thrown, so that a
// trajectory reads at a glance (and a bank shot can be followed off the cushion).

import * as THREE from "three";
import { caromOn, type MatchState } from "@smash/sim";
import { Ribbon } from "./ribbon.ts";

/** How many points a trail keeps, how far apart they are laid at least, and how fast something must go to leave one. */
const TRAIL_POINTS = 16;
const TRAIL_STEP = 0.18;
const TRAIL_SPEED = 7;
/** A trail's head is this wide for a ball (times its radius) and for a body; its opacity at the head. */
const BALL_WIDTH = 1.8;
const BODY_WIDTH = 0.9;
const HEAD_ALPHA = 0.75;
/** Points drop off the tail this many per second once the mover has slowed down. */
const FADE_RATE = 40;
const TRAIL_BALL = 0xfff4dc;
const TRAIL_WILD = 0xff7a3a;
const TRAIL_BODY = 0xffffff;

interface Trail {
  ribbon: Ribbon;
  points: { x: number; z: number }[];
  width: number;
  fade: number;
  seen: boolean;
}

export class Trails {
  readonly group = new THREE.Group();
  private readonly trails = new Map<number, Trail>();

  /** `pos` is the interpolated position of anything that moves. */
  update(state: MatchState, dt: number, pos: (o: { id: number; x: number; z: number }) => { x: number; z: number }): void {
    for (const t of this.trails.values()) t.seen = false;
    // Only on the Carom table: the ordinary game is drawn as it always was.
    const on = caromOn(state);
    for (const o of on ? state.obstacles : []) {
      if (o.kind !== "ball" || !o.alive) continue;
      const p = pos(o);
      this.feed(o.id, p.x, p.z, Math.hypot(o.vx, o.vz) > TRAIL_SPEED, o.radius * BALL_WIDTH, o.ball === "wild" ? TRAIL_WILD : TRAIL_BALL, dt);
    }
    for (const u of on ? state.units : []) {
      if (u.dead) continue;
      const p = pos(u);
      this.feed(u.id, p.x, p.z, !!u.forced && Math.hypot(u.forced.vx, u.forced.vz) > TRAIL_SPEED, BODY_WIDTH, TRAIL_BODY, dt);
    }
    // Whatever is gone (potted, fallen, removed) takes its trail with it.
    for (const [id, t] of this.trails) {
      if (t.seen) continue;
      this.group.remove(t.ribbon.mesh);
      t.ribbon.dispose();
      this.trails.delete(id);
    }
  }

  private feed(id: number, x: number, z: number, moving: boolean, width: number, color: number, dt: number): void {
    let t = this.trails.get(id);
    if (!t) {
      if (!moving) return;
      t = { ribbon: new Ribbon(TRAIL_POINTS, color, 0.05), points: [], width, fade: 0, seen: true };
      this.group.add(t.ribbon.mesh);
      this.trails.set(id, t);
    }
    t.seen = true;
    t.ribbon.setColor(color);
    const head = t.points[t.points.length - 1];
    if (moving) {
      if (!head || Math.hypot(head.x - x, head.z - z) > TRAIL_STEP) t.points.push({ x, z });
      else {
        head.x = x;
        head.z = z;
      }
      if (t.points.length > TRAIL_POINTS) t.points.shift();
    } else {
      // Slowed down: the tail is eaten from the back.
      t.fade += dt * FADE_RATE;
      while (t.fade >= 1 && t.points.length) {
        t.points.shift();
        t.fade -= 1;
      }
    }
    const n = t.points.length;
    t.ribbon.set(t.points.map((p, i) => ({ x: p.x, z: p.z, width: t.width * (i / Math.max(1, n - 1)), alpha: HEAD_ALPHA * (i / Math.max(1, n - 1)) ** 1.5 })));
  }
}
