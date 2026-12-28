// Out of reach: a champion that is not there to be hit. Two ways, one rule:
//  - in the air of a jump, from the take-off to the landing (ADR 0067), whatever threw it there: read off the jump itself
//    (`isJumping` in state.ts), so a new kind of jump needs nothing here;
//  - immaterial (ADR 0047): for a moment of a blink's wind-up, of a dash or a slide, read off the action it is in the
//    middle of and the ability's ImmaterialSpec.
// Neither is a status: they begin and end with the action, whatever ends it, and snapshots carry them for free. An
// immune champion (the `invulnerable` status, a brace) is another thing: it stands there, and a shot is spent on it.
//
// What they do is said in two places. status.ts counts such a champion as invulnerable (nothing hurts it, no debuff,
// control, shove, pull or catch takes hold: `isInvulnerable`, `isUnstoppable`, `movable`), and combat.ts leaves it out of
// what can be hit (`hittables`), so a shot flies through it instead of being spent on it, and a blow, a blast or a
// ground strike misses it.

import { championList, immaterialOf, inImmaterialFrames, type ImmaterialSpec } from "@smash/content";
import { abilityOf, isJumping, type CompanionUnit, type Unit } from "./state.ts";

/** By companion id: the frames of a split double's step (its owner's command's) and how long the step is. */
let splitSteps: Map<string, { spec: ImmaterialSpec; time: number }> | null = null;

function splitStep(c: CompanionUnit): { spec: ImmaterialSpec; time: number } | undefined {
  if (!splitSteps) {
    splitSteps = new Map();
    for (const ch of championList) {
      const cmd = ch.companion?.command;
      const a = ch.abilities.companion;
      const spec = a ? immaterialOf(a) : undefined;
      if (cmd?.kind === "double" && cmd.split && spec) splitSteps.set(ch.companion!.id, { spec, time: cmd.split.time });
    }
  }
  return splitSteps.get(c.def);
}

/** Why a unit is out of reach right now: in the `air`, in an ability's phase, or in the time `after` a wind-up's way. */
export type ImmaterialPhase = ImmaterialSpec["phase"] | "after" | "air";

/**
 * Why the unit is out of reach right now, or null when it can be hit: `air` (a jump, its own, a jump pad's or an ally's
 * throw), `windup` (fading out over a blink's or a switch's wind-up), `travel` (a dash, a slide) or `after` (coming back
 * after a blink with frames after it, ImmaterialSpec.after). Only a champion, and a double stepping out of it.
 */
export function immaterialPhase(u: Unit): ImmaterialPhase | null {
  if (u.dead || u.inside >= 0) return null;
  if (u.kind === "companion") {
    // A double stepping apart from its owner (the `double` command's `split`) has the owner's frames of that step:
    // which of the two a shot passes through must not tell which one is real.
    const step = u.mode === "split" ? splitStep(u) : undefined;
    return step && inImmaterialFrames(step.spec, step.time - u.modeTime, step.time) ? "travel" : null;
  }
  if (u.kind !== "champion") return null;
  if (isJumping(u)) return "air";
  const framed = (slot: Parameters<typeof abilityOf>[1], phase: ImmaterialSpec["phase"], elapsed: number, total: number): boolean => {
    const a = abilityOf(u, slot);
    if (phase === "windup" && a?.kind === "blink" && a.spotlight) return total - elapsed <= a.spotlight.hidden + 1e-9;
    const spec = a ? immaterialOf(a) : undefined;
    return !!spec && spec.phase === phase && inImmaterialFrames(spec, elapsed, total);
  };
  if (u.cast && framed(u.cast.slot, "windup", u.cast.total - u.cast.time, u.cast.total)) return "windup";
  if (u.dash && framed(u.dash.slot, "travel", u.dash.total - u.dash.time, u.dash.total)) return "travel";
  if (u.scurry) {
    // Carried on through its companion's well (ScurryAbility.companionCarry), a slide has more time left than its
    // `total` held: its start is behind it, and its end is `time` away.
    const S = u.scurry;
    const elapsed = S.carried ? S.total : S.total - S.time;
    if (framed(S.slot, "travel", elapsed, elapsed + S.time)) return "travel";
  }
  // Coming back after a blink (ImmaterialSpec.after): its time is held on the champion, not on an action.
  const back = u.reappear ? abilityOf(u, u.reappear.slot) : undefined;
  if (back && immaterialOf(back)?.after) return "after";
  return null;
}

/** Not there to be hit right now: in the air (ADR 0067) or in its immaterial frames (ADR 0047). */
export const isImmaterial = (u: Unit): boolean => immaterialPhase(u) !== null;
