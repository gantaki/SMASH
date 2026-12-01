import { champions, type Ability } from "@smash/content";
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
    case "companion":
      return false;
  }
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
      const pet = c.companion?.vfx?.code;
      if (pet !== undefined && !(isCodeVfx(pet) && (CODE_VFX[pet].on as readonly CodeHook[]).includes("companion"))) wrong.push(`${c.id} companion: ${pet} is not a companion's code effect`);
    }
    expect(wrong).toEqual([]);
  });
});
