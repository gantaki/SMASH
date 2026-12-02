import { describe, expect, it } from "vitest";
import { ZOOM_CAM, keptLookPoint, wheelZoom, zoomAllowed, zoomPose } from "./zoomCam.ts";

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

describe("a camera kept to its arena", () => {
  // The Mill Quay: the look point is held to ±15 m along the street; a team starts 26.5 m out, in a court.
  it("holds the gameplay camera's look point inside the limits", () => {
    expect(keptLookPoint(-26.5, -15, 15, 0)).toBe(-15);
    expect(keptLookPoint(20, -15, 15, 0)).toBe(15);
    expect(keptLookPoint(4, -15, 15, 0)).toBe(4);
  });

  it("lets the close-up go to the champion, wherever it stands", () => {
    expect(keptLookPoint(-26.5, -15, 15, 1)).toBe(-26.5);
    // Part of the way in, part of the way there; never past the champion.
    const half = keptLookPoint(-26.5, -15, 15, 0.5);
    expect(half).toBeLessThan(-15);
    expect(half).toBeGreaterThan(-26.5);
    expect(keptLookPoint(4, -15, 15, 1)).toBe(4);
  });

  it("keeps the champion in the close-up's frame at a spawn beyond the limits", () => {
    // At full zoom the camera is ZOOM_CAM.distance from the point it looks at: a champion further from that point
    // than the view is wide there would be off the screen.
    const look = keptLookPoint(-26.5, -15, 15, 1);
    const halfWidthSeen = ZOOM_CAM.distance * Math.tan((45 / 2) * (Math.PI / 180)) * (16 / 9);
    expect(Math.abs(-26.5 - look)).toBeLessThan(halfWidthSeen);
    expect(Math.abs(-26.5 - keptLookPoint(-26.5, -15, 15, 0))).toBeGreaterThan(halfWidthSeen);
  });
});

