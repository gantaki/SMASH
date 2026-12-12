// The player's settings: what a player may set about how the game runs on their machine. Presentation only: nothing
// here reaches the sim, and two players in one match may have different settings (ADR 0026).
//
// A setting is one row of SETTINGS: its default, its text in the settings panel and, where it has one, the name it
// answers to in the page's address (`?bloom=1`). The store keeps the values in the browser, lets an address override
// them for the visit, and tells whoever listens when one changes. To add a setting: a field in `Settings`, a row in
// SETTINGS (its `section` is the panel's tab), and a reader where it takes effect (`settings.subscribe`); the panel
// draws it by itself: a switch for a yes-or-no setting, a slider for a level (a number from 0 to 1), a row of buttons
// for a choice (a row with `options`).

import { tKey } from "../i18n/t.ts";

export interface Settings {
  /** Light bleeds from what glows: fire, lanterns, the orb, spells (render/post/Bloom.ts). */
  bloom: boolean;
  /** Cap high DPI rendering and skip ambient snow, embers and frost mist. */
  economy: boolean;
  /** A readout in the corner of the fight: frames a second, the time a frame takes, draw calls. */
  perf: boolean;
  /** A readout in the corner of an online fight: ping, snapshots and inputs a second, what is late or held (game/NetMeter.ts). */
  netStats: boolean;
  /** A stun, a sleep, a blind and the like on your champion tint the edge of the screen, and some sway the camera (render/screenLooks.ts). */
  statusScreen: boolean;
  /** Everything the game plays, the music too (audio/AudioEngine.ts): the speaker buttons and the M key. */
  sound: boolean;
  /** Levels, 0..1 (audio/AudioEngine.ts): everything the game plays; under it the world's sounds and the round's cues, the voices (champions and announcer), the music (the N key takes it to nothing and back). */
  volume: number;
  effectsVolume: number;
  voiceVolume: number;
  musicVolume: number;
  /** Which voice calls the match, or none (audio/voice/announcer.ts, ADR 0042). */
  announcer: "male" | "female" | "off";
}

export type SettingKey = keyof Settings;

/** The settings panel's tabs that hold settings, in the order of the panel (ui/Settings.tsx adds the Controls tab). */
export const SECTIONS = ["General", "Graphics", "Audio"] as const;

export interface SettingRow<K extends SettingKey = SettingKey> {
  key: K;
  /** The panel's tab it is on. */
  section: (typeof SECTIONS)[number];
  /** English, marked for translation (i18n/t.ts): the panel shows it through `t`. One short line: the panel is narrow. */
  label: string;
  hint: string;
  default: Settings[K];
  /** The name in the page's address that overrides it for this visit: `?name=1`, `?name=0`. */
  query?: string;
  /** A choice: the values it may take, each with its text in the panel (English, marked for translation). */
  options?: readonly { value: string; label: string }[];
  /** A level's switch, drawn as a speaker beside its slider (the "Sound" switch beside the master volume). */
  mute?: SettingKey;
  /** Not drawn as a row of its own: drawn as another row's `mute`. */
  inRow?: boolean;
}

export const SETTINGS: readonly SettingRow[] = [
  { key: "perf", section: "General", label: tKey("Frame time"), hint: tKey("Frames a second and a frame's cost, in a corner."), default: false, query: "perf" },
  { key: "netStats", section: "General", label: tKey("Network stats"), hint: tKey("Ping and the link's health in an online fight."), default: false, query: "net" },
  { key: "bloom", section: "Graphics", label: tKey("Bloom"), hint: tKey("Fire and spells glow. Costs a little on weak graphics."), default: false, query: "bloom" },
  { key: "statusScreen", section: "Graphics", label: tKey("Status on screen"), hint: tKey("A stun or a blind on you tints the screen's edge."), default: true, query: "statusfx" },
  { key: "economy", section: "Graphics", label: tKey("Lightweight graphics"), hint: tKey("Reduces scenery particles and limits 3D resolution on high-density screens."), default: false, query: "economy" },
  { key: "sound", section: "Audio", label: tKey("Sound"), hint: tKey("Turns off everything the game plays, the music too. Key: M."), default: true, query: "sound", inRow: true },
  { key: "volume", section: "Audio", label: tKey("Master volume"), hint: tKey("Everything, music included."), default: 0.9, mute: "sound" },
  { key: "effectsVolume", section: "Audio", label: tKey("Effects volume"), hint: tKey("Hits, spells, the interface and cues."), default: 1 },
  { key: "voiceVolume", section: "Audio", label: tKey("Voice volume"), hint: tKey("The champions and the announcer."), default: 1 },
  { key: "musicVolume", section: "Audio", label: tKey("Music volume"), hint: tKey("The menu and the fight. Key N: on or off."), default: 1 },
  {
    key: "announcer",
    section: "Audio",
    label: tKey("Announcer"),
    hint: tKey("Calls the rounds, the falls and the end."),
    default: "male",
    options: [
      { value: "male", label: tKey("Male") },
      { value: "female", label: tKey("Female") },
      { value: "off", label: tKey("Off") },
    ],
  },
];

/** A level setting (a slider) rather than a switch. */
export const isLevel = (row: SettingRow): boolean => typeof row.default === "number";

export const DEFAULT_SETTINGS: Settings = Object.fromEntries(SETTINGS.map((r) => [r.key, r.default])) as unknown as Settings;

const STORAGE_KEY = "smash.settings";

/** Settings out of whatever was stored: a value of the wrong kind, or a setting stored by another version, is dropped. */
export function parseSettings(raw: unknown): Settings {
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === "object") {
    for (const row of SETTINGS) {
      const value = (raw as Record<string, unknown>)[row.key];
      if (typeof value !== typeof row.default) continue;
      // A level is a share, 0..1: anything else stored is brought back into it (or dropped if it is no number at all).
      if (typeof value === "number") {
        if (Number.isFinite(value)) out[row.key] = Math.min(1, Math.max(0, value));
      } else if (typeof value === "string") {
        // A choice that is not (or no longer) one of its options.
        if (row.options?.some((o) => o.value === value)) out[row.key] = value;
      } else out[row.key] = value;
    }
    // The "Music" switch of an older version, stored off: the music's volume at nothing, as the N key leaves it now.
    if ((raw as Record<string, unknown>).music === false) out.musicVolume = 0;
  }
  return out as unknown as Settings;
}

const ON = new Set(["1", "true", "on", "yes", ""]);
const OFF = new Set(["0", "false", "off", "no"]);

/** What a page's address asks for: `?bloom=1&perf=0`. A name without a value turns it on. Only switches have one. */
export function queryOverrides(search: string): Partial<Settings> {
  const out: Record<string, boolean> = {};
  const params = new URLSearchParams(search);
  for (const row of SETTINGS) {
    if (!row.query || typeof row.default !== "boolean" || !params.has(row.query)) continue;
    const value = params.get(row.query)!.toLowerCase();
    if (ON.has(value)) out[row.key] = true;
    else if (OFF.has(value)) out[row.key] = false;
  }
  return out as Partial<Settings>;
}

/** Where settings are kept: the browser's storage, or nothing (a private window, a test). */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class SettingsStore {
  private stored: Settings;
  /** From the page's address: over the stored values for this visit, never stored. */
  private overrides: Partial<Settings>;
  private current: Settings;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly storage: SettingsStorage | null,
    search = "",
  ) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null");
    } catch {
      // Unreadable: start from the defaults.
    }
    this.stored = parseSettings(raw);
    this.overrides = queryOverrides(search);
    this.current = { ...this.stored, ...this.overrides };
  }

  /** The settings in force. The same object until one changes, so it can be a React snapshot. */
  get = (): Settings => this.current;

  /** Whether the page's address holds this setting for the visit (the panel says so). */
  overridden(key: SettingKey): boolean {
    return key in this.overrides;
  }

  /** Sets one setting and keeps it. A setting the address held is the player's again from here on. */
  set<K extends SettingKey>(key: K, value: Settings[K]): void {
    const { [key]: _dropped, ...rest } = this.overrides;
    this.overrides = rest as Partial<Settings>;
    this.stored = { ...this.stored, [key]: value };
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.stored));
    } catch {
      // Storage full or forbidden: the setting holds for this visit.
    }
    this.current = { ...this.stored, ...this.overrides };
    for (const fn of this.listeners) fn();
  }

  /** These settings back to their defaults (a tab's "Defaults" button), the address's hold on them ended too. */
  reset(keys: readonly SettingKey[]): void {
    for (const key of keys) this.set(key, DEFAULT_SETTINGS[key]);
  }

  /** Whether these settings are all at their defaults. */
  atDefaults(keys: readonly SettingKey[]): boolean {
    return keys.every((key) => this.current[key] === DEFAULT_SETTINGS[key]);
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
}

function browserStorage(): SettingsStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** The one store of the running client. */
export const settings = new SettingsStore(browserStorage(), typeof location === "undefined" ? "" : location.search);
