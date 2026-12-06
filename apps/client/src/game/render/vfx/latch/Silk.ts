// Atrax's silk: what his line, his leaps and his guard leave in the air and on the floor.
// - The Dragline: a thread of pale silk from his wrist to the line's head in flight, then held taut to where it stuck
//   while he is reeled in; a web splashed where it stuck (stood up facing him on a wall, flat under an enemy). Let go,
//   a thread goes slack and fades.
// - A leap (the Pounce, the Backflip's vault): the dragline a jumping spider lays as it leaps, a faint strand along the
//   arc from where he left, fading once he is down. A Pounce that lands with a blow spins a web across its circle on
//   the floor, wider and brighter off a wall (the stun), with dust and sparks.
// - The Backflip's stance: a web at his feet for as long as it holds; struck, it tears toward the attacker.

import * as THREE from "three";
import { TAU, rand, type RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { dustRing, earthRing, mats } from "../earth.ts";
import { arcStreak, setArc, type Strip } from "../grakk/parts.ts";
import { latchPal, setThread, silk, thread, web, type Thread } from "./parts.ts";

/** The line: its width (m), and seconds a thread let go of takes to go slack and fade, how far it sags then (m). */
const LINE = { width: 0.07, gain: 0.9, fade: 0.22, sag: 0.6 };
/** The web where the line sticks: radius (m) on a wall and under an enemy, seconds it takes to spin out and to fade. */
const STICK = { wall: 0.75, body: 0.7, open: 0.1, dur: 1.1, height: 1.15 };
/** The strand along a leap: width (m), gain, seconds it fades once he is down, the arc as the view draws it (Units.ts). */
const STRAND = { width: 0.22, gain: 0.22, fade: 0.35, arc: 2, lift: 1 };
/** The web a Pounce's blow spins: seconds to spin out, to last, its alpha; off a wall a share wider and brighter. */
const LAND = { open: 0.12, dur: 0.9, a: 0.95, wall: 1.15, wallA: 1.25 };
/** The small web of any landing that arms his strike: radius (m), seconds to spin out and to last, alpha. */
const TOUCH = { r: 0.9, open: 0.08, dur: 0.5, a: 0.7 };
/** The guard's web at his feet: radius (m), alpha, seconds it spins out and fades; the tear when struck (s). */
const GUARD = { r: 1.05, a: 0.55, rise: 0.12, fade: 0.18, tear: 0.3 };

interface Held<T> {
  obj: T;
  seen: boolean;
}

export class Silk {
  private readonly lines = new Map<number, Held<Thread>>();
  private readonly strands = new Map<number, Held<Strip>>();
  private readonly guards = new Map<number, Held<THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>> & { t: number }>();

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

  /** The line stuck at (x, z), coming from (fx, fz): on something tall (`wall`), or on an enemy. */
  stick(x: number, z: number, fx: number, fz: number, wall: boolean, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const r = wall ? STICK.wall : STICK.body;
    const m = web(latchPal(col, hex), r, { spokes: 8, gap: 0.16, width: 0.022, darkPass: wall ? 0 : 0.35 });
    if (wall) {
      // Stood up on the wall, facing him.
      m.rotation.order = "YXZ";
      m.rotation.y = Math.atan2(fx - x, fz - z);
      m.rotation.x = Math.PI / 2;
      m.position.set(x, STICK.height, z);
    } else m.position.set(x, 0.07, z);
    const u = m.material.uniforms;
    kit.fade(m, mats(m), STICK.dur, (k) => {
      const t = k * STICK.dur;
      u.uOpen!.value = Math.min(1, t / STICK.open);
      u.uA!.value = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
    });
    kit.particles.emit(x, wall ? STICK.height : 0.9, z, { n: 12, spd: 2.2, col: silk(col), col2: col[1], life: 0.35, size: 0.2, drag: 3, jit: 0.2 });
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
    const pal = latchPal(col, hex);
    const rr = r * (wall ? LAND.wall : 1);
    const a = wall ? LAND.wallA : LAND.a;
    const m = web(pal, rr, { spokes: 11, gap: 0.3, width: 0.035, darkPass: 0.45 });
    m.position.set(x, 0.06, z);
    m.rotation.y = rand(0, TAU);
    const u = m.material.uniforms;
    kit.fade(m, mats(m), LAND.dur, (k) => {
      u.uOpen!.value = 1 - (1 - Math.min(1, (k * LAND.dur) / LAND.open)) ** 2;
      u.uA!.value = a * (k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55);
    });
    earthRing(kit, x, z, 0.4, rr * 1.1, 0.3, pal, wall ? 0.32 : 0.22, wall ? 0.85 : 0.6, 0.45);
    dustRing(kit, x, z, rr * 0.45, wall ? 12 : 8, { speed: 3.5, life: 0.7, size: [0.6, 1.4], opacity: 0.28 });
    kit.particles.emit(x, 0.4, z, { n: wall ? 36 : 22, spd: wall ? 8 : 6, up: 0.5, col: silk(col), col2: col[1], life: 0.4, size: 0.22, drag: 3 });
  }

  /** He came down at (x, z) with a landing that arms his next strike (out of his line, a perch, a leap, a vault). */
  touch(x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const m = web(latchPal(col, hex), TOUCH.r, { spokes: 8, gap: 0.22, width: 0.024, darkPass: 0.3 });
    m.position.set(x, 0.06, z);
    m.rotation.y = rand(0, TAU);
    const u = m.material.uniforms;
    kit.fade(m, mats(m), TOUCH.dur, (k) => {
      u.uOpen!.value = 1 - (1 - Math.min(1, (k * TOUCH.dur) / TOUCH.open)) ** 2;
      u.uA!.value = TOUCH.a * (1 - k);
    });
    dustRing(kit, x, z, 0.4, 6, { speed: 2.2, life: 0.45, size: [0.5, 0.9], opacity: 0.25 });
  }

  /** Unit `id` holds the Backflip's stance at (x, z). Every frame it lasts. */
  guard(id: number, x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, dt: number): void {
    let h = this.guards.get(id);
    if (!h) {
      const m = web(latchPal(col, hex), GUARD.r, { spokes: 10, gap: 0.22, width: 0.026, darkPass: 0.35 });
      m.rotation.y = rand(0, TAU);
      this.kit.group.add(m);
      this.guards.set(id, (h = { obj: m, seen: true, t: 0 }));
    }
    h.seen = true;
    h.t += dt;
    h.obj.position.set(x, 0.06, z);
    const u = h.obj.material.uniforms;
    const k = Math.min(1, h.t / GUARD.rise);
    u.uOpen!.value = 1 - (1 - k) ** 2;
    u.uA!.value = GUARD.a;
  }

  /** The stance of unit `id` at (x, z) caught a hit from (ax, az): its web tears toward the attacker. */
  tear(id: number, x: number, z: number, ax: number, az: number, col: [RGB, RGB]): void {
    const h = this.guards.get(id);
    if (h) {
      this.guards.delete(id);
      this.let(h.obj, GUARD.tear, 1.6);
    }
    const d = Math.hypot(ax - x, az - z) || 1;
    this.kit.particles.emit(x, 0.6, z, { n: 26, spd: 7, dx: (ax - x) / d, dz: (az - z) / d, cone: 0.7, up: 0.5, col: silk(col), col2: col[1], life: 0.35, size: 0.22, drag: 3 });
  }

  /** Every frame, after the draws: what nobody held this frame lets go (a line goes slack, a strand, a guard fade). */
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
    for (const [id, h] of this.guards) {
      if (h.seen) {
        h.seen = false;
        continue;
      }
      this.guards.delete(id);
      this.let(h.obj, GUARD.fade, 1);
    }
  }

  /** Fades a web held so far, swelling it by `swell` as it goes. */
  private let(m: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>, dur: number, swell: number): void {
    m.removeFromParent();
    const u = m.material.uniforms;
    const a = u.uA!.value as number;
    const s = m.scale.x;
    this.kit.fade(m, mats(m), dur, (k) => {
      u.uA!.value = a * (1 - k);
      m.scale.setScalar(s * (1 + (swell - 1) * k));
    });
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
    for (const h of this.guards.values()) {
      h.obj.removeFromParent();
      for (const m of mats(h.obj)) m.dispose();
    }
    this.lines.clear();
    this.strands.clear();
    this.guards.clear();
  }
}
