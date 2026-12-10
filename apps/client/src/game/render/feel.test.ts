import { describe, expect, it } from "vitest";
import { BIG_HIT_SHAKE_MAX, bigHitShake, CameraKick, DEFAULT_FEEL, DeathSlowMo, deathTimeScale, kickAmount } from "./feel.ts";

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

  it("shakes a little harder for a bigger hit, dealt or taken, up to its cap", () => {
    const f = DEFAULT_FEEL;
    expect(bigHitShake(f, f.bigHit)).toBeCloseTo(f.bigHitShake);
    // The big hits of the roster (24, 28, 30, 45) each shake harder than the one before, not all at the cap.
    expect(bigHitShake(f, 24)).toBeGreaterThan(bigHitShake(f, 20));
    expect(bigHitShake(f, 30)).toBeGreaterThan(bigHitShake(f, 24));
    expect(bigHitShake(f, 45)).toBeGreaterThan(bigHitShake(f, 30));
    expect(bigHitShake(f, 45)).toBeLessThan(BIG_HIT_SHAKE_MAX);
    // A little: a hit twice the threshold shakes well under twice as hard.
    expect(bigHitShake(f, f.bigHit * 2)).toBeLessThan(bigHitShake(f, f.bigHit) * 1.5);
    expect(bigHitShake(f, 1e4)).toBe(BIG_HIT_SHAKE_MAX);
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
  it("holds slow, eases back to full speed, and never runs faster", () => {
    for (const final of [false, true]) {
      const slow = final ? f.finalSlow : f.deathSlow;
      const hold = final ? f.finalSlowHold : f.deathSlowHold;
      const ease = final ? f.finalSlowReturn : f.deathSlowReturn;
      expect(deathTimeScale(f, f.deathFreeze + hold / 2, final)).toBe(slow);
      const end = f.deathFreeze + hold + ease;
      let last = slow;
      for (let t = f.deathFreeze + hold; t <= end; t += 0.01) {
        const k = deathTimeScale(f, t, final);
        expect(k).toBeGreaterThanOrEqual(last - 1e-9);
        expect(k).toBeLessThanOrEqual(1);
        last = k;
      }
      expect(deathTimeScale(f, end + 0.01, final)).toBe(1);
    }
    // A freeze, where one is set, stops everything first.
    expect(deathTimeScale({ ...f, deathFreeze: 0.1 }, 0.05)).toBe(0);
    // Nothing set: no slow motion at all.
    expect(deathTimeScale({ ...f, deathFreeze: 0, deathSlow: 1, deathSlowHold: 0, deathSlowReturn: 0 }, 0)).toBe(1);
  });

  it("is Battlerite's: about 1 s at 8% for a kill, 1.8 s at 2% for the one that ends the round", () => {
    expect(f.deathFreeze + f.deathSlowHold + f.deathSlowReturn).toBeCloseTo(1);
    expect(f.deathFreeze + f.finalSlowHold + f.finalSlowReturn).toBeCloseTo(1.8);
    expect(f.finalSlow).toBeLessThan(f.deathSlow);
  });

  it("starts on a champion newly dead (not one dead already, not a companion), and again on the next death", () => {
    const slow = new DeathSlowMo();
    const units = [
      { id: 1, kind: "champion", dead: false },
      { id: 2, kind: "champion", dead: true },
      { id: 3, kind: "companion", dead: false },
    ];
    slow.reset({ units, phase: "fight" });
    expect(slow.scale(f)).toBe(1);
    units[2]!.dead = true;
    expect(slow.observe({ units, phase: "fight" })).toBe(false);
    units[0]!.dead = true;
    expect(slow.observe({ units, phase: "fight" })).toBe(true);
    expect(slow.scale(f)).toBe(f.deathSlow);
    expect(slow.soundRate(f)).toBeLessThan(1);
    // Still dead on the next tick: not a new death.
    slow.advance(5);
    expect(slow.observe({ units, phase: "fight" })).toBe(false);
    expect(slow.scale(f)).toBe(1);
    // Back (a new round, a respawn), and down again.
    units[0]!.dead = false;
    slow.observe({ units, phase: "fight" });
    units[0]!.dead = true;
    expect(slow.observe({ units, phase: "fight" })).toBe(true);
  });

  it("slows longer and harder for the death that ends the round, and only for that one", () => {
    const slow = new DeathSlowMo();
    const units = [{ id: 1, kind: "champion", dead: false }, { id: 2, kind: "champion", dead: false }];
    slow.reset({ units, phase: "fight" });
    units[0]!.dead = true;
    expect(slow.observe({ units, phase: "roundEnd" })).toBe(true);
    expect(slow.scale(f)).toBe(f.finalSlow);
    slow.advance(f.deathSlowHold + f.deathSlowReturn + 0.05);
    expect(slow.scale(f)).toBe(f.finalSlow);
    // Something else dying after the round is over is an ordinary death.
    units[1]!.dead = true;
    expect(slow.observe({ units, phase: "roundEnd" })).toBe(true);
    expect(slow.scale(f)).toBe(f.deathSlow);
  });
});

describe("big hit shake", () => {
  it("a basic attack does not shake the view; a big blow does, harder for more damage, up to a cap", () => {
    // Krom's Maul (16), the heaviest basic attack, stays under the line.
    expect(bigHitShake(DEFAULT_FEEL, 16)).toBe(0);
    expect(bigHitShake(DEFAULT_FEEL, 7)).toBe(0);
    const fireball = bigHitShake(DEFAULT_FEEL, 20);
    const longshot = bigHitShake(DEFAULT_FEEL, 28);
    expect(fireball).toBeGreaterThan(0);
    expect(longshot).toBeGreaterThan(fireball);
    expect(bigHitShake(DEFAULT_FEEL, 500)).toBe(bigHitShake(DEFAULT_FEEL, 1000));
  });
});
