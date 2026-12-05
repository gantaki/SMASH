// Clip playback for animated champion models (ADR 0008). Two layers:
// - locomotion: idle, walk or run, picked by the champion's ground speed, with the stride matched to it;
// - one-shots (attacks, casts, hit reactions) over it. Standing, a one-shot drives the whole body; on the move it
//   drives only the upper body, so the legs keep running under an attack.
// Every clip is split once into a lower half (hips and legs) and an upper half (spine, arms, head) so the two layers
// can each own their bones. Presentation only: it reads unit state, never writes it.

import * as THREE from "three";

/** Cross-fade between locomotion states and in and out of one-shots, in seconds. */
const FADE = 0.16;
/** Below this ground speed (m/s) the champion stands; up to WALK_MAX it walks, above it runs. */
const STILL = 0.6;
const WALK_MAX = 3;
/**
 * Bones of the lower half: on the Meshy humanoid skeleton the hips and legs; on the Hound's (hound_rig.py) the pelvis
 * and the four legs, as three.js names them (the glTF names lose their dot: FrontUpper.L is FrontUpperL).
 */
const LOWER = /^(Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase)|Pelvis|(Front|Hind)(Upper|Lower|Paw)[LR])\./;

/** How fast each locomotion clip travels at time scale 1, in m/s of the drawn model (see characters.ts). */
export interface Gait {
  walk: number;
  run: number;
  /** The slowest a walk or run clip plays (a flyer's wingbeat never slower than its hover). Default 0. */
  minScale?: number;
}

interface Halves {
  lower: THREE.AnimationAction;
  upper: THREE.AnimationAction;
}

function half(clip: THREE.AnimationClip, lower: boolean): THREE.AnimationClip {
  return new THREE.AnimationClip(
    `${clip.name}.${lower ? "lower" : "upper"}`,
    clip.duration,
    clip.tracks.filter((t) => LOWER.test(t.name) === lower),
  );
}

export class Animator {
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips = new Map<string, Halves>();
  private base: Halves | null = null;
  private shot: Halves | null = null;
  private shotName = "";
  /** The one-shot drives the lower half too (it started while standing). */
  private shotFull = false;
  /** A held one-shot (a cast being charged) stays on its last frame until released. */
  private holding = false;

  constructor(
    root: THREE.Object3D,
    clips: readonly THREE.AnimationClip[],
    private readonly gait: Gait,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const clip of clips) {
      this.clips.set(clip.name, { lower: this.mixer.clipAction(half(clip, true)), upper: this.mixer.clipAction(half(clip, false)) });
    }
    this.mixer.addEventListener("finished", (e) => {
      if (this.shot && e.action === this.shot.upper && !this.holding) this.endShot();
    });
    this.setBase("idle", 1, 0);
  }

  has(name: string): boolean {
    return this.clips.has(name);
  }

  /**
   * Picks idle, walk or run for this ground speed and matches the stride to it. `still` is the clip played standing
   * (the Lantern Moth's `hang` while it holds its light); a model without it stands in its idle.
   */
  locomote(speed: number, still = "idle"): void {
    if (speed < STILL) return this.setBase(still, 1);
    // A one-shot that began standing hands the legs back as soon as the champion moves.
    if (this.shot && this.shotFull) {
      this.shot.lower.fadeOut(FADE);
      this.shotFull = false;
    }
    const least = this.gait.minScale ?? 0;
    if (speed < WALK_MAX || !this.clips.has("run")) return this.setBase("walk", Math.max(least, speed / this.gait.walk));
    this.setBase("run", Math.max(least, speed / this.gait.run));
  }

  /**
   * Plays a one-shot over locomotion. `moving` gives it the upper body only. `hold` keeps it on its last frame (a
   * cast wind-up) until `release`; `duration`, when given, fits the clip to that length.
   */
  play(name: string, moving: boolean, opts: { hold?: boolean; duration?: number } = {}): void {
    const s = this.clips.get(name);
    if (!s) return;
    if (this.shot && this.shot !== s) this.fadeHalves(this.shot, FADE, this.shotFull);
    const scale = opts.duration ? s.upper.getClip().duration / opts.duration : 1;
    const parts = moving ? [s.upper] : [s.upper, s.lower];
    for (const a of parts) {
      a.reset();
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.timeScale = scale;
      a.fadeIn(FADE * 0.5).play();
    }
    if (this.base) {
      this.base.upper.fadeOut(FADE * 0.5);
      if (!moving) this.base.lower.fadeOut(FADE * 0.5);
    }
    this.shot = s;
    this.shotName = name;
    this.shotFull = !moving;
    this.holding = !!opts.hold;
  }

  /**
   * Moves the one-shot `name`, if it is the one playing, on to `fraction` of its length when it has not got there yet
   * (a slide held to go on and let go of early: on to where the clip has him getting up).
   */
  skipTo(name: string, fraction: number): void {
    if (!this.shot || this.shotName !== name) return;
    for (const a of [this.shot.upper, this.shot.lower]) {
      const at = fraction * a.getClip().duration;
      if (a.time < at) a.time = at;
    }
  }

  /** Lets a held one-shot fade back to locomotion. */
  release(): void {
    if (!this.holding) return;
    this.holding = false;
    if (this.shot) this.endShot();
  }

  /** A one-shot is playing. */
  get busy(): boolean {
    return this.shot !== null;
  }

  /** The name of the one-shot playing, or null. */
  get current(): string | null {
    return this.shot ? this.shotName : null;
  }

  /** The one-shot playing drives the whole body (it started standing and the champion has not moved since). */
  get full(): boolean {
    return this.shot !== null && this.shotFull;
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }

  private fadeHalves(h: Halves, t: number, lower: boolean): void {
    h.upper.fadeOut(t);
    if (lower) h.lower.fadeOut(t);
  }

  private endShot(): void {
    if (!this.shot) return;
    this.fadeHalves(this.shot, FADE, this.shotFull);
    if (this.base) {
      this.base.upper.reset().fadeIn(FADE).play();
      if (this.shotFull) this.base.lower.reset().fadeIn(FADE).play();
    }
    this.shot = null;
    this.shotFull = false;
  }

  private setBase(name: string, timeScale: number, fade = FADE): void {
    const next = this.clips.get(name) ?? this.clips.get("idle");
    if (!next) return;
    next.lower.timeScale = next.upper.timeScale = timeScale;
    if (next === this.base) return;
    const prev = this.base;
    this.base = next;
    // The lower half always follows the locomotion state unless a standing one-shot holds it; the upper half only
    // when no one-shot is playing.
    const halves: THREE.AnimationAction[] = [];
    if (!(this.shot && this.shotFull)) halves.push(next.lower);
    if (!this.shot) halves.push(next.upper);
    for (const a of halves) {
      a.reset().play();
      const from = a === next.lower ? prev?.lower : prev?.upper;
      if (from && fade > 0) a.crossFadeFrom(from, fade, false);
    }
    // Halves the new state does not take yet stop now, so nothing stale is left running under the one-shot.
    if (prev) {
      if (!halves.includes(next.lower)) prev.lower.stop();
      if (!halves.includes(next.upper)) prev.upper.stop();
    }
  }
}
