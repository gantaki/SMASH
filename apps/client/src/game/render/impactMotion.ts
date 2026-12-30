import { championList } from "@smash/content";
import type { Forced, SimEvent } from "@smash/sim";

type Damage = Extract<SimEvent, { t: "damage" }>;

/** A shield takes most of the jolt. Debuffs, ticks and small individual pellets never add up to a camera kick. */
export function cameraWeight(hit: Pick<Damage, "amount" | "absorbed" | "dot">): number {
  return hit.dot ? 0 : hit.amount + 0.35 * hit.absorbed;
}

/** A fan or a single blast across several bodies gives the local camera one direction per event batch. */
export function strongestKick(events: readonly SimEvent[], viewer: number): Damage | undefined {
  let best: Damage | undefined;
  let weight = 0;
  for (const e of events) {
    if (e.t !== "damage" || e.source !== viewer || e.target === viewer || e.targetKind === "orb") continue;
    if (e.fromX === undefined || e.fromZ === undefined || Math.hypot(e.x - e.fromX, e.z - e.fromZ) <= 0.05) continue;
    const w = cameraWeight(e);
    if (w > weight) {
      best = e;
      weight = w;
    }
  }
  return best;
}

export type Strike = "guard" | "light" | "pulse" | "heavy" | "ultimate"
  | "bash" | "repulse" | "tether" | "snare" | "echo" | "companion";
export type Contact = Strike | "interrupt" | "wood" | "wall";

// The original button survives EX replacement, delayed bursts and reflected projectiles.
const byAbility = new Map<string, Strike>();
// The reaction describes what happened to the victim. A binding wire pulls the shoulders
// toward its source, a trap catches low, and a blast throws the torso away from its centre.
const special: Partial<Record<string, Strike>> = {
  "grakk.shieldBash": "bash", "gochu.pinchToss": "bash", "tally.kickback": "bash",
  "lune.repulse": "repulse", "pyra.flameShield": "repulse", "efua.dread": "repulse",
  "tally.lasso": "tether", "feint.lure": "tether", "haul.tangle": "tether",
  "borza.snare": "snare", "latch.silkspray": "snare", "trill.tacet": "echo",
  "wick.jinx": "echo", "efua.maskCircle": "echo", "nagi.seam": "echo",
  "solara.flare": "repulse", "quill.quillRain": "snare",
};
for (const c of championList) {
  for (const slot of ["primary", "secondary", "ultimate"] as const) {
    const a = c.abilities[slot];
    if (!a) continue;
    const kind = slot === "ultimate" ? "ultimate" : slot === "secondary" ? "heavy" : "light";
    byAbility.set(a.id, kind);
    if (a.ex) byAbility.set(a.ex.id, kind);
  }
  for (const slot of ["q", "e", "companion", "mobility"] as const) {
    const a = c.abilities[slot];
    if (!a) continue;
    const kind = special[a.id] ?? (slot === "companion" ? "companion" : undefined);
    if (!kind) continue;
    byAbility.set(a.id, kind);
    if (a.ex) byAbility.set(a.ex.id, kind);
  }
  if (c.mouth) byAbility.set(c.mouth.spit.id, "light");
}

// Peak bend (radians), attack, hold and settle (seconds). The brief wall accent is local to the victim.
const curves = {
  guard: [0.065, 0.025, 0, 0.105],
  light: [0.115, 0.028, 0, 0.125],
  pulse: [0.165, 0.032, 0.012, 0.155],
  heavy: [0.255, 0.045, 0.035, 0.235],
  ultimate: [0.38, 0.058, 0.068, 0.34],
  bash: [0.31, 0.032, 0.028, 0.24],
  repulse: [0.275, 0.052, 0.025, 0.26],
  tether: [0.19, 0.058, 0.023, 0.18],
  snare: [0.15, 0.031, 0.045, 0.14],
  echo: [0.135, 0.024, 0, 0.25],
  companion: [0.145, 0.033, 0, 0.16],
  interrupt: [0.29, 0.048, 0.028, 0.24],
  wood: [0.23, 0.025, 0.025, 0.18],
  wall: [0.41, 0.032, 0.07, 0.29],
} as const;

export function directContact(hit: Pick<Damage, "amount" | "absorbed" | "reduced" | "dot" | "abilityId" | "impactId">): Strike | null {
  if (hit.dot || hit.amount + hit.absorbed + hit.reduced <= 0) return null;
  if (hit.absorbed + hit.reduced >= hit.amount) return "guard";
  const id = hit.abilityId ?? hit.impactId;
  return (id && byAbility.get(id)) || (hit.amount >= 18 ? "heavy" : "light");
}

/** Pick one readable blow per victim in a snapshot. A pellet must never mask a simultaneous ultimate. */
export function strongestContacts(events: readonly SimEvent[], picks = new Map<number, Damage>()): Map<number, Damage> {
  picks.clear();
  for (const e of events) {
    if (e.t !== "damage" || e.targetKind !== "champion") continue;
    const kind = directContact(e);
    if (!kind) continue;
    const last = picks.get(e.target);
    if (last) {
      const previous = directContact(last)!;
      if (curves[previous][0] > curves[kind][0] || (previous === kind && last.amount >= e.amount)) continue;
    }
    picks.set(e.target, e);
  }
  return picks;
}

/** A sustained ultimate has one downbeat, softer repeats, and a new accent for a stronger finisher.
 * Track it on the target so another champion's attack cannot consume the downbeat. */
export class HitSequence {
  private readonly series = new Map<number, { id: string; time: number; amount: number }>();

  resolve(e: Damage, now: number): Strike | null {
    const kind = directContact(e);
    const id = e.abilityId ?? e.impactId;
    if (kind !== "ultimate" || !id) return kind;
    const last = this.series.get(e.source);
    const repeat = last?.id === id && now >= last.time && now - last.time < 0.55;
    this.series.set(e.source, { id, time: now, amount: e.amount });
    return repeat && e.amount <= last.amount * 1.2 ? "pulse" : "ultimate";
  }

  reset(): void { this.series.clear(); }
}

/** One envelope per body. Pellets arriving together never accumulate into a full-body spin. */
export class ImpactMotion {
  x = 0;
  z = 0;
  squash = 1;
  heldTime = 0;
  twist = 0;
  private age = Infinity;
  private dx = 0;
  private dz = 0;
  private curve: (typeof curves)[Contact] = curves.light;
  private slump = 0;

  reset(): void {
    this.age = Infinity;
    this.x = this.z = this.twist = this.heldTime = this.slump = 0;
    this.squash = 1;
  }

  hit(kind: Contact, dx: number, dz: number): boolean {
    const next = curves[kind];
    const protect = this.curve === curves.ultimate ? 0.19 : this.curve === curves.heavy ? 0.115 : 0;
    if (this.age < Math.max(protect, this.curve[1] + this.curve[2]) && next[0] <= this.curve[0] && kind !== "wood") return false;
    const d = Math.hypot(dx, dz);
    const sign = kind === "tether" ? -1 : 1;
    this.dx = d > 0.01 ? sign * dx / d : 0;
    this.dz = d > 0.01 ? sign * dz / d : 0;
    this.curve = next;
    this.age = 0;
    return true;
  }

  update(dt: number, face: number, attacking: boolean, forced: Forced | null, stunned: boolean): void {
    const before = this.age;
    this.age += dt;
    const [peak, attack, hold, settle] = this.curve;
    const release = Math.min(1, Math.max(0, (this.age - attack - hold) / settle));
    const ultimate = this.curve === curves.ultimate;
    const heavy = this.curve === curves.heavy;
    // A single small counter-motion after the peak. Never move the pelvis or stretch the rig.
    const recoil = this.curve === curves.echo ? Math.cos(3 * Math.PI * release)
      : ultimate || heavy || this.curve === curves.bash ? Math.cos(Math.PI * release) : 1;
    const strength = release >= 1 ? 0 : peak * Math.sin(Math.min(1, this.age / attack) * Math.PI / 2) * (1 - release) ** 2 * recoil;
    // Only hold the victim's idle clip. Account for frames that cross either end of the hold.
    const wall = this.curve === curves.wall;
    const collision = wall || this.curve === curves.wood;
    this.heldTime = (collision || heavy || ultimate) && !attacking
      ? Math.max(0, Math.min(this.age, attack + hold) - Math.max(before, attack)) : 0;
    this.squash = 1;
    if (collision && release < 1) {
      const spring = Math.cos(release * Math.PI * 1.65) * (1 - release) ** 2;
      this.squash -= (wall ? 0.17 : 0.1) * Math.min(1, this.age / attack) * spring;
    }
    const c = Math.cos(face), s = Math.sin(face);
    let x = this.dx * strength;
    let z = this.dz * strength;
    if (forced?.kind === "knock" && !forced.weak && forced.total > 0) {
      // Lead with the hips. The shoulders trail behind the motion until contact.
      const lag = -0.18 * Math.sin(Math.PI * forced.time / forced.total) / (Math.hypot(forced.vx, forced.vz) || 1);
      x += forced.vx * lag;
      z += forced.vz * lag;
    }
    this.slump += ((stunned ? 0.21 : 0) - this.slump) * (1 - Math.exp(-dt * 14));
    const scale = attacking ? 0.55 : 1;
    const lateral = c * x - s * z;
    this.x = lateral * scale;
    this.z = (s * x + c * z + (this.dx || this.dz ? 0 : strength)) * scale + this.slump;
    // Bound the combined lean when a stun or knock overlaps the peak.
    const bend = Math.hypot(this.x, this.z);
    if (bend > 0.46) {
      this.x *= 0.46 / bend;
      this.z *= 0.46 / bend;
    }
    // On a glancing blow the struck shoulder turns away. A centred blast folds straight forward.
    this.twist = collision ? 0 : -lateral * (ultimate ? 0.64 : heavy ? 0.5 : 0.3) * scale;
  }
}
