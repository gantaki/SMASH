// How the camera answers the fight: presentation only, so it lives in the client and never touches the sim.
// The training range's panel changes these live (GameView.setFeel); real matches use the defaults.

export interface ViewFeel {
  /** The viewer's own hit kicks the camera, by this many meters, plus `kickPerDamage` for each point dealt. */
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
  /** Multiplies the shake when the viewer is hurt, and every other shake (slams, blasts, the orb). */
  shake: number;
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

export const DEFAULT_FEEL: Readonly<ViewFeel> = {
  kick: 0.12,
  kickPerDamage: 0.01,
  kickMax: 0.6,
  kickReturn: 5,
  kickDamping: 0.55,
  kickDirection: 1,
  shake: 1,
  shakeDecay: 2.2,
  follow: 5,
  lookAhead: 0.28,
  lookAheadMax: 6,
  distance: 1,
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

/** How hard the viewer's own hit kicks the camera, in meters. */
export function kickAmount(feel: ViewFeel, damage: number): number {
  return Math.min(feel.kickMax, Math.max(0, feel.kick + feel.kickPerDamage * damage));
}
