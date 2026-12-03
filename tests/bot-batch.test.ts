import { playableChampions } from "@smash/content";
import { runBotMatch } from "@smash/sim";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@smash/sim", () => ({ runBotMatch: vi.fn() }));

const originalArgv = process.argv;
afterEach(() => {
  process.argv = originalArgv;
  vi.restoreAllMocks();
});

async function runBatch(matches: number, champion = "all") {
  vi.resetModules();
  process.argv = ["node", "bot-batch", String(matches), "hard", champion, "forge"];
  vi.spyOn(console, "log").mockImplementation(() => {});
  const table = vi.spyOn(console, "table").mockImplementation(() => {});
  const run = vi.mocked(runBotMatch).mockClear().mockReturnValue({
    winner: 0, score: [2, 0], roundTimes: [10], suddenDeathRounds: 0, damage: [0, 0, 0],
    slams: 0, bumps: 0, ticks: 1, events: {},
  });
  await import("../scripts/bot-batch.ts");
  return { games: run.mock.calls.map(([opts]) => opts), tables: table.mock.calls.map(([rows]) => rows) };
}

it("plays every disjoint 2v2 pairing from both sides on each seed, including an odd batch size", async () => {
  const { games, tables } = await runBatch(3);
  const teams = games.filter((g) => g.champions.length === 4);
  const n = playableChampions.length;
  const pairingCount = n * (n - 1) * (n - 2) * (n - 3) / 8; // Choose four heroes, then one of three team splits.
  expect(teams).toHaveLength(4 * pairingCount);
  expect(tables).toHaveLength(2);
  expect(tables[1]).toHaveLength(pairingCount);
  const seen = new Set<string>();
  for (let i = 0; i < teams.length; i += 4) {
    const first = teams[i]!;
    const [a, b, c, d] = first.champions;
    expect(new Set(first.champions).size).toBe(4);
    seen.add([[a, c].sort().join("+"), [b, d].sort().join("+")].sort().join(" vs "));
    expect(first).toMatchObject({ arena: "forge", difficulty: "hard" });
    expect(teams[i + 1]).toEqual({ ...first, champions: [b, a, d, c] });
    const nextSeed = teams[i + 2]!.seed;
    expect(nextSeed).not.toBe(first.seed);
    expect(teams[i + 2]).toEqual({ ...first, seed: nextSeed });
    expect(teams[i + 3]).toEqual({ ...teams[i + 1], seed: nextSeed });
    expect(tables[1][i / 4]).toMatchObject({ "win A": "50%", unfinished: 0 });
  }
  expect(seen.size).toBe(pairingCount);
});

it("keeps a single-champion batch focused on that champion's duels", async () => {
  const { games, tables } = await runBatch(1, "quill");
  expect(tables).toHaveLength(1);
  expect(games).toHaveLength(playableChampions.length);
  expect(games.every((g) => g.champions.length === 2 && g.champions.includes("quill"))).toBe(true);
});
