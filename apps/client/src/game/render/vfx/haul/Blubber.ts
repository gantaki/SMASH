// Blubber: he swells and shakes himself like a walrus out of the sea. As he swells, the water on him is shaken off all
// round in a burst of drops that splash where they land, over a wet patch under him; while his guard holds, water
// keeps running off him in drips (in place of the plain bubble: the `guard` hook). The regen's green motes stay the
// view's. Drawn with the drops of water.ts, normal blend: nothing glows.

import { TAU, rand } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { wetPatch, type Spray } from "./water.ts";

/** The shake: how long drops fly off him (s; the clip's swell and shiver, haul_clips.py) and how many a second. */
const SHAKE = { dur: 0.42, rate: 100 };
/** Where the water comes off him: radius (m; at the edge of his swollen body, as seen from above) and heights. */
const BODY = { r: 0.85, y0: 0.5, y1: 1.5 };
/** The wet patch under him: radius (m) and how long it takes to dry. */
const PATCH = { r: 1.9, dur: 2.8 };
/** Drips a second while the guard holds. */
const DRIP_RATE = 7;

export class Blubber {
  /** Units shaking, and for how long so far. */
  private readonly shaking = new Map<number, number>();

  constructor(
    private readonly kit: Kit,
    private readonly spray: Spray,
  ) {}

  /** Unit `id` swells at (x, z): the shake starts. */
  swell(id: number, x: number, z: number): void {
    this.shaking.set(id, 0);
    wetPatch(this.kit, x, z, PATCH.r, PATCH.dur, 0.35);
  }

  /** Unit `id`, drawn at (x, z), this frame: `guarded` while its guard holds. */
  hold(id: number, x: number, z: number, guarded: boolean, dt: number): void {
    const t = this.shaking.get(id);
    if (t !== undefined) {
      // The shake: thick at first, thinning out.
      const k = t / SHAKE.dur;
      for (let n = Math.floor(SHAKE.rate * (1.4 - k) * dt + Math.random()); n-- > 0; ) this.shed(x, z, rand(2, 4.6), rand(0.8, 2.8), rand(0.06, 0.11));
      if (t + dt >= SHAKE.dur) this.shaking.delete(id);
      else this.shaking.set(id, t + dt);
    }
    if (guarded) for (let n = Math.floor(DRIP_RATE * dt + Math.random()); n-- > 0; ) this.shed(x, z, rand(0.2, 0.7), rand(-0.2, 0.5), rand(0.04, 0.065));
  }

  /** One drop off his body, out at `out` m/s and up at `up`. */
  private shed(x: number, z: number, out: number, up: number, s: number): void {
    const a = rand(0, TAU);
    const c = Math.cos(a);
    const d = Math.sin(a);
    this.spray.drop(x + c * BODY.r, rand(BODY.y0, BODY.y1), z + d * BODY.r, c * out, up, d * out, s);
  }

  /** Forgets the units not drawn this frame (`seen`). */
  retain(seen: ReadonlySet<number>): void {
    for (const id of this.shaking.keys()) if (!seen.has(id)) this.shaking.delete(id);
  }

  clear(): void {
    this.shaking.clear();
  }
}
