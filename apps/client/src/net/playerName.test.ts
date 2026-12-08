import { describe, expect, it } from "vitest";
import { PLAYER_NAME_MAX_LENGTH } from "@smash/protocol";
import { cleanName, generatedName, loadName } from "./playerName.ts";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("player name", () => {
  it("keeps the first generated name, and the one typed after", () => {
    const s = memory();
    const first = loadName(s);
    expect(first).toMatch(/^Player\d{3}$/);
    expect(loadName(s)).toBe(first);
    s.setItem("smash.name", "  Sasha ");
    expect(loadName(s)).toBe("Sasha");
  });

  it("still gives a name where the browser refuses to keep one", () => {
    const refusing = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(loadName(refusing)).toMatch(/^Player\d{3}$/);
  });

  it("cleans what is typed: trimmed, cut to the server's length, a generated one for nothing", () => {
    expect(cleanName("  Kostya  ")).toBe("Kostya");
    expect([...cleanName("x".repeat(80))]).toHaveLength(PLAYER_NAME_MAX_LENGTH);
    expect(cleanName("   ")).toMatch(/^Player\d{3}$/);
    expect(generatedName(() => 0)).toBe("Player100");
  });
});
