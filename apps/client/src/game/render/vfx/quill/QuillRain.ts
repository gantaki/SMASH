// Quill Rain (E). He turns his back and fires a sheaf of quills up into the air, each with its tracer. On the circle
// (the view's marker stays under it) a warning builds through the delay: a rim that lights up, a venom stain, the spots
// where quills will land lighting one by one, rings closing in faster and faster. From half way through the first
// quills come down and stick in the floor; at the end the volley lands: a ring, a flash, dust and bone. Round every foe
// it roots, six quills stand as a cage for as long as the root lasts, then sink into the floor. The view's falling
// streaks step aside for this (the `kit` hook).

import * as THREE from "three";
import type { GroundAoeAbility } from "@smash/content";
import type { GroundEffect, MatchState } from "@smash/sim";
import { dustRing } from "../earth.ts";
import type { FxCtx } from "../kits.ts";
import { disposeMesh, flare, flash, glow, inDisc, motes, rainMesh, ringWave, setU, splinters, type Q, type Shot } from "./parts.ts";
import type { FloorMesh } from "../earth.ts";

/** The sheaf fired up: how many, how fast (m/s), how far each flies, how far apart they leave (s), their spread. */
const SHEAF = { n: 12, sp: 28, stop: 9, gap: 0.012, side: 0.28, ahead: [0.15, 0.5] as const, tl: 1.8 };
/** The quills that come down: from how high (m), how fast (m/s), how deep their point goes into the floor, tracer length. */
const FALL = { top: 7, sp: 30, sink: 0.18, tl: 1.6, lean: [0.16, 0.05, 0.22] as const };
/** The first quills come down from this share of the delay, this many, spread over the rest of it. */
const EARLY = { from: 0.45, over: 0.5, n: 8 };
/** The volley: how many quills, landing this early or late around the burst (s); kept this far off a foe (m). */
const VOLLEY = { n: 24, early: 0.05, late: 0.02, clear: 0.8 };
/** Landed quills stand this long after the burst (s, plus up to `spread`), then sink in over `fade`. */
const STAND = { hold: 1.0, spread: 0.2, fade: 0.3 };
/** The cage round a rooted foe: how many, how far out (m), its lean in, from how high they drop (m). */
const CAGE = { n: 6, out: 0.62, lean: 0.35, top: 2.2 };
/** Spots of the warning fall within this share of the radius. */
const SPREAD = 0.91;
/** The warning: its strength, how long it fades after the burst (s), the landing flash. */
const ZONE = { a: 0.5, fade: 0.6, land: 0.08, landFade: 0.3 };
/** The rings closing in, at these shares of the delay. */
const RINGS = [0, 0.33, 0.57, 0.73, 0.83];
/** The glow over the circle through the warning (lamp intensity): from, plus at the end. */
const GLOW = { from: 2, add: 5 };

interface Rain {
  x: number;
  z: number;
  r: number;
  delay: number;
  team: number;
  /** The ground's own clock (g.t), followed while it is there and run on after. */
  t: number;
  zone: FloorMesh;
  rings: number;
  /** Seconds since the burst, or -1 before it. */
  after: number;
}

export class QuillRain {
  private readonly rains = new Map<number, Rain>();

  constructor(
    private readonly q: Q,
    private readonly quill: { len: number; r: number },
  ) {}

  /** The wind-up: a glow gathers on his back (toward the aim, which his back is turned to). */
  cast(x: number, z: number, dx: number, dz: number, k: number): void {
    glow(this.q.kit, this.q.pal, x + dx * 0.3, 1.5, z + dz * 0.3, 6 * k);
  }

  /** The sheaf goes up off his back, at (x, z), toward the circle along (dx, dz). */
  fire(x: number, z: number, dx: number, dz: number): void {
    const { kit, pal, shots } = this.q;
    const bx = x + dx * 0.3;
    const bz = z + dz * 0.3;
    flare(kit, pal, bx, 1.6, bz, 1.5, 0.14);
    flash(kit, pal, bx, 1.6, bz, 40, 0.2);
    ringWave(kit, pal, x, z, 0.3, 1.2, 0.25, 0.15, 0.55);
    splinters(kit, pal, bx, 1.6, bz, 8, dx * 0.2, dz * 0.2, 3, 1.5);
    for (let i = 0; i < SHEAF.n; i++) {
      const s = (Math.random() * 2 - 1) * SHEAF.side;
      const a = SHEAF.ahead[0] + Math.random() * (SHEAF.ahead[1] - SHEAF.ahead[0]);
      const dir = new THREE.Vector3(dx * a - dz * s, 1, dz * a + dx * s).normalize();
      const p0 = new THREE.Vector3(bx + (Math.random() - 0.5) * 0.4, 1.55, bz + (Math.random() - 0.5) * 0.2);
      shots.push({ p0, dir, sp: SHEAF.sp, t0: this.q.t + i * SHEAF.gap, stop: SHEAF.stop, len: this.quill.len, r: this.quill.r, tl: SHEAF.tl, w: 1, hit: false });
    }
  }

  /** A quill coming down onto L (on the floor) along `dir`, its point there at `land` on the module's clock; stands until `stand`. */
  private fall(L: THREE.Vector3, dir: THREE.Vector3, land: number, stand: number, top = FALL.top): void {
    const { shots, stuck } = this.q;
    const run = top / -dir.y;
    const shot: Shot = {
      p0: L.clone().addScaledVector(dir, -run),
      dir,
      sp: FALL.sp,
      t0: land - run / FALL.sp,
      stop: run + FALL.sink,
      len: this.quill.len,
      r: this.quill.r,
      tl: FALL.tl,
      w: 1,
      hit: true,
      onEnd: (p) => {
        stuck.push({ p, dir, len: this.quill.len, r: this.quill.r, t1: stand, fade: STAND.fade });
        if (Math.random() < 0.4) this.q.kit.particles.emit(p.x, 0.15, p.z, { n: 1, spd: 1.5, up: 0.8, col: this.q.pal.main, col2: this.q.pal.deep, life: 0.22, size: 0.14 });
      },
    };
    if (shot.t0 >= this.q.t - 0.05) shots.push(shot);
  }

  private static lean(): THREE.Vector3 {
    const [x, z0, z1] = FALL.lean;
    return new THREE.Vector3((Math.random() * 2 - 1) * x, -1, z0 + Math.random() * (z1 - z0)).normalize();
  }

  /** A rain of his begins on the circle of ground `g`: its warning, and its falls planned on the module's clock. */
  private begin(g: GroundEffect, state: MatchState): Rain {
    const { kit, pal } = this.q;
    const zone = rainMesh(pal, g.radius);
    zone.position.set(g.x, 0.045, g.z);
    kit.group.add(zone);
    const rain: Rain = { x: g.x, z: g.z, r: g.radius, delay: g.delay, team: g.team, t: g.t, zone, rings: 0, after: -1 };
    const now = this.q.t - g.t;
    const stand = now + g.delay + STAND.hold;
    for (let i = 0; i < EARLY.n; i++) this.fall(inDisc(g.x, g.z, g.radius * SPREAD), QuillRain.lean(), now + g.delay * (EARLY.from + EARLY.over * (i / EARLY.n) ** 0.7), stand + Math.random() * STAND.spread);
    const foes = state.units.filter((u) => u.team !== g.team && !u.dead);
    for (let i = 0; i < VOLLEY.n; i++) {
      const L = inDisc(g.x, g.z, g.radius * SPREAD);
      if (foes.some((u) => Math.hypot(u.x - L.x, u.z - L.z) < VOLLEY.clear)) continue;
      this.fall(L, QuillRain.lean(), now + g.delay + (Math.random() * (VOLLEY.early + VOLLEY.late) - VOLLEY.early), stand + Math.random() * STAND.spread);
    }
    this.rains.set(g.id, rain);
    return rain;
  }

  /** The volley lands on ground `id` at (x, z): a ring, a flash, dust and bone; a cage round every foe it roots. */
  burst(id: number, x: number, z: number, r: number, a: GroundAoeAbility, state: MatchState): void {
    const { kit, pal } = this.q;
    const rain = this.rains.get(id);
    if (rain) rain.after = 0;
    ringWave(kit, pal, x, z, r * 0.55, r * 1.27, 0.35, 0.2, 0.4);
    flash(kit, pal, x, 1.2, z, 28, 0.3);
    dustRing(kit, x, z, r * 0.73, 9, { speed: 2, opacity: 0.22, life: 0.8, size: [0.6, 1.4] });
    kit.particles.emit(x, 0.3, z, { n: 10, spd: 3, up: 0.8, col: pal.bone, col2: pal.main, life: 0.3, size: 0.16, jit: r });
    const team = rain?.team ?? -1;
    const root = rain ? (a.onHit.status?.find((s) => s.id === "root")?.duration ?? 0) : 0;
    for (const u of state.units) {
      if (u.dead || u.team === team || Math.hypot(u.x - x, u.z - z) > r + u.radius) continue;
      motes(kit, pal, u.x, 0.4, u.z, 10, 2);
      if (root <= 0) continue;
      for (let i = 0; i < CAGE.n; i++) {
        const ang = (i / CAGE.n) * Math.PI * 2 + 0.3;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        this.fall(new THREE.Vector3(u.x + ca * CAGE.out, 0, u.z + sa * CAGE.out), new THREE.Vector3(ca * CAGE.lean, -1, sa * CAGE.lean).normalize(), this.q.t + 0.06, this.q.t + root, CAGE.top);
      }
    }
  }

  /** Every frame: the warning of each of his rains, its rings, its glow. */
  frame(c: FxCtx, dt: number, mine: (g: GroundEffect) => boolean): void {
    const { kit, pal } = this.q;
    const live = new Set<number>();
    for (const g of c.state.grounds) {
      if (!mine(g)) continue;
      live.add(g.id);
      const rain = this.rains.get(g.id) ?? this.begin(g, c.state);
      rain.t = g.t;
    }
    for (const [id, rain] of this.rains) {
      if (!live.has(id)) {
        rain.t += dt;
        rain.after = Math.max(0, rain.after) + dt;
      }
      const k = Math.min(1, rain.t / rain.delay);
      while (rain.rings < RINGS.length && k >= RINGS[rain.rings]!) {
        ringWave(kit, pal, rain.x, rain.z, rain.r, rain.r * 0.23, 0.32, 0.12, 0.25 + 0.05 * rain.rings);
        rain.rings++;
      }
      const after = Math.max(0, rain.after);
      setU(rain.zone, "uK", k);
      setU(rain.zone, "uA", ZONE.a * Math.max(0, 1 - after / ZONE.fade));
      setU(rain.zone, "uLand", rain.after < 0 ? 0 : ZONE.land * Math.max(0, 1 - after / ZONE.landFade) ** 2);
      if (rain.after < 0) glow(kit, pal, rain.x, 0.8, rain.z, GLOW.from + GLOW.add * k);
      if (after >= ZONE.fade) {
        disposeMesh(rain.zone);
        this.rains.delete(id);
      }
    }
  }

  clear(): void {
    for (const r of this.rains.values()) disposeMesh(r.zone);
    this.rains.clear();
  }

  /** Builds its warning (warm-up). */
  warm(x: number, z: number): void {
    const zone = rainMesh(this.q.pal, 2);
    zone.position.set(x, 0.045, z);
    this.q.kit.group.add(zone);
  }
}
