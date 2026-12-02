// Ebb and its EX, Undertow. A two-handed wind-up, light gathering at both palms; the release sweeps a crescent on the
// floor before her. The crest of a moon wave flies: a curved sheet of light about a metre high with a bright crescent
// lip, foam running down its face, spray from its horns; behind it a tide strip on the floor whose streaks flow
// forward. The hit breaks the crest in spray, a ring goes out. Undertow's crest is turned horns forward (it scoops):
// after the hit its tide runs back toward her and a ribbon of current runs from the target to her hand as it is dragged.

import * as THREE from "three";
import { abilityById, type Ability, type AbilitySlot } from "@smash/content";
import type { Projectile, SimEvent } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { CREST_HALF, LAMP, P0, SAT, WHITE, aim, crest, drop, flare, flowTrail, gather, set, slash, spray, tideStrip, under, wave, type Fm, type Strip } from "./parts.ts";
import { aimDir, codeOf, count, hand, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_ebb";
const SLOT: AbilitySlot = "secondary";
/** The tide strip's half width (m), its dark pass, the most of it shown behind the crest (m), how far it leads the crest (m). */
const WAKE = { half: 0.75, under: 1.4, show: 6, lead: 0.6, a: 0.26, aBack: 0.36 };
/** The crest: its strength, its dark pass (it stands over the pale floor). */
const CREST_A = { a: 0.45, under: 0.5 };
/** The tide's flow (m/s): outward while the crest flies, back to her on the Undertow; how fast it turns. */
const FLOW = { out: 4, back: -9, turn: 8 };
/** After the hit (s): the crest breaks over `crest`; the tide holds, then fades over `fade` (longer while Undertow drags). */
const AFTER = { crest: 0.15, hold: 0.15, holdEx: 0.45, fade: 0.45 };
/** The current of Undertow: how long it shows (s), its width (m), gain, how fast its wisps run to her (m/s). */
const CURRENT = { dur: 0.5, width: 0.5, gain: 0.55, run: 14 };

interface Wave {
  crest: Fm;
  wake: Fm;
  len: number;
  ox: number;
  oz: number;
  dx: number;
  dz: number;
  /** Metres flown. */
  d: number;
  ex: boolean;
  alive: boolean;
  seen: boolean;
  /** Seconds since the hit (−1 while it flies). */
  after: number;
  flow: number;
  owner: number;
  current: Strip | null;
  target: number;
}

export class Ebb implements Part {
  private readonly waves = new Map<number, Wave>();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();

  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent): boolean {
    return (e.t === "abilityFire" || e.t === "projectileEnd") && codeOf(e.abilityId) === CODE;
  }

  event(e: SimEvent, c: FxCtx): void {
    const kit = this.kit;
    if (e.t === "abilityFire" && codeOf(e.abilityId) === CODE) {
      const u = unitOf(c.state, e.unit);
      if (!u || c.hidden.has(u.id)) return;
      const p = c.pos(u);
      const { dx, dz } = aimDir(u.x, u.z, e.aimX, e.aimZ);
      const ang = Math.atan2(dx, dz);
      slash(kit, p.x + dx * 0.9, p.z + dz * 0.9, ang, { r: 1.9, inner: 0.55, arc: 0.75, dur: 0.3, trail: 0.6, a: 0.6, under: 0.55 });
      flare(kit, p.x + dx * 0.6, 1.0, p.z + dz * 0.6, 1.3, 0.14);
      kit.flash(p.x + dx, 1.2, p.z + dz, LAMP, 12, 0.3);
      wave(kit, p.x + dx * 0.5, p.z + dz * 0.5, 0.3, 1.4, 0.3, 0.2, 0.4);
    } else if (e.t === "projectileEnd" && codeOf(e.abilityId) === CODE) {
      const w = this.waves.get(e.id);
      const ex = !!w?.ex;
      flare(kit, e.x, 0.9, e.z, 1.4, 0.16, SAT.main);
      kit.flash(e.x, 1.2, e.z, LAMP, 14, 0.3);
      wave(kit, e.x, e.z, 0.3, 1.7, 0.35, 0.25, 0.55);
      if (!w) return;
      w.alive = false;
      w.after = 0;
      if (e.reason !== "hit") {
        spray(kit, e.x, 0.7, e.z, 14, -w.dx, -w.dz, { spd: 4, life: 0.4 });
        return;
      }
      if (!ex) spray(kit, e.x, 0.7, e.z, 18, w.dx, w.dz, { spd: 7, up: 0.7, vy: 2.5, grav: 7, life: 0.55 });
      else {
        wave(kit, e.x, e.z, 1.6, 0.3, 0.3, 0.22, 0.5);
        // The body it drags: the nearest of the other side to where it struck.
        let best = Infinity;
        for (const u of c.state.units) {
          if (u.dead || u.team === e.team) continue;
          const d = Math.hypot(u.x - e.x, u.z - e.z);
          if (d < best && d < u.radius + 1.5) {
            best = d;
            w.target = u.id;
          }
        }
        if (w.target >= 0) {
          w.current = flowTrail(CURRENT.width, CURRENT.gain, 0.3, SAT);
          w.current.material.uniforms.uTailPow!.value = 0.35;
          kit.group.add(w.current);
        }
      }
    }
  }

  projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
    if (codeOf(p.abilityId) !== CODE) return false;
    let w = this.waves.get(p.id);
    if (!w) {
      const a = p.abilityId ? abilityById(p.abilityId) : undefined;
      const len = a?.kind === "projectile" ? a.range : p.range;
      const wake = under(tideStrip(len, WAKE.half), WAKE.under);
      const cr = under(crest(), CREST_A.under);
      // Undertow (its knockback drags toward her): the crest's horns point forward.
      const ex = a?.kind === "projectile" && !!a.onHit.knockback?.toward;
      w = { crest: cr, wake, len, ox: x - dx * p.dist, oz: z - dz * p.dist, dx, dz, d: 0, ex, alive: true, seen: true, after: -1, flow: FLOW.out, owner: p.owner, current: null, target: -1 };
      wake.position.set(w.ox, 0.04, w.oz);
      wake.rotation.y = Math.atan2(dx, dz);
      this.kit.group.add(wake, cr);
      this.waves.set(p.id, w);
    }
    w.seen = true;
    w.d = p.dist;
    w.dx = dx;
    w.dz = dz;
    const d = p.dist;
    const s = 0.8 + 0.2 * Math.min(1, d / 3);
    w.crest.position.set(x, 0, z);
    w.crest.rotation.y = Math.atan2(dx, dz);
    w.crest.scale.set(s, s, w.ex ? -s : s);
    set(w.crest, "uA", CREST_A.a * Math.min(1, d / 0.6 + 0.3));
    set(w.crest, "uOff", d * 0.25);
    if (dt > 0 && count(60, dt)) {
      for (const sx of [-1, 1]) {
        const hx = x + dz * sx * CREST_HALF * s;
        const hz = z - dx * sx * CREST_HALF * s;
        this.kit.particles.emit(hx, 0.55, hz, { spd: 1.2, dx: -dx, dz: -dz, cone: 0.6, vy: 1.2, col: WHITE, col2: P0, life: 0.35, size: 0.16, grav: 4, drag: 1.5 });
      }
    }
    return true;
  }

  frame(c: FxCtx, dt: number): void {
    for (const [id, w] of this.waves) {
      // A wave nobody drew this frame has ended (without an end event: the round was cut).
      if (w.alive && !w.seen) {
        w.alive = false;
        w.after = 0;
      }
      w.seen = false;
      if (!w.alive) w.after += dt;
      const after = Math.max(0, w.after);
      // The crest breaks: it spreads (or, scooping, folds in), sags and fades.
      w.crest.visible = w.after < AFTER.crest;
      if (w.after >= 0 && w.crest.visible) {
        const s = 1 + after * (w.ex ? -3 : 3);
        w.crest.scale.set(s, s * (1 - after * 4), w.ex ? -s : s);
        set(w.crest, "uA", CREST_A.a * (1 - after / AFTER.crest));
      }
      // The tide: its streaks flow outward; on the Undertow they turn and run back to her.
      const back = w.ex && w.after >= 0;
      w.flow += ((back ? FLOW.back : FLOW.out) - w.flow) * Math.min(1, dt * FLOW.turn);
      const u = w.wake.material.uniforms;
      u.uOff!.value += w.flow * dt;
      u.uTime!.value = c.time;
      const shown = Math.min(w.d, w.len) + WAKE.lead;
      u.uK1!.value = shown / w.len;
      u.uK0!.value = Math.max(0, shown - WAKE.show) / w.len;
      const hold = w.ex ? AFTER.holdEx : AFTER.hold;
      u.uA!.value = (back ? WAKE.aBack : WAKE.a) * (after > hold ? Math.max(0, 1 - (after - hold) / AFTER.fade) : 1);
      // Undertow's current: from the dragged body to her hand, its wisps running to her.
      if (w.current) {
        const t = unitOf(c.state, w.target);
        const o = unitOf(c.state, w.owner);
        if (t && o && after < CURRENT.dur) {
          const tp = c.pos(t);
          const op = c.pos(o);
          this.v.set(op.x, 0.6, op.z);
          this.w.set(op.x - tp.x, 0, op.z - tp.z);
          const L = this.w.length();
          this.w.normalize();
          // The head at her; the distance runs backwards, so the noise along it flows from the body to her.
          this.v.addScaledVector(this.w, -0.5);
          aim(w.current, this.v, this.w, Math.max(0.1, L - 0.5), -after * CURRENT.run, c.time);
          set(w.current, "uFade", after < CURRENT.dur / 2 ? 1 : 1 - (after - CURRENT.dur / 2) / (CURRENT.dur / 2));
          if (dt > 0 && after < 0.3 && count(120, dt)) this.kit.particles.emit(tp.x + rand(-0.4, 0.4), rand(0.2, 0.8), tp.z, { spd: 9, dx: this.w.x, dz: this.w.z, cone: 0.08, col: WHITE, col2: P0, life: 0.35, size: 0.17, drag: 1 });
          // Both ends seen: from the body alone it would point at her through the fog.
          w.current.visible = !c.hidden.has(t.id) && !c.hidden.has(o.id);
        } else w.current.visible = false;
      }
      if (!w.alive && after > hold + AFTER.fade) this.drop(id, w);
    }
  }

  /** Light gathered at both palms through the wind-up. */
  cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
    if (a.vfx?.code !== CODE || c.hidden.has(unit) || !kitHas(unitOf(c.state, unit), SLOT, CODE)) return;
    const h = hand(x, z, dx, dz, 1.1);
    if (dt > 0 && count(60, dt)) for (const sx of [-0.45, 0.45]) gather(this.kit, x + dx * 0.5 + dz * sx, 1.1, z + dz * 0.5 - dx * sx, 0.5, 0.22, 0.15);
  }

  private drop(id: number, w: Wave): void {
    drop(w.crest);
    drop(w.wake);
    if (w.current) drop(w.current);
    this.waves.delete(id);
  }

  clear(): void {
    for (const [id, w] of this.waves) this.drop(id, w);
  }

  warm(): void {
    const kit = this.kit;
    kit.group.add(under(tideStrip(12, WAKE.half), WAKE.under), under(crest(), CREST_A.under), flowTrail(CURRENT.width, CURRENT.gain, 0.3, SAT));
    slash(kit, 0, 0, 0, { r: 1.9, inner: 0.55, arc: 0.75, dur: 0.3, trail: 0.6, a: 0.6, under: 0.55 });
    wave(kit, 0, 0, 0.3, 1.4, 0.3, 0.2, 0.4);
  }
}
