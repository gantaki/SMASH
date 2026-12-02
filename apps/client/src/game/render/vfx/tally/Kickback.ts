// Kickback (hybrid: the Spine blast stays). Powder smoke left hanging in the cone, drifting on; sparks out of the
// barrels. Thrown back along the ground: no trail follows her (a ribbon behind a sliding body reads as a sticker), only
// what the floor keeps: two faint boot scuffs, broken by noise pinned to the ground, laid down as far as she really
// slid, and dust at her heels. Where she stops, the drum clicks full (SixShooter). The enemy's wall slam is the game's.

import * as THREE from "three";
import type { RecoilAbility } from "@smash/content";
import type { ChampionUnit, SimEvent } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import type { FloorMesh } from "../earth.ts";
import { smokeTexture } from "../light.ts";
import { muzzle, puff, scuff, setU, type Tones } from "./parts.ts";

/** Smoke in the cone: puffs, from this share of its range out, seconds they hang, opacity. */
const SMOKE = { n: 7, from: 0.25, life: [1.4, 1.9], op: 0.3 };
/** Sparks out of the barrels. */
const SPARKS = { n: 26, speed: 11, cone: 0.5 };
/** The scuffs: half the gap between her boots (m), opacity, seconds they hold and then fade. */
const SCUFF = { half: 0.36, a: 0.3, hold: 0.6, fade: 1.2 };
/** Dust at her heels while she slides: puffs a second. */
const DUST_RATE = 22;

interface Slide {
  tones: Tones;
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  len: number;
  mark: FloorMesh;
  t: number;
  /** Seconds since she stopped (-1: still sliding). */
  stopped: number;
  dust: number;
}

export class Kickback {
  private readonly slides = new Map<number, Slide>();

  constructor(private readonly kit: Kit) {}

  fire(u: ChampionUnit, e: Extract<SimEvent, { t: "abilityFire" }>, a: RecoilAbility, t: Tones, hidden: boolean): void {
    const d = Math.hypot(e.aimX - e.x, e.aimZ - e.z) || 1;
    const dx = (e.aimX - e.x) / d;
    const dz = (e.aimZ - e.z) / d;
    const face = Math.atan2(dx, dz);
    const half = (a.cone.halfAngleDeg * Math.PI) / 180;
    for (let i = 0; i < SMOKE.n; i++) {
      const ang = face + rand(-half, half) * 0.8;
      const r = rand(a.cone.range * SMOKE.from, a.cone.range * 0.85);
      const sx = Math.sin(ang);
      const sz = Math.cos(ang);
      puff(this.kit, t, e.x + sx * r, rand(0.7, 1.3), e.z + sz * r, sx * rand(0.8, 1.8), sz * rand(0.8, 1.8), SMOKE.op, rand(SMOKE.life[0]!, SMOKE.life[1]!), 0.6, 2, rand(0, 0.08));
    }
    const m = muzzle(e.x, e.z, dx, dz, 0.9);
    this.kit.particles.emit(m.x, m.y, m.z, { n: SPARKS.n, spd: SPARKS.speed, dx, dz, cone: SPARKS.cone, up: 0.3, vy: 1, col: t.rgb.hot, col2: t.rgb.main, life: 0.28, size: 0.22, drag: 3, grav: 5 });
    // The scuffs she leaves, back the other way.
    const old = this.slides.get(u.id);
    if (old) this.drop(u.id, old);
    const mark = scuff(t, a.distance, SCUFF.half);
    mark.position.set(e.x, 0.03, e.z);
    mark.rotation.y = Math.atan2(-dx, -dz);
    mark.visible = !hidden;
    this.kit.group.add(mark);
    this.slides.set(u.id, { tones: t, x0: e.x, z0: e.z, dx: -dx, dz: -dz, len: a.distance, mark, t: 0, stopped: -1, dust: 0 });
  }

  frame(units: readonly ChampionUnit[], c: FxCtx, dt: number): void {
    for (const [id, s] of this.slides) {
      const u = units.find((x) => x.id === id);
      s.t += dt;
      const sliding = !!u && !u.dead && !!u.scurry && s.stopped < 0;
      if (!sliding && s.stopped < 0) s.stopped = 0;
      else if (s.stopped >= 0) s.stopped += dt;
      if (u && sliding) {
        const p = c.pos(u);
        // How far she has really gone along it (a wall may stop her short).
        const run = Math.max(0, (p.x - s.x0) * s.dx + (p.z - s.z0) * s.dz);
        setU(s.mark, "uK", Math.min(1, run / s.len));
        s.dust += dt * DUST_RATE;
        if (!c.hidden.has(id)) {
          while (s.dust >= 1) {
            s.dust--;
            this.kit.puff(p.x + rand(-0.25, 0.25), 0.2, p.z + rand(-0.25, 0.25), { v: new THREE.Vector3(rand(-0.6, 0.6), 0.5, rand(-0.6, 0.6)), life: 0.5, s0: 0.35, s1: 0.9, tint: 0x968b76, opacity: 0.28, map: smokeTexture() });
          }
        }
        s.dust %= 1;
      }
      const fade = s.stopped < SCUFF.hold ? 1 : Math.max(0, 1 - (s.stopped - SCUFF.hold) / SCUFF.fade);
      setU(s.mark, "uA", SCUFF.a * Math.min(1, s.t / 0.04) * fade);
      if (fade <= 0) this.drop(id, s);
    }
  }

  private drop(id: number, s: Slide): void {
    this.kit.group.remove(s.mark);
    s.mark.material.dispose();
    this.slides.delete(id);
  }

  clear(): void {
    for (const [id, s] of this.slides) this.drop(id, s);
  }

  warm(t: Tones): void {
    const mark = scuff(t, 5, SCUFF.half);
    setU(mark, "uK", 1);
    this.kit.group.add(mark);
  }
}
