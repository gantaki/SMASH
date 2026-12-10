import { describe, expect, it } from "vitest";
import { FREE_CAM, ZOOM_CAM, keptLookPoint, panLookPoint, wheelZoom, zoomFloor, zoomHidesOverlay, zoomPose } from "./zoomCam.ts";

describe("close-up camera", () => {
  it("goes no further out than the gameplay camera while the champion stands", () => {
    expect(zoomFloor(false)).toBe(0);
    expect(wheelZoom(0, 500, 0, zoomFloor(false))).toBe(0);
  });

  it("hides the bars and the reach outside the fight only", () => {
    expect(zoomHidesOverlay(1, "fight")).toBe(false);
    expect(zoomHidesOverlay(1, "countdown")).toBe(true);
    expect(zoomHidesOverlay(1, "roundEnd")).toBe(true);
    expect(zoomHidesOverlay(ZOOM_CAM.hideOverlay / 2, "countdown")).toBe(false);
    expect(zoomHidesOverlay(-1, "matchEnd")).toBe(false);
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

describe("free look, the champion down", () => {
  it("lets the wheel take the camera out past the gameplay camera, down to its floor", () => {
    expect(zoomFloor(true)).toBe(FREE_CAM.minZoom);
    expect(wheelZoom(0, 100, 0, zoomFloor(true))).toBeLessThan(0);
    expect(wheelZoom(0, 1e6, 0, zoomFloor(true))).toBe(FREE_CAM.minZoom);
  });

  it("keeps the gameplay camera's pitch further out, and grows its distance", () => {
    const near = zoomPose(0, 26, 12.5);
    const far = zoomPose(FREE_CAM.minZoom, 26, 12.5);
    expect(Math.hypot(far.dy, far.dz)).toBeCloseTo(Math.hypot(26, 12.5) * FREE_CAM.outDistance);
    expect(Math.atan2(far.dy, far.dz)).toBeCloseTo(Math.atan2(near.dy, near.dz));
    expect(far.lookY).toBe(0);
    // Continuous through zoom 0.
    const just = zoomPose(-1e-6, 26, 12.5);
    expect(just.dy).toBeCloseTo(near.dy);
    expect(just.dz).toBeCloseTo(near.dz);
  });

  // A round arena 20 m across: how far inside the wall a point is.
  const round = (x: number, z: number): number => 20 - Math.hypot(x, z);

  it("moves the point looked at freely inside the arena", () => {
    expect(panLookPoint({ x: 0, z: 0 }, 3, -4, round)).toEqual({ x: 3, z: -4 });
  });

  it("stops it a little past the wall, sliding along it", () => {
    const at = { x: 0, z: 21.9 };
    const next = panLookPoint(at, 1, 5, round, 2);
    expect(next.z).toBe(21.9);
    expect(next.x).toBe(1);
    expect(round(next.x, next.z)).toBeGreaterThanOrEqual(-2);
  });

  it("lets a point that is already out come back in, never further out", () => {
    const at = { x: 0, z: 30 };
    expect(panLookPoint(at, 0, -1, round, 2)).toEqual({ x: 0, z: 29 });
    expect(panLookPoint(at, 0, 1, round, 2)).toEqual(at);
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

