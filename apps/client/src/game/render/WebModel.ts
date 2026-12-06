// Atrax's web (the `web` obstacle), drawn for a camera that looks down on the arena: an orb web strung between two
// stakes at the ends of its width, turned about its long axis to face the camera as far as it can (from the gameplay
// camera that is most of the way to lying back), so it reads the same whichever way it was thrown. Its threads are
// bold ribbons with an ink edge, like the world's outlines. Presentation only.

import * as THREE from "three";
import { basic } from "./gfx.ts";
import { toon } from "./toon.ts";

/** The hub's height over the floor, the web's half sizes against its width, a stake's height. */
const HUB_Y = 0.8;
const SPAN = 0.86;
const HALF_TALL = 0.8;
const STAKE = 1.3;
/** A thread, and the ink edge drawn round it. */
const THREAD = 0.075;
const INK = 0.05;
const SPOKES = 12;
const RINGS = 4;
const SILK = 0xf6eedb;
const INK_COLOR = 0x2a1f14;
const STAKE_COLOR = 0x7a5530;
/** How opaque its parts are, whole: the silk and its ink. */
export const WEB_OPACITY = { silk: 0.98, ink: 0.85 } as const;

/** A flat ribbon in the web's plane (x across, y up, the hub at the origin), from a to b, `z` in front of it. */
function ribbon(out: number[], ax: number, ay: number, bx: number, by: number, w: number, z = 0): void {
  const dx = bx - ax;
  const dy = by - ay;
  const l = Math.hypot(dx, dy) || 1;
  // Grown a little at both ends, so that joints close.
  const ex = (dx / l) * (w / 2);
  const ey = (dy / l) * (w / 2);
  ax -= ex;
  ay -= ey;
  bx += ex;
  by += ey;
  const nx = (-dy / l) * (w / 2);
  const ny = (dx / l) * (w / 2);
  out.push(ax + nx, ay + ny, z, ax - nx, ay - ny, z, bx - nx, by - ny, z);
  out.push(ax + nx, ay + ny, z, bx - nx, by - ny, z, bx + nx, by + ny, z);
}

/** The threads as segments: spokes from the hub, rings sagging a little between them, the frame out to the stakes. */
function threads(halfWidth: number): [number, number, number, number, number][] {
  const rx = halfWidth * SPAN;
  const ry = HALF_TALL;
  const rim: [number, number][] = [];
  const out: [number, number, number, number, number][] = [];
  for (let i = 0; i < SPOKES; i++) {
    const a = (i / SPOKES) * Math.PI * 2;
    rim.push([Math.cos(a) * rx, Math.sin(a) * ry]);
    out.push([0, 0, rim[i]![0], rim[i]![1], 1]);
  }
  for (let r = 1; r <= RINGS; r++) {
    const k = r / RINGS;
    for (let i = 0; i < SPOKES; i++) {
      const [x0, y0] = rim[i]!;
      const [x1, y1] = rim[(i + 1) % SPOKES]!;
      // A ring thread sags toward the hub between two spokes: two halves meeting a little inside.
      const mx = ((x0 + x1) / 2) * k * 0.94;
      const my = ((y0 + y1) / 2) * k * 0.94;
      const w = r === RINGS ? 1.25 : 0.8;
      out.push([x0 * k, y0 * k, mx, my, w], [mx, my, x1 * k, y1 * k, w]);
    }
  }
  // The frame: along the long axis from the rim to each stake (on the axis, so the turn does not move it).
  for (const s of [-1, 1]) out.push([s * rx, 0, s * halfWidth, 0, 1.4]);
  return out;
}

export interface WebView {
  group: THREE.Group;
  /** Turned about the long axis toward the camera (`face`). */
  tilt: THREE.Group;
  /** Faded together as it is torn: silk and ink, with their opacity when whole. */
  fades: { mat: THREE.MeshBasicMaterial; full: number }[];
}

/** The web across `halfWidth` either side of its middle, in its own frame (x across, z the throw). */
export function buildWeb(halfWidth: number): WebView {
  const group = new THREE.Group();
  const silkPts: number[] = [];
  const inkPts: number[] = [];
  for (const [ax, ay, bx, by, w] of threads(halfWidth)) {
    ribbon(silkPts, ax, ay, bx, by, THREAD * w);
    ribbon(inkPts, ax, ay, bx, by, THREAD * w + INK * 2, 0);
  }
  const geo = (pts: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  };
  const silkMat = basic(SILK, WEB_OPACITY.silk);
  const inkMat = basic(INK_COLOR, WEB_OPACITY.ink);
  // The silk over its ink, from either side: both translucent, drawn in that order (renderOrder), so the ink is a line
  // round every thread and never across one.
  const ink = new THREE.Mesh(geo(inkPts), inkMat);
  const silk = new THREE.Mesh(geo(silkPts), silkMat);
  ink.renderOrder = 1;
  silk.renderOrder = 2;
  const tilt = new THREE.Group();
  tilt.position.y = HUB_Y;
  tilt.add(ink, silk);
  group.add(tilt);
  // Two stakes, upright whatever the tilt, at the ends of its width: they say where it ends.
  const wood = toon(STAKE_COLOR);
  const wrap = toon(SILK);
  for (const s of [-1, 1]) {
    // Leaning out a little, pulled by the web; a wrap of silk where the frame thread is tied.
    const stake = new THREE.Group();
    stake.position.set(s * halfWidth, 0, 0);
    stake.rotation.z = -s * 0.14;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, STAKE, 7), wood);
    pole.position.y = STAKE / 2;
    const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.16, 8), wrap);
    tie.position.y = HUB_Y;
    pole.castShadow = true;
    stake.add(pole, tie);
    group.add(stake);
  }
  ink.userData.noInk = silk.userData.noInk = true;
  return {
    group,
    tilt,
    fades: [
      { mat: silkMat, full: WEB_OPACITY.silk },
      { mat: inkMat, full: WEB_OPACITY.ink },
    ],
  };
}

const eyeLocal = new THREE.Vector3();
/**
 * Turns the web about its long axis to face `eye` (the camera, in world space) as far as it can. The web's frame is
 * its group's (`group.rotation.y` turned, standing at its place on the floor).
 */
export function faceWeb(v: WebView, eye: THREE.Vector3): void {
  eyeLocal.copy(eye);
  v.group.updateWorldMatrix(true, false);
  v.group.worldToLocal(eyeLocal);
  eyeLocal.y -= HUB_Y;
  // The plane's normal (its local +z, turned about x by t) is (0, -sin t, cos t): set it along the eye. Seen from
  // behind it turns past a quarter, upside down, which an orb web does not show.
  const t = Math.atan2(-eyeLocal.y, eyeLocal.z);
  v.tilt.rotation.x = t;
}
