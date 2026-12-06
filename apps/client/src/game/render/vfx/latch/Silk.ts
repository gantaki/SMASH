// Atrax's silk: what his line, his leaps and his Backflip leave in the air and on the floor.
// - The Dragline: a thread of pale silk from his wrist to the line's head in flight, then held taut to where it stuck
//   while he is reeled in; a burst of silk where it stuck. Let go, a thread goes slack and fades.
// - A leap (the Pounce, the Backflip's vault): the dragline a jumping spider lays as it leaps, a faint strand along the
//   arc from where he left, fading once he is down. A Pounce that lands with a blow throws a ring over its circle on
//   the floor, wider and brighter off a wall (the stun), with dust and sparks.
// - The Backflip struck: silk torn off him toward the attacker.
// No web on the floor (6 December 2026, the owner's call: it was too much).

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { dustRing, earthRing } from "../earth.ts";
import { arcStreak, setArc, type Strip } from "../grakk/parts.ts";
import { latchPal, setThread, silk, thread, type Thread } from "./parts.ts";

/** The line: its width (m), and seconds a thread let go of takes to go slack and fade, how far it sags then (m). */
const LINE = { width: 0.07, gain: 0.9, fade: 0.22, sag: 0.6 };
/** Where the line sticks: the height of the burst on a wall (m). */
const STICK = { height: 1.15 };
/** The strand along a leap: width (m), gain, seconds it fades once he is down, the arc as the view draws it (Units.ts). */
const STRAND = { width: 0.22, gain: 0.22, fade: 0.35, arc: 2, lift: 1 };
/** A Pounce's blow: off a wall a share wider and brighter. */
const LAND = { wall: 1.15 };

interface Held<T> {
  obj: T;
  seen: boolean;
}

export class Silk {
  private readonly lines = new Map<number, Held<Thread>>();
  private readonly strands = new Map<number, Held<Strip>>();

  constructor(private readonly kit: Kit) {}

  /** Unit `id`'s line from `hand` to `end` this frame (in flight or reeling him in). Every frame it lasts. */
  line(id: number, hand: THREE.Vector3, end: THREE.Vector3, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    let h = this.lines.get(id);
    if (!h) {
      const t = thread(latchPal(col, hex), LINE.width, LINE.gain);
      this.kit.group.add(t);
      this.lines.set(id, (h = { obj: t, seen: true }));
    }
    h.seen = true;
    setThread(h.obj, hand, end, 0);
  }

  /** The line stuck at (x, z): on something tall (`wall`), or on an enemy. */
  stick(x: number, z: number, wall: boolean, col: [RGB, RGB]): void {
    this.kit.particles.emit(x, wall ? STICK.height : 0.9, z, { n: 12, spd: 2.2, col: silk(col), col2: col[1], life: 0.35, size: 0.2, drag: 3, jit: 0.2 });
  }

  /** Unit `id` leaps from (x0, z0) to (x1, z1), `k` of the way; `hidden`: the fog hides him. Every frame of the leap. */
  fly(id: number, x0: number, z0: number, x1: number, z1: number, k: number, hidden: boolean, col: [RGB, RGB], hex: THREE.ColorRepresentation, time: number): void {
    let h = this.strands.get(id);
    if (!h) {
      const s = arcStreak(latchPal(col, hex), STRAND.width, STRAND.arc, STRAND.lift, { taper: 0.3, gain: STRAND.gain, headSoft: 0.4 });
      this.kit.group.add(s);
      this.strands.set(id, (h = { obj: s, seen: true }));
    }
    h.seen = true;
    h.obj.visible = !hidden;
    // The whole way from where he left: a spider's dragline stays fixed where it was laid.
    setArc(h.obj, x0, z0, x1, z1, 0, k, time);
  }

  /** A Pounce came down with its blow at (x, z) on a circle of radius `r`; `wall`: off a wall (the stun). */
  land(x: number, z: number, r: number, wall: boolean, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const rr = r * (wall ? LAND.wall : 1);
    earthRing(kit, x, z, 0.4, rr * 1.1, 0.3, latchPal(col, hex), wall ? 0.32 : 0.22, wall ? 0.85 : 0.6, 0.45);
    dustRing(kit, x, z, rr * 0.45, wall ? 12 : 8, { speed: 3.5, life: 0.7, size: [0.6, 1.4], opacity: 0.28 });
    kit.particles.emit(x, 0.4, z, { n: wall ? 36 : 22, spd: wall ? 8 : 6, up: 0.5, col: silk(col), col2: col[1], life: 0.4, size: 0.22, drag: 3 });
  }

  /** He came down at (x, z) with a landing that arms his next strike (out of his line, a perch, a leap, a vault). */
  touch(x: number, z: number): void {
    dustRing(this.kit, x, z, 0.4, 6, { speed: 2.2, life: 0.45, size: [0.5, 0.9], opacity: 0.25 });
  }

  /** The stance at (x, z) caught a hit from (ax, az): silk torn off him toward the attacker. */
  tear(x: number, z: number, ax: number, az: number, col: [RGB, RGB]): void {
    const d = Math.hypot(ax - x, az - z) || 1;
    this.kit.particles.emit(x, 0.6, z, { n: 26, spd: 7, dx: (ax - x) / d, dz: (az - z) / d, cone: 0.7, up: 0.5, col: silk(col), col2: col[1], life: 0.35, size: 0.22, drag: 3 });
  }

  /** Every frame, after the draws: what nobody held this frame lets go (a line goes slack, a strand fades). */
  frame(): void {
    for (const [id, h] of this.lines) {
      if (h.seen) {
        h.seen = false;
        continue;
      }
      this.lines.delete(id);
      const t = h.obj;
      const u = t.material.uniforms;
      this.kit.fade(t, [t.material], LINE.fade, (k) => {
        u.uSag!.value = LINE.sag * k;
        u.uFade!.value = 1 - k;
      });
    }
    for (const [id, h] of this.strands) {
      if (h.seen) {
        h.seen = false;
        continue;
      }
      this.strands.delete(id);
      const s = h.obj;
      const u = s.material.uniforms;
      this.kit.fade(s, [s.material], STRAND.fade, (k) => {
        u.uFade!.value = 1 - k;
        u.uTime!.value = this.kit.time;
      });
    }
  }

  clear(): void {
    for (const h of this.lines.values()) {
      h.obj.removeFromParent();
      h.obj.material.dispose();
    }
    for (const h of this.strands.values()) {
      h.obj.removeFromParent();
      h.obj.material.dispose();
    }
    this.lines.clear();
    this.strands.clear();
  }
}
