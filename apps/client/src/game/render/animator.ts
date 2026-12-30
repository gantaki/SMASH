// Clip playback for animated champion models (ADR 0008). Two layers:
// - locomotion: idle, walk or run, picked by the champion's ground speed, with the stride matched to it, and turned to
//   the way it goes: a champion faces its aim, not where it runs, so the hips and legs are turned toward its way and
//   the spine turned back so the chest keeps to the aim; going away from the aim it runs backwards (the clip played
//   back to front, or a model's own `walkBack` / `runBack`). The feet stay planted whichever way it goes;
// - one-shots (attacks, casts, hit reactions) over it. Standing, a one-shot drives the whole body; on the move it
//   drives only the upper body, so the legs keep running under an attack.
// Every clip is split once into a lower half (hips and legs) and an upper half (spine, arms, head) so the two layers
// can each own their bones. Presentation only: it reads unit state, never writes it.

import * as THREE from "three";
import type { CastGesture } from "./castGesture.ts";
import { CapeMotion } from "./CapeMotion.ts";

/** Cross-fade between locomotion states and in and out of one-shots, in seconds. */
const FADE = 0.16;
/** The first foot needs to take the load before the upper body finishes leaning into a start. */
const STEP_FADE = 0.08;
/** Below this ground speed (m/s) the champion stands; up to WALK_MAX it walks, above it runs. */
const STILL = 0.6;
const WALK_MAX = 3;
/**
 * Bones of the lower half: on the Meshy humanoid skeleton the hips and legs; on the Hound's (hound_rig.py) the pelvis
 * and the four legs, as three.js names them (the glTF names lose their dot: FrontUpper.L is FrontUpperL).
 */
const LOWER = /^(Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase)|Pelvis|(Front|Hind)(Upper|Lower|Paw)[LR])\./;
/**
 * The way it goes, measured from its facing (rad), past which it runs backwards, and short of which it runs forwards
 * again: a quarter turn, with a margin either side so a sideways run does not flip from one to the other.
 */
const BACK_FROM = Math.PI / 2 + 0.2;
const FORE_FROM = Math.PI / 2 - 0.2;
/** How fast the hips turn to the way the legs go (1/s, smoothing). */
const TWIST_RATE = 14;
/**
 * The bones the turn of the legs is put on, in order from the hips up, on Meshy's humanoid skeleton:
 * the hips take all of it, and the spine gives it back in three parts so the chest faces the aim.
 */
const TWIST: readonly (readonly [string, number])[] = [
  ["Hips", 1],
  ["Spine02", -0.4],
  ["Spine01", -0.3],
  ["Spine", -0.3],
];
/** The backward version of each locomotion clip. */
const BACK: Record<string, string> = { walk: "walkBack", run: "runBack" };
const UP = new THREE.Vector3(0, 1, 0);
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const axis = new THREE.Vector3();

/** How fast each locomotion clip travels at time scale 1, in m/s of the drawn model (see characters.ts). */
export interface Gait {
  walk: number;
  run: number;
  /** Difference in cycles between the same foot reaching forward in a run and in a walk. */
  runPhase?: number;
  /** The slowest a walk or run clip plays (a flyer's wingbeat never slower than its hover). Default 0. */
  minScale?: number;
  /**
   * How fast a model's own backward clips travel (`walkBack`, `runBack`), measured as `walk` and `run` are. Without
   * one, the backward clip is the forward one played back to front, which travels as fast as it.
   */
  walkBack?: number;
  runBack?: number;
}

/** The strike happens at the end of the wind-up, even when the recovery has a different speed. */
export interface StrikeTiming {
  fraction: number;
  seconds: number;
  elapsed: number;
}

interface Halves {
  lower: THREE.AnimationAction;
  upper: THREE.AnimationAction;
}

/** Carry the supporting foot through a change of gait, even when the two clips differ in length.
 * Backward clips mirror the foot cycle, including Solara's separately keyed backward steps. */
function stepTime(from: THREE.AnimationAction, to: THREE.AnimationAction, runPhase: number): number {
  const src = from.getClip();
  const dst = to.getClip();
  const a = src.name.replace(/\.lower$/, "");
  const b = dst.name.replace(/\.lower$/, "");
  if (!/^(walk|run)(Back)?$/.test(a) || !/^(walk|run)(Back)?$/.test(b)) return 0;
  const cycle = from.time / src.duration;
  const foot = (a.endsWith("Back") ? -cycle : cycle) - (a.startsWith("run") ? runPhase : 0);
  const next = (foot + (b.startsWith("run") ? runPhase : 0)) * (b.endsWith("Back") ? -1 : 1);
  return (next - Math.floor(next)) * dst.duration;
}

/** Wraps an angle into -PI..PI. */
function wrap(a: number): number {
  return a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
}

/**
 * The clip played back to front, as a clip of its own: a run reversed is a run backwards, every planted foot still
 * planted, its stride as long. A held (step) key holds its value over the gap before it instead of after.
 */
export function reversed(clip: THREE.AnimationClip, name: string): THREE.AnimationClip {
  const end = clip.duration;
  const tracks = clip.tracks.map((t) => {
    const n = t.times.length;
    const size = t.getValueSize();
    const step = t.getInterpolation() === THREE.InterpolateDiscrete;
    const times = new Float32Array(n);
    const values = new (t.values.constructor as Float32ArrayConstructor)(t.values.length);
    for (let i = 0; i < n; i++) {
      const j = n - 1 - i;
      // A held key: the value held up to the end comes first, and each key read back marks where the one before it
      // starts to hold.
      times[i] = step ? (i === 0 ? 0 : end - (t.times[n - i] ?? end)) : end - (t.times[j] ?? 0);
      values.set(t.values.subarray(j * size, (j + 1) * size), i * size);
    }
    const Track = t.constructor as new (name: string, times: Float32Array, values: ArrayLike<number>) => THREE.KeyframeTrack;
    const out = new Track(t.name, times, values);
    out.setInterpolation(t.getInterpolation());
    return out;
  });
  return new THREE.AnimationClip(name, end, tracks);
}

function half(clip: THREE.AnimationClip, lower: boolean): THREE.AnimationClip {
  return new THREE.AnimationClip(
    `${clip.name}.${lower ? "lower" : "upper"}`,
    clip.duration,
    clip.tracks.filter((t) => LOWER.test(t.name) === lower),
  );
}

export class Animator {
  private readonly cape?: CapeMotion;
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips = new Map<string, Halves>();
  private base: Halves | null = null;
  private shot: Halves | null = null;
  private shotName = "";
  /** The one-shot drives the lower half too (it started while standing). */
  private shotFull = false;
  private rejoinStride = false;
  /** A held one-shot (a cast being charged) stays on its last frame until released. */
  private holding = false;
  private strike: { at: number; before: number; after: number; released?: boolean } | null = null;
  /** Running backwards (the way it goes is behind its facing). */
  private backward = false;
  /** How far the hips are turned from the facing toward the way the legs go (rad), smoothed, and where it is going. */
  private twist = 0;
  private twistTo = 0;
  /** The bones the turn is put on (TWIST), with the orientation of the first one's parent in the model; null if absent. */
  private readonly twistBones: { bone: THREE.Object3D; share: number }[] | null;
  private readonly twistBase = new THREE.Quaternion();
  /** The turned bones as the clips posed them, before the turn; `twisted` while the turn is on them. */
  private readonly posed = TWIST.map(() => new THREE.Quaternion());
  private twisted = false;
  private readonly arms: { bone: THREE.Object3D; pose: THREE.Quaternion; sign: number }[] = [];
  private spread = false;

  constructor(
    private readonly root: THREE.Object3D,
    clips: readonly THREE.AnimationClip[],
    private readonly gait: Gait,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const side of ["Left", "Right"]) {
      const bone = root.getObjectByName(side + "Arm");
      if (bone?.parent) this.arms.push({ bone, pose: new THREE.Quaternion(), sign: side === "Left" ? 1 : -1 });
    }
    if (root.getObjectByName("Cape0_0")) this.cape = new CapeMotion(root);
    const all = [...clips];
    for (const [fore, back] of Object.entries(BACK)) {
      const clip = clips.find((c) => c.name === fore);
      if (clip && !clips.some((c) => c.name === back)) all.push(reversed(clip, back));
    }
    for (const clip of all) {
      this.clips.set(clip.name, { lower: this.mixer.clipAction(half(clip, true)), upper: this.mixer.clipAction(half(clip, false)) });
    }
    const bones = TWIST.map(([name, share]) => ({ bone: root.getObjectByName(name), share }));
    // Solara numbers the three spine joints from the hips up. Keep each joint's share
    // and apply rotations in parent order. Unknown rigs still fall back to facing forward.
    if (bones[3]?.bone?.parent === bones[0]?.bone) bones.splice(1, 3, ...bones.slice(1).reverse());
    const chained = bones.every((b, i) => b.bone && (i === 0 || b.bone.parent === bones[i - 1]?.bone));
    this.twistBones = chained ? (bones as { bone: THREE.Object3D; share: number }[]) : null;
    // The hips' parents (the armature) are not animated: their turn in the model is taken once.
    for (let p = this.twistBones?.[0]?.bone.parent; p && p !== root; p = p.parent) this.twistBase.premultiply(p.quaternion);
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
   * (the Lantern Moth's `hang` while it holds its light); a model without it stands in its idle. `heading` is the way
   * it goes measured from the way the model faces (rad, the sim's convention: a quarter turn positive is +x of a
   * model facing +z): the legs are turned to it, and run backwards when it is behind.
   */
  locomote(speed: number, still = "idle", heading = 0): void {
    this.cape?.travel(speed, heading);
    if (speed < STILL) {
      this.twistTo = 0;
      return this.setBase(still, 1);
    }
    // A one-shot that began standing hands the legs back as soon as the champion moves.
    if (this.shot && this.shotFull) {
      this.shot.lower.fadeOut(FADE);
      this.shotFull = false;
    }
    const off = Math.abs(wrap(heading));
    const canTurn = this.twistBones !== null;
    this.backward = canTurn && (this.backward ? off > FORE_FROM : off > BACK_FROM);
    this.twistTo = canTurn ? wrap(this.backward ? heading - Math.PI : heading) : 0;
    const least = this.gait.minScale ?? 0;
    const walk = speed < WALK_MAX || !this.clips.has("run");
    const g = this.gait;
    const stride = walk ? (this.backward ? (g.walkBack ?? g.walk) : g.walk) : this.backward ? (g.runBack ?? g.run) : g.run;
    const fore = walk ? "walk" : "run";
    this.setBase(this.backward ? (BACK[fore] ?? fore) : fore, Math.max(least, speed / stride));
  }

  /**
   * Plays a one-shot over locomotion. `moving` gives it the upper body only. `hold` keeps it on its last frame (a
   * cast wind-up) until `release`; `duration`, when given, fits the clip to that length.
   */
  play(name: string, moving: boolean, opts: { hold?: boolean; duration?: number; timing?: StrikeTiming } = {}): void {
    const s = this.clips.get(name);
    if (!s) return;
    const length = s.upper.getClip().duration;
    const scale = opts.duration ? length / opts.duration : 1;
    const timing = opts.timing;
    const at = timing ? length * timing.fraction : 0;
    this.strike = timing && timing.seconds > 0 && at > 0 ? { at, before: at / timing.seconds, after: scale } : null;
    const blend = Math.min(FADE * 0.5, timing?.seconds || FADE);
    if (this.shot && this.shot !== s) this.fadeHalves(this.shot, blend, this.shotFull);
    const parts = moving ? [s.upper] : [s.upper, s.lower];
    for (const a of parts) {
      a.reset();
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.timeScale = this.strike?.before ?? scale;
      if (timing) a.time = Math.min(at, timing.elapsed * a.timeScale);
      // Repeated shots start from the aimed pose. Fading the same action in from zero
      // on each press would expose the bind pose for a frame between rounds.
      if (this.shot !== s || (a === s.lower && !this.shotFull)) a.fadeIn(blend);
      a.play();
    }
    if (this.base) {
      if (!this.shot) this.base.upper.fadeOut(blend);
      if (!moving && !this.shotFull) this.base.lower.fadeOut(blend);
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

  /** A charge or raised guard can reach its pose faster than the shortest ordinary clip.
   * Sample it on the cast clock, without pausing the locomotion or crossfades. */
  holdAt(name: string, progress: number): void {
    if (!this.holding || !this.shot || this.shotName !== name) return;
    this.shot.upper.paused = true;
    if (this.shotFull) this.shot.lower.paused = true;
    this.repeatRelease(name, progress);
  }

  /** An early release or a missed snapshot can leave a swing short of contact. */
  contact(name: string): void {
    if (!this.shot || !this.strike || this.shotName !== name) return;
    // The mixer still has this frame to advance. Seeking here would advance twice.
    this.strike.released = true;
  }

  /** A further projectile in the same gesture reuses the release, without a new wind-up or crossfade. */
  repeatRelease(name: string, fraction: number): void {
    if (this.current !== name || !this.shot) return;
    const at = fraction * this.shot.upper.getClip().duration;
    this.shot.upper.time = at;
    if (this.shotFull) this.shot.lower.time = at;
  }

  /** Revisit the end of a held gesture in phase with a channel, after the initial lift has finished. */
  pulse(name: string, fraction: number): void {
    if (!this.holding || !this.shot || this.shotName !== name || !this.shot.upper.paused) return;
    this.shot.upper.time = fraction * this.shot.upper.getClip().duration;
    if (this.shotFull) this.shot.lower.time = fraction * this.shot.lower.getClip().duration;
  }

  /** Freeze a rejected swing before fading, so it cannot strike on the way out. */
  cancel(): void {
    if (!this.shot) return;
    this.shot.upper.paused = true;
    if (this.shotFull) this.shot.lower.paused = true;
    this.endShot(0.1);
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

  get progress(): number {
    return this.shot ? this.shot.upper.time / this.shot.upper.getClip().duration : 0;
  }

  /** The one-shot playing drives the whole body (it started standing and the champion has not moved since). */
  get full(): boolean {
    return this.shot !== null && this.shotFull;
  }

  update(dt: number, bendX = 0, bendZ = 0, gesture?: CastGesture, hitTurn = 0): void {
    // The mixer writes a bone only when its clip's value changed since it last wrote it: the turn put on last time is
    // taken off first, or a pose held still (a stun) would be turned again every frame.
    this.untwist();
    if (this.shot && this.strike && dt > 0) {
      // Split a frame straddling the strike without advancing the locomotion mixer twice.
      const { at, before, after } = this.strike;
      const left = Math.max(0, (at - this.shot.upper.time) / before);
      const speed = left >= dt
        ? (this.strike.released ? (at - this.shot.upper.time) / dt : before)
        : after + (before - after) * (left / dt);
      this.shot.upper.timeScale = speed;
      if (this.shotFull) this.shot.lower.timeScale = speed;
      if (left === 0) this.strike = null;
    }
    this.cape?.restore();
    this.mixer.update(dt);
    // A clip can finish inside mixer.update, before or after the legs advance in that frame.
    if (this.rejoinStride && this.base && !this.shot) {
      this.base.upper.time = this.base.lower.time;
      this.rejoinStride = false;
    }
    // Cross through the front on a strafe reversal. Wrapping the difference at PI turns
    // the pelvis behind the chest when both steps are a little past perpendicular.
    this.twist += (this.twistTo - this.twist) * (1 - Math.exp(-dt * TWIST_RATE));
    if (gesture?.spread && this.twistBones) {
      // Open the free upper arms in model space. Preserve elbow flexion, wrists and socket transforms.
      this.root.getWorldQuaternion(q1);
      for (const { bone, pose, sign } of this.arms) {
        pose.copy(bone.quaternion);
        bone.parent!.getWorldQuaternion(q2).invert();
        axis.set(0, 0.8, 0.6).applyQuaternion(q1).applyQuaternion(q2).normalize();
        bone.quaternion.premultiply(q2.setFromAxisAngle(axis, sign * gesture.spread));
      }
      this.spread = true;
    }
    // Turn the posed arms and torso together so a glancing blow cannot change the hand span.
    this.turnLegs(bendX, bendZ, gesture, hitTurn);
    this.cape?.update(dt);
  }

  /** Turns the hips by `twist` about the model's up and the spine back by as much, over the pose the clips gave. */
  private turnLegs(bendX: number, bendZ: number, gesture: CastGesture | undefined, hitTurn: number): void {
    bendX -= gesture?.bank ?? 0;
    bendZ += gesture?.pitch ?? 0;
    const turn = (gesture?.yaw ?? 0) + hitTurn;
    const bend = Math.hypot(bendX, bendZ);
    // Use the same straight-ahead cutoff for the hips with or without a spine bend.
    const twist = Math.abs(this.twist) < 1e-4 ? 0 : this.twist;
    if (!this.twistBones || (!twist && bend < 1e-4 && !turn)) return;
    // The orientation in the model of the parent of the bone being turned: up is the model's +y taken into it.
    const parent = q1.copy(this.twistBase);
    for (const [i, { bone, share }] of this.twistBones.entries()) {
      this.posed[i]?.copy(bone.quaternion);
      axis.copy(UP).applyQuaternion(q2.copy(parent).invert());
      bone.quaternion.premultiply(q2.setFromAxisAngle(axis, (twist - (i ? turn : 0)) * share));
      // Add the lean or hit across the spine after the clip, leaving the planted feet in place.
      if (i > 0 && bend > 1e-4) {
        axis.set(bendZ / bend, 0, -bendX / bend).applyQuaternion(q2.copy(parent).invert());
        bone.quaternion.premultiply(q2.setFromAxisAngle(axis, -share * bend));
      }
      parent.multiply(bone.quaternion);
    }
    this.twisted = true;
  }

  /** Puts the bones back as the clips posed them. */
  private untwist(): void {
    if (this.spread) {
      for (const { bone, pose } of this.arms) bone.quaternion.copy(pose);
      this.spread = false;
    }
    if (!this.twisted || !this.twistBones) return;
    this.twistBones.forEach(({ bone }, i) => this.posed[i] && bone.quaternion.copy(this.posed[i]));
    this.twisted = false;
  }

  private fadeHalves(h: Halves, t: number, lower: boolean): void {
    h.upper.fadeOut(t);
    if (lower) h.lower.fadeOut(t);
  }

  private endShot(fade = FADE): void {
    if (!this.shot) return;
    this.holding = false;
    this.strike = null;
    this.fadeHalves(this.shot, fade, this.shotFull);
    if (this.base) {
      this.base.upper.reset().fadeIn(fade).play();
      if (this.shotFull) this.base.lower.reset().fadeIn(fade).play();
      // The legs kept stepping during a moving swing. Resume the arm swing on that same step.
      this.base.upper.time = this.base.lower.time;
      this.rejoinStride = !this.shotFull;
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
    const start = prev ? stepTime(prev.lower, next.lower, this.gait.runPhase ?? 0) : 0;
    // The lower half always follows the locomotion state unless a standing one-shot holds it; the upper half only
    // when no one-shot is playing.
    const halves: THREE.AnimationAction[] = [];
    if (!(this.shot && this.shotFull)) halves.push(next.lower);
    if (!this.shot) halves.push(next.upper);
    for (const a of halves) {
      a.reset().play();
      a.time = start;
      const from = a === next.lower ? prev?.lower : prev?.upper;
      if (from && fade > 0) {
        const stepping = a === next.lower && this.twistBones && /^(walk|run)/.test(name);
        a.crossFadeFrom(from, stepping ? STEP_FADE : fade, false);
      }
    }
    // Halves the new state does not take yet stop now, so nothing stale is left running under the one-shot.
    if (prev) {
      if (!halves.includes(next.lower)) prev.lower.stop();
      if (!halves.includes(next.upper)) prev.upper.stop();
    }
  }
}
