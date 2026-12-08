// Kickback (hybrid: the Spine blast stays). Powder smoke left hanging in the cone, drifting on; sparks out of the
// barrels. Thrown back through the air in an arc (the leap's height is the model's own, Units.ts): no trail follows
// her, only what the floor keeps: a kick of dust where she leaves it, and where she comes down a burst of dust and two
// short boot scuffs, broken by noise pinned to the ground, where she skids to a stop. Where she lands, the drum clicks
// full (SixShooter). The enemy's wall slam is the game's.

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
/** The skid where she lands: its length (m), half the gap between her boots (m), opacity, seconds it takes to draw, holds and fades. */
const SKID = { len: 1, half: 0.36, a: 0.3, draw: 0.12, hold: 0.6, fade: 1.2 };
/** Dust: puffs where she leaves the floor, and where she comes down. */
const DUST = { off: 6, land: 12 };
/** Seconds a flight is waited for before it is given up (a recoil that never left the ground). */
const LOST = 1;

interface Flight {
  tones: Tones;
  /** The way she is thrown (unit vector). */
  dx: number;
  dz: number;
  t: number;
  /** She has been seen in the air. */
  flew: boolean;
  /** The skid, once she is down. */
  mark: FloorMesh | null;
  /** Seconds since she came down (-1: not yet). */
  down: number;
}

export class Kickback {
  private readonly flights = new Map<number, Flight>();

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
    // A kick of dust where she leaves the floor.
    if (!hidden) this.dust(e.x, e.z, DUST.off, 0.6);
    const old = this.flights.get(u.id);
    if (old) this.drop(u.id, old);
    this.flights.set(u.id, { tones: t, dx: -dx, dz: -dz, t: 0, flew: false, mark: null, down: -1 });
  }

  frame(units: readonly ChampionUnit[], c: FxCtx, dt: number): void {
    for (const [id, f] of this.flights) {
      const u = units.find((x) => x.id === id);
      f.t += dt;
      const flying = !!u && !u.dead && (!!u.leap || !!u.scurry);
      if (flying) f.flew = true;
      if (f.down < 0) {
        if (!u || u.dead || (!f.flew && f.t > LOST)) {
          this.drop(id, f);
          continue;
        }
        if (!f.flew || flying) continue;
        // Down: dust, and the skid behind her boots, drawn back from where she stands toward where she came from.
        f.down = 0;
        const p = c.pos(u);
        const hidden = c.hidden.has(id);
        if (!hidden) this.dust(p.x, p.z, DUST.land, 1);
        const mark = scuff(f.tones, SKID.len, SKID.half);
        mark.position.set(p.x - f.dx * SKID.len, 0.03, p.z - f.dz * SKID.len);
        mark.rotation.y = Math.atan2(f.dx, f.dz);
        mark.visible = !hidden;
        this.kit.group.add(mark);
        f.mark = mark;
      } else f.down += dt;
      if (!f.mark) continue;
      setU(f.mark, "uK", Math.min(1, f.down / SKID.draw));
      const fade = f.down < SKID.hold ? 1 : Math.max(0, 1 - (f.down - SKID.hold) / SKID.fade);
      setU(f.mark, "uA", SKID.a * fade);
      if (fade <= 0) this.drop(id, f);
    }
  }

  /** Puffs of dust round a point on the floor; `spread`: how far out they push. */
  private dust(x: number, z: number, n: number, spread: number): void {
    for (let i = 0; i < n; i++) {
      const ang = rand(0, Math.PI * 2);
      const sx = Math.sin(ang);
      const sz = Math.cos(ang);
      this.kit.puff(x + sx * rand(0.1, 0.4), 0.2, z + sz * rand(0.1, 0.4), { v: new THREE.Vector3(sx * rand(0.6, 1.6) * spread, 0.5, sz * rand(0.6, 1.6) * spread), life: 0.55, s0: 0.35, s1: 1, tint: 0x968b76, opacity: 0.28, map: smokeTexture() });
    }
  }

  private drop(id: number, f: Flight): void {
    if (f.mark) {
      this.kit.group.remove(f.mark);
      f.mark.material.dispose();
    }
    this.flights.delete(id);
  }

  clear(): void {
    for (const [id, f] of this.flights) this.drop(id, f);
  }

  warm(t: Tones): void {
    const mark = scuff(t, SKID.len, SKID.half);
    setU(mark, "uK", 1);
    this.kit.group.add(mark);
  }
}
