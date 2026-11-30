import { describe, expect, it } from "vitest";
import { ZOOM_CAM, wheelZoom, zoomAllowed, zoomPose } from "./zoomCam.ts";

describe("close-up camera", () => {
  it("is never allowed in a fight", () => {
    expect(zoomAllowed("fight")).toBe(false);
    expect(zoomAllowed("countdown")).toBe(true);
    expect(zoomAllowed("roundEnd")).toBe(true);
    expect(zoomAllowed("matchEnd")).toBe(true);
  });

  it("zooms in on scroll up and stays between 0 and 1", () => {
    expect(wheelZoom(0, -100, 0)).toBeGreaterThan(0);
    expect(wheelZoom(0, 100, 0)).toBe(0);
    expect(wheelZoom(0.9, -1000, 0)).toBe(1);
    expect(wheelZoom(0, -3, 1)).toBeCloseTo(wheelZoom(0, -3 * ZOOM_CAM.pixelsPerLine, 0));
  });

  it("is the gameplay camera at zoom 0 and the close-up at zoom 1", () => {
    const far = zoomPose(0, 26, 12.5);
    expect(far.dy).toBeCloseTo(26);
    expect(far.dz).toBeCloseTo(12.5);
    expect(far.lookY).toBe(0);
    const near = zoomPose(1, 26, 12.5);
    expect(Math.hypot(near.dy, near.dz)).toBeCloseTo(ZOOM_CAM.distance);
    expect((Math.atan2(near.dy, near.dz) * 180) / Math.PI).toBeCloseTo(ZOOM_CAM.pitchDeg);
    expect(near.lookY).toBeCloseTo(ZOOM_CAM.lookHeight);
  });
});
