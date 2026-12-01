import { describe, expect, it } from "vitest";
import { denialText } from "./denial.ts";

describe("a refused press", () => {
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
