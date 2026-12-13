import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, SETTINGS, SettingsStore, parseSettings, queryOverrides, type SettingsStorage } from "./settings.ts";

function memory(initial: Record<string, string> = {}): SettingsStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe("settings", () => {
  it("has a row, a default and a text for every setting, and no query name twice", () => {
    expect(SETTINGS.map((r) => r.key).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
    for (const row of SETTINGS) {
      expect(row.label.length, row.key).toBeGreaterThan(0);
      expect(row.hint.length, row.key).toBeGreaterThan(0);
    }
    const names = SETTINGS.flatMap((r) => (r.query ? [r.query] : []));
    expect(new Set(names).size).toBe(names.length);
  });

  it("is off by default for what costs frame time", () => {
    expect(DEFAULT_SETTINGS.bloom).toBe(false);
    expect(DEFAULT_SETTINGS.economy).toBe(false);
  });

  it("drops what it cannot read: a wrong kind, an unknown setting, a broken store", () => {
    expect(parseSettings({ bloom: "yes", perf: true, colourblind: true })).toEqual({ ...DEFAULT_SETTINGS, perf: true });
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(new SettingsStore(memory({ "smash.settings": "{not json" })).get()).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps a level inside 0..1, and drops one that is no number", () => {
    expect(parseSettings({ volume: 0.4, voiceVolume: 3, musicVolume: -1 })).toEqual({ ...DEFAULT_SETTINGS, volume: 0.4, voiceVolume: 1, musicVolume: 0 });
    expect(parseSettings({ volume: "loud", effectsVolume: null })).toEqual(DEFAULT_SETTINGS);
    for (const row of SETTINGS) if (typeof row.default === "number") expect(row.query, row.key).toBeUndefined();
  });

  it("keeps a choice only among its options", () => {
    expect(parseSettings({ announcer: "female" }).announcer).toBe("female");
    expect(parseSettings({ announcer: "robot" }).announcer).toBe(DEFAULT_SETTINGS.announcer);
    for (const row of SETTINGS) if (row.options) expect(row.options.map((o) => o.value), row.key).toContain(row.default);
  });

  it("carries an older version's Music switch, stored off, over as the music's volume at nothing", () => {
    expect(parseSettings({ music: false, musicVolume: 0.8 }).musicVolume).toBe(0);
    expect(parseSettings({ music: true, musicVolume: 0.8 }).musicVolume).toBe(0.8);
  });

  it("puts a tab's settings back to their defaults, and says when they are", () => {
    const store = new SettingsStore(memory(), "?perf=1");
    store.set("volume", 0.3);
    store.set("sound", false);
    expect(store.atDefaults(["volume", "sound"])).toBe(false);
    store.reset(["volume", "sound", "perf"]);
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
    expect(store.overridden("perf")).toBe(false);
    expect(store.atDefaults(["volume", "sound", "perf"])).toBe(true);
  });

  it("draws a row inside another only as that row's switch", () => {
    for (const row of SETTINGS.filter((r) => r.inRow)) expect(SETTINGS.some((r) => r.mute === row.key), row.key).toBe(true);
    for (const row of SETTINGS.filter((r) => r.mute)) expect(SETTINGS.find((r) => r.key === row.mute)?.inRow, row.key).toBe(true);
  });

  it("reads the page's address: on, off, and a bare name", () => {
    expect(queryOverrides("?bloom=1&perf=0")).toEqual({ bloom: true, perf: false });
    expect(queryOverrides("?economy=1")).toEqual({ economy: true });
    expect(queryOverrides("?bloom")).toEqual({ bloom: true });
    expect(queryOverrides("?bloom=maybe&other=1")).toEqual({});
    expect(queryOverrides("")).toEqual({});
  });

  it("keeps a change, tells its listeners, and hands out the same snapshot until the next one", () => {
    const storage = memory();
    const store = new SettingsStore(storage);
    let told = 0;
    const off = store.subscribe(() => told++);
    const before = store.get();
    expect(store.get()).toBe(before);
    store.set("bloom", true);
    expect(told).toBe(1);
    expect(store.get()).not.toBe(before);
    expect(store.get().bloom).toBe(true);
    expect(new SettingsStore(storage).get().bloom).toBe(true);
    off();
    store.set("bloom", false);
    expect(told).toBe(1);
  });

  it("lets the address hold a setting for the visit without storing it, until the player sets it", () => {
    const storage = memory();
    const store = new SettingsStore(storage, "?bloom=1");
    expect(store.get().bloom).toBe(true);
    expect(store.overridden("bloom")).toBe(true);
    // Another setting changed: the override is neither lost nor written down.
    store.set("perf", true);
    expect(store.get().bloom).toBe(true);
    expect(new SettingsStore(storage).get()).toEqual({ ...DEFAULT_SETTINGS, perf: true });
    // The player's own choice ends it.
    store.set("bloom", false);
    expect(store.overridden("bloom")).toBe(false);
    expect(store.get().bloom).toBe(false);
  });

  it("works with nowhere to keep them", () => {
    const store = new SettingsStore(null, "?perf=1");
    store.set("bloom", true);
    expect(store.get()).toEqual({ ...DEFAULT_SETTINGS, bloom: true, perf: true });
  });
});
