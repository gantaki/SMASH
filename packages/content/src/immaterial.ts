import type { Ability, ImmaterialSpec } from "./types.ts";

/** The ability kinds that can have immaterial frames (ImmaterialSpec, ADR 0047), by the phase they are cut from. */
export const IMMATERIAL_PHASES = {
  blink: "windup",
  switch: "windup",
  leap: "travel",
  dash: "travel",
  scurry: "travel",
  recoil: "travel",
} as const satisfies Partial<Record<Ability["kind"], ImmaterialSpec["phase"]>>;

/** The ability's immaterial frames, if it has any. */
export const immaterialOf = (a: Ability): ImmaterialSpec | undefined => ("immaterial" in a ? a.immaterial : undefined);

/**
 * Whether `elapsed` seconds into a phase of `total` seconds fall in the frames `spec` cuts from it: past the first
 * `skipStart` seconds and before the last `skipEnd`. (A tolerance for the fixed tick's sums of 1/60.)
 */
export const inImmaterialFrames = (spec: ImmaterialSpec, elapsed: number, total: number): boolean =>
  elapsed >= spec.skipStart - 1e-9 && total - elapsed >= spec.skipEnd - 1e-9 && total - spec.skipStart - spec.skipEnd > 1e-9;

/**
 * The longest the frames last, in seconds: the phase's full length less both ends. A shorter dash or slide (one aimed
 * closer) has less. For a blink or a switch the phase is its wind-up.
 */
export function immaterialTime(a: Ability): number {
  const spec = immaterialOf(a);
  if (!spec) return 0;
  const phase = spec.phase === "windup" ? (a.castTime ?? 0) : "duration" in a ? a.duration : 0;
  return Math.max(0, phase - spec.skipStart - spec.skipEnd);
}
