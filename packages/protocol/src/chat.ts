// In-match text chat between players. Names are never sent: the receiver labels a line by the peer it came from,
// so nobody can post under someone else's name.

/** "all": everyone in the match. "team": the sender's team only; it is never sent to a peer on the other team. */
export type ChatChannel = "all" | "team";

export const CHAT_CHANNELS: readonly ChatChannel[] = ["all", "team"];

/** Longest message, in characters, after cleanup. */
export const CHAT_MAX_LENGTH = 200;

export interface ChatPacket {
  channel: ChatChannel;
  text: string;
}

/** Longest player name shown in the chat, in characters. */
export const PLAYER_NAME_MAX_LENGTH = 24;
/** Shown for a peer whose name is missing or empty after cleanup. */
export const FALLBACK_PLAYER_NAME = "Opponent";

/** Chat flood guard: a player may send this many messages at once, then one more every CHAT_REFILL_MS. */
export const CHAT_BURST = 5;
export const CHAT_REFILL_MS = 800;

/** Control characters (C0, C1) and line breaks: become spaces. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;
/** Invisible characters (zero-width, bidi overrides and isolates, word joiners, BOM): removed. */
const INVISIBLE = /[­؜᠎​-‏‪-‮⁠-⁯﻿]/g;
/** Half of a two-unit character, alone: text no database or JSON reader has to take. */
const HALF = /\p{Surrogate}/gu;

/** One line of visible text, cut to `max` characters: invisible characters go, control characters and line breaks
 * become spaces, runs of spaces collapse, the ends are trimmed. */
export function sanitizeChatText(raw: unknown, max = CHAT_MAX_LENGTH): string {
  if (typeof raw !== "string") return "";
  const flat = raw.replace(HALF, "").replace(INVISIBLE, "").replace(CONTROL, " ").replace(/\s+/g, " ").trim();
  return [...flat].slice(0, max).join("").trimEnd();
}

/** A peer's self-chosen name, cleaned up like chat text; never empty. */
export function sanitizePlayerName(raw: unknown): string {
  return sanitizeChatText(raw, PLAYER_NAME_MAX_LENGTH) || FALLBACK_PLAYER_NAME;
}

/** Token bucket against chat floods. `now` is in ms; take() says whether one more message may go through. */
export function createChatLimiter(burst = CHAT_BURST, refillMs = CHAT_REFILL_MS) {
  let tokens = burst;
  let last: number | null = null;
  return {
    take(now: number): boolean {
      if (last !== null) tokens = Math.min(burst, tokens + Math.max(0, now - last) / refillMs);
      last = now;
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
  };
}

/** Validates an untrusted chat packet from the network; null if it carries nothing to show. */
export function sanitizeChatPacket(raw: unknown): ChatPacket | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.channel !== "all" && r.channel !== "team") return null;
  const text = sanitizeChatText(r.text);
  return text ? { channel: r.channel, text } : null;
}

/** Whether a message on `channel` from a player on `fromTeam` is for a player on `toTeam` (-1: the spectators). */
export function chatReaches(channel: ChatChannel, fromTeam: 0 | 1 | -1, toTeam: 0 | 1 | -1): boolean {
  return channel === "all" || fromTeam === toTeam;
}
