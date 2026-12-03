import { expect, it } from "vitest";
import { ARENA_IDS } from "@smash/content";
import { ARENA_LOOKS } from "./arenaLook.ts";
import { turnedView } from "./turnedView.ts";

it("turns the view for team 1 only, and never on an arena built to be seen from one side", () => {
  for (const id of ARENA_IDS) {
    const look = ARENA_LOOKS[id];
    expect(turnedView(0, look), id).toBe(false);
    expect(turnedView(1, look), id).toBe(!look.cameraKeep);
  }
  expect(ARENA_IDS.some((id) => turnedView(1, ARENA_LOOKS[id]))).toBe(true);
});
