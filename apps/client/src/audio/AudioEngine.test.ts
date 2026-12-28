import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsStore } from "../settings/settings.ts";
import { AudioEngine, roomImpulse } from "./AudioEngine.ts";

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

  it("the Sound switch silences everything and leaves the levels as they were; follows the settings panel", () => {
    const store = new SettingsStore(null);
    const audio = new AudioEngine(store);
    store.set("musicVolume", 0.4);
    audio.setMuted(true);
    expect(store.get()).toMatchObject({ sound: false, musicVolume: 0.4 });
    expect(audio.musicAudible).toBe(false);
    audio.setMuted(false);
    expect(audio.musicAudible).toBe(true);
    // A switch thrown in the panel reaches the engine.
    let calls = 0;
    audio.onMuteChange(() => calls++);
    store.set("sound", false);
    store.set("volume", 0.5);
    expect(audio.muted).toBe(true);
    expect(calls).toBe(1);
  });

  it("the N key takes the music's volume to nothing and back to where it was", () => {
    const store = new SettingsStore(null);
    const audio = new AudioEngine(store);
    store.set("musicVolume", 0.35);
    audio.toggleMusic();
    expect(store.get().musicVolume).toBe(0);
    expect(audio.musicAudible).toBe(false);
    audio.toggleMusic();
    expect(store.get().musicVolume).toBe(0.35);
    // Brought to nothing by the slider: N brings back the default.
    store.set("musicVolume", 0);
    const fresh = new AudioEngine(store);
    fresh.toggleMusic();
    expect(store.get().musicVolume).toBe(1);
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

describe("combat sound allocation", () => {
  function mixer() {
    const audio = new AudioEngine(new SettingsStore(null));
    const sources: { stop: ReturnType<typeof vi.fn>; onended?: () => void }[] = [];
    const pans: { value: number }[] = [];
    const gains: { value: number }[] = [];
    const ctx = {
      currentTime: 1, state: "running",
      createBufferSource() {
        const source = { playbackRate: { value: 1 }, start() {}, connect() {}, disconnect() {}, stop: vi.fn() };
        sources.push(source);
        return source;
      },
      createGain() {
        const gain = { value: 1, setTargetAtTime() {} };
        gains.push(gain);
        return { gain, connect() {}, disconnect() {} };
      },
      createStereoPanner() {
        const pan = { value: 0 };
        pans.push(pan);
        return { pan, connect() {}, disconnect() {} };
      },
    };
    const buffers = new Map(["wisp_shot", "counter_stance", "ult_cast", "wood_hit", "slam", "ferro_lock", "hex_warn", "hunt_mark", "web_land", "gulp_chomp",
      "energy_short", "press_warn", "rift_warn", "mask_resonate", "blocked"].map(id => [id, [{}]]));
    Object.assign(audio, { ctx, buses: {}, buffers });
    return { audio, sources, pans, gains, ctx };
  }

  it("keeps the same sample forward for the player and either ultimate, even with a distance gain", () => {
    const { audio, gains } = mixer();
    for (const focus of ["local", "ally", "enemy", "ultimate"] as const) {
      expect(audio.play("counter_stance", { focus, volume: 0.5 })).toBeTruthy();
    }
    const db = gains.map(g => 20 * Math.log10(g.value / gains[0]!.value));
    expect(db[1]).toBeCloseTo(-2.5);
    expect(db[2]).toBeCloseTo(-5);
    expect(db[3]).toBeCloseTo(0);
  });

  it("a silent event neither reserves a voice nor throttles the same source coming into range", () => {
    const { audio, sources } = mixer();
    expect(audio.play("wisp_shot", { volume: 0, emitter: 3 })).toBeNull();
    expect(audio.play("wisp_shot", { volume: 1, emitter: 3 })).toBeTruthy();
    for (let i = 0; i < 23; i++) expect(audio.play("counter_stance")).toBeTruthy();
    expect(audio.play("ult_cast", { volume: 0 })).toBeNull();
    expect(sources).toHaveLength(24);
    expect(sources[0]!.stop).not.toHaveBeenCalled();
  });

  it("groups a fan while keeping simultaneous shooters separate in stereo", () => {
    const { audio, pans, ctx } = mixer();
    for (let emitter = 0; emitter < 6; emitter++) {
      expect(audio.play("wisp_shot", { emitter, pan: emitter % 2 ? 1 : -1 })).toBeTruthy();
      expect(audio.play("wisp_shot", { emitter })).toBeNull();
    }
    expect(pans.map(p => p.value)).toEqual([-1, 1, -1, 1, -1, 1]);
    ctx.currentTime += 0.09;
    expect(audio.play("wisp_shot", { emitter: 0 })).toBeTruthy();
  });

  it("keeps imminent warnings and confirmed state changes over 24 ordinary shots", () => {
    const { audio, sources } = mixer();
    for (let emitter = 0; emitter < 24; emitter++) expect(audio.play("wisp_shot", { emitter })).toBeTruthy();
    for (const id of ["ferro_lock", "hex_warn", "hunt_mark", "web_land", "gulp_chomp"])
      expect(audio.play(id), id).toBeTruthy();
    expect(sources.filter(s => s.stop.mock.calls.length)).toHaveLength(5);
    expect(audio.play("wisp_shot", { emitter: 25 })).toBeNull();
  });

  it("keeps the two arena warnings, a mask response and refused presses audible under load", () => {
    const { audio, sources, ctx } = mixer();
    for (let emitter = 0; emitter < 24; emitter++) expect(audio.play("wisp_shot", { emitter })).toBeTruthy();
    for (const id of ["rift_warn", "press_warn", "mask_resonate", "energy_short", "blocked"]) {
      expect(audio.play(id), id).toBeTruthy();
      expect(audio.play(id), id).toBeNull();
    }
    expect(sources.filter(s => s.stop.mock.calls.length)).toHaveLength(5);
    ctx.currentTime += 0.2;
    expect(audio.play("energy_short")).toBeTruthy();
  });

  it("steals debris first and never releases a replacement when the stopped tail ends", () => {
    const { audio, sources } = mixer();
    for (let i = 0; i < 23; i++) expect(audio.play("counter_stance")).toBeTruthy();
    expect(audio.play("wood_hit")).toBeTruthy();
    const stop = audio.play("ult_cast");
    expect(sources[23]!.stop).toHaveBeenCalledOnce();
    sources[23]!.onended!();
    expect(audio.play("counter_stance")).toBeNull();
    expect(audio.play("slam")).toBeTruthy();
    expect(audio.play("counter_stance", { focus: "local" })).toBeTruthy();
    stop!();
    stop!();
    expect(sources[24]!.stop).toHaveBeenCalledOnce();
    expect(audio.play("counter_stance")).toBeTruthy();
    expect(audio.play("counter_stance")).toBeNull();
  });
});

describe("The arena's reverb", () => {
  it("is a short tail that dies away, another in each ear, after a moment of nothing", () => {
    const made = Array.from({ length: 2 }, () => new Float32Array(0));
    const rate = 8000;
    roomImpulse({
      sampleRate: rate,
      createBuffer: (_: number, n: number) => {
        for (const c of [0, 1]) made[c] = new Float32Array(n);
        return { getChannelData: (c: number) => made[c]! } as unknown as AudioBuffer;
      },
    });
    const power = (c: number, from: number, to: number) => made[c]!.slice(from * rate, to * rate).reduce((sum, v) => sum + v * v, 0);
    expect(power(0, 0, 0.017)).toBe(0);
    expect(made[0]!.length).toBeLessThan(rate * 0.4);
    expect(power(0, 0.02, 0.12)).toBeGreaterThan(20 * power(0, 0.22, 0.32));
    expect(made[0]).not.toEqual(made[1]);
  });
});
