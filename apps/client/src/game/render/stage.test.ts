import { expect, it } from "vitest";
import { stageRatio } from "./stage.ts";

it("caps only high-density buffers in lightweight mode", () => {
  expect(stageRatio(3, false)).toBe(2);
  expect(stageRatio(2, true)).toBe(1.5);
  expect(stageRatio(1.25, true)).toBe(1.25);
});
