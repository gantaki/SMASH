import { describe, expect, it } from "vitest";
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

  it("keeps the sound and the music apart, and follows the settings panel", () => {
    const store = new SettingsStore(null);
    const audio = new AudioEngine(store);
    audio.setMuted(true);
    expect(store.get()).toMatchObject({ sound: false, music: true });
    expect(audio.musicEnabled).toBe(true);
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
