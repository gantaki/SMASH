import { champions } from "@smash/content";
import { describe, expect, it } from "vitest";
import { CODE_VFX, isCodeVfx } from "./codeEffects.ts";

describe("code effects", () => {
  it("every vfx.code in ability data is a known code effect drawn on an event that ability makes", () => {
    const wrong: string[] = [];
    for (const c of Object.values(champions)) {
      for (const base of Object.values(c.abilities)) {
        for (const a of [base, base.ex].filter((x) => x !== undefined)) {
          const id = a.vfx?.code;
          if (id === undefined) continue;
          if (!isCodeVfx(id)) wrong.push(`${a.id}: ${id} is not in CODE_VFX`);
          else if (CODE_VFX[id].event === "blink" && a.kind !== "blink") wrong.push(`${a.id}: ${id} is drawn on a blink, the ability is a ${a.kind}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
