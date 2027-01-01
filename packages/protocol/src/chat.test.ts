import { describe, expect, it } from "vitest";
import {
  CHAT_BURST,
  CHAT_MAX_LENGTH,
  CHAT_REFILL_MS,
  FALLBACK_PLAYER_NAME,
  PLAYER_NAME_MAX_LENGTH,
  chatReaches,
  createChatLimiter,
  sanitizeChatPacket,
  sanitizeChatText,
  sanitizePlayerName,
} from "./index.ts";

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
    // The spectators have a team channel of their own.
    expect(chatReaches("team", -1, -1)).toBe(true);
    expect(chatReaches("team", -1, 0)).toBe(false);
  });

  it("drops invisible and bidi characters, so a message cannot look blank or reversed", () => {
    expect(sanitizeChatText("‮gg​")).toBe("gg");
    expect(sanitizeChatPacket({ channel: "all", text: "​‍﻿" })).toBeNull();
  });

  it("cleans up a peer's name and never leaves it empty", () => {
    expect(sanitizePlayerName("  Bob\n ")).toBe("Bob");
    expect(sanitizePlayerName({ x: 1 })).toBe(FALLBACK_PLAYER_NAME);
    // Half an emoji alone is text Postgres refuses, and with it the whole match (ADR 0068); a whole one stays.
    expect(sanitizePlayerName("Bob\ud83d")).toBe("Bob");
    expect(sanitizePlayerName("\ude00Bob😀")).toBe("Bob😀");
    expect(sanitizePlayerName("​")).toBe(FALLBACK_PLAYER_NAME);
    expect([...sanitizePlayerName("x".repeat(500))]).toHaveLength(PLAYER_NAME_MAX_LENGTH);
  });

  it("limits a flood to a burst, then one message per refill", () => {
    const limiter = createChatLimiter();
    const sent = Array.from({ length: CHAT_BURST + 3 }, () => limiter.take(0)).filter(Boolean);
    expect(sent).toHaveLength(CHAT_BURST);
    expect(limiter.take(CHAT_REFILL_MS - 1)).toBe(false);
    expect(limiter.take(CHAT_REFILL_MS)).toBe(true);
    expect(limiter.take(CHAT_REFILL_MS)).toBe(false);
  });
});
