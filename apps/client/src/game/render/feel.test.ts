import { describe, expect, it } from "vitest";
import { CameraKick, DEFAULT_FEEL, kickAmount } from "./feel.ts";

const settle = (kick: CameraKick, seconds: number, frame: number) => {
  for (let i = 0, n = Math.round(seconds / frame); i < n; i++) kick.update(frame, DEFAULT_FEEL.kickReturn, DEFAULT_FEEL.kickDamping);
};

describe("camera kick", () => {
  it("grows with the damage dealt, up to its cap", () => {
    expect(kickAmount(DEFAULT_FEEL, 20)).toBeGreaterThan(kickAmount(DEFAULT_FEEL, 5));
    expect(kickAmount(DEFAULT_FEEL, 1e4)).toBe(DEFAULT_FEEL.kickMax);
    expect(kickAmount({ ...DEFAULT_FEEL, kick: 0, kickPerDamage: 0 }, 50)).toBe(0);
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
