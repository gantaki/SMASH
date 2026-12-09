import { describe, expect, it } from "vitest";
import { isChampionId, playableChampions, type ChampionId } from "@smash/content";
import { randomChampion } from "./randomPick.ts";

describe("random champion", () => {
  const ids = playableChampions.map((c) => c.id).filter((id): id is ChampionId => isChampionId(id));
  const current = ids[0]!;

  it("never draws the champion already picked", () => {
    for (let i = 0; i < 50; i++) expect(randomChampion(current, () => i / 50)).not.toBe(current);
  });

  it("can draw every other champion", () => {
    const others = ids.filter((id) => id !== current);
    const drawn = new Set(others.map((_, i) => randomChampion(current, () => (i + 0.5) / others.length)));
    expect([...drawn].sort()).toEqual([...others].sort());
  });

  it("stays in the roster at the ends of the roll", () => {
    expect(ids).toContain(randomChampion(current, () => 0));
    expect(ids).toContain(randomChampion(current, () => 0.999999));
  });
});
