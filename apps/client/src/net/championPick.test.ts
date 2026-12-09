import { describe, expect, it } from "vitest";
import { playableChampions, type ChampionId } from "@smash/content";
import { RANDOM_PICK } from "@smash/protocol";
import { championOf, drawChampion, pickedChampion } from "./championPick.ts";

describe("champion pick", () => {
  const roster = playableChampions.map((c) => c.id);

  it("draws every playable champion, and only those, across the roll", () => {
    const drawn = new Set(roster.map((_, i) => drawChampion([], () => (i + 0.5) / roster.length)));
    expect([...drawn].sort()).toEqual([...roster].sort());
    expect(roster).toContain(drawChampion([], () => 0.999999));
  });

  it("leaves out the champions taken while any other is free", () => {
    const taken = roster.slice(1) as ChampionId[];
    for (let i = 0; i < 10; i++) expect(drawChampion(taken, () => i / 10)).toBe(roster[0]);
    expect(roster).toContain(drawChampion(roster as ChampionId[], () => 0.5));
  });

  it("plays a champion pick as it is and draws for the random pick", () => {
    expect(championOf("lune")).toBe("lune");
    expect(roster).toContain(championOf(RANDOM_PICK, () => 0.3));
    expect(pickedChampion(RANDOM_PICK)).toBeNull();
    expect(pickedChampion("lune")?.name).toBe("Lune");
  });
});
