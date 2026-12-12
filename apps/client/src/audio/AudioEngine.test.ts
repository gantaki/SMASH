import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsStore } from "../settings/settings.ts";
import { AudioEngine } from "./AudioEngine.ts";

describe("AudioEngine mute", () => {
  it("tells subscribers when muting changes, once per change, until they unsubscribe", () => {
    const audio = new AudioEngine(new SettingsStore(null));
    audio.setMuted(false);
    let calls = 0;
    const off = audio.onMuteChange(() => calls++);
    audio.setMuted(true);
    expect(audio.muted).toBe(true);
    audio.setMuted(true);
    expect(calls).toBe(1);
    off();
    audio.setMuted(false);
    expect(calls).toBe(1);
    expect(audio.muted).toBe(false);
  });

  it("the Sound switch silences the music too, and leaves the Music switch as it was; follows the settings panel", () => {
    const store = new SettingsStore(null);
    const audio = new AudioEngine(store);
    audio.setMuted(true);
    expect(store.get()).toMatchObject({ sound: false, music: true });
    expect(audio.musicEnabled).toBe(true);
    // Music off by choice stays off when the sound comes back.
    audio.setMusicEnabled(false);
    audio.setMuted(false);
    expect(store.get()).toMatchObject({ sound: true, music: false });
    // A switch thrown in the panel reaches the engine.
    let calls = 0;
    audio.onMuteChange(() => calls++);
    store.set("sound", false);
    store.set("music", true);
    expect(audio.muted).toBe(true);
    expect(audio.musicEnabled).toBe(true);
    expect(calls).toBe(1);
  });
});

describe("AudioEngine levels", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("the master volume is a setting", () => {
    const store = new SettingsStore(null);
    const audio = new AudioEngine(store);
    audio.setMasterVolume(0.5);
    expect(store.get().volume).toBe(0.5);
    store.set("volume", 0.25);
    expect(audio.masterVolume).toBe(0.25);
    audio.setMasterVolume(7);
    expect(store.get().volume).toBe(1);
  });

  it("carries a volume kept by an older version over into the setting once, at the same loudness", () => {
    const data: Record<string, string> = { "smash.audio": JSON.stringify({ volume: 0.64 }) };
    vi.stubGlobal("localStorage", { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), removeItem: (k: string) => void delete data[k] });
    const store = new SettingsStore(null);
    new AudioEngine(store);
    // It was the gain itself; the setting is heard squared.
    expect(store.get().volume).toBeCloseTo(0.8);
    expect(data["smash.audio"]).toBeUndefined();
  });
});
