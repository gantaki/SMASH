// The player's name: typed in the menu's top bar, kept in this browser, said to the server with every hello.

import { PLAYER_NAME_MAX_LENGTH, sanitizePlayerName } from "@smash/protocol";

const KEY = "smash.name";

/** A name for someone who has not typed one: Player and three digits. */
export const generatedName = (random: () => number = Math.random): string => `Player${Math.floor(random() * 900 + 100)}`;

/** The name kept in this browser, or a fresh one, kept from now on. */
export function loadName(storage: Pick<Storage, "getItem" | "setItem"> | null = safeStorage()): string {
  const kept = storage?.getItem(KEY);
  if (kept && kept.trim()) return sanitizePlayerName(kept);
  const name = generatedName();
  storage?.setItem(KEY, name);
  return name;
}

/** What the field holds, as it may be sent: trimmed, cut to the server's length; empty gives a generated one. */
export function cleanName(raw: string): string {
  const trimmed = [...raw.trim()].slice(0, PLAYER_NAME_MAX_LENGTH).join("");
  return trimmed ? sanitizePlayerName(trimmed) : generatedName();
}

export function saveName(name: string, storage: Pick<Storage, "setItem"> | null = safeStorage()): void {
  storage?.setItem(KEY, name);
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
