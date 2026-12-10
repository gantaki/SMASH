// Hall of Mirrors (the approved preview tools/vfx-preview/kits/feint.js, take "Hall of Mirrors"):
// - the wind-up: round the point it will stand on, the circle is drawn on the floor, motes rush in to its middle, a
//   glow grows in her hand (and in the hand of every double winding up with her, figures.ts);
// - the entry: a big star in the middle, a wave over the floor, the floor's drawing lit (the circle, a pentagon joining
//   the five places, a diamond at each: not a five-pointed star); from where she cast, a streak to every one of the
//   places, not only to hers; a pane of mirror light, a glint and feathers at each;
// - while it stands: a faint pane behind every place, behind as the camera sees it, so it lights none of them more
//   than another, its sheen sweeping; it fades from a place nobody of hers stands on any more;
// - from mirror to mirror: Tricks.swap (panes at both places, a streak);
// - the end: the copies pop (the shared pop, on their leaving), the drawing fades.

import { type Ability, type MirrorsAbility } from "@smash/content";
import { reach, type SimEvent } from "@smash/sim";
import { rand, TAU } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { CHEST, UP, V, type Engine } from "./engine.ts";
import { championUnit, windUps } from "./figures.ts";
import { dropFloor, hallFloor, type HallFloor } from "./parts.ts";

/** How bright the drawing is while it is drawn, at the entry, standing; seconds the entry's flare settles over, it fades over at the end. */
const FLOOR = { windUp: 0.8, entry: 1.6, stand: 1.0, settle: 0.2, fade: 0.4 };
/** The entry: star, flare, wave (m, s, width, alpha), diamond; the streaks (s, widths); the panes at the places. */
const ENTRY = { star: 4.5, starDur: 0.35, flare: 5, flareDur: 0.3, wave: 0.3, waveDur: 0.4, waveW: 0.2, waveA: 1.0, diamond: 2.2, streak: 0.3, core: 0.12, halo: 0.5, paneH: 3.0, paneW: 1.6, paneDur: 0.6, glint: 2.0, feathers: 5 };
/** The faint panes standing behind the places: height, width, alpha, sheen speed, push from the eye (m); how near a figure of hers keeps its place lit (m), how fast a pane comes and goes (1/s). */
const STAND = { h: 2.6, w: 1.3, a: 0.32, sweep: 0.35, push: 0.6, near: 1.0, rate: 5, rise: 0.4 };
/** The glow in the hand through the wind-up, and motes rushing in from this far out (m). */
const HAND = { side: 0.35, fwd: 0.5, y: 1.4, rush: 4 };

interface Hall {
  unit: number;
  floor: HallFloor;
  x: number;
  z: number;
  r: number;
  /** "wind": winding up; "stand": the hall stands; "fade": going. */
  phase: "wind" | "stand" | "fade";
  t: number;
  dur: number;
  places: { x: number; z: number; a: number }[];
  seenWind: boolean;
}

const _a = V();

export class HallOfMirrors {
  private readonly halls: Hall[] = [];
  /** Where each caster stood through its wind-up, while the viewer saw it (the entry's streaks leave from there). */
  private readonly castFrom = new Map<number, { x: number; z: number }>();

  constructor(private readonly eng: Engine) {}

  private hallOf(unit: number): Hall | undefined {
    return this.halls.find((h) => h.unit === unit && h.phase !== "fade");
  }

  /** Every frame of the wind-up. */
  cast(c: FxCtx, unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, dt: number): void {
    if (a.kind !== "mirrors") return;
    const u = championUnit(c, unit);
    if (!u) return;
    // Updated in place (every frame of the wind-up); a caster in the fog leaves no spot to streak from.
    if (c.hidden.has(unit)) this.castFrom.delete(unit);
    else {
      const f = this.castFrom.get(unit);
      if (f) {
        f.x = x;
        f.z = z;
      } else this.castFrom.set(unit, { x, z });
    }
    windUps(c, unit, x, z, dx, dz, a, (fx, fz, fdx, fdz) => {
      _a.set(fx - fdz * HAND.side + fdx * HAND.fwd, HAND.y, fz + fdx * HAND.side + fdz * HAND.fwd);
      this.eng.glows.put(_a, UP, 0.9, 0.5 + 0.5 * k, 0.4 + 0.6 * k, 0.4);
    });
    let h = this.hallOf(unit);
    if (!h) {
      const floor = hallFloor();
      this.eng.kit.group.add(floor.mesh);
      h = { unit, floor, x: 0, z: 0, r: a.radius, phase: "wind", t: 0, dur: a.duration, places: [], seenWind: true };
      this.halls.push(h);
    }
    h.t = 0;
    const p = reach(c.state, u, u.castAt, a.maxRange);
    h.x = p.x;
    h.z = p.z;
    // The place is a danger shown to everyone (like its telegraph); not drawn while its caster is in the fog.
    h.seenWind = !c.hidden.has(unit);
    h.floor.mesh.visible = h.seenWind;
    h.floor.set(h.x, h.z, h.r, (1 - (1 - Math.min(1, k)) ** 2) * 0.999, FLOOR.windUp);
    if (h.seenWind && dt > 0 && Math.random() < 0.8) {
      const ang = rand(0, TAU);
      this.eng.kit.particles.emit(h.x + Math.cos(ang) * HAND.rush, 0.4, h.z + Math.sin(ang) * HAND.rush, { spd: 9, dx: -Math.cos(ang), dz: -Math.sin(ang), cone: 0, vy: 0.6, col: this.eng.col.hot, col2: this.eng.col.main, life: 0.45, size: 0.18 });
    }
  }

  /** The hall stands: its entry. */
  enter(c: FxCtx, e: Extract<SimEvent, { t: "mirrors" }>, a: MirrorsAbility): void {
    let h = this.hallOf(e.unit);
    if (!h) {
      const floor = hallFloor();
      this.eng.kit.group.add(floor.mesh);
      h = { unit: e.unit, floor, x: e.x, z: e.z, r: e.radius, phase: "wind", t: 0, dur: e.duration, places: [], seenWind: true };
      this.halls.push(h);
    }
    h.phase = "stand";
    h.t = 0;
    h.x = e.x;
    h.z = e.z;
    h.r = e.radius;
    h.dur = e.duration;
    h.floor.mesh.visible = true;
    h.places = [];
    for (let k = 0; k < a.count; k++) {
      const ang = (k * TAU) / a.count;
      h.places.push({ x: e.x + Math.sin(ang) * e.radius, z: e.z + Math.cos(ang) * e.radius, a: 0 });
    }
    const eng = this.eng;
    const mid = V(e.x, 1.2, e.z);
    eng.glint(mid, ENTRY.star, ENTRY.starDur);
    eng.flare(mid, ENTRY.flare, ENTRY.flareDur);
    eng.ring(e.x, e.z, ENTRY.wave, e.radius + ENTRY.wave, ENTRY.waveDur, ENTRY.waveW, ENTRY.waveA);
    eng.diamond(e.x, e.z, 0, ENTRY.diamond, 1.6, 0.45);
    // Over it, its Spine effects (FxCtx.spine): the ring landing on the circle, and the slit at every figure below.
    c.spine(a.vfx?.fire, e.x, e.z);
    // From where she cast to every one of the places: none of them is told apart. Nothing is drawn at a figure the fog
    // hides, and no streak leaves a spot it hid (that would show where she or a copy stands).
    const from = this.castFrom.get(e.unit);
    this.castFrom.delete(e.unit);
    for (const id of e.units) {
      const u = c.state.units.find((x) => x.id === id);
      if (!u || c.hidden.has(id)) continue;
      if (from) eng.streak(V(from.x, CHEST, from.z), V(u.x, CHEST, u.z), ENTRY.streak, ENTRY.core, ENTRY.halo);
      eng.pane(u.x, u.z, { h: ENTRY.paneH, w: ENTRY.paneW, dur: ENTRY.paneDur, a: 1 });
      c.spine(a.vfx?.hit, u.x, u.z);
      eng.glint(V(u.x, CHEST, u.z), ENTRY.glint, 0.3);
      eng.shake(u.x, u.z, ENTRY.feathers);
    }
  }

  /** Her wind-up was cut short: the circle drawn so far fades. */
  cancel(unit: number): void {
    const h = this.halls.find((x) => x.unit === unit && x.phase === "wind");
    if (h) {
      h.phase = "fade";
      h.t = 0;
    }
    this.castFrom.delete(unit);
  }

  frame(c: FxCtx, dt: number): void {
    for (let i = this.halls.length - 1; i >= 0; i--) {
      const h = this.halls[i]!;
      h.t += dt;
      const u = championUnit(c, h.unit);
      if (h.phase === "wind") {
        // No wind-up drew it this frame (cast() sets t to 0): it is over without a hall.
        if (h.t > 0.1 || !u || !u.cast) {
          h.phase = "fade";
          h.t = 0;
        }
        continue;
      }
      if (h.phase === "stand") {
        if (h.t >= h.dur || !u || u.dead) {
          h.phase = "fade";
          h.t = 0;
          continue;
        }
        const flash = h.t < FLOOR.settle ? FLOOR.entry - (FLOOR.entry - FLOOR.stand) * (h.t / FLOOR.settle) : FLOOR.stand;
        h.floor.set(h.x, h.z, h.r, 1, flash);
        const rise = Math.min(1, h.t / STAND.rise);
        for (let k = 0; k < h.places.length; k++) {
          const p = h.places[k]!;
          const held = this.held(c, h.unit, p.x, p.z);
          if (held !== null) p.a += ((held ? 1 : 0) - p.a) * Math.min(1, dt * STAND.rate);
          const ph = (c.time * STAND.sweep + k * 0.2) % 1;
          this.eng.paneAt(p.x, p.z, STAND.h, STAND.w, STAND.a * rise * p.a, ph, STAND.push);
        }
        continue;
      }
      const k = h.t / FLOOR.fade;
      if (k >= 1) {
        dropFloor(this.eng.kit, h.floor.mesh);
        this.halls.splice(i, 1);
        continue;
      }
      const u0 = h.floor.mesh.material.uniforms;
      h.floor.set(h.x, h.z, h.r, u0.uOn!.value as number, (h.places.length ? FLOOR.stand : FLOOR.windUp) * (1 - k));
    }
  }

  /**
   * Whether one of champion `owner`'s figures (her, a double of hers) stands at (x, z); null when one of them is in the
   * fog, so the pane keeps its light (a pane going out would show that a hidden figure moved).
   */
  private held(c: FxCtx, owner: number, x: number, z: number): boolean | null {
    let any = false;
    for (const u of c.state.units) {
      if (u.dead || !(u.id === owner || (u.kind === "companion" && u.owner === owner))) continue;
      if (c.hidden.has(u.id)) return null;
      const p = c.pos(u);
      if (Math.hypot(p.x - x, p.z - z) < STAND.near) any = true;
    }
    return any;
  }

  clear(): void {
    for (const h of this.halls) dropFloor(this.eng.kit, h.floor.mesh);
    this.halls.length = 0;
    this.castFrom.clear();
  }

  /** The floor's drawing once (the warm-up's kit). */
  warm(): void {
    const f = hallFloor();
    f.set(0, 0, 5, 1, 1);
    this.eng.kit.group.add(f.mesh);
  }
}
