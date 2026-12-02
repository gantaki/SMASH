// Overwind (hybrid: the Spine wind-up on the cast stays). The rounds left in the drum go as sparks from her hand into
// her spring, and a spring of brass light stands round her, a turn a round fed. It turns while the haste lasts and
// lets a turn go every round's worth of haste (0.4 s) with a click: a flash at its end, a ring at her feet. As many
// turns as are left, so much running is left. Sparks of patina at her heels.

import * as THREE from "three";
import { getChampion, type BuffAbility } from "@smash/content";
import { statusOf, type ChampionUnit } from "@smash/sim";
import type { FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import { SPRING, coil, flare, muzzle, ring, setU, tonesOf, type Coil, type Tones } from "./parts.ts";

/** How fast the spring turns (radians a second), how fast a released turn snaps away, seconds to wind it, to fade it. */
const SPIN = 9;
const SNAP = 25;
const WIND = 0.12;
const FADE = 0.2;

interface Wound {
  tones: Tones;
  coil: Coil;
  /** Turns it was wound with (rounds fed), turns left, the length shown (a share of the whole spring). */
  fed: number;
  left: number;
  k: number;
  t: number;
  /** Seconds since the haste ended (-1: running). */
  ending: number;
  on: boolean;
}

const TIP = new THREE.Vector3();

export class Overwind {
  private readonly springs = new Map<number, Wound>();

  constructor(private readonly kit: Kit) {}

  private spring(u: ChampionUnit): Wound {
    let w = this.springs.get(u.id);
    if (w) return w;
    const tones = tonesOf(getChampion(u.champion));
    const m = coil(tones);
    m.visible = false;
    this.kit.group.add(m);
    w = { tones, coil: m, fed: 0, left: 0, k: 0, t: 0, ending: -1, on: false };
    this.springs.set(u.id, w);
    return w;
  }

  /** The buff went off: the rounds go into the spring (read from her haste on the next frames). */
  fire(u: ChampionUnit, x: number, z: number, hidden: boolean): void {
    const w = this.spring(u);
    w.on = true;
    w.t = 0;
    w.k = 0;
    w.fed = 0;
    w.ending = -1;
    if (hidden) return;
    const t = w.tones;
    const dx = Math.sin(u.face);
    const dz = Math.cos(u.face);
    const hand = muzzle(x, z, dx, dz, 0.6);
    // Out of her hand into the spring.
    this.kit.particles.emit(hand.x, hand.y, hand.z, { n: 6, spd: 3, dx: -dx, dz: -dz, cone: 0.6, vy: 0.5, col: t.rgb.hot, col2: t.rgb.brass, life: 0.22, size: 0.18 });
    flare(this.kit, x, 1.1, z, 1.6, 0.15, t.hot);
    ring(this.kit, t, "brass", x, z, 0.4, 1.6, 0.35, 0.22, 0.55);
  }

  frame(u: ChampionUnit, c: FxCtx, dt: number): void {
    const w = this.springs.get(u.id);
    if (!w || !w.on) return;
    const a = getChampion(u.champion).abilities.q as BuffAbility | undefined;
    const per = a?.spendsMagazine?.perRound ?? 0.4;
    const turns = SPRING.turns;
    const haste = statusOf(u, "haste");
    w.t += dt;
    if (haste && !u.dead && w.ending < 0) {
      if (!w.fed) w.fed = Math.min(turns, Math.max(1, Math.round(haste.total / per)));
      const left = Math.min(w.fed, Math.ceil(haste.time / per - 1e-3));
      if (w.left && left < w.left && !c.hidden.has(u.id)) this.release(u, w, c);
      w.left = left;
    } else if (w.ending < 0 && w.t > 0.05) w.ending = 0;
    const p = c.pos(u);
    const m = w.coil;
    m.position.set(p.x, 0, p.z);
    m.rotation.y += dt * SPIN;
    const goal = w.left / turns;
    // Wound up at the start; each turn let go snaps away.
    w.k = w.t < WIND ? Math.min(goal, (w.t / WIND) * goal) : w.k + (goal - w.k) * Math.min(1, dt * SNAP);
    setU(m, "uK", w.k);
    if (w.ending >= 0) {
      w.ending += dt;
      setU(m, "uA", Math.max(0, 1 - w.ending / FADE));
      if (w.ending >= FADE) {
        w.on = false;
        w.left = 0;
      }
    } else setU(m, "uA", 1);
    m.visible = w.on && !c.hidden.has(u.id) && w.k > 0.002;
    // Sparks at her heels while she runs.
    if (w.ending < 0 && dt > 0 && !c.hidden.has(u.id)) {
      const bx = p.x - Math.sin(u.face) * 0.3;
      const bz = p.z - Math.cos(u.face) * 0.3;
      this.kit.particles.emit(bx, 0.25, bz, { n: 1, spd: 0.4, col: w.tones.rgb.light, col2: w.tones.rgb.main, life: 0.4, size: 0.22, jit: 0.3 });
    }
  }

  /** A turn let go: a flash at the end of the spring, a ring at her feet. */
  private release(u: ChampionUnit, w: Wound, c: FxCtx): void {
    const p = c.pos(u);
    w.coil.updateMatrixWorld();
    SPRING.getPoint(Math.min(0.999, w.k), TIP).applyMatrix4(w.coil.matrixWorld);
    flare(this.kit, TIP.x, TIP.y, TIP.z, 0.9, 0.1, w.tones.hot);
    this.kit.particles.emit(TIP.x, TIP.y, TIP.z, { n: 6, spd: 3, vy: 1.5, col: w.tones.rgb.hot, col2: w.tones.rgb.brass, life: 0.3, size: 0.16, grav: 6, drag: 2 });
    ring(this.kit, w.tones, "brass", p.x, p.z, 0.6, 1.3, 0.22, 0.18, 0.5);
  }

  clear(): void {
    for (const w of this.springs.values()) {
      w.on = false;
      w.coil.visible = false;
    }
  }

  warm(u: ChampionUnit): void {
    const w = this.spring(u);
    w.coil.visible = true;
    ring(this.kit, w.tones, "brass", 0, 0, 0.4, 1.6, 0.35);
  }
}
