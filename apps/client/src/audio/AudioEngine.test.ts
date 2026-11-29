import { describe, expect, it } from "vitest";
import { AudioEngine } from "./AudioEngine.ts";

describe("AudioEngine mute", () => {
  it("tells subscribers when muting changes, once per change, until they unsubscribe", () => {
    const audio = new AudioEngine();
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
});
