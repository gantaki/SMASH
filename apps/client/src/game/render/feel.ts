// How the picture answers the fight: the camera, and the moment time slows when a champion dies. None of it touches
// the sim's rules: the slow motion only paces the ticks (fewer of them a second), and the sim stays deterministic.
// The training range's panel changes these live (GameView.setFeel, Game.setFeel); every other match uses the defaults,
// which online is also what keeps the host and the guest slowing down alike.

export interface ViewFeel {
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
   * damage on (a basic attack does not; an empowered strike, a Fireball, a Longshot, an ultimate do). The shake is
   * `bigHitShakePerDamage` meters per point.
   */
  bigHit: number;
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
  /**
   * A champion dies (any team, any mode): the whole game stops for `deathFreeze` seconds, runs at `deathSlow` of its
   * speed for `deathSlowHold`, then eases back to full speed over `deathSlowReturn`. The death that decides the round
   * does the same with the `final*` numbers instead, slower and longer. Battlerite's (docs/BATTLERITE_FEEL.md §5): no
   * stop, 1 s at about 8% with the last 0.2 s easing back; the round's last kill 1.8 s at about 2%.
   */
  deathFreeze: number;
  deathSlow: number;
  deathSlowHold: number;
  deathSlowReturn: number;
  finalSlow: number;
  finalSlowHold: number;
  finalSlowReturn: number;
}

export const DEFAULT_FEEL: Readonly<ViewFeel> = {
  kick: 0.05,
  kickPerDamage: 0,
  kickMax: 0.6,
  kickReturn: 5,
  kickDamping: 0.55,
  kickDirection: -1,
  shake: 1,
  bigHit: 18,
  bigHitShakePerDamage: 0.025,
  shakeDecay: 2.2,
  follow: 6,
  lookAhead: 0.43,
  lookAheadMax: 2.5,
  distance: 0.86,
  deathFreeze: 0,
  deathSlow: 0.08,
  deathSlowHold: 0.8,
  deathSlowReturn: 0.2,
  finalSlow: 0.02,
  finalSlowHold: 1.6,
  finalSlowReturn: 0.2,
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

/** The most a single big hit shakes the view, in meters (before `shake`). */
const BIG_HIT_SHAKE_MAX = 0.6;

/** How hard a direct hit of `damage` dealt or taken by the viewer shakes the view: nothing below `bigHit`. */
export function bigHitShake(feel: ViewFeel, damage: number): number {
  if (damage < feel.bigHit) return 0;
  return Math.min(BIG_HIT_SHAKE_MAX, damage * feel.bigHitShakePerDamage);
}

/**
 * How fast game time runs `t` seconds (real time) after a champion died: 0 frozen, 1 full speed. `final`: the death
 * decided the round.
 */
export function deathTimeScale(feel: ViewFeel, t: number, final = false): number {
  if (t < 0) return 1;
  if (t < feel.deathFreeze) return 0;
  const slow = final ? feel.finalSlow : feel.deathSlow;
  const hold = final ? feel.finalSlowHold : feel.deathSlowHold;
  const ease = final ? feel.finalSlowReturn : feel.deathSlowReturn;
  const s = t - feel.deathFreeze;
  if (s < hold) return slow;
  const back = s - hold;
  if (back >= ease) return 1;
  // Smoothstep from the slow speed back to full.
  const k = back / ease;
  return slow + (1 - slow) * k * k * (3 - 2 * k);
}

/** Sound is pitched down with time: at most this much lower while the game is slowed. */
const DEATH_SOUND_DROP = 0.35;

type Watched = { readonly units: readonly { id: number; kind: string; dead: boolean }[]; readonly phase: string };

/**
 * Watches the champions for one that has just died and slows the game down for it (deathTimeScale). It reads only
 * what the state says (who is dead now, whether the fight has just ended), so it works the same on the host, offline
 * and on the online guest, which hands it the host's snapshots (not its own prediction, ticks ahead of the host).
 */
export class DeathSlowMo {
  private readonly dead = new Set<number>();
  private since = Infinity;
  private phase = "";
  /** The death being slowed for ended the round (the sim ends it on the tick of the death). */
  private final = false;

  /** Takes note of who is dead already (a new match), without slowing anything. */
  reset(state: Watched): void {
    this.dead.clear();
    for (const u of state.units) if (u.kind === "champion" && u.dead) this.dead.add(u.id);
    this.since = Infinity;
    this.phase = state.phase;
    this.final = false;
  }

  /** Looks at the state after a tick or a snapshot: a champion newly dead starts the slow motion (again). */
  observe(state: Watched): boolean {
    let died = false;
    for (const u of state.units) {
      if (u.kind !== "champion") continue;
      if (u.dead && !this.dead.has(u.id)) {
        this.dead.add(u.id);
        died = true;
      } else if (!u.dead) this.dead.delete(u.id);
    }
    const ended = this.phase === "fight" && (state.phase === "roundEnd" || state.phase === "matchEnd");
    this.phase = state.phase;
    if (died) {
      this.since = 0;
      this.final = ended;
    }
    return died;
  }

  /** Real time passes (not game time, or the slow motion would never end). */
  advance(dt: number): void {
    this.since += dt;
  }

  scale(feel: ViewFeel): number {
    return deathTimeScale(feel, this.since, this.final);
  }

  /** Playback rate for sounds that start now: lower while time is slow. */
  soundRate(feel: ViewFeel): number {
    return 1 - DEATH_SOUND_DROP * (1 - this.scale(feel));
  }
}
