import { rules, type ChampionId } from "@smash/content";

// The authored gait owns the stride. These are small additional spine angles (radians),
// with their settling time in seconds. Heavy weapons trail a stop for a little longer.
const fighter = { settle: 0.134, drive: 0.31, bank: 0.105, rest: 0.018, breath: 2.9 };
const heavy =   { settle: 0.172, drive: 0.32, bank: 0.085, rest: 0.027, breath: 2.4 };
const nimble =  { settle: 0.108, drive: 0.38, bank: 0.132, rest: 0.021, breath: 3.4 };
const glide =   { settle: 0.165, drive: 0.19, bank: 0.078, rest: 0.012, breath: 2.2 };
const styles: Partial<Record<ChampionId, typeof fighter>> = {
  grakk: heavy, cairn: heavy, solara: heavy, haul: heavy, gulp: heavy,
  nagi: nimble, latch: nimble, feint: nimble, fold: nimble, gochu: nimble,
  wick: glide, ferro: glide, hush: glide, lune: glide,
};

export type TravelMode = "ground" | "dash" | "leap" | "off";

export class TravelPose {
  /** Local right and forward bends, composed with the clip by Animator. */
  x = 0;
  z = 0;
  private readonly style;
  private fastX = 0;
  private fastZ = 0;
  private slowX = 0;
  private slowZ = 0;
  private rest = 0;
  private weight = 0;
  private clock = 0;
  private landing = 0;
  private touchdown = 0;

  constructor(hero: string) {
    this.style = Object.hasOwn(styles, hero) ? styles[hero as ChampionId]! : fighter;
  }

  reset(): void {
    this.x = this.z = this.fastX = this.fastZ = this.slowX = this.slowZ = 0;
    this.weight = this.rest = this.landing = this.touchdown = this.clock = 0;
  }

  update(dt: number, vx: number, vz: number, face: number, mode: TravelMode, acting: boolean): void {
    if (mode === "off") return this.reset();
    if (mode === "dash" || mode === "leap") {
      // The airborne pose belongs to the authored clip. Remember only the landing, never dash velocity.
      this.reset();
      this.landing = mode === "leap" ? 0.19 : 0.14;
      return;
    }
    if (dt <= 0) return;
    const speed = Math.hypot(vx, vz);
    // A portal or a blink can cover the arena in a single tick. Discard the discontinuity.
    if (speed > rules.movement.speed * 2.5 || dt > 0.25) return this.reset();

    const { settle, drive, bank, rest, breath } = this.style;
    const scale = 1 / Math.max(rules.movement.speed, speed);
    // The difference of two velocity averages gives a short push on acceleration and a
    // counter-lean on braking. Keep both in world space so turning the aim cannot fake a stop.
    const quick = 1 - Math.exp(-dt / 0.034);
    const slow = 1 - Math.exp(-dt / settle);
    this.fastX += (vx * scale - this.fastX) * quick;
    this.fastZ += (vz * scale - this.fastZ) * quick;
    this.slowX += (vx * scale - this.slowX) * slow;
    this.slowZ += (vz * scale - this.slowZ) * slow;
    const c = Math.cos(face), s = Math.sin(face);
    const side = c * this.fastX - s * this.fastZ;
    const fore = s * this.fastX + c * this.fastZ;
    const dx = this.fastX - this.slowX, dz = this.fastZ - this.slowZ;
    // Keep the chest over the leading leg on a retreat. The head still faces the aim.
    let x = side * bank + (c * dx - s * dz) * drive;
    let z = fore * (fore < 0 ? 0.034 : 0.075) + (s * dx + c * dz) * drive;

    this.clock += dt;
    this.rest += ((speed === 0 ? 1 : 0) - this.rest) * (1 - Math.exp(-dt * 6));
    x += rest * this.rest * Math.sin(this.clock * breath * 0.54);
    z += rest * this.rest * Math.sin(this.clock * breath);
    if (this.landing) {
      this.touchdown += dt;
      const t = this.touchdown / (settle * 2);
      if (t >= 1) this.landing = 0;
      else z += this.landing * Math.sin(t * Math.PI * 1.5) * (1 - t) ** 2 * 2.1;
    }
    // Let a wind-up or a flinch take over quickly. Rejoin the current gait after recovery.
    this.weight += ((acting ? 0 : 1) - this.weight) * (1 - Math.exp(-dt * (acting ? 48 : 19)));
    const gain = this.weight * 0.265 / Math.max(0.265, Math.hypot(x, z));
    this.x = x * gain;
    this.z = z * gain;
  }
}
