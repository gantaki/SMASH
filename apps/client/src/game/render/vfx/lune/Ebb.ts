// Ebb and its EX, Undertow. A two-handed wind-up, light gathering at both palms; the release sweeps a crescent on the
// floor before her. The crest of a moon wave flies: a curved sheet of light about a metre high with a bright crescent
// lip, foam running down its face, spray from its horns; behind it a tide strip on the floor whose streaks flow
// forward along the path, including turns by her Moon. Undertow throws a wider crest and
// breaks into three bright sprays for the three stacks of light it leaves on a hit.

import type { Ability, AbilitySlot } from "@smash/content";
import type { Projectile, SimEvent } from "@smash/sim";
import { rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { CREST_HALF, P0, SAT, WHITE, crest, drop, flare, gather, set, slash, spray, tideStrip, traceTide, under, wave, type Fm } from "./parts.ts";
import { aimDir, codeOf, count, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_ebb";
const SLOT: AbilitySlot = "secondary";
/** The tide strip's half width (m), its dark pass, the most of it shown behind the crest (m), how far it leads the crest (m). */
const WAKE = { padding: 0.25, baseHalf: 0.75, under: 1.4, show: 6, lead: 0.6, a: 0.26, strong: 0.36 };
/** The crest: its strength, its dark pass (it stands over the pale floor). */
const CREST_A = { a: 0.45, under: 0.5 };
const AFTER = { crest: 0.15, hold: 0.15, fade: 0.45 };

interface Wave {
  crest: Fm;
  wake: Fm;
  len: number;
  width: number;
  dx: number;
  dz: number;
  d: number;
  /** Distance at the last discontinuity. Never draw a strip through a portal. */
  start: number;
  ex: boolean;
  seen: boolean;
  /** Seconds since the hit (−1 while it flies). */
  after: number;
}

export class Ebb implements Part {
  private readonly waves = new Map<number, Wave>();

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
      wave(kit, p.x + dx * 0.5, p.z + dz * 0.5, 0.3, 1.4, 0.3, 0.2, 0.4);
    } else if (e.t === "projectileEnd" && codeOf(e.abilityId) === CODE) {
      const w = this.waves.get(e.id);
      const ex = !!w?.ex;
      flare(kit, e.x, 0.9, e.z, 1.4, 0.16, SAT.main);
      wave(kit, e.x, e.z, 0.3, 1.7, 0.35, 0.25, 0.55);
      if (!w) return;
      w.crest.position.set(e.x, 0, e.z);
      w.after = 0;
      if (e.reason !== "hit") {
        spray(kit, e.x, 0.7, e.z, 14, -w.dx, -w.dz, { spd: 4, life: 0.4 });
        return;
      }
      spray(kit, e.x, 0.7, e.z, 18, w.dx, w.dz, { spd: 7, up: 0.7, vy: 2.5, grav: 7, life: 0.55 });
      if (!ex) return;
      for (const side of [-1, 0, 1]) {
        const x = e.x + w.dz * side * 0.75, z = e.z - w.dx * side * 0.75;
        flare(kit, x, 1.15, z, 1.1, 0.2, SAT.hot);
        spray(kit, x, 1.1, z, 5, w.dx, w.dz, { spd: 4, life: 0.35, size: 0.19 });
      }
    }
  }

  projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
    if (codeOf(p.abilityId) !== CODE) return false;
    let w = this.waves.get(p.id);
    if (!w) {
      const len = p.range + WAKE.lead;
      const half = p.radius + WAKE.padding;
      const wake = under(tideStrip(len, half), WAKE.under);
      const cr = under(crest(), CREST_A.under);
      w = {
        crest: cr, wake, len, width: half / WAKE.baseHalf, dx, dz, d: 0, start: 0,
        ex: !!p.onHit.light, seen: true, after: -1,
      };
      this.kit.group.add(wake, cr);
      this.waves.set(p.id, w);
    } else {
      const last = w.crest.position;
      const travel = p.dist - w.start - w.d;
      if (travel < 0 || Math.hypot(x - last.x, z - last.z) > travel + 1.25 || dx * w.dx + dz * w.dz < 0) {
        w.start = p.dist;
        w.d = 0;
      }
    }
    w.seen = true;
    const d = p.dist - w.start;
    traceTide(w.wake, x, z, dx, dz, d, w.d);
    w.d = d;
    w.dx = dx;
    w.dz = dz;
    const s = 0.8 + 0.2 * Math.min(1, d / 3);
    w.crest.position.set(x, 0, z);
    w.crest.rotation.y = Math.atan2(dx, dz);
    w.crest.scale.set(s * w.width, s, s);
    set(w.crest, "uA", CREST_A.a * Math.min(1, d / 0.6 + 0.3));
    set(w.crest, "uOff", d * 0.25);
    if (dt > 0 && count(60, dt)) {
      for (const sx of [-1, 1]) {
        const hx = x + dz * sx * CREST_HALF * s * w.width;
        const hz = z - dx * sx * CREST_HALF * s * w.width;
        this.kit.particles.emit(hx, 0.55, hz, { spd: 1.2, dx: -dx, dz: -dz, cone: 0.6, vy: 1.2, col: WHITE, col2: P0, life: 0.35, size: 0.16, grav: 4, drag: 1.5 });
      }
    }
    return true;
  }

  frame(c: FxCtx, dt: number): void {
    for (const [id, w] of this.waves) {
      // A wave nobody drew this frame has ended (without an end event: the round was cut).
      if (!w.seen && w.after < 0) w.after = 0;
      w.seen = false;
      if (w.after >= 0) w.after += dt;
      const after = Math.max(0, w.after);
      // The crest breaks: it spreads, sags and fades.
      w.crest.visible = w.after < AFTER.crest;
      if (w.after >= 0 && w.crest.visible) {
        const s = 1 + after * 3;
        w.crest.scale.set(s * w.width, s * (1 - after * 4), s);
        set(w.crest, "uA", CREST_A.a * (1 - after / AFTER.crest));
      }
      const u = w.wake.material.uniforms;
      u.uOff!.value += 4 * dt;
      const shown = Math.min(w.d + WAKE.lead, w.len);
      u.uK1!.value = shown / w.len;
      u.uK0!.value = Math.max(0, shown - WAKE.show) / w.len;
      u.uA!.value = (w.ex ? WAKE.strong : WAKE.a) * Math.max(0, 1 - Math.max(0, after - AFTER.hold) / AFTER.fade);
      if (after > AFTER.hold + AFTER.fade) this.drop(id, w);
    }
  }

  /** Light gathered at both palms through the wind-up. */
  cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
    if (a.vfx?.code !== CODE || c.hidden.has(unit) || !kitHas(unitOf(c.state, unit), SLOT, CODE)) return;
    if (dt > 0 && count(60, dt)) for (const sx of [-0.45, 0.45]) gather(this.kit, x + dx * 0.5 + dz * sx, 1.1, z + dz * 0.5 - dx * sx, 0.5, 0.22, 0.15);
  }

  private drop(id: number, w: Wave): void {
    drop(w.crest);
    drop(w.wake);
    this.waves.delete(id);
  }

  clear(): void {
    for (const [id, w] of this.waves) this.drop(id, w);
  }

  warm(): void {
    const kit = this.kit;
    kit.group.add(under(tideStrip(12, WAKE.baseHalf), WAKE.under), under(crest(), CREST_A.under));
    slash(kit, 0, 0, 0, { r: 1.9, inner: 0.55, arc: 0.75, dur: 0.3, trail: 0.6, a: 0.6, under: 0.55 });
    wave(kit, 0, 0, 0.3, 1.4, 0.3, 0.2, 0.4);
  }
}
