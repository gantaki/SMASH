import { describe, expect, it } from "vitest";
import { CHAT_FADE_MS, CHAT_HISTORY, CHAT_SHOW_MS, appendChatLine, recentChatLines, type ChatLine } from "./chatLog.ts";

const line = (id: number, at = 0): ChatLine => ({ id, at, channel: "all", from: "A", side: "me", text: `m${id}` });

describe("chat log", () => {
  it("keeps only the latest lines", () => {
    let lines: ChatLine[] = [];
    for (let i = 0; i < CHAT_HISTORY + 5; i++) lines = appendChatLine(lines, line(i));
    expect(lines).toHaveLength(CHAT_HISTORY);
    expect(lines[0]!.id).toBe(5);
    expect(lines.at(-1)!.id).toBe(CHAT_HISTORY + 4);
  });

  it("shows recent lines while closed, fading the oldest out", () => {
    const lines = [line(1, 0), line(2, 5_000)];
    expect(recentChatLines(lines, 1_000).map((r) => r.fading)).toEqual([false, false]);
    const late = CHAT_SHOW_MS - CHAT_FADE_MS + 1;
    expect(recentChatLines(lines, late).map((r) => r.fading)).toEqual([true, false]);
    expect(recentChatLines(lines, CHAT_SHOW_MS).map((r) => r.line.id)).toEqual([2]);
  });
});
