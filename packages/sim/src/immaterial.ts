// Immaterial frames (ADR 0047): for part of a way out, a champion is not there to be hit. Not a status: they are read
// off the action it is in the middle of (a wind-up, a leap, a dash, a slide) and the ability's ImmaterialSpec, so they
// begin and end with that action, whatever ends it, and snapshots carry them for free.
//
// What they do is said in two places. status.ts counts an immaterial champion as invulnerable (nothing hurts it, no
// debuff, control, shove, pull or catch takes hold: `isInvulnerable`, `isUnstoppable`, `movable`), and combat.ts
// leaves it out of what can be hit (`hittables`), so a shot flies through it instead of being spent on it, and a blow,
// a blast or a ground strike misses it.

import { championList, immaterialOf, inImmaterialFrames, type ImmaterialSpec } from "@smash/content";
import { abilityOf, type CompanionUnit, type Unit } from "./state.ts";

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

/** What a unit's frames are cut from right now: an ability's phase, or (`after`) the time after a wind-up's way. */
export type ImmaterialPhase = ImmaterialSpec["phase"] | "after";

/**
 * The phase whose frames the unit is in right now, or null when it can be hit: `windup` (fading out over a blink's or
 * a switch's wind-up), `travel` (a leap's arc, a dash, a slide) or `after` (coming back after a blink with frames after
 * it, ImmaterialSpec.after). Only a champion has frames, and a double stepping out of it; a leap a jump pad or an ally
 * throws it into has none (it is no ability of its own), and neither has a counter's vault.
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
  const framed = (slot: Parameters<typeof abilityOf>[1], phase: ImmaterialSpec["phase"], elapsed: number, total: number): boolean => {
    const a = abilityOf(u, slot);
    if (phase === "windup" && a?.kind === "blink" && a.spotlight) return total - elapsed <= a.spotlight.hidden + 1e-9;
    const spec = a ? immaterialOf(a) : undefined;
    return !!spec && spec.phase === phase && inImmaterialFrames(spec, elapsed, total);
  };
  if (u.cast && framed(u.cast.slot, "windup", u.cast.total - u.cast.time, u.cast.total)) return "windup";
  // A leap carries its own kind of ability only when it is one (a jump pad's, an ally's throw: `pad`), or a recoil
  // thrown through the air (RecoilAbility.arc).
  const flies = u.leap && !u.leap.pad ? abilityOf(u, u.leap.slot)?.kind : undefined;
  if (u.leap && (flies === "leap" || flies === "recoil") && framed(u.leap.slot, "travel", u.leap.t, u.leap.duration)) return "travel";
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

/** Not there to be hit right now (ADR 0047). */
export const isImmaterial = (u: Unit): boolean => immaterialPhase(u) !== null;
