// Close-up camera: the mouse wheel brings the gameplay camera down to the viewer's own champion, to look at it, in a
// fight too. Never further out than the gameplay camera while the champion stands: what the wide view shows is the same
// for everyone. Once it is down, the camera is the viewer's own (free look): the keys or a drag move it round the
// arena, and the wheel takes it out past the gameplay camera too, to watch the rest of the round.
// Presentation only, not balance: the numbers live here, not in packages/content.

import type { Phase } from "@smash/sim";

export const ZOOM_CAM = {
  /** Camera distance from the look point at full zoom, in meters. */
  distance: 8,
  /** Pitch at full zoom, in degrees above the ground: a little lower than the gameplay camera, to see the model's front. */
  pitchDeg: 42,
  /** Height the camera looks at at full zoom: the champion's middle, not its feet. */
  lookHeight: 1.1,
  /** Zoom gained per pixel of wheel scroll (one notch is about 100 px). */
  perPixel: 0.0016,
  /** Pixels per wheel line, for wheels that report lines. */
  pixelsPerLine: 33,
  pixelsPerPage: 800,
  /** How fast the camera follows the wheel, and how fast it goes back when a fight starts (1/s). */
  follow: 8,
  release: 6,
  /** Above this zoom, outside the fight, a button's reach on the floor and the bars over the units are hidden, so they do not cover the model. */
  hideOverlay: 0.35,
} as const;

/** The camera of a viewer whose champion is down (free look). */
export const FREE_CAM = {
  /** How far out the wheel goes past the gameplay camera: the zoom's floor, and the distance at that floor (× the gameplay camera's). */
  minZoom: -1,
  outDistance: 2.2,
  /** How fast the keys move the point looked at (m/s), at the gameplay camera's distance (it scales with the distance). */
  panSpeed: 16,
  /** How far past the arena's wall the point looked at may go (m). */
  wallMargin: 2,
} as const;

/**
 * Below the gameplay camera only in free look; in a fight, before and after it, the close-up. Outside the fight a
 * close-up hides the bars and the reach on the floor; in a fight they stay, whatever the zoom.
 */
export function zoomFloor(free: boolean): number {
  return free ? FREE_CAM.minZoom : 0;
}

/** Whether a close-up this deep hides the bars over the units and a button's reach, in this phase. */
export function zoomHidesOverlay(zoom: number, phase: Phase): boolean {
  return phase !== "fight" && zoom > ZOOM_CAM.hideOverlay;
}

/**
 * New zoom goal after a wheel event: 1 is the full close-up, 0 the gameplay camera, below 0 (down to `floor`) further
 * out (free look). Scrolling up (negative delta) zooms in.
 */
export function wheelZoom(goal: number, deltaY: number, deltaMode: number, floor = 0): number {
  const px = deltaMode === 1 ? deltaY * ZOOM_CAM.pixelsPerLine : deltaMode === 2 ? deltaY * ZOOM_CAM.pixelsPerPage : deltaY;
  return Math.min(1, Math.max(floor, goal - px * ZOOM_CAM.perPixel));
}

export interface CamPose {
  /** Camera offset from the look point. */
  dy: number;
  dz: number;
  /** Height of the look point. */
  lookY: number;
}

/**
 * Where the camera sits for a zoom, relative to the point it looks at. The camera always looks along -z:
 * zoom 0 is the gameplay camera (`height` up, `back` behind, looking at the ground); zoom 1 is the close-up.
 * The distance shrinks geometrically, so each wheel notch feels the same.
 */
export function zoomPose(zoom: number, height: number, back: number): CamPose {
  const d0 = Math.hypot(height, back);
  const p0 = Math.atan2(height, back);
  if (zoom < 0) {
    // Free look, further out: the same pitch, the distance growing geometrically to FREE_CAM.outDistance at the floor.
    const dist = d0 * Math.pow(FREE_CAM.outDistance, Math.min(1, zoom / FREE_CAM.minZoom));
    return { dy: dist * Math.sin(p0), dz: dist * Math.cos(p0), lookY: 0 };
  }
  const z = zoom * zoom * (3 - 2 * zoom);
  const dist = d0 * Math.pow(ZOOM_CAM.distance / d0, z);
  const pitch = p0 + (ZOOM_CAM.pitchDeg * (Math.PI / 180) - p0) * z;
  return { dy: dist * Math.sin(pitch), dz: dist * Math.cos(pitch), lookY: ZOOM_CAM.lookHeight * z };
}

/**
 * Where the camera looks along one axis on an arena that keeps the camera to itself (`ArenaLook.cameraKeep`): the
 * point wanted, held between `lo` and `hi` by the gameplay camera, and let go as the close-up comes in. The limits
 * are there so that the wide view does not slide off the arena; the close-up shows a few meters round the champion
 * and has to stay on it wherever it stands (a spawn court lies beyond the limits).
 */
export function keptLookPoint(wanted: number, lo: number, hi: number, zoom: number): number {
  const held = Math.min(hi, Math.max(lo, wanted));
  return held + (wanted - held) * Math.min(1, Math.max(0, zoom));
}

/**
 * One step of the free look's point: moved by `dx`, `dz` (m) and kept within `margin` of the arena, axis by axis so it
 * slides along the wall. `inside(x, z)` says how far a point is inside the wall (negative outside).
 */
export function panLookPoint(
  at: { x: number; z: number },
  dx: number,
  dz: number,
  inside: (x: number, z: number) => number,
  margin: number = FREE_CAM.wallMargin,
): { x: number; z: number } {
  const ok = (x: number, z: number): boolean => inside(x, z) >= -margin;
  let { x, z } = at;
  if (ok(x + dx, z) || !ok(x, z)) x += dx;
  if (ok(x, z + dz) || !ok(x, z)) z += dz;
  // Started outside (the champion fell past the wall): drawn back in only as far as the move allows; never pushed further out.
  if (!ok(x, z) && inside(x, z) < inside(at.x, at.z)) return { ...at };
  return { x, z };
}
