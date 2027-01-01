import * as THREE from "three";
import type { AbilitySlot, ChampionId } from "@smash/content";

// Rotations in model space, in degrees at the gather. Positive pitch leans into +Z.
// A two-handed weapon always travels with the chest as one unit. Only free arms open.
function gesture(shape: number, peak: number, pitch: number, yaw: number, bank: number, spread = 0) {
  return { shape, peak, pitch, yaw, bank, spread };
}

const styles = {
  pyra:   gesture(1, 0.62, -10, -14,  5,  8), // flare
  grakk:  gesture(2, 0.68,   7, -17, -5,  6), // shield boss
  cairn:  gesture(3, 0.64,  -6,  -6,  3),     // slabs
  lune:   gesture(4, 0.57,  -9,   0,  2, 12), // crescent
  gochu:  gesture(5, 0.58,   7, -14, -6,  9), // pincers
  quill:  gesture(6, 0.68,   8,  -5,  2),     // quills
  tally:  gesture(7, 0.48,  -4,  -8,  3),     // cylinder
  hush:   gesture(8, 0.61,  -6,  -9,  6, 12), // wings
  feint:  gesture(9, 0.72,  -5, -16,  9, 12), // feathers
  gulp:   gesture(10,0.63, -12,   0,  0,  7), // bubbles
  wick:   gesture(11,0.71,  -5, -10,  6,  8), // dripping wax
  latch:  gesture(12,0.67,  11,  -9, -5, 13), // web
  fold:   gesture(13,0.73,   8, -11,  4,  6), // folded paper
  trill:  gesture(14,0.56,  -7,  11, -8, 10), // sound waves
  haul:   gesture(15,0.69,  -9, -15,  5,  5), // barbs
  borza:  gesture(16,0.42,   5,  -6,  2),     // bowstring
  ferro:  gesture(17,0.64,   4, -15, -6,  9), // magnetic poles
  solara: gesture(18,0.61,  -9,   0,  0, 14), // sun
  nagi:   gesture(19,0.72,  -6, -12,  8,  6), // thread
  efua:   gesture(20,0.59,  -8,  -7,  4, 11), // cowrie
  muran:  gesture(21,0.63,  -9,  -8,  3,  6), // a bubble of glass
} satisfies Record<Exclude<ChampionId, "dummy">, ReturnType<typeof gesture>>;

type Source = "left" | "right" | "both" | "mouth" | "quills";
// Resolve by the clip actually playing, including alternating strikes and the charge before a shot.
const sources: Partial<Record<ChampionId, Record<string, Source>>> = {
  grakk: { guard: "left", shove: "left", plant: "left" },
  cairn: { raise: "left", call: "left", ram: "left", overhead: "both", drive: "both" },
  lune: { push: "both", well: "both", halo: "both", beam: "both", maelstrom: "both" },
  quill: { spray: "both", rain: "left", bristle: "quills", coil: "quills" },
  tally: { aim: "both", kick: "both" },
  hush: { beat: "both", flit: "both" },
  feint: { lure: "both", bluff: "left", fan: "both" },
  wick: { jinx: "left", seal: "both", bind: "both" },
  latch: { fang_l: "left", guard: "both", spray: "both" },
  fold: { press: "both", pleat: "both", flatten: "both", tuck: "both" },
  trill: { note: "left", aria: "both", fork: "left", downbeat: "both" },
  haul: { tangle: "left", catch: "both" },
  borza: { snap: "left", tension: "left", draw: "left", kick: "left", snare: "left", call: "left" },
  ferro: { castLeft: "left", polarity: "both", flux: "both", scatter: "both" },
  solara: { gift: "both", gather: "both", sunburst: "both", cover: "left" },
  nagi: { seal: "left", stitch: "both" },
  efua: { dread: "both", terror: "both", circle: "both", rush: "both", masquerade: "both" },
};

export function sourceOf(hero: ChampionId, clip: string | null): Source {
  if (hero === "gulp") return "mouth";
  return (clip && sources[hero]?.[clip]) || "right";
}

export class CastGesture {
  private readonly style;
  private readonly left;
  private readonly right;
  private readonly mouth;
  private readonly back;
  private readonly other = new THREE.Vector3();
  private follow = 0;
  private recoil = 0;
  private side = 1;
  readonly focus = new THREE.Vector3();
  pitch = 0;
  yaw = 0;
  bank = 0;
  spread = 0;
  gather = 0;

  private readonly hero: ChampionId;

  constructor(hero: string, model?: THREE.Object3D) {
    this.hero = Object.hasOwn(styles, hero) ? hero as ChampionId : "dummy";
    this.style = this.hero === "dummy" ? undefined : styles[this.hero];
    this.left = model?.getObjectByName("LeftHand");
    this.right = model?.getObjectByName("RightHand");
    this.mouth = model?.getObjectByName("headfront");
    this.back = model?.getObjectByName("Spine02");
  }

  get shape(): number { return this.style?.shape ?? 0; }

  locate(clip: string | null, fallback: THREE.Object3D): THREE.Vector3 {
    const source = sourceOf(this.hero, clip);
    if (source === "quills" && this.back && this.left && this.right) {
      // Hystrix turns his back to the target. His tucked paws point away from the working edge.
      this.left.getWorldPosition(this.focus).lerp(this.right.getWorldPosition(this.other), 0.5);
      this.back.getWorldPosition(this.other);
      this.focus.lerp(this.other, 1.7);
      this.focus.y = this.other.y + 0.65;
      return this.focus;
    }
    const bone = source === "mouth" ? this.mouth : source === "left" ? this.left : this.right;
    (bone ?? fallback).getWorldPosition(this.focus);
    if (source === "both" && this.left && this.right) this.focus.lerp(this.left.getWorldPosition(this.other), 0.5);
    return this.focus;
  }

  reset(): void {
    this.follow = this.gather = this.pitch = this.yaw = this.bank = this.spread = 0;
  }

  release(slot: AbilitySlot, clip: string | null): void {
    this.follow = 0.21;
    this.recoil = slot === "secondary" ? 1 : slot === "primary" ? 0.45 : 0.68;
    this.side = this.direction(clip);
  }

  private direction(clip: string | null): number {
    const src = sourceOf(this.hero, clip);
    if (src !== "left" && src !== "right") return 0;
    // The leading hand on the crossbow is the support hand.
    return src === "left" && this.hero !== "borza" ? -1 : 1;
  }

  /** Follow the same progress as the socket light, including held shots. The source pose wins
   * exactly at contact. A short decaying follow-through starts only after a real release. */
  update(dt: number, clip: string | null, slot: AbilitySlot | undefined, k: number, duration: number): void {
    const s = this.style;
    if (!s) return;
    let weight = 0;
    this.gather = this.spread = 0;
    if (slot) {
      this.follow = 0;
      this.side = this.direction(clip);
      const size = slot === "primary" ? 0.62 : slot === "secondary" ? 1 : 0.86;
      // Braces set early, throws have a sharper late snap. The arms stay narrow on a guard.
      const peak = slot === "q" ? s.peak * 0.8 : slot === "e" ? Math.min(0.76, s.peak + 0.06) : s.peak;
      this.gather = THREE.MathUtils.smoothstep(k, 0, peak) * (1 - THREE.MathUtils.smoothstep(k, peak, 0.99));
      weight = size * this.gather * THREE.MathUtils.smoothstep(duration, 0.08, 0.31);
      this.spread = s.spread * (slot === "q" ? 0.42 : 1) * weight * THREE.MathUtils.DEG2RAD;
    } else if (this.follow > 0) {
      const t = 1 - this.follow / 0.21;
      weight = -0.42 * this.recoil * Math.sin(Math.PI * t) * (1 - t * t);
      this.follow = Math.max(0, this.follow - dt);
    }
    const rad = weight * THREE.MathUtils.DEG2RAD;
    this.pitch = s.pitch * rad;
    this.yaw = s.yaw * rad * this.side;
    this.bank = s.bank * rad * this.side;
  }
}
