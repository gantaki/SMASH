// The chat log on the client: lines in arrival order, and which of them still show while the chat is closed.

import type { ChatChannel } from "@smash/protocol";

/** "me": the local player; "ally" / "foe": everyone else by team; "spec": a spectator of the room. */
export type ChatSide = "me" | "ally" | "foe" | "spec";

export interface ChatLine {
  id: number;
  /** Arrival time, ms (performance.now()). */
  at: number;
  channel: ChatChannel;
  from: string;
  side: ChatSide;
  text: string;
}

/** Lines kept; older ones drop off the top. */
export const CHAT_HISTORY = 50;
/** While the chat is closed a new line stays on screen this long (ms), the last part of it fading out. */
export const CHAT_SHOW_MS = 10_000;
export const CHAT_FADE_MS = 1_500;

export function appendChatLine(lines: readonly ChatLine[], line: ChatLine): ChatLine[] {
  const next = [...lines, line];
  return next.length > CHAT_HISTORY ? next.slice(next.length - CHAT_HISTORY) : next;
}

/** Lines shown while the chat is closed: the recent ones, and whether each is already fading. */
export function recentChatLines(lines: readonly ChatLine[], now: number): { line: ChatLine; fading: boolean }[] {
  return lines
    .filter((l) => now - l.at < CHAT_SHOW_MS)
    .map((line) => ({ line, fading: now - line.at >= CHAT_SHOW_MS - CHAT_FADE_MS }));
}
