// What the menu remembers between visits, in this browser: the quick match's format and arenas, and Practice's tab and
// format. Read back with care: whatever is stored may be from an older page.

import { isArenaId, type ArenaId } from "@smash/content";
import { isTeamSize, type TeamSize } from "@smash/protocol";

export type PracticeKind = "bots" | "training";

export interface MenuPrefs {
  quickSize: TeamSize;
  /** The quick match's arenas; empty: any of them. */
  quickArenas: ArenaId[];
  practiceKind: PracticeKind;
  practiceSize: TeamSize;
}

export const DEFAULT_PREFS: MenuPrefs = { quickSize: 1, quickArenas: [], practiceKind: "bots", practiceSize: 1 };

const KEY = "smash.menu";

/** Whatever was stored, each field checked and the bad ones replaced by the defaults. */
export function readPrefs(raw: string | null): MenuPrefs {
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") data = parsed as Record<string, unknown>;
  } catch {
    // Not ours, or broken: the defaults.
  }
  const arenas = Array.isArray(data.quickArenas) ? [...new Set(data.quickArenas.filter((a): a is ArenaId => typeof a === "string" && isArenaId(a)))] : [];
  return {
    quickSize: isTeamSize(data.quickSize) ? data.quickSize : DEFAULT_PREFS.quickSize,
    quickArenas: arenas,
    practiceKind: data.practiceKind === "training" ? "training" : "bots",
    practiceSize: isTeamSize(data.practiceSize) ? data.practiceSize : DEFAULT_PREFS.practiceSize,
  };
}

export function loadPrefs(): MenuPrefs {
  try {
    return readPrefs(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs: MenuPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage refused (private mode, full): remembered for this page only.
  }
}
