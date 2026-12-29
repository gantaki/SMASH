// Drumfire (hybrid: every Spine part stays: the rifle glint, the flashes, the loops on the slugs, the hits, the last
// hit). In code, brass, her light on this button only: a drum of four chambers at her feet from the wind-up on, a
// chamber going dark and the drum turning a quarter with a click on each slug. Each slug's heavy brass halo runs its
// real path (each aimed anew), a hot casing flies from her hand, smoke gathers at the muzzle and hangs in threads.

import * as THREE from "three";
import { getChampion, type ProjectileAbility } from "@smash/content";
import type { ChampionUnit, Projectile } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import type { FloorMesh } from "../earth.ts";
import { drum, flare, muzzle, puff, ring, setU, tonesOf, type BrassPool, type Tones } from "./parts.ts";
import type { Shots } from "./shots.ts";

/** The rifle's muzzle (m along the aim). */
const MUZZLE = 1.1;
/** The drum: opacity, seconds to show, to turn a quarter, to hold after the last slug and to fade. */
const DRUM = { a: 0.8, show: 0.15, turn: 0.1, hold: 0.2, fade: 0.4, flash: 0.15 };
/** A slug's halo: width (the last one, which throws, wider), gain. Its smoke thread. */
const HALO = { width: 0.42, last: 0.66, gain: 1.7 };
/** Each slug's muzzle flash and strike, larger from the first to the last (m), and how long they burn (s). */
const BLAST = { muzzle: [2.2, 3.8], strike: [2, 4.2], time: 0.13, ring: [1.5, 3.2] } as const;
const SMOKE = { op: 0.22, w0: 0.1, w1: 0.6, rise: 0.5, life: 1.4 };

interface Volley {
  tones: Tones;
  drum: FloorMesh;
  count: number;
  shots: number;
  /** Seconds since the wind-up began, since the last slug, since the last of them (-1: not yet). */
  t: number;
  since: number;
  done: number;
  on: boolean;
}

const eio3 = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

export class Drumfire {
  private readonly volleys = new Map<number, Volley>();

  constructor(
    private readonly kit: Kit,
    private readonly shots: Shots,
    private readonly casings: BrassPool,
  ) {}

  private volley(u: ChampionUnit): Volley {
    let v = this.volleys.get(u.id);
    if (v) return v;
    const tones = tonesOf(getChampion(u.champion));
    const a = getChampion(u.champion).abilities.ultimate as ProjectileAbility | undefined;
    const count = a?.burst?.count ?? 4;
    const d = drum(tones, "brass", count);
    d.visible = false;
    this.kit.group.add(d);
    v = { tones, drum: d, count, shots: 0, t: 0, since: 0, done: -1, on: false };
    this.volleys.set(u.id, v);
    return v;
  }

  /** Every frame of the wind-up: the drum shows, loaded. */
  cast(u: ChampionUnit): void {
    const v = this.volley(u);
    if (!v.on || v.shots > 0) {
      v.on = true;
      v.shots = 0;
      v.t = 0;
      v.done = -1;
    }
  }

  /** A slug left (the first is the ability's fire, the rest burst shots). */
  shot(u: ChampionUnit, aimX: number, aimZ: number, c: FxCtx): void {
    const v = this.volley(u);
    if (!v.on) {
      v.on = true;
      v.t = DRUM.show;
      v.shots = 0;
    }
    v.shots = Math.min(v.count, v.shots + 1);
    v.since = 0;
    if (v.shots >= v.count) v.done = 0;
    if (c.hidden.has(u.id)) return;
    const p = c.pos(u);
    const d = Math.hypot(aimX - p.x, aimZ - p.z) || 1;
    const dx = (aimX - p.x) / d;
    const dz = (aimZ - p.z) / d;
    const m = muzzle(p.x, p.z, dx, dz, MUZZLE);
    // Louder with every chamber: the flash at the muzzle, and the floor lit under her by the recoil.
    // Save the largest muzzle flash for the shot that actually shoves.
    const k = v.count > 1 ? ((v.shots - 1) / (v.count - 1)) ** 2 : 1;
    const flash = BLAST.muzzle[0] + (BLAST.muzzle[1] - BLAST.muzzle[0]) * k;
    flare(this.kit, m.x, m.y, m.z, flash, BLAST.time, v.tones.brass);
    flare(this.kit, m.x, m.y, m.z, flash * 0.45, BLAST.time * 0.7, v.tones.hot);
    ring(this.kit, v.tones, "brass", p.x, p.z, 0.5, 1.3 + 0.9 * k, 0.24, 0.3, 0.7);
    this.kit.particles.emit(m.x, m.y, m.z, { n: 10 + Math.round(8 * k), spd: 13, dx, dz, cone: 0.3, up: 0.1, col: v.tones.rgb.hot, col2: v.tones.rgb.brass, life: 0.22, size: 0.3, drag: 4 });
    for (let j = 0; j < 2; j++) puff(this.kit, v.tones, m.x, m.y, m.z, dx, dz, 0.28, 1.8, 0.4, 1.6);
    // A hot casing out of her hand, to her right.
    const hand = muzzle(p.x, p.z, dx, dz, 0.5);
    hand.y = 1.05;
    const sp = rand(0.8, 1.8);
    this.casings.add(hand, new THREE.Vector3(dz * sp, rand(1.5, 3), -dx * sp), 1.25, rand(1, 1.3), v.tones);
  }

  /** A slug struck: a burst of brass light where it did, the last the largest (it is the one that throws). */
  strike(u: ChampionUnit, x: number, z: number, dx: number, dz: number): void {
    const v = this.volley(u);
    const k = v.count > 1 ? Math.max(0, v.shots - 1) / (v.count - 1) : 1;
    const size = BLAST.strike[0] + (BLAST.strike[1] - BLAST.strike[0]) * k;
    flare(this.kit, x, 1.15, z, size, BLAST.time * 1.3, v.tones.brass);
    flare(this.kit, x, 1.15, z, size * 0.5, BLAST.time, v.tones.hot);
    ring(this.kit, v.tones, "brass", x, z, 0.3, BLAST.ring[0] + (BLAST.ring[1] - BLAST.ring[0]) * k, 0.26, 0.34, 0.85);
    this.kit.particles.emit(x, 1.1, z, { n: 14 + Math.round(14 * k), spd: 9, dx, dz, cone: 0.9, up: 0.5, col: v.tones.rgb.hot, col2: v.tones.rgb.brass, life: 0.34, size: 0.32, drag: 3, grav: 8 });
  }

  fly(p: Projectile, x: number, z: number, dx: number, dz: number, owner: ChampionUnit, distance?: number): void {
    const v = this.volley(owner);
    // The last slug carries the throw.
    const last = !!p.onHit.knockback;
    this.shots.fly(p, x, z, dx, dz, v.tones, { pal: "brass", width: last ? HALO.last : HALO.width, gain: HALO.gain, len: p.visual.length ?? 1.8, smoke: SMOKE.op, w0: SMOKE.w0, w1: SMOKE.w1, rise: SMOKE.rise, life: SMOKE.life, burn: 0 }, 1, distance);
  }

  frame(u: ChampionUnit, c: FxCtx, dt: number): void {
    const v = this.volleys.get(u.id);
    if (!v || !v.on) return;
    v.t += dt;
    v.since += dt;
    if (v.done >= 0) v.done += dt;
    // A wind-up that was cut short (stunned, cancelled): the drum goes.
    if (v.shots === 0 && !u.cast) v.done = Math.max(v.done, DRUM.hold);
    // A volley cut short after it began (the sim clears the burst): the drum fades as after the last slug.
    if (v.shots > 0 && v.shots < v.count && !u.burst && v.done < 0) v.done = 0;
    const quarter = TAU / v.count;
    const d = v.drum;
    const p = c.pos(u);
    d.position.set(p.x, 0.05, p.z);
    setU(d, "uN", v.count - v.shots);
    setU(d, "uRot", -(Math.max(0, v.shots - 1) + (v.shots > 0 ? eio3(v.since / DRUM.turn) : 0)) * quarter);
    const fade = v.done < DRUM.hold ? 1 : Math.max(0, 1 - (v.done - DRUM.hold) / DRUM.fade);
    setU(d, "uA", DRUM.a * Math.min(1, v.t / DRUM.show) * fade);
    setU(d, "uFlash", v.shots > 0 && v.since < DRUM.flash ? 0.4 * (1 - v.since / DRUM.flash) : 0);
    if (fade <= 0 || u.dead) v.on = false;
    d.visible = v.on && !c.hidden.has(u.id);
  }

  clear(): void {
    for (const v of this.volleys.values()) {
      v.on = false;
      v.drum.visible = false;
    }
  }

  warm(u: ChampionUnit): void {
    this.volley(u).drum.visible = true;
  }
}
