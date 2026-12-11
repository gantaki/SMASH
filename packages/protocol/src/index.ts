// @smash/protocol: messages between the client and the server (server.ts, ADR 0051), and between the two players of
// a P2P room (net.ts, ADR 0003). JSON for now.

/** Bumped when a client and a server of two builds could not play together. */
export const PROTOCOL_VERSION = 14;
export const DEFAULT_SERVER_PORT = 2567;

/** Room codes avoid look-alike characters (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 4;

export const isRoomCode = (s: string): boolean =>
  s.length === ROOM_CODE_LENGTH && [...s].every((ch) => ROOM_CODE_ALPHABET.includes(ch));

export type PlayerId = string;

export const encode = (msg: unknown): string => JSON.stringify(msg);

/** Parses a message; returns null if it is not an object with a string `t`. Fields are validated by the receiver. */
export function decode<T extends { t: string }>(raw: string): T | null {
  try {
    const v: unknown = JSON.parse(raw);
    return typeof v === "object" && v !== null && typeof (v as { t?: unknown }).t === "string" ? (v as T) : null;
  } catch {
    return null;
  }
}

export * from "./chat.ts";
export * from "./inputPacket.ts";
export * from "./lobby.ts";
export * from "./net.ts";
export * from "./server.ts";

