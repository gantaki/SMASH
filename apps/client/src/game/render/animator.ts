// Clip playback for animated champion models (ADR 0008). Two layers:
// - locomotion: idle, walk or run, picked by the champion's ground speed, with the stride matched to it, and turned to
//   the way it goes: a champion faces its aim, not where it runs, so its stride is turned to its way: the hips take
//   part of the turn and the legs the rest at the hip joints, and the spine is turned back so the chest keeps to the
//   aim (no joint is wrung further than a body can turn it); going away from the aim it runs backwards (the clip played
//   back to front, or a model's own `walkBack` / `runBack`). The feet stay planted whichever way it goes;
// - one-shots (attacks, casts, hit reactions) over it. Standing, a one-shot drives the whole body; on the move it
//   drives only the upper body, so the legs keep running under an attack.
// Every clip is split once into a lower half (hips and legs) and an upper half (spine, arms, head) so the two layers
// can each own their bones. Presentation only: it reads unit state, never writes it.

import * as THREE from "three";
import { CapeMotion } from "./CapeMotion.ts";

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
/**
 * The way it goes, measured from its facing (rad), past which it runs backwards, and short of which it runs forwards
 * again: a quarter turn, with a margin either side so a sideways run does not flip from one to the other.
 */
const BACK_FROM = Math.PI / 2 + 0.2;
const FORE_FROM = Math.PI / 2 - 0.2;
/** How fast the hips turn to the way the legs go (1/s, smoothing). */
const TWIST_RATE = 12;
/**
 * How the turn of the stride to the way it goes is shared out, as shares of it: the hips take `hips` and each leg `legs`
 * at its own hip joint. Together they make 1, so the stride lies along the way and the feet slide no more than they do
 * straight ahead; a body without legs has `legs` 0 (characters.ts).
 */
export interface StrideTurn {
  hips: number;
  legs: number;
}
/** At a quarter turn: hips 38°, legs 52°. All of it on the hips wrung the waist by 90° and more, twice what a body can. */
export const STRIDE_TURN: StrideTurn = { hips: 0.42, legs: 0.58 };
/**
 * The spine turns back what the hips took, in three parts (SPINE_SHARES, from the hips up), short of LEAN: the chest
 * follows the way a little (11° at a quarter turn) while the head keeps to the aim, and gives that up while a one-shot
 * plays, which is aimed.
 */
export const LEAN = 0.12;
const SPINE_SHARES = [0.4, 0.3, 0.3] as const;
const SPINE = ["Spine02", "Spine01", "Spine"] as const;
const LEGS = ["LeftUpLeg", "RightUpLeg"] as const;
/** The most a leg is leaned out as the stride turns (rad): past it a short, wide-set leg stands on its foot's edge. */
const LEAN_OUT = 0.09;
/** How fast the chest comes back to the aim as a one-shot starts, and leaves it after (1/s, smoothing). */
const LEAN_RATE = 14;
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

interface TurnedBone {
  bone: THREE.Object3D;
  /** The model's root, where its up is up. */
  root: THREE.Object3D;
  part: "hips" | "leg" | "spine" | "head";
  /** A spine joint's share of the spine's turn. */
  share: number;
  /**
   * A leg's: how far its hip joint stands to the left of the middle, over the leg's length. Turned each about its own
   * joint, the two legs' tracks draw together; each is leaned out by what it lost, so a foot does not cross the shin
   * beside it.
   */
  aside: number;
  posed: THREE.Quaternion;
}

/**
 * See `TurnedBone.aside`: read off the joints, whose offsets no clip changes. Half the way between the two hip joints,
 * whatever axes the rig gives its bones. The left leg stands at +x.
 */
function asideOf(thigh: THREE.Object3D): number {
  const left = /^Left/.test(thigh.name);
  const other = thigh.parent?.getObjectByName(left ? "RightUpLeg" : "LeftUpLeg");
  const shin = thigh.children.find((c) => /Leg$/.test(c.name));
  const foot = shin?.children.find((c) => /Foot$/.test(c.name));
  if (!other || !shin || !foot) return 0;
  const length = shin.position.length() + foot.position.length();
  return length > 0 ? ((left ? 1 : -1) * thigh.position.distanceTo(other.position)) / 2 / length : 0;
}

/** The bones the turn of the stride is put on, parents before children, or null without a humanoid's hips and spine. */
function turnedBones(root: THREE.Object3D): TurnedBone[] | null {
  const hips = root.getObjectByName("Hips");
  const spine = SPINE.map((name) => root.getObjectByName(name));
  // Solara numbers the three spine joints from the hips up.
  if (spine[2]?.parent === hips) spine.reverse();
  if (!hips || !spine.every((b, i) => b && b.parent === (i === 0 ? hips : spine[i - 1]))) return null;
  const of = (bone: THREE.Object3D | undefined, part: TurnedBone["part"], share = 1): TurnedBone[] =>
    bone ? [{ bone, root, part, share, aside: part === "leg" ? asideOf(bone) : 0, posed: new THREE.Quaternion() }] : [];
  return [
    ...of(hips, "hips"),
    ...LEGS.flatMap((name) => of(root.getObjectByName(name), "leg")),
    ...spine.flatMap((bone, i) => of(bone, "spine", SPINE_SHARES[i])),
    ...of(root.getObjectByName("Head"), "head"),
  ];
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
  /** A held one-shot (a cast being charged) stays on its last frame until released. */
  private holding = false;
  private strike: { at: number; before: number; after: number } | null = null;
  /** Running backwards (the way it goes is behind its facing). */
  private backward = false;
  /** How far the hips are turned from the facing toward the way the legs go (rad), smoothed, and where it is going. */
  private twist = 0;
  private twistTo = 0;
  /** How much of LEAN is on: 1 with nothing aimed playing, 0 under a one-shot, smoothed. */
  private lean = 1;
  /**
   * The bones the turn is put on, parents before children, each as the clips posed it before the turn: null when the
   * model has no humanoid hips and spine. `twisted` while the turn is on them.
   */
  private readonly turned: TurnedBone[] | null;
  private twisted = false;

  constructor(
    root: THREE.Object3D,
    clips: readonly THREE.AnimationClip[],
    private readonly gait: Gait,
    private readonly stride: StrideTurn = STRIDE_TURN,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    if (root.getObjectByName("Cape0_0")) this.cape = new CapeMotion(root);
    const all = [...clips];
    for (const [fore, back] of Object.entries(BACK)) {
      const clip = clips.find((c) => c.name === fore);
      if (clip && !clips.some((c) => c.name === back)) all.push(reversed(clip, back));
    }
    for (const clip of all) {
      this.clips.set(clip.name, { lower: this.mixer.clipAction(half(clip, true)), upper: this.mixer.clipAction(half(clip, false)) });
    }
    this.turned = turnedBones(root);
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
    const canTurn = this.turned !== null;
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

  update(dt: number, bendX = 0, bendZ = 0): void {
    // The mixer writes a bone only when its clip's value changed since it last wrote it: the turn put on last time is
    // taken off first, or a pose held still (a stun) would be turned again every frame.
    this.untwist();
    if (this.shot && this.strike && dt > 0) {
      // Split a frame straddling the strike without advancing the locomotion mixer twice.
      const { at, before, after } = this.strike;
      const left = Math.max(0, (at - this.shot.upper.time) / before);
      const speed = left >= dt ? before : after + (before - after) * (left / dt);
      this.shot.upper.timeScale = speed;
      if (this.shotFull) this.shot.lower.timeScale = speed;
      if (left === 0) this.strike = null;
    }
    this.cape?.restore();
    this.mixer.update(dt);
    // Through straight ahead, never round the back: the turn stays within a quarter turn or so either side.
    this.twist += (this.twistTo - this.twist) * Math.min(1, dt * TWIST_RATE);
    this.lean += ((this.shot ? 0 : 1) - this.lean) * Math.min(1, dt * LEAN_RATE);
    this.turnLegs(bendX, bendZ);
    this.cape?.update(dt);
  }

  /** Turns the stride by `twist` about the model's up, shared out as StrideTurn says, over the pose the clips gave. */
  private turnLegs(bendX: number, bendZ: number): void {
    const bend = Math.hypot(bendX, bendZ);
    if (!this.turned || (Math.abs(this.twist) < 1e-4 && bend < 1e-4)) return;
    const lean = LEAN * this.lean;
    const { hips, legs } = this.stride;
    for (const t of this.turned) {
      const { bone, part } = t;
      t.posed.copy(bone.quaternion);
      // The orientation in the model of the bone's parent (the ones above it are turned already), undone: it takes the
      // model's axes into the parent's.
      const inv = q1.identity();
      for (let p = bone.parent; p && p !== t.root; p = p.parent) inv.premultiply(p.quaternion);
      inv.invert();
      const share = part === "hips" ? hips : part === "leg" ? legs : part === "head" ? -lean : (lean - hips) * t.share;
      bone.quaternion.premultiply(q2.setFromAxisAngle(axis.copy(UP).applyQuaternion(inv), this.twist * share));
      if (t.aside !== 0 && legs > 0) {
        // Down is leaned toward the left of the way it goes by a turn about that way.
        const out = THREE.MathUtils.clamp(t.aside * (1 - Math.cos(this.twist * legs)), -LEAN_OUT, LEAN_OUT);
        axis.set(Math.sin(this.twist), 0, Math.cos(this.twist)).applyQuaternion(inv);
        bone.quaternion.premultiply(q2.setFromAxisAngle(axis, out));
      }
      // Add the hit across the spine after the clip. Never rotate the hips or move the planted feet.
      if (part === "spine" && bend > 1e-4) {
        axis.set(bendZ / bend, 0, -bendX / bend).applyQuaternion(inv);
        bone.quaternion.premultiply(q2.setFromAxisAngle(axis, t.share * bend));
      }
    }
    this.twisted = true;
  }

  /** Puts the bones back as the clips posed them. */
  private untwist(): void {
    if (!this.twisted || !this.turned) return;
    for (const t of this.turned) t.bone.quaternion.copy(t.posed);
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
    // A turn between a clip and its backward version picks up where the other left off, the same pose read back to
    // front, so the feet do not change step.
    const prevName = prev?.lower.getClip().name.replace(/\.lower$/, "");
    const mirrored = prev && prevName && (BACK[prevName] === name || BACK[name] === prevName) ? prev.lower.getClip().duration - prev.lower.time : null;
    // The lower half always follows the locomotion state unless a standing one-shot holds it; the upper half only
    // when no one-shot is playing.
    const halves: THREE.AnimationAction[] = [];
    if (!(this.shot && this.shotFull)) halves.push(next.lower);
    if (!this.shot) halves.push(next.upper);
    for (const a of halves) {
      a.reset().play();
      if (mirrored !== null) a.time = mirrored;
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
