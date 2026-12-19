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

export type Contact = "guard" | "light" | "heavy" | "interrupt" | "wood" | "wall";

// Peak bend (radians), attack, hold and settle (seconds). The brief wall accent is local to the victim.
const curves = {
  guard: [0.065, 0.025, 0, 0.105],
  light: [0.115, 0.035, 0, 0.15],
  heavy: [0.255, 0.045, 0.018, 0.235],
  interrupt: [0.29, 0.048, 0.028, 0.24],
  wood: [0.23, 0.025, 0.025, 0.18],
  wall: [0.41, 0.032, 0.07, 0.29],
} as const;

export function directContact(hit: { amount: number; absorbed: number; reduced: number; dot: boolean }): Contact | null {
  if (hit.dot || hit.amount + hit.absorbed + hit.reduced <= 0) return null;
  if (hit.absorbed + hit.reduced >= hit.amount) return "guard";
  return hit.amount >= 18 ? "heavy" : "light";
}

/** One envelope per body. Pellets arriving together never accumulate into a full-body spin. */
export class ImpactMotion {
  x = 0;
  z = 0;
  squash = 1;
  heldTime = 0;
  private age = Infinity;
  private dx = 0;
  private dz = 0;
  private curve: (typeof curves)[Contact] = curves.light;
  private slump = 0;

  hit(kind: Contact, dx: number, dz: number): void {
    const next = curves[kind];
    if (this.age < this.curve[1] + this.curve[2] && next[0] <= this.curve[0] && kind !== "wood") return;
    const d = Math.hypot(dx, dz);
    this.dx = d > 0.01 ? dx / d : 0;
    this.dz = d > 0.01 ? dz / d : 0;
    this.curve = next;
    this.age = 0;
  }

  update(dt: number, face: number, attacking: boolean, forced: Forced | null, stunned: boolean): void {
    const before = this.age;
    this.age += dt;
    const [peak, attack, hold, settle] = this.curve;
    const release = Math.max(0, (this.age - attack - hold) / settle);
    const strength = release >= 1 ? 0 : peak * Math.sin(Math.min(1, this.age / attack) * Math.PI / 2) * (1 - release) ** 2;
    // Only hold the victim's idle clip. Account for frames that cross either end of the hold.
    const wall = this.curve === curves.wall;
    const collision = wall || this.curve === curves.wood;
    this.heldTime = collision && !attacking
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
    this.x = (c * x - s * z) * scale;
    this.z = (s * x + c * z + (this.dx || this.dz ? 0 : strength)) * scale + this.slump;
  }
}
