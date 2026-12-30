import { describe, expect, it } from "vitest";
import { TravelPose } from "./TravelPose.ts";

const run = (pose: TravelPose, frames: number, vx: number, vz: number, face = 0, rate = 60) => {
  for (let i = 0; i < frames; i++) pose.update(1 / rate, vx, vz, face, "ground", false);
};

describe("weight over the supporting foot", () => {
  it("leans into a start, braces against a stop, then rests", () => {
    const pose = new TravelPose("pyra");
    run(pose, 60, 0, 0);
    run(pose, 5, 6.6, 0);
    expect(pose.x).toBeGreaterThan(0.2);
    run(pose, 60, 6.6, 0);
    expect(pose.x).toBeCloseTo(0.105, 2);
    run(pose, 4, 0, 0);
    expect(pose.x).toBeLessThan(-0.09);
    run(pose, 60, 0, 0);
    expect(Math.hypot(pose.x, pose.z)).toBeLessThan(0.03);
  });

  it("measures acceleration in world space, even if the aim reverses", () => {
    const pose = new TravelPose("grakk");
    run(pose, 90, 0, 6.6);
    run(pose, 1, 0, 6.6, Math.PI);
    expect(pose.z).toBeCloseTo(-0.034, 2);
    expect(pose.x).toBeCloseTo(0);
    run(pose, 4, 0, -6.6, Math.PI);
    expect(pose.z).toBeGreaterThan(0.2);
    expect(pose.z).toBeLessThanOrEqual(0.266);
  });

  it("produces the same bend at 30, 60 and 120 Hz, and yields to a cast", () => {
    const poses = [30, 60, 120].map(rate => {
      const pose = new TravelPose("nagi");
      run(pose, rate / 10, 5, 3, 0, rate);
      return pose;
    });
    for (const pose of poses.slice(1)) {
      expect(pose.x).toBeCloseTo(poses[0]!.x, 6);
      expect(pose.z).toBeCloseTo(poses[0]!.z, 6);
    }
    for (const pose of poses) {
      pose.update(0.12, 5, 3, 0, "ground", true);
      expect(Math.hypot(pose.x, pose.z)).toBeLessThan(0.002);
    }
  });

  it("absorbs a landing once, but never carries motion through a teleport, a knock or a reset", () => {
    for (const mode of ["dash", "leap"] as const) {
      const pose = new TravelPose("cairn");
      pose.update(0.05, 0, 30, 0, mode, false);
      expect(pose.z).toBe(0);
      run(pose, 5, 0, 0);
      expect(pose.z).toBeGreaterThan(0.075);
      run(pose, 36, 0, 0);
      expect(Math.abs(pose.z)).toBeLessThan(0.03);
      run(pose, 1, 120, 0);
      expect([pose.x, pose.z]).toEqual([0, 0]);
      run(pose, 10, 0, 6.6);
      pose.update(0.016, 0, 15, 0, "off", false);
      expect([pose.x, pose.z]).toEqual([0, 0]);
      pose.update(0.03, 0, 0, 0, mode, false);
      pose.reset();
      run(pose, 5, 0, 0);
      expect(Math.abs(pose.z)).toBeLessThan(0.01);
    }
  });
});
