import { describe, expect, it } from "vitest";
import { CHAT_MAX_LENGTH, chatReaches, sanitizeChatPacket, sanitizeChatText } from "./index.ts";

describe("chat", () => {
  it("flattens a message to one trimmed line", () => {
    expect(sanitizeChatText("  hi\n\tthere\u0000 ")).toBe("hi there");
  });

  it("cuts long messages by characters, not UTF-16 units", () => {
    const long = "😀".repeat(CHAT_MAX_LENGTH + 10);
    expect([...sanitizeChatText(long)]).toHaveLength(CHAT_MAX_LENGTH);
  });

  it("accepts both channels and rejects anything else", () => {
    expect(sanitizeChatPacket({ channel: "all", text: " gg " })).toEqual({ channel: "all", text: "gg" });
    expect(sanitizeChatPacket({ channel: "team", text: "push" })).toEqual({ channel: "team", text: "push" });
    expect(sanitizeChatPacket({ channel: "enemy", text: "x" })).toBeNull();
    expect(sanitizeChatPacket({ channel: "all", text: "   " })).toBeNull();
    expect(sanitizeChatPacket({ channel: "all", text: 5 })).toBeNull();
    expect(sanitizeChatPacket("gg")).toBeNull();
    expect(sanitizeChatPacket(null)).toBeNull();
  });

  it("team messages stay on the sender's team", () => {
    expect(chatReaches("all", 0, 1)).toBe(true);
    expect(chatReaches("team", 0, 0)).toBe(true);
    expect(chatReaches("team", 0, 1)).toBe(false);
  });
});
