// How Rosmar's Anchor lies, stands and flies (presentation only): the one place that says which way it points and where
// its eye (the ring at the top of its shank) is, so the model (CompanionView in Units.ts) and the chain on his harpoon
// (vfx/haul/index.ts) agree on where the chain is made fast. It never spins about its own shank: thrown (R) it flies
// crown first, the half ring of its arms leading; whirled before the throw it goes round on its chain by the eye,
// crown out. Lying on the floor it stands on its crown, held on the harpoon's line too (the chain on its eye, up at the
// top); swung round him it is tipped flat as it is lifted off and flies crown outward of the circle, the chain on its
// eye.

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
export const STAND_Y = MID_Y * ANCHOR_SCALE;
const FLY_Y = 0.5;
const WHIRL_Y = 2;
/** Laid flat, crown ahead of where it points (radians about its own x). */
const FLAT = -Math.PI / 2;
/** How long it takes, as the swing starts, to be tipped flat off its crown (s). */
const TIP_OVER = 0.12;
/** Turns it is whirled through over the throw's wind-up. */
const WHIRL_TURNS = 1;

/** Who holds it on his line: where he is drawn. */
export interface AnchorLine {
  x: number;
  z: number;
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

/**
 * Its lay this frame, from what it is doing (`mode`, `modeTime`: the throw's wind-up left; `flight`: the swing, how far
 * through) where it is drawn (x, z, facing `face`: the way it is thrown, while thrown) and the line that holds it.
 */
export function anchorLay(
  c: { mode: string; modeTime: number; flight: { t: number; duration: number } | null },
  x: number,
  z: number,
  face: number,
  line: AnchorLine | null,
): AnchorLay {
  if (line && c.mode === "fling" && c.flight) {
    // Swung round him: tipped flat off its crown as it is lifted, then crown out of the circle, the chain on its eye.
    const k = ease(Math.min(1, (c.flight.t * c.flight.duration) / TIP_OVER));
    return { yaw: Math.atan2(x - line.x, z - line.z), tip: FLAT * k, x, y: STAND_Y + (FLY_Y - STAND_Y) * k, z };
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
 * The line it is swung on this frame, if it is: round its owner where he is drawn (by `pos`), or round the sim's pivot
 * should he be gone from the list. Held by the line before the swing, it lies as it did: no line to lay it by.
 */
export function anchorLine(units: readonly Unit[], c: CompanionUnit, pos: (u: Unit) => { x: number; z: number }): AnchorLine | null {
  if (c.mode !== "fling" || !c.flight) return null;
  const owner = units.find((o) => o.id === c.owner);
  if (owner && owner.kind === "champion" && owner.yank && owner.yank.pet === c.id) return pos(owner);
  return { x: c.flight.px, z: c.flight.pz };
}
