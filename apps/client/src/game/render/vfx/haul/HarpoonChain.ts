// Haul's Harpoon and Keelhaul (code `haul_harpoon`): a chain of links from his fist to the harpoon, Grakk's chain of
// links (grakk/parts.ts `beam`) in his colours, tusk-white links over a cold iron glow. It pays out behind the harpoon
// in flight (the links ride with it), stays on whoever it drags or throws over him for as long as they are moved, and
// on his Anchor while the line holds it and while he swings it round; then it is reeled back into his fist. Driven
// from the state every frame (index.ts): nothing is spent on a Haul who throws no harpoon.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";
import { earthPalette } from "../earth.ts";
import { aimLine, beam, type Strip } from "../grakk/parts.ts";

/** The chain: width (m), link length (m), how fast it is reeled back in once let go (m/s), its least length before it goes (m). */
const CHAIN = { width: 0.2, link: 0.3, reel: 30, gone: 0.15 };
/** Heights (m): his fist, the harpoon in flight (the view's 1.15), a body held on it, his Anchor. */
const FIST_Y = 1.35;
const SHOT_Y = 1.15;
const BODY_Y = 1.0;
const PET_Y = 0.55;

/** Where the chain ends this frame: a point, or nothing (let go: it is reeled in). */
export interface ChainEnd {
  x: number;
  y: number;
  z: number;
}

interface Line {
  strip: Strip;
  /** The far end, as last held; its length now, and how far its links have slid (they ride with the far end). */
  end: THREE.Vector3;
  len: number;
  scroll: number;
  /** Whether it was held this frame. */
  held: boolean;
}

export class HarpoonChain {
  private readonly lines = new Map<number, Line>();
  private readonly fist = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  constructor(private readonly kit: Kit) {}

  /** Haul `owner` drawn at (x, z) holds the chain on `end` this frame. */
  hold(owner: number, x: number, z: number, end: ChainEnd, col: [RGB, RGB], hex: THREE.ColorRepresentation, time: number): void {
    let l = this.lines.get(owner);
    if (!l) {
      const strip = beam(earthPalette(col, hex), CHAIN.width, { chain: true, link: CHAIN.link, taper: 0, gain: 1.1 });
      strip.frustumCulled = false;
      this.kit.group.add(strip);
      this.lines.set(owner, (l = { strip, end: new THREE.Vector3(end.x, end.y, end.z), len: 0, scroll: 0, held: true }));
    }
    l.end.set(end.x, end.y, end.z);
    l.held = true;
    this.draw(l, x, z, Math.hypot(end.x - x, end.z - z) < 1e-3 ? 0 : Math.atan2(end.x - x, end.z - z), -1, time);
  }

  /** Every frame, after the holds: a chain not held this frame is reeled into the fist of `at(owner)` and goes. */
  frame(at: (id: number) => { x: number; z: number } | null, time: number, dt: number): void {
    for (const [owner, l] of this.lines) {
      if (l.held) {
        l.held = false;
        continue;
      }
      const o = at(owner);
      if (!o) {
        this.drop(owner);
        continue;
      }
      // Reeled in: the far end comes back along the chain to his fist.
      const face = Math.atan2(l.end.x - o.x, l.end.z - o.z);
      this.draw(l, o.x, o.z, face, Math.max(0, l.len - CHAIN.reel * dt), time);
      if (l.len <= CHAIN.gone) this.drop(owner);
    }
  }

  /** Lays the chain from his fist (at x, z, facing `face`) to its end, or `len` metres toward it (−1: all the way). */
  private draw(l: Line, x: number, z: number, face: number, len: number, time: number): void {
    const fx = Math.sin(face);
    const fz = Math.cos(face);
    // His right fist, a little ahead of him and to his side.
    this.fist.set(x + fx * 0.55 - fz * 0.4, FIST_Y, z + fz * 0.55 + fx * 0.4);
    this.dir.copy(l.end).sub(this.fist);
    const full = this.dir.length();
    this.dir.divideScalar(full || 1);
    const was = l.len;
    l.len = len < 0 ? full : Math.min(full, len);
    // Its links ride with the far end: paid out, they go out with it; reeled in, they come back.
    l.scroll -= l.len - was;
    const head = this.fist.clone().addScaledVector(this.dir, l.len);
    if (len >= 0) l.end.copy(head);
    aimLine(l.strip, head, this.dir, l.len, 0, time);
    const u = l.strip.material.uniforms;
    u.uLen!.value = Math.max(0.01, l.len);
    u.uScroll!.value = l.scroll;
    u.uFade!.value = 1;
    l.strip.visible = l.len > CHAIN.gone;
  }

  private drop(owner: number): void {
    const l = this.lines.get(owner);
    if (!l) return;
    l.strip.removeFromParent();
    l.strip.material.dispose();
    this.lines.delete(owner);
  }

  clear(): void {
    for (const owner of [...this.lines.keys()]) this.drop(owner);
  }

  /** Made up, for vfx/warm.ts: one chain held, so its shader compiles. */
  warm(col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    this.hold(-1, 0, 0, { x: 0, y: SHOT_Y, z: 4 }, col, hex, 0);
  }
}

export const CHAIN_HEIGHTS = { shot: SHOT_Y, body: BODY_Y, pet: PET_Y } as const;
