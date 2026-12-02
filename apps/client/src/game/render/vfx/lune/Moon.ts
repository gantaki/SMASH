// The Moon, her companion: a pale ball lit from one side (a half moon from the camera), soft maria, a lilac rim, in a
// halo. It flies with a few faint wisps behind it. Where it stops a ring runs out over the whole pull; while it pulls,
// streaks of noise flow inward over the floor (the tide drawing in), a ring closes every second, silver dust from the
// whole area drifts in to it, crates dragged in leave dust behind them. When the pull ends a soft ring goes out.

import * as THREE from "three";
import { abilityById, getChampion } from "@smash/content";
import type { CompanionUnit, SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import { dust as earthDust } from "../earth.ts";
import type { FxCtx } from "../kits.ts";
import { LAMP, LUNE, SILVER, WHITE, P0, aim, drop, dust, flare, flowTrail, moonBall, pullDisc, set, sprite, under, wave, type Fm, type Strip } from "./parts.ts";
import { count, petHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_moon";
/**
 * The body: radius (m), the height it floats at and its bob (m, rad/s), as the companion's own view floats it
 * (Units.ts), so this body sits on it; its halo (radius multiple, strength); how fast it turns (rad/s).
 */
const BODY = { r: 0.52, y: 1.8, bob: 0.12, bobF: 3, halo: 4, haloA: 0.4, spin: 0.3 };
/** Its wisps in flight: width (m), gain, longest (m), the speed (m/s) from which it trails, how fast they come and go. */
const TRAIL = { width: 0.5, gain: 0.3, len: 2.6, speed: 3, ease: 6 };
/** The pull on the floor: strength, its dark pass, flow inward, fade in and out (s); a closing ring every second from `ring0` s. */
const PULL = { a: 0.4, under: 0.9, flow: 1.6, in: 0.25, out: 0.5, ring0: 0.3, dust: 60 };

interface Body {
  ball: Fm;
  halo: THREE.Sprite;
  trail: Strip;
  last: THREE.Vector3;
  dist: number;
  run: number;
  fade: number;
  started: boolean;
}

interface Pull {
  disc: Fm;
  x: number;
  z: number;
  r: number;
  rings: number;
  seen: boolean;
}

export class Moon implements Part {
  private readonly bodies = new Map<number, Body>();
  private readonly pulls = new Map<number, Pull>();
  private readonly v = new THREE.Vector3();
  private readonly d = new THREE.Vector3();

  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent, c: FxCtx): boolean {
    if (e.t === "abilityFire") return this.commands(e.abilityId, e.unit, c);
    if (e.t !== "companionWell") return false;
    const u = unitOf(c.state, e.unit);
    return u?.kind === "companion" && petHas(c.state, u, CODE);
  }

  /** Whether `abilityId` is her command to the Moon (its own release is drawn here, not the view's announcement rings). */
  private commands(abilityId: string, unit: number, c: FxCtx): boolean {
    if (abilityById(abilityId)?.kind !== "companionCommand") return false;
    const u = unitOf(c.state, unit);
    return u?.kind === "champion" && getChampion(u.champion).companion?.vfx?.code === CODE;
  }

  event(e: SimEvent, c: FxCtx): void {
    if (e.t === "abilityFire" && this.commands(e.abilityId, e.unit, c)) {
      // She sends it: a breath of light at her hand, a small ring at her feet.
      if (c.hidden.has(e.unit)) return;
      const d = Math.hypot(e.aimX - e.x, e.aimZ - e.z) || 1;
      flare(this.kit, e.x + ((e.aimX - e.x) / d) * 0.5, 1.3, e.z + ((e.aimZ - e.z) / d) * 0.5, 1.1, 0.14);
      wave(this.kit, e.x, e.z, 0.3, 1.4, 0.3, 0.2, 0.35);
      return;
    }
    if (e.t !== "companionWell" || !this.claims(e, c)) return;
    const kit = this.kit;
    // Where it stops: a ring over the whole pull (an area that acts on enemies: not hidden).
    wave(kit, e.x, e.z, 0.4, e.radius, 0.45, 0.3, 0.5);
    kit.flash(e.x, 1.6, e.z, LAMP, 30, 0.3);
    flare(kit, e.x, BODY.y, e.z, 2.0, 0.16);
  }

  frame(c: FxCtx, dt: number): void {
    const kit = this.kit;
    const alive = new Set<number>();
    const pulling = new Set<number>();
    for (const u of c.state.units) {
      if (u.kind !== "companion" || u.dead || !petHas(c.state, u, CODE)) continue;
      alive.add(u.id);
      const p = c.pos(u);
      const y = BODY.y + Math.sin(c.time * BODY.bobF + u.team * 1.7) * BODY.bob;
      const b = this.body(u.id);
      const seen = !c.hidden.has(u.id);
      b.ball.visible = b.halo.visible = seen;
      b.ball.position.set(p.x, y, p.z);
      b.ball.rotation.y += dt * BODY.spin;
      b.halo.position.set(p.x, y, p.z);
      // Wisps while it flies fast: pinned to the way it went, they come and go softly.
      this.v.set(p.x, y, p.z);
      const step = b.started ? this.v.distanceTo(b.last) : 0;
      const speed = dt > 0 ? step / dt : 0;
      if (step > 1e-4) this.d.subVectors(this.v, b.last).normalize();
      b.last.copy(this.v);
      b.started = true;
      b.dist += step;
      const flying = speed > TRAIL.speed;
      b.run = flying ? b.run + step : Math.max(0, b.run - step);
      b.fade += ((flying ? 1 : 0) - b.fade) * Math.min(1, dt * TRAIL.ease);
      b.trail.visible = seen && b.fade > 0.02;
      if (b.trail.visible) {
        aim(b.trail, this.v, this.d, Math.min(Math.max(b.run, 0.3), TRAIL.len), b.dist, c.time);
        set(b.trail, "uFade", b.fade);
      }
      if (u.mode === "well") {
        pulling.add(u.id);
        this.pull(u, p.x, p.z, c, dt);
      }
    }
    for (const [id, b] of this.bodies) {
      if (alive.has(id)) continue;
      drop(b.ball);
      drop(b.halo);
      drop(b.trail);
      this.bodies.delete(id);
    }
    for (const [id, pl] of this.pulls) {
      if (pulling.has(id)) continue;
      // The pull is over: a soft ring out, dust.
      wave(kit, pl.x, pl.z, 0.6, 3.0, 0.4, 0.25, 0.35);
      dust(kit, pl.x, 1.2, pl.z, { n: 16, spd: 2, life: 0.6, col: SILVER });
      drop(pl.disc);
      this.pulls.delete(id);
    }
  }

  private body(id: number): Body {
    let b = this.bodies.get(id);
    if (!b) {
      const ball = moonBall();
      ball.scale.setScalar(BODY.r);
      const halo = sprite(LUNE.main);
      halo.scale.setScalar(BODY.r * BODY.halo);
      halo.material.opacity = BODY.haloA;
      halo.renderOrder = 5;
      const trail = flowTrail(TRAIL.width, TRAIL.gain, 0.5);
      trail.visible = false;
      this.kit.group.add(ball, halo, trail);
      this.bodies.set(id, (b = { ball, halo, trail, last: new THREE.Vector3(), dist: 0, run: 0, fade: 0, started: false }));
    }
    return b;
  }

  /** One frame of the Moon's pull around it (its command's radius and duration). */
  private pull(u: CompanionUnit, x: number, z: number, c: FxCtx, dt: number): void {
    const kit = this.kit;
    const owner = unitOf(c.state, u.owner);
    const cmd = owner?.kind === "champion" ? getChampion(owner.champion).companion?.command : undefined;
    if (cmd?.kind !== "well") return;
    let pl = this.pulls.get(u.id);
    if (!pl) {
      const disc = under(pullDisc(cmd.radius), PULL.under);
      kit.group.add(disc);
      this.pulls.set(u.id, (pl = { disc, x, z, r: cmd.radius, rings: 0, seen: true }));
    }
    pl.x = x;
    pl.z = z;
    const s = cmd.duration - u.modeTime;
    pl.disc.position.set(x, 0.04, z);
    const du = pl.disc.material.uniforms;
    du.uA!.value = PULL.a * Math.min(1, s / PULL.in) * Math.min(1, u.modeTime / PULL.out);
    du.uOff!.value += dt * PULL.flow;
    du.uTime!.value = c.time;
    // A ring closing in, once a second.
    while (pl.rings < Math.floor(cmd.duration) && s >= PULL.ring0 + pl.rings) {
      wave(kit, x, z, cmd.radius, 0.8, 1.0, 0.22, 0.3);
      pl.rings++;
    }
    if (dt > 0) {
      // Silver dust from the whole area drifting in.
      for (let i = count(PULL.dust, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = rand(0.7, 1) * cmd.radius;
        const life = 1.1;
        kit.particles.emit(x + Math.cos(a) * r, rand(0.1, 1.6), z + Math.sin(a) * r, { spd: (r - 0.6) / life, dx: -Math.cos(a), dz: -Math.sin(a), cone: 0, vy: 0.3, drag: 0.2, col: i % 3 ? SILVER : WHITE, col2: P0, life, size: 0.15 });
      }
      // Crates dragged in: dust behind them.
      for (const o of c.state.obstacles) {
        if (o.kind !== "crate" || !o.alive) continue;
        const sp = Math.hypot(o.vx, o.vz);
        if (sp < 1 || Math.hypot(o.x - x, o.z - z) > cmd.radius) continue;
        const bx = o.x - (o.vx / sp) * 0.4;
        const bz = o.z - (o.vz / sp) * 0.4;
        if (count(120, dt)) kit.particles.emit(bx, 0.5, bz, { n: 2, spd: 0.3, col: WHITE, col2: P0, life: 0.3, size: 0.18, jit: 0.4 });
        if (count(24, dt)) earthDust(kit, bx, 0.25, bz, new THREE.Vector3(rand(-0.3, 0.3), 0.3, rand(-0.3, 0.3)), 0.9, 0.6, 1.2, 0.3);
      }
    }
  }

  clear(): void {
    for (const b of this.bodies.values()) {
      drop(b.ball);
      drop(b.halo);
      drop(b.trail);
    }
    this.bodies.clear();
    for (const pl of this.pulls.values()) drop(pl.disc);
    this.pulls.clear();
  }

  warm(): void {
    const kit = this.kit;
    this.body(-1);
    kit.group.add(under(pullDisc(5), PULL.under));
    wave(kit, 0, 0, 5, 0.8, 1, 0.22, 0.3);
    earthDust(kit, 0, 0.25, 0, new THREE.Vector3(), 0.9, 0.6, 1.2, 0.3);
  }
}
