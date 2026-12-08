import { describe, expect, it } from "vitest";
import { champions, getChampion } from "@smash/content";
import { COUNTER_LOOKS } from "./counterShell.ts";

const counters = (id: string): boolean =>
  Object.values(getChampion(id).abilities).some((a) => [a.kind, a.ex?.kind].some((k) => k === "counter" || k === "fakeOut"));

describe("counter shell", () => {
  it("has a look of its own for every champion with a counter", () => {
    for (const id of Object.keys(champions)) if (counters(id)) expect(COUNTER_LOOKS[id], id).toBeDefined();
  });

  it("gives a look only to a champion with a counter", () => {
    for (const id of Object.keys(COUNTER_LOOKS)) expect(counters(id), id).toBe(true);
  });
});
