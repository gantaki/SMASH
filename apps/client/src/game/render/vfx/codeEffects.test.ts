import { champions, type Ability, type CompanionDef } from "@smash/content";
import { describe, expect, it } from "vitest";
import { CODE_VFX, isCodeVfx, type CodeHook } from "./codeEffects.ts";

/** Whether ability `a` makes the event a code effect's hook is drawn on. */
function makes(a: Ability, hook: CodeHook): boolean {
  switch (hook) {
    case "cast":
      return (a.castTime ?? 0) > 0;
    case "flight":
    case "hit":
      return a.kind === "projectile";
    case "blink":
      return a.kind === "blink";
    // A nova of its own, or the blast its EX blink arrives in.
    case "nova":
      return a.kind === "nova" || (a.kind === "blink" && (!!a.arrival || (a.ex?.kind === "blink" && !!a.ex.arrival)));
    case "shield":
      return a.kind === "nova" && !!a.self?.some((s) => s.id === "shield");
    case "guard":
      return a.kind === "buff" && a.status.some((s) => s.id === "guard");
    // A buff's shield, or every shield a champion gives (Big Gulp's allies', with his other shields).
    case "shell":
      return (a.kind === "buff" && a.status.some((s) => s.id === "shield")) || (a.kind === "gulp" && a.allyRelease.some((s) => s.id === "shield"));
    case "smash":
      return a.kind === "smash";
    case "wall":
      return a.kind === "wall";
    case "dash":
      return a.kind === "dash";
    case "brace":
      return a.kind === "brace";
    case "fault":
      return a.kind === "faultLine";
    case "ring":
      return a.kind === "ring";
    case "kit":
      return true;
    case "clock":
      return a.kind === "groundAoe";
    // A line to draw: a hook's, a tether's, a tongue's (thrown as a hook).
    case "chain":
      return a.kind === "projectile" && (!!a.hook || !!a.tether || !!a.tongue);
    case "companion":
    case "roll":
      return false;
  }
}

/** Whether companion `c` has what a code effect's hook is drawn on: its body (every companion has one), a roll command. */
function petMakes(c: CompanionDef, hook: CodeHook): boolean {
  return hook === "companion" || hook === "kit" || (hook === "roll" && c.command.kind === "roll");
}

describe("code effects", () => {
  it("every vfx.code in ability data is a known code effect, each of its hooks on an event that ability makes", () => {
    const wrong: string[] = [];
    for (const c of Object.values(champions)) {
      for (const base of Object.values(c.abilities)) {
        for (const a of [base, base.ex].filter((x) => x !== undefined)) {
          const id = a.vfx?.code;
          if (id === undefined) continue;
          if (!isCodeVfx(id)) wrong.push(`${a.id}: ${id} is not in CODE_VFX`);
          else for (const hook of CODE_VFX[id].on) if (!makes(a, hook)) wrong.push(`${a.id}: ${id} draws on ${hook}, which a ${a.kind} does not make`);
        }
      }
      const def = c.companion;
      const pet = def?.vfx?.code;
      if (def && pet !== undefined) {
        if (!isCodeVfx(pet)) wrong.push(`${c.id} companion: ${pet} is not in CODE_VFX`);
        else for (const hook of CODE_VFX[pet].on) if (!petMakes(def, hook) && !["flight"].includes(hook)) wrong.push(`${c.id} companion: ${pet} draws on ${hook}, which its companion does not make`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
