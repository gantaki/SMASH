// How the picture answers the fight: the camera, and the moment time slows when a champion dies. None of it touches
// the sim's rules: the slow motion only paces the ticks (fewer of them a second), and the sim stays deterministic.
// The training range's panel changes these live (GameView.setFeel, Game.setFeel); every other match uses the defaults,
// which online is also what keeps the server (or the host) and the players slowing down alike. The slow motion itself
// is @smash/netcode's (pacing.ts), so the server paces its ticks by the same rule.

import { DEFAULT_DEATH_PACING, type DeathPacing } from "@smash/netcode";

export { DeathSlowMo, deathTimeScale, type DeathPacing } from "@smash/netcode";

export interface ViewFeel extends DeathPacing {
  /**
   * The viewer's own big hit (at least `bigHit` damage) kicks the camera, by this many meters, plus `kickPerDamage`
   * for each point dealt. A smaller hit does not move the camera at all.
   */
  kick: number;
  kickPerDamage: number;
  /** The most the camera is kicked away from where it follows, however many hits land at once. */
  kickMax: number;
  /** How fast the kicked camera springs back: the spring's frequency, in hertz. */
  kickReturn: number;
  /** The spring's damping ratio: 1 settles without going past, lower bounces back past the rest point. */
  kickDamping: number;
  /** 1: the picture jumps the way the blow went (the camera steps against it). -1: the other way. */
  kickDirection: 1 | -1;
  /** Multiplies every shake: a big hit dealt or taken, slams, falling ultimates, the orb. */
  shake: number;
  /**
   * A direct hit the viewer deals or takes shakes the view, and one the viewer deals kicks it, only from this much
   * damage on (a basic attack does not; an empowered strike, a Fireball, a Longshot, an ultimate do). A hit of
   * `bigHit` shakes it `bigHitShake` meters, and every point above that adds `bigHitShakePerDamage`: a bigger hit
   * shakes a little harder, up to BIG_HIT_SHAKE_MAX.
   */
  bigHit: number;
  bigHitShake: number;
  bigHitShakePerDamage: number;
  /** How fast a shake dies down, in meters of shake per second. */
  shakeDecay: number;
  /** How fast the camera catches up with the champion: the share of the gap closed each second. */
  follow: number;
  /** How far the camera leans toward the cursor: share of the distance, and the most it leans, in meters. */
  lookAhead: number;
  lookAheadMax: number;
  /** Multiplies the camera's height and distance: more sees more of the arena. */
  distance: number;
}

/** At or below this share of its health the viewer's champion is nearly dead: the edge of the screen goes red (Hud.ts) and its heart is heard (GameView). */
export const LOW_HEALTH = 0.25;

export const DEFAULT_FEEL: Readonly<ViewFeel> = {
  kick: 0.05,
  kickPerDamage: 0,
  kickMax: 0.6,
  kickReturn: 5,
  kickDamping: 0.55,
  kickDirection: -1,
  shake: 1,
  bigHit: 18,
  bigHitShake: 0.5,
  bigHitShakePerDamage: 0.01,
  shakeDecay: 2.2,
  follow: 4.5,
  lookAhead: 0.3,
  lookAheadMax: 5,
  distance: 0.86,
  ...DEFAULT_DEATH_PACING,
};

/** Integration step for the kick's spring, so it behaves the same at any frame rate. */
const KICK_STEP = 1 / 240;
/** Below this many meters (and m/s) the kick is at rest. */
const KICK_REST = 1e-4;

/** A camera offset that is knocked by a blow and springs back (a damped spring, integrated in fixed steps). */
export class CameraKick {
  x = 0;
  z = 0;
  private vx = 0;
  private vz = 0;

  /** Knocks the camera along (dx, dz), a unit vector, by `amount` meters, keeping the total offset within `max`. */
  hit(dx: number, dz: number, amount: number, max: number): void {
    this.x += dx * amount;
    this.z += dz * amount;
    const d = Math.hypot(this.x, this.z);
    if (d > max && d > 0) {
      this.x *= max / d;
      this.z *= max / d;
    }
  }

  update(dt: number, frequency: number, damping: number): void {
    if (Math.abs(this.x) + Math.abs(this.z) + Math.abs(this.vx) + Math.abs(this.vz) < KICK_REST) {
      this.reset();
      return;
    }
    const w = 2 * Math.PI * Math.max(0.1, frequency);
    for (let left = dt; left > 1e-9; left -= KICK_STEP) {
      const h = Math.min(KICK_STEP, left);
      // Semi-implicit Euler: velocity first, then position (stable for a stiff spring).
      this.vx += (-w * w * this.x - 2 * damping * w * this.vx) * h;
      this.vz += (-w * w * this.z - 2 * damping * w * this.vz) * h;
      this.x += this.vx * h;
      this.z += this.vz * h;
    }
  }

  reset(): void {
    this.x = this.z = this.vx = this.vz = 0;
  }
}

/** How hard the viewer's own hit of `damage` kicks the camera, in meters: nothing below `bigHit`. */
export function kickAmount(feel: ViewFeel, damage: number): number {
  if (damage < feel.bigHit) return 0;
  return Math.min(feel.kickMax, Math.max(0, feel.kick + feel.kickPerDamage * damage));
}

/** The most a single big hit shakes the view, in meters (before `shake`): reached at 48 damage by default. */
export const BIG_HIT_SHAKE_MAX = 0.8;

/**
 * How hard a direct hit of `damage` dealt or taken by the viewer shakes the view: nothing below `bigHit`, then
 * `bigHitShake` growing by `bigHitShakePerDamage` a point (18: 0.5 m, 30: 0.62 m, 45: 0.77 m by default).
 */
export function bigHitShake(feel: ViewFeel, damage: number): number {
  if (damage < feel.bigHit) return 0;
  return Math.min(BIG_HIT_SHAKE_MAX, feel.bigHitShake + (damage - feel.bigHit) * feel.bigHitShakePerDamage);
}

