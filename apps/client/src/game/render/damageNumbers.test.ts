import { describe, expect, it } from "vitest";
import { showsDamageNumber } from "./damageNumbers.ts";

describe("damage numbers", () => {
  it("show the viewer's own blows and the ones it takes, not a blow between two others", () => {
    expect(showsDamageNumber({ source: 1, target: 4 }, 1)).toBe(true);
    expect(showsDamageNumber({ source: 4, target: 1 }, 1)).toBe(true);
    expect(showsDamageNumber({ source: 2, target: 4 }, 1)).toBe(false);
    expect(showsDamageNumber({ source: 4, target: 2 }, 1)).toBe(false);
    // A sudden-death tick or a rift (no source) on someone else.
    expect(showsDamageNumber({ source: -1, target: 2 }, 1)).toBe(false);
  });

  it("show a blow on the viewer's own companion", () => {
    expect(showsDamageNumber({ source: 4, target: 9 }, 1, 1)).toBe(true);
    expect(showsDamageNumber({ source: 4, target: 9 }, 1, 2)).toBe(false);
  });

  it("show every blow with no viewer", () => {
    expect(showsDamageNumber({ source: 2, target: 4 }, null)).toBe(true);
  });
});
