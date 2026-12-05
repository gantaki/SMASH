// Atrax's web (the `web` obstacle): an orb web strung upright across the line it was thrown on, between two anchor
// threads down to the floor, and the pale strip it stands on, so it reads from above whichever way it was thrown.
// One welded geometry of flat ribbons: a hub, spokes and a spiral of rings. Presentation only.

import * as THREE from "three";
import { basic } from "./gfx.ts";

/** How tall the web stands (its hub at half of it, a little higher), and how wide a thread is drawn. */
export const WEB_HEIGHT = 1.9;
const THREAD = 0.05;
const SPOKES = 12;
const RINGS = 5;
const SILK = 0xf3ead2;

/** A flat ribbon in the web's plane (x across, y up), from a to b. */
function ribbon(out: number[], ax: number, ay: number, bx: number, by: number, w: number): void {
  const dx = bx - ax;
  const dy = by - ay;
  const l = Math.hypot(dx, dy) || 1;
  const nx = (-dy / l) * (w / 2);
  const ny = (dx / l) * (w / 2);
  out.push(ax + nx, ay + ny, 0, ax - nx, ay - ny, 0, bx - nx, by - ny, 0);
  out.push(ax + nx, ay + ny, 0, bx - nx, by - ny, 0, bx + nx, by + ny, 0);
}

/** The web across `halfWidth` either side of its middle, in its own frame (x across, z the throw). */
export function buildWeb(halfWidth: number): THREE.Group {
  const g = new THREE.Group();
  const hubY = WEB_HEIGHT * 0.55;
  const rx = halfWidth * 0.92;
  const ry = WEB_HEIGHT * 0.43;
  const pts: number[] = [];
  // Spokes out from the hub to an oval frame, then rings joining them, a little sagged between spokes.
  const rim: [number, number][] = [];
  for (let i = 0; i < SPOKES; i++) {
    const a = (i / SPOKES) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = hubY + Math.sin(a) * ry;
    rim.push([x, y]);
    ribbon(pts, 0, hubY, x, y, THREAD);
  }
  for (let r = 1; r <= RINGS; r++) {
    const k = r / RINGS;
    for (let i = 0; i < SPOKES; i++) {
      const [x0, y0] = rim[i]!;
      const [x1, y1] = rim[(i + 1) % SPOKES]!;
      ribbon(pts, x0 * k, hubY + (y0 - hubY) * k, x1 * k, hubY + (y1 - hubY) * k, THREAD * (r === RINGS ? 1.6 : 1));
    }
  }
  // Anchor threads: from the frame's sides out to the floor at the ends of its width, and up from under the hub.
  for (const s of [-1, 1]) {
    ribbon(pts, s * rx, hubY, s * halfWidth, 0, THREAD * 1.4);
    ribbon(pts, s * rx * 0.5, hubY + ry * 0.87, s * halfWidth, WEB_HEIGHT, THREAD);
  }
  ribbon(pts, 0, hubY - ry, 0, 0, THREAD * 1.4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const silk = new THREE.Mesh(geo, basic(SILK, 0.92));
  silk.userData.noInk = true;
  g.add(silk);
  // The strip under it: where it stands, readable from above when it is seen edge on.
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(halfWidth * 2, 0.5), basic(SILK, 0.28));
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.02;
  strip.userData.noInk = true;
  g.add(strip);
  return g;
}
