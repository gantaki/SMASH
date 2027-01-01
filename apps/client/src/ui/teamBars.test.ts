import { describe, expect, it } from "vitest";
import type { PlayerStats } from "@smash/sim";
import { barRow, type Rate } from "./teamBars.ts";

const player = (over: Partial<PlayerStats>) => ({ basicHits: 0, basicCasts: 0, damage: 0, ...over }) as PlayerStats;
const hits: Rate = { name: "LMB", rate: (p) => [p.basicHits, p.basicCasts] };

describe("the two teams' bars (teamBars.ts)", () => {
  it("makes a team's rate of its hits over its tries, not of its champions' rates", () => {
    const row = barRow(hits, [player({ basicHits: 1, basicCasts: 1 }), player({ basicHits: 0, basicCasts: 9 })], [player({ basicHits: 1, basicCasts: 4 })]);
    expect(row.sides.map((s) => s.text)).toEqual(["10%", "25%"]);
    expect(row.sides.map((s) => s.leads)).toEqual([false, true]);
    expect(row.sides[0].parts.map((p) => [p.text, p.tries, p.share])).toEqual([["100%", "1/1", 1], ["0%", "0/9", 0]]);
  });

  it("keeps a place for a button nobody used, with a dash, and no team ahead", () => {
    const row = barRow(hits, [player({})], [player({})]);
    expect(row.sides.map((s) => [s.text, s.leads])).toEqual([["—", false], ["—", false]]);
    expect(row.sides[0].parts).toEqual([{ weight: 1, share: 0, text: "—", tries: "" }]);
  });

  it("measures both teams against the longer bar, and nothing against nothing", () => {
    const of = { name: "Damage", of: (p: PlayerStats) => p.damage };
    expect(barRow(of, [player({ damage: 30 }), player({ damage: 10 })], [player({ damage: 80 })]).sides.map((s) => s.share)).toEqual([0.5, 1]);
    expect(barRow(of, [player({})], [player({})]).sides.map((s) => [s.share, s.leads])).toEqual([[0, false], [0, false]]);
  });
});
