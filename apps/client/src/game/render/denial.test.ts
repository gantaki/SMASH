import { describe, expect, it } from "vitest";
import { SOUNDS } from "../../audio/manifest.ts";
import { denialSound, denialText } from "./denial.ts";

describe("a refused press", () => {
  it("distinguishes a cooldown, low energy, a blocking status and an empty drum", () => {
    const cues = (["cooldown", "energy", "blocked", "reload"] as const).map(denialSound);
    expect(cues).toEqual(["denied", "energy_short", "blocked", "drum_empty"]);
    for (const cue of cues) expect(SOUNDS[cue]).toBeDefined();
  });

  it("shows the seconds left, rounded up, never 0", () => {
    expect(denialText("cooldown", 1.42)).toBe("1.5");
    expect(denialText("cooldown", 1.4)).toBe("1.4");
    expect(denialText("cooldown", 0.001)).toBe("0.1");
    expect(denialText("cooldown", 2e-17)).toBe("0.1");
    expect(denialText("cooldown", 12.2)).toBe("13");
    expect(denialText("cooldown", 9.95)).toBe("10");
    expect(denialText("cooldown", 9.85)).toBe("9.9");
  });

  it("names a short bar and an empty drum, and leaves a status to its tag", () => {
    expect(denialText("energy", 0)).toBe("energy");
    expect(denialText("reload", 0)).toBe("reload");
    expect(denialText("blocked", 0)).toBe("");
  });
});
