import { describe, expect, it } from "vitest";
import { hasTitle, mastery, masteryLevel, masteryXp } from "./mastery.ts";

describe("mastery", () => {
  it("counts rounds and wins, half of it against bots", () => {
    expect(masteryXp({ vs: "players", rounds: 4, wins: 1 })).toBe(60);
    expect(masteryXp({ vs: "bots", rounds: 4, wins: 1 })).toBe(30);
    expect(masteryXp({ vs: "players", rounds: 0, wins: 0 })).toBe(0);
  });

  it("starts at 1, and the first match won gives the second level", () => {
    expect(masteryLevel(0)).toEqual({ level: 1, have: 0, need: 50 });
    expect(masteryLevel(49).level).toBe(1);
    expect(masteryLevel(masteryXp({ vs: "players", rounds: 3, wins: 1 }))).toEqual({ level: 2, have: 0, need: 65 });
  });

  it("each level takes more than the last, and the twentieth is the last, with the title", () => {
    let xp = 0;
    let before = 0;
    for (let level = 1; level < mastery.levels; level++) {
      const at = masteryLevel(xp);
      expect(at).toMatchObject({ level, have: 0 });
      expect(at.need).toBeGreaterThan(before);
      expect(hasTitle(at.level)).toBe(false);
      before = at.need;
      xp += at.need;
    }
    expect(masteryLevel(xp)).toEqual({ level: 20, have: 0, need: 0 });
    expect(masteryLevel(xp - 1).level).toBe(19);
    expect(masteryLevel(xp * 9).level).toBe(20);
    expect(hasTitle(masteryLevel(xp).level)).toBe(true);
    // The title is some weeks of playing one champion, not an evening and not a year: 55 is a usual match.
    expect(xp / 55).toBeGreaterThan(40);
    expect(xp / 55).toBeLessThan(90);
  });

  it("nobody known has no title", () => {
    expect([hasTitle(null), hasTitle(undefined)]).toEqual([false, false]);
  });
});
