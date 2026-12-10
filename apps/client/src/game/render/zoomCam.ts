// Close-up camera: the mouse wheel brings the gameplay camera down to the viewer's own champion, to look at it.
// Only outside the fight (countdown, between rounds, after the match): in a fight the view stays the same for everyone.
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
  /** Above this zoom a button's reach on the floor and the bars over the units are hidden, so they do not cover the model. */
  hideOverlay: 0.35,
} as const;

/** The wheel zooms only outside the fight. */
export function zoomAllowed(phase: Phase): boolean {
  return phase !== "fight";
}

/** New zoom goal (0 = gameplay camera, 1 = full close-up) after a wheel event. Scrolling up (negative delta) zooms in. */
export function wheelZoom(goal: number, deltaY: number, deltaMode: number): number {
  const px = deltaMode === 1 ? deltaY * ZOOM_CAM.pixelsPerLine : deltaMode === 2 ? deltaY * ZOOM_CAM.pixelsPerPage : deltaY;
  return Math.min(1, Math.max(0, goal - px * ZOOM_CAM.perPixel));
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
  const z = zoom * zoom * (3 - 2 * zoom);
  const d0 = Math.hypot(height, back);
  const p0 = Math.atan2(height, back);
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
