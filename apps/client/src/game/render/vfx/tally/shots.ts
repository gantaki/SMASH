// What Tala's code adds to a bullet the game already draws (Fx.ts, `visual.shape: "bullet"`: a hot head and a short
// tracer cone): a halo along its real path, sized by what the shot carries; a thread of powder smoke left along the
// whole path, revealed behind the head, then widening, rising and thinning; for the rifle, a thin cooling line from the
// muzzle to the head. Kept per projectile id, flown from the sim's projectile every frame, finished where it ended.

import * as THREE from "three";
import { rules } from "@smash/content";
import type { Projectile } from "@smash/sim";
import type { Kit } from "../kit.ts";
import { SHOT_Y, aimBeam, beam, thread, type Beam, type PalKind, type Thread, type Tones } from "./parts.ts";

/** How one shot is drawn. */
export interface ShotLook {
  pal: PalKind;
  /** The halo: width (m), gain, length (m: the bullet's own tracer length). */
  width: number;
  gain: number;
  len: number;
  /** Its smoke thread (none when `smoke` is 0): opacity, width at first and at the end, rise (m), seconds it hangs. */
  smoke: number;
  w0: number;
  w1: number;
  rise: number;
  life: number;
  /** A cooling line from the muzzle to the head (the rifle's): its gain, 0 for none. */
  burn: number;
}

/** Seconds the rifle's cooling line takes to fade once the shot has stopped. */
const BURN_FADE = 0.4;

interface Shot {
  look: ShotLook;
  halo: Beam;
  smoke: Thread | null;
  burn: Beam | null;
  from: THREE.Vector3;
  head: THREE.Vector3;
  dir: THREE.Vector3;
  speed: number;
  /** Seconds since it was fired, and when it stopped (-1: still flying). */
  t: number;
  end: number;
  /** Share of its halo it still has (a pierce thins it). */
  k: number;
  seen: boolean;
}

const V = new THREE.Vector3();

export class Shots {
  private readonly shots = new Map<number, Shot>();

  constructor(private readonly kit: Kit) {}

  /** Projectile `p`, drawn at (x, z) flying (dx, dz) this frame; `k` thins its halo (1 at full strength). */
  fly(p: Projectile, x: number, z: number, dx: number, dz: number, t: Tones, look: ShotLook, k = 1, distance?: number): void {
    let s = this.shots.get(p.id);
    if (!s) {
      const halo = beam(t, look.pal, look.width, look.gain, 1.6);
      const smoke = look.smoke > 0 ? thread(t) : null;
      const burn = look.burn > 0 ? beam(t, look.pal, look.width * 0.8, look.burn, 0.35, 0) : null;
      // From the muzzle the sim spawned it at, on the line it flies.
      const sd = Math.hypot(p.vx, p.vz) || 1;
      const from = new THREE.Vector3(p.ox + (p.vx / sd) * rules.projectile.muzzleOffset, SHOT_Y, p.oz + (p.vz / sd) * rules.projectile.muzzleOffset);
      s = { look, halo, smoke, burn, from, head: new THREE.Vector3(x, SHOT_Y, z), dir: new THREE.Vector3(dx, 0, dz), speed: p.speed, t: 0, end: -1, k, seen: true };
      this.kit.group.add(halo);
      if (smoke) this.kit.group.add(smoke);
      if (burn) this.kit.group.add(burn);
      this.shots.set(p.id, s);
    }
    s.head.set(x, SHOT_Y, z);
    s.dir.set(dx, 0, dz);
    // A new leg starts with no smoke or cooling line through the missing flight.
    if (distance !== undefined && s.head.distanceTo(s.from) > distance + 0.01) {
      s.from.copy(s.head).addScaledVector(s.dir, -distance);
      if (distance === 0) s.t = 0;
    }
    s.k = k;
    s.seen = true;
  }

  /** The shot `id` stopped at (x, z) (hit, blocked or out of range). */
  end(id: number, x: number, z: number): void {
    const s = this.shots.get(id);
    if (!s || s.end >= 0) return;
    s.head.set(x, SHOT_Y, z);
    s.end = s.t;
  }

  /** Every frame, after the flights: shots not flown this frame have stopped where they were last drawn. */
  frame(dt: number): void {
    for (const [id, s] of this.shots) {
      if (!s.seen && s.end < 0) s.end = s.t;
      s.seen = false;
      s.t += dt;
      const L = s.look;
      const run = s.head.distanceTo(s.from);
      const since = s.end < 0 ? 0 : s.t - s.end;
      // The halo: behind the head as long as its tracer, its tail catching up with the stopped head.
      const len = Math.min(run, L.len) - since * s.speed;
      s.halo.visible = len > 0.02;
      if (s.halo.visible) {
        aimBeam(s.halo, s.head, s.dir, len);
        s.halo.material.uniforms.uW!.value = L.width * s.k;
        s.halo.material.uniforms.uGain!.value = L.gain * (0.5 + 0.5 * s.k);
      }
      // The smoke thread, pinned to the path from the muzzle.
      let smokeDone = true;
      if (s.smoke) {
        const u = s.smoke.material.uniforms;
        const flown = s.end < 0 ? s.t : s.end;
        const age = Math.min(1, Math.max(0, (s.t - flown * 0.5) / L.life));
        (u.uP0!.value as THREE.Vector3).copy(s.from);
        (u.uP1!.value as THREE.Vector3).copy(run > 0.01 ? s.head : V.copy(s.from).addScaledVector(s.dir, 0.01));
        u.uLen!.value = Math.max(0.01, run);
        u.uK!.value = s.end < 0 ? run : run + since * s.speed;
        u.uAge!.value = age;
        u.uW!.value = L.w0 + (L.w1 - L.w0) * Math.sqrt(age);
        u.uRise!.value = L.rise * age;
        u.uOp!.value = L.smoke * Math.min(1, s.t / 0.05) * (1 - age) ** 0.8;
        smokeDone = age >= 1;
      }
      // The rifle's cooling line, muzzle to head.
      let burnDone = true;
      if (s.burn) {
        const fade = s.end < 0 ? 1 : Math.max(0, 1 - since / BURN_FADE);
        s.burn.visible = fade > 0 && run > 0.02;
        if (s.burn.visible) {
          aimBeam(s.burn, s.head, s.dir, run);
          s.burn.material.uniforms.uFade!.value = fade;
          s.burn.material.uniforms.uW!.value = L.width * 0.8 * s.k;
        }
        burnDone = fade <= 0;
      }
      if (s.end >= 0 && !s.halo.visible && smokeDone && burnDone) this.drop(id, s);
    }
  }

  private drop(id: number, s: Shot): void {
    for (const m of [s.halo, s.smoke, s.burn]) {
      if (!m) continue;
      this.kit.group.remove(m);
      m.material.dispose();
    }
    this.shots.delete(id);
  }

  clear(): void {
    for (const [id, s] of this.shots) this.drop(id, s);
  }
}
