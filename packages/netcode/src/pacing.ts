// The death slow motion (docs/GAME_DESIGN.md §3 "Death slow motion"): when a champion dies the whole game runs slower for a moment. It
// paces the ticks (fewer of them a second) and changes none of them, so the sim stays deterministic. Whoever runs the
// match (the server, a P2P host, an offline client) paces its ticks by it; an online player slows from the snapshots.

export interface DeathPacing {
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

/** Every online match is paced by these (the training range's panel tunes its own). */
export const DEFAULT_DEATH_PACING: Readonly<DeathPacing> = {
  deathFreeze: 0,
  deathSlow: 0.08,
  deathSlowHold: 0.8,
  deathSlowReturn: 0.2,
  finalSlow: 0.02,
  finalSlowHold: 1.6,
  finalSlowReturn: 0.2,
};

/**
 * How fast game time runs `t` seconds (real time) after a champion died: 0 frozen, 1 full speed. `final`: the death
 * decided the round.
 */
export function deathTimeScale(pacing: DeathPacing, t: number, final = false): number {
  if (t < 0) return 1;
  if (t < pacing.deathFreeze) return 0;
  const slow = final ? pacing.finalSlow : pacing.deathSlow;
  const hold = final ? pacing.finalSlowHold : pacing.deathSlowHold;
  const ease = final ? pacing.finalSlowReturn : pacing.deathSlowReturn;
  const s = t - pacing.deathFreeze;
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
 * what the state says (who is dead now, whether the fight has just ended), so it works the same on the server, a P2P
 * host, offline and on an online player, which hands it the snapshots (not its own prediction, ticks ahead).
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

  scale(pacing: DeathPacing = DEFAULT_DEATH_PACING): number {
    return deathTimeScale(pacing, this.since, this.final);
  }

  /** Playback rate for sounds that start now: lower while time is slow. */
  soundRate(pacing: DeathPacing = DEFAULT_DEATH_PACING): number {
    return 1 - DEATH_SOUND_DROP * (1 - this.scale(pacing));
  }
}
