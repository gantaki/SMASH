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

/** One line of text: control characters and line breaks become spaces, runs of spaces collapse, the ends are trimmed. */
export function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const flat = raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();
  return [...flat].slice(0, CHAT_MAX_LENGTH).join("").trimEnd();
}

/** Validates an untrusted chat packet from the network; null if it carries nothing to show. */
export function sanitizeChatPacket(raw: unknown): ChatPacket | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.channel !== "all" && r.channel !== "team") return null;
  const text = sanitizeChatText(r.text);
  return text ? { channel: r.channel, text } : null;
}

/** Whether a message on `channel` from a player on `fromTeam` is for a player on `toTeam`. */
export function chatReaches(channel: ChatChannel, fromTeam: 0 | 1, toTeam: 0 | 1): boolean {
  return channel === "all" || fromTeam === toTeam;
}
