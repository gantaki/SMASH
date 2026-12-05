// How Haul's Anchor lies, stands and flies (presentation only): the one place that says which way it points and where
// its eye (the ring at the top of its shank) is, so the model (CompanionView in Units.ts) and the chain on his harpoon
// (vfx/haul/index.ts) agree on where the chain is made fast. It never spins about its own shank: thrown (R) it flies
// crown first, the half ring of its arms leading; whirled before the throw it goes round on its chain by the eye,
// crown out; held on the harpoon's line it is pulled over by the eye toward him, and swung round him it flies crown
// outward of the circle, the chain on its eye.

import { anchor } from "@smash/content";
import type { CompanionUnit, Unit } from "@smash/sim";

/** The model's measures, in its own frame before its scale (Units.ts): the shank stands on +y, the crown at the bottom. */
export const ANCHOR_SCALE = 1.25;
/** Height of its middle (where it is held at its place when it flies) and of its eye, in its own frame. */
const MID_Y = 0.84;
const EYE_Y = 1.54;
/** From its middle to its eye, scaled (m). */
const MID_TO_EYE = (EYE_Y - MID_Y) * ANCHOR_SCALE;
/** Its middle's height standing on its crown, and flying (hip high), and whirled overhead (m). */
const STAND_Y = MID_Y * ANCHOR_SCALE;
const FLY_Y = 0.5;
const WHIRL_Y = 2;
/** Laid flat, crown ahead of where it points (radians about its own x). */
const FLAT = -Math.PI / 2;
/** How much of the harpoon's latch it takes to be pulled over flat toward him. */
const PULLED_OVER = 0.6;
/** Turns it is whirled through over the throw's wind-up. */
const WHIRL_TURNS = 1;

/** Who holds it on his line: where he is drawn, and how far the latch has got (0 caught .. 1, and 1 while swung). */
export interface AnchorLine {
  x: number;
  z: number;
  latch: number;
}

/** Where it points (`yaw`: its crown's way about the vertical, 0 = +z), how far it is tipped from standing, its middle. */
export interface AnchorLay {
  yaw: number;
  tip: number;
  x: number;
  y: number;
  z: number;
}

const ease = (k: number): number => 1 - (1 - k) * (1 - k);
const turnTo = (from: number, to: number, k: number): number => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + d * k;
};

/**
 * Its lay this frame, from what it is doing (`mode`, `modeTime`: the throw's wind-up left) where it is drawn (x, z,
 * facing `face`: the way it is thrown, while thrown) and the line that holds it, if one does.
 */
export function anchorLay(c: { mode: string; modeTime: number }, x: number, z: number, face: number, line: AnchorLine | null): AnchorLay {
  if (line && c.mode === "fling") {
    // Swung round him: crown out of the circle, the chain on its eye toward him.
    return { yaw: Math.atan2(x - line.x, z - line.z), tip: FLAT, x, y: FLY_Y, z };
  }
  if (line) {
    // Caught on the line: pulled over by its eye toward him, then lifted off the floor for the swing.
    const k = ease(Math.min(1, Math.max(0, line.latch) / PULLED_OVER));
    const out = Math.atan2(x - line.x, z - line.z);
    return { yaw: turnTo(face, out, k), tip: FLAT * k, x, y: STAND_Y + (FLY_Y - STAND_Y) * k, z };
  }
  if (c.mode === "roll" && c.modeTime > 0) {
    // Whirled on its chain by the eye, crown out, once round, so that it ends pointing the way it is thrown with its
    // middle where it starts its flight.
    const windup = anchor.command.kind === "roll" ? anchor.command.windup : 1;
    const a = face - Math.PI * 2 * WHIRL_TURNS * Math.min(1, c.modeTime / windup);
    const ex = x - Math.sin(face) * MID_TO_EYE;
    const ez = z - Math.cos(face) * MID_TO_EYE;
    return { yaw: a, tip: FLAT, x: ex + Math.sin(a) * MID_TO_EYE, y: WHIRL_Y, z: ez + Math.cos(a) * MID_TO_EYE };
  }
  if (c.mode === "roll") return { yaw: face, tip: FLAT, x, y: FLY_Y, z };
  // Lying as cover: stood on its crown.
  return { yaw: face, tip: 0, x, y: STAND_Y, z };
}

/** Where its eye is for a lay (the chain is made fast there). */
export function anchorEye(l: AnchorLay): { x: number; y: number; z: number } {
  // Its shank's way up, tipped by `tip` about its own x and turned by `yaw`.
  const s = Math.sin(l.tip);
  return { x: l.x + MID_TO_EYE * s * Math.sin(l.yaw), y: l.y + MID_TO_EYE * Math.cos(l.tip), z: l.z + MID_TO_EYE * s * Math.cos(l.yaw) };
}

/** Where the model's own origin goes for a lay (its middle is MID_Y up its shank). */
export function anchorOrigin(l: AnchorLay): { x: number; y: number; z: number } {
  const h = MID_Y * ANCHOR_SCALE;
  const s = Math.sin(l.tip);
  return { x: l.x - h * s * Math.sin(l.yaw), y: l.y - h * Math.cos(l.tip), z: l.z - h * s * Math.cos(l.yaw) };
}

/**
 * The line that holds companion `c` this frame, if one does: its owner's harpoon latched on it (where he is drawn, by
 * `pos`), or the circle it is swung on (from the sim's pivot, should he be gone from the list).
 */
export function anchorLine(units: readonly Unit[], c: CompanionUnit, pos: (u: Unit) => { x: number; z: number }): AnchorLine | null {
  const owner = units.find((o) => o.id === c.owner);
  if (owner && owner.kind === "champion" && owner.yank && owner.yank.pet === c.id) {
    const p = pos(owner);
    const y = owner.yank;
    return { x: p.x, z: p.z, latch: y.spin || y.total <= 0 ? 1 : 1 - y.time / y.total };
  }
  if (c.mode === "fling" && c.flight) return { x: c.flight.px, z: c.flight.pz, latch: 1 };
  return null;
}
