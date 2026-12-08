import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, readPrefs } from "./menuPrefs.ts";

describe("menu prefs", () => {
  it("read back what was stored", () => {
    const prefs = { quickSize: 3, quickArenas: ["forge", "frost"], practiceKind: "training", practiceSize: 2 };
    expect(readPrefs(JSON.stringify(prefs))).toEqual(prefs);
  });

  it("replace what is missing, broken or unknown with the defaults", () => {
    expect(readPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(readPrefs("{oops")).toEqual(DEFAULT_PREFS);
    expect(readPrefs(JSON.stringify({ quickSize: 4, quickArenas: ["forge", "nowhere", "forge", 7], practiceKind: "?", practiceSize: "2" }))).toEqual({
      ...DEFAULT_PREFS,
      quickArenas: ["forge"],
    });
  });
});
