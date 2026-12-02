import { describe, expect, it } from "vitest";
import { bigHitShake, CameraKick, DEFAULT_FEEL, DeathSlowMo, deathTimeScale, kickAmount } from "./feel.ts";

const settle = (kick: CameraKick, seconds: number, frame: number) => {
  for (let i = 0, n = Math.round(seconds / frame); i < n; i++) kick.update(frame, DEFAULT_FEEL.kickReturn, DEFAULT_FEEL.kickDamping);
};

describe("camera kick", () => {
  it("grows with the damage dealt, up to its cap", () => {
    // (The default kick is flat now, kickPerDamage 0: the growth is tested on a feel that has some.)
    const grows = { ...DEFAULT_FEEL, kickPerDamage: 0.01 };
    expect(kickAmount(grows, 30)).toBeGreaterThan(kickAmount(grows, 20));
    expect(kickAmount(grows, 1e4)).toBe(grows.kickMax);
    expect(kickAmount(DEFAULT_FEEL, 30)).toBe(kickAmount(DEFAULT_FEEL, 20));
    expect(kickAmount({ ...DEFAULT_FEEL, kick: 0, kickPerDamage: 0 }, 50)).toBe(0);
  });

  it("leaves the camera still on a small hit: only a big one (bigHit on) kicks it, like the shake", () => {
    const f = DEFAULT_FEEL;
    expect(kickAmount(f, f.bigHit - 1)).toBe(0);
    expect(kickAmount(f, 14)).toBe(0);
    expect(kickAmount(f, f.bigHit)).toBeGreaterThan(0);
    expect(bigHitShake(f, f.bigHit - 1)).toBe(0);
  });

  it("knocks the camera along the blow, keeps it within the cap, and springs back to rest", () => {
    const kick = new CameraKick();
    kick.hit(0, 1, 0.3, 0.5);
    expect(kick.z).toBeCloseTo(0.3, 6);
    // A volley landing at once does not throw the camera further than the cap.
    for (let i = 0; i < 5; i++) kick.hit(0, 1, 0.3, 0.5);
    expect(Math.hypot(kick.x, kick.z)).toBeCloseTo(0.5, 6);
    settle(kick, 2, 1 / 60);
    expect(kick.x).toBe(0);
    expect(kick.z).toBe(0);
  });

  it("moves the same at any frame rate", () => {
    const at = (frame: number) => {
      const kick = new CameraKick();
      kick.hit(1, 0, 0.3, 1);
      settle(kick, 0.1, frame);
      return kick.x;
    };
    expect(at(1 / 120)).toBeCloseTo(at(1 / 20), 4);
  });
});

describe("death slow motion", () => {
  const f = DEFAULT_FEEL;
  it("freezes, holds slow, eases back to full speed, and never runs faster", () => {
    expect(deathTimeScale(f, 0)).toBe(0);
    expect(deathTimeScale(f, f.deathFreeze + f.deathSlowHold / 2)).toBe(f.deathSlow);
    const end = f.deathFreeze + f.deathSlowHold + f.deathSlowReturn;
    let last = f.deathSlow;
    for (let t = f.deathFreeze + f.deathSlowHold; t <= end; t += 0.01) {
      const k = deathTimeScale(f, t);
      expect(k).toBeGreaterThanOrEqual(last - 1e-9);
      expect(k).toBeLessThanOrEqual(1);
      last = k;
    }
    expect(deathTimeScale(f, end + 0.01)).toBe(1);
    // Nothing set: no slow motion at all.
    expect(deathTimeScale({ ...f, deathFreeze: 0, deathSlow: 1, deathSlowHold: 0, deathSlowReturn: 0 }, 0)).toBe(1);
  });

  it("starts on a champion newly dead (not one dead already, not a companion), and again on the next death", () => {
    const slow = new DeathSlowMo();
    const units = [
      { id: 1, kind: "champion", dead: false },
      { id: 2, kind: "champion", dead: true },
      { id: 3, kind: "companion", dead: false },
    ];
    slow.reset(units);
    expect(slow.scale(f)).toBe(1);
    units[2]!.dead = true;
    expect(slow.observe(units)).toBe(false);
    units[0]!.dead = true;
    expect(slow.observe(units)).toBe(true);
    expect(slow.scale(f)).toBe(0);
    expect(slow.soundRate(f)).toBeLessThan(1);
    // Still dead on the next tick: not a new death.
    slow.advance(5);
    expect(slow.observe(units)).toBe(false);
    expect(slow.scale(f)).toBe(1);
    // Back (a new round, a respawn), and down again.
    units[0]!.dead = false;
    slow.observe(units);
    units[0]!.dead = true;
    expect(slow.observe(units)).toBe(true);
  });
});

describe("big hit shake", () => {
  it("a basic attack does not shake the view; a big blow does, harder for more damage, up to a cap", () => {
    // Cairn's Maul (16), the heaviest basic attack, stays under the line.
    expect(bigHitShake(DEFAULT_FEEL, 16)).toBe(0);
    expect(bigHitShake(DEFAULT_FEEL, 7)).toBe(0);
    const fireball = bigHitShake(DEFAULT_FEEL, 20);
    const longshot = bigHitShake(DEFAULT_FEEL, 28);
    expect(fireball).toBeGreaterThan(0);
    expect(longshot).toBeGreaterThan(fireball);
    expect(bigHitShake(DEFAULT_FEEL, 500)).toBe(bigHitShake(DEFAULT_FEEL, 1000));
  });
});
