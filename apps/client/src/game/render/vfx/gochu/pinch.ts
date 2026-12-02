// Gochu's pinches: Sear Claw (his basic attack), its ambush out of Broth Steam, Pepper Ambush (the EX veil's pinch)
// and Pinch Toss. A pinch is always two jaws closing from both edges of the cone onto its middle, never one crescent;
// where they meet, a snap of light, a fan of chili sparks, a sear on the floor and a puff of steam off the seared spot.
// The ambush is wider and hotter (a flash, a ring, cracks in the sear); before it, his claw drips heat and steams.
// Pepper Ambush throws ground chili in the face, and the blind it leaves is a dark plum haze over the eyes with pink
// pepper motes. Pinch Toss: both claws fill with heat in the wind-up, the grab flashes on the foe, sparks follow the
// body over his head, and it lands in dust.

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { smokeTexture } from "../light.ts";
import { chiliSparks, flare, per, rgbOf, sear, slash, steam, wave, type Pal } from "./parts.ts";

/** A jaw's sweep (s) for a pinch and for an ambush, and the share of it at which the jaws meet. */
const JAW = { dur: 0.22, strong: 0.32, meet: 0.55 };
/** Where the jaws meet, as a share of the cone's range out, and how high (m). */
const TIP = { out: 0.68, y: 1.0 };
/** The claw: how far out to the side and in front of his middle, and how high (m). */
const HAND = { side: 0.35, out: 0.5, y: 1.1 };
/** The blind's haze: sprites, how high over the ground (m), how far round the head they turn, how fast (rad/s). */
const HAZE = { n: 5, y: 1.74, r: 0.3, turn: 0.9, op: 0.9 };

/** Runs `fn` once, `sec` seconds from now on the kit's clock (it slows with it). */
export function after(kit: Kit, sec: number, fn: () => void): void {
  let done = false;
  kit.fade(new THREE.Object3D(), [], sec, (k) => {
    if (k >= 1 && !done) {
      done = true;
      fn();
    }
  });
}

/** Where his claw is when he stands at (x, z) facing `face`. */
export const hand = (x: number, z: number, face: number, side = 1): THREE.Vector3 =>
  new THREE.Vector3(x + Math.cos(face) * HAND.side * side + Math.sin(face) * HAND.out, HAND.y, z - Math.sin(face) * HAND.side * side + Math.cos(face) * HAND.out);

export interface PinchOpts {
  /** The ambush: wider, hotter, a flash and a ring, cracks in the sear. */
  strong?: boolean;
  /** Strength of the jaws' light. */
  a?: number;
  /** Leave a sear on the floor where the jaws meet. */
  sear?: boolean;
}

/**
 * A pinch from (x, z) facing `face` over a cone of `range` (m) and half angle `half` (radians): two jaws close onto its
 * middle; where they meet, a snap. Returns where they meet.
 */
export function pinch(kit: Kit, x: number, z: number, face: number, range: number, half: number, p: Pal, o: PinchOpts = {}): THREE.Vector3 {
  const strong = !!o.strong;
  const jaw = half / 2;
  const dur = strong ? JAW.strong : JAW.dur;
  const base = { r: range, inner: strong ? 0.28 : 0.42, arc: jaw, dur, trail: 0.4, a: (strong ? 0.95 : 0.7) * (o.a ?? 1), under: 0.6 };
  slash(kit, x, z, face - jaw, p, base);
  slash(kit, x, z, face + jaw, p, { ...base, flip: true });
  const dx = Math.sin(face);
  const dz = Math.cos(face);
  const tip = new THREE.Vector3(x + dx * range * TIP.out, TIP.y, z + dz * range * TIP.out);
  after(kit, dur * JAW.meet, () => {
    flare(kit, tip.x, tip.y, tip.z, strong ? 1.6 : 1.1, strong ? 0.15 : 0.12, p.core);
    chiliSparks(kit, tip.x, tip.y, tip.z, strong ? 26 : 10, dx, dz, p, strong ? 9 : 6);
    if (o.sear !== false) sear(kit, tip.x, tip.z, strong ? 1.0 : 0.6, strong ? 0.9 : 0.55, p, { crack: strong ? 0.6 : 0, char: 0.25 });
    steam(kit, tip.x, 1.2, tip.z, 0.4, strong ? 1.6 : 1.0, { life: 0.9, op: 0.3 });
    if (strong) {
      kit.flash(tip.x, 0.6, tip.z, p.mid, 18, 0.3);
      wave(kit, tip.x, tip.z, 0.2, 1.4, 0.3, p, 0.22, 0.8);
    }
  });
  return tip;
}

/** The claw ready for the ambush: heat dripping off it and a breath of steam. Every frame. */
export function hotClaw(kit: Kit, x: number, z: number, face: number, p: Pal, dt: number): void {
  const h = hand(x, z, face);
  kit.glow(h.x, h.y, h.z, p.mid, 6);
  for (let i = per(dt, 0.55); i-- > 0; ) kit.particles.emit(h.x, h.y + 0.15, h.z, { spd: 0.3, vy: 0.9, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.38, size: 0.22, size1: 0.05, jit: 0.25 });
  for (let i = per(dt, 0.05); i-- > 0; ) steam(kit, h.x, h.y + 0.3, h.z, 0.25, 0.8, { life: 0.8, op: 0.25 });
}

/** Both claws filling with heat through a wind-up (`k` 0 to 1). Every frame. */
export function bothClaws(kit: Kit, x: number, z: number, face: number, k: number, p: Pal, dt: number): void {
  for (const s of [-1, 1]) {
    const h = hand(x, z, face, s);
    for (let i = per(dt, 0.4); i-- > 0; ) kit.particles.emit(h.x, h.y, h.z, { spd: 0.4, vy: 0.6, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.3, size: 0.2 * (0.5 + k), jit: 0.2 });
  }
  kit.glow(x + Math.sin(face) * HAND.out, HAND.y, z + Math.cos(face) * HAND.out, p.mid, 7 * k);
}

/** A pinch that landed on a body at (x, z), struck from (fx, fz). */
export function bite(kit: Kit, x: number, z: number, fx: number, fz: number, p: Pal, big: boolean): void {
  const dx = x - fx;
  const dz = z - fz;
  const d = Math.hypot(dx, dz) || 1;
  chiliSparks(kit, x, 1.1, z, big ? 14 : 6, dx / d, dz / d, p, big ? 6 : 4.5, 1);
  if (big) flare(kit, x, 1.1, z, 1.8, 0.14, p.core);
}

/** Pepper Ambush: ground chili thrown in the face of the foe at (x, z), from (fx, fz). */
export function pepper(kit: Kit, x: number, z: number, fx: number, fz: number, p: Pal): void {
  const dx = x - fx;
  const dz = z - fz;
  const d = Math.hypot(dx, dz) || 1;
  kit.particles.emit(fx + (dx / d) * 0.9, 1.5, fz + (dz / d) * 0.9, { n: 40, spd: 6, dx: dx / d, dz: dz / d, cone: 0.6, up: 0.2, vy: 0.8, col: rgbOf(p.yel), col2: rgbOf(p.edge), life: 0.6, size: 0.14, drag: 3, grav: 2 });
  for (let i = 0; i < 6; i++) {
    const v = new THREE.Vector3((dx / d) * 1.2 + rand(-0.4, 0.4), 0.3, (dz / d) * 1.2 + rand(-0.4, 0.4));
    steam(kit, x + rand(-0.4, 0.4), 1.6 + rand(-0.2, 0.3), z + rand(-0.4, 0.4), 0.6, 1.9, { life: 1.1, op: 0.5, tint: p.mid, v, lift: 0.1 });
  }
  flare(kit, x, 1.7, z, 1.6, 0.14, p.core);
}

interface Haze {
  sprites: THREE.Sprite[];
  mats: THREE.SpriteMaterial[];
  seen: number;
}

/** The blind left by Pepper Ambush: a dark plum haze turning slowly over the eyes, pink pepper motes falling from it. */
export class BlindHaze {
  private readonly hazes = new Map<number, Haze>();
  private frame = 0;

  constructor(private readonly kit: Kit) {}

  /** Unit `id` is blind, drawn at (x, z), with `left` of `total` seconds. Every frame. */
  hold(id: number, x: number, z: number, left: number, total: number, time: number, p: Pal, dt: number): void {
    let h = this.hazes.get(id);
    if (!h) {
      const mats: THREE.SpriteMaterial[] = [];
      const sprites: THREE.Sprite[] = [];
      for (let i = 0; i < HAZE.n; i++) {
        const m = new THREE.SpriteMaterial({ map: smokeTexture(), color: p.dark, transparent: true, depthWrite: false, opacity: 0 });
        const s = new THREE.Sprite(m);
        s.renderOrder = 6;
        s.scale.set(1.05, 0.55, 1);
        this.kit.group.add(s);
        mats.push(m);
        sprites.push(s);
      }
      this.hazes.set(id, (h = { sprites, mats, seen: 0 }));
    }
    h.seen = this.frame;
    const fadeIn = Math.min(1, (total - left) / 0.15);
    const fadeOut = Math.min(1, left / 0.5);
    h.sprites.forEach((s, i) => {
      const a = time * HAZE.turn + (i / HAZE.n) * TAU;
      s.position.set(x + Math.cos(a) * HAZE.r, HAZE.y + 0.04 * Math.sin(a * 2), z + Math.sin(a) * HAZE.r);
      h.mats[i]!.rotation = 0.2 * Math.sin(a);
      h.mats[i]!.opacity = HAZE.op * fadeIn * fadeOut;
    });
    for (let i = per(dt, 0.35); i-- > 0; ) {
      const a = rand(0, TAU);
      this.kit.particles.emit(x + Math.cos(a) * 0.45, HAZE.y, z + Math.sin(a) * 0.45, { spd: 0.2, vy: -0.2, col: rgbOf(p.yel), col2: rgbOf(p.edge), life: 0.5, size: 0.13 });
    }
  }

  /** Drops the hazes not held since the last call. Once a frame, after the holds. */
  retain(): void {
    for (const [id, h] of this.hazes) if (h.seen !== this.frame) this.drop(id, h);
    this.frame++;
  }

  private drop(id: number, h: Haze): void {
    for (const s of h.sprites) s.removeFromParent();
    for (const m of h.mats) m.dispose();
    this.hazes.delete(id);
  }

  clear(): void {
    for (const [id, h] of this.hazes) this.drop(id, h);
  }
}

/** Pinch Toss: sparks along the thrown body's flight; dust, a ring and sparks where it lands. */
export class Toss {
  /** Bodies in the air: where each was drawn last. */
  private readonly flying = new Map<number, { x: number; z: number; seen: number; p: Pal }>();
  private frame = 0;

  constructor(private readonly kit: Kit) {}

  /** Unit `id`, thrown over him, is drawn at (x, z). Every frame of the throw. */
  fly(id: number, x: number, z: number, p: Pal, dt: number): void {
    this.flying.set(id, { x, z, seen: this.frame, p });
    for (let i = per(dt, 2); i-- > 0; ) this.kit.particles.emit(x, 1.0, z, { spd: 0.6, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.35, size: 0.2, grav: 3, jit: 0.3 });
  }

  /** The throws not held since the last call have landed. Once a frame, after the throws. */
  retain(hidden: ReadonlySet<number>): void {
    for (const [id, f] of this.flying) {
      if (f.seen === this.frame) continue;
      this.flying.delete(id);
      if (!hidden.has(id)) this.land(f.x, f.z, f.p);
    }
    this.frame++;
  }

  land(x: number, z: number, p: Pal): void {
    const kit = this.kit;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + rand(-0.2, 0.2);
      kit.puff(x + Math.cos(a) * 0.5, 0.35, z + Math.sin(a) * 0.5, { v: new THREE.Vector3(Math.cos(a) * 2.5, 0.5, Math.sin(a) * 2.5), life: 0.8, s0: 0.7, s1: 1.7, tint: DUST, opacity: 0.32, map: smokeTexture() });
    }
    wave(kit, x, z, 0.3, 1.5, 0.3, p, 0.18, 0.45);
    kit.particles.emit(x, 0.3, z, { n: 12, spd: 4, up: 0.4, col: rgbOf(p.core), col2: rgbOf(p.edge), life: 0.3, size: 0.2, drag: 3 });
  }

  clear(): void {
    this.flying.clear();
  }
}

/** Sandstone dust (the arena's floor), soft smoke in normal blend. */
export const DUST = 0xc4b49a;
