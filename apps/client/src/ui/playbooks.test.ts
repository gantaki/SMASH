import { expect, it } from "vitest";
import { getChampion, playableChampions, worksWith } from "@smash/content";
import { playbooks } from "./playbooks.ts";

it("gives every playable champion two different plays with real buttons and a verified R interaction", () => {
  expect(Object.keys(playbooks).sort()).toEqual(playableChampions.map(c => c.id).sort());
  for (const [id, { pair, companion }] of Object.entries(playbooks)) {
    const c = getChampion(id);
    expect(c.abilities[pair[0]], id).toBeDefined();
    expect(c.abilities[pair[1]], id).toBeDefined();
    expect(pair[0], id).not.toBe(pair[1]);
    expect(worksWith(c, "companion"), id).toContain(companion[0]);
  }
});
