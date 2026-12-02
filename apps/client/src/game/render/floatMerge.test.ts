import { describe, expect, it } from "vitest";
import { damageText, MERGE_WINDOW, mergeTarget, type Tally } from "./floatMerge.ts";

describe("damage number merging", () => {
  it("adds a blow to the same attacker's number on the same target inside the window", () => {
    const floats: Tally[] = [{ key: "1>2", amount: 4, t: 0.02 }];
    expect(mergeTarget(floats, "1>2")).toBe(floats[0]);
  });

  it("starts a new number once the window has passed", () => {
    expect(mergeTarget([{ key: "1>2", amount: 4, t: MERGE_WINDOW }], "1>2")).toBeUndefined();
  });

  it("keeps other attackers, other targets and keyless numbers apart", () => {
    const floats: Tally[] = [
      { key: "3>2", amount: 4, t: 0 },
      { key: "1>5", amount: 4, t: 0 },
      { amount: 4, t: 0 },
    ];
    expect(mergeTarget(floats, "1>2")).toBeUndefined();
  });

  it("reads the sum rounded, 0 only for a blow that took nothing", () => {
    expect(damageText(4 + 4)).toBe("8");
    expect(damageText(0.2)).toBe("1");
    expect(damageText(3.6 + 3.6)).toBe("7");
    expect(damageText(0)).toBe("0");
  });
});
