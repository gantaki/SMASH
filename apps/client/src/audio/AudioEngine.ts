// Small Web Audio sample player. Presentation only: the game loop calls play() and never waits on it.
// Routing: source → per-play gain (→ optional stereo panner) → bus gain ("sfx", "cue" or "voice") → level gain
// ("sfx" and "cue" the "Effects volume", "voice" the "Voice volume") → sounds gain (the "Sound" setting) → master gain
// (the "Master volume") → compressor (gentle limiter) → destination. A cue with `duck` lowers the "sfx" bus while it rings.
// The sounds of manifest.ts load as soon as the context exists (`prime` on the loading screen, or the first gesture);
// a set registered later (a champion's voice pack) loads when asked for.
// Music streams from an <audio> element: element → fade gain (the "Music" setting) → dim gain (pause) → duck
// gain → music level (the "Music volume") → master. The switches and the levels are settings (settings/settings.ts,
// ADR 0026): the engine follows the store, and the M and N keys, the menu's button and the settings panel all set it.

import { settings as globalSettings, type Settings, type SettingsStore } from "../settings/settings.ts";
import { MUSIC, MUSIC_MIX, SOUNDS, SOUND_IDS, type SoundBus, type SoundDef } from "./manifest.ts";

export interface PlayOptions {
  /** Multiplies the manifest volume. */
  volume?: number;
  /** Playback rate multiplier (before the manifest's random variance). */
  rate?: number;
  /** Stereo position, -1 (left) .. 1 (right). */
  pan?: number;
  /** Called once when the sound is over, whether it played out or was stopped. */
  onEnded?: () => void;
}

const STORAGE_KEY = "smash.audio";
const MAX_VOICES = 24;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Time constant of a level change from the settings (a slider dragged), seconds: smooth, without zipper noise. */
const LEVEL_GLIDE = 0.03;
/** Time constant of the fade when a sound is stopped early, seconds. */
const STOP_FADE = 0.012;
/** Time constants of the duck: how fast the world drops under a cue, and how slowly it comes back. */
const DUCK_ATTACK = 0.03;
const DUCK_RELEASE = 0.25;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** Every bus but the music's: what the "Sound" setting turns off. */
  private sounds: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private buses: Record<SoundBus, GainNode> | null = null;
  /** The levels of the settings, under the master: effects (the "sfx" and "cue" buses), voices, music. */
  private levels: { effects: GainNode; voice: GainNode; music: GainNode } | null = null;
  private music: { el: HTMLAudioElement; fade: GainNode; dim: GainNode; duck: GainNode; id: string } | null = null;
  /** Track the game asked for; it starts once the context is unlocked. */
  private wantMusic: string | null = null;
  /** Whoever asked for the current track; only they (or a new request) can stop it. */
  private musicOwner: unknown = null;
  private musicDim = 1;
  private duckLevel = 1;
  private duckUntil = 0;
  /** Every sound that can be played: the manifest's, and those registered later. */
  private readonly defs = new Map<string, SoundDef>(Object.entries(SOUNDS));
  /** Ids whose files are wanted: the manifest's from the start, a registered one once `load` asks for it. */
  private readonly wanted = new Set<string>(SOUND_IDS);
  /** Loads started (or finished), by id: a sound is fetched once. */
  private readonly loads = new Map<string, Promise<void>>();
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly lastVariant = new Map<string, number>();
  private readonly lastPlayed = new Map<string, number>();
  private voices = 0;
  /** The switches as last applied, to tell which one a change of the store was. */
  private soundOn: boolean;
  private musicOn: boolean;
  /** The levels as last applied, to tell whether a change of the store moved one. */
  private lastLevels = "";
  private readonly muteListeners = new Set<() => void>();
  private readonly unsubscribe: () => void;
  private disposed = false;

  constructor(private readonly store: SettingsStore = globalSettings) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        // Kept here before the switches and the master volume were settings, where "muted" silenced the music too:
        // carried over once, then forgotten.
        const saved = JSON.parse(raw) as { volume?: unknown; muted?: unknown; music?: unknown };
        // It was the master gain itself; the setting is heard squared (applyLevels): the same loudness is its root.
        if (typeof saved.volume === "number" && Number.isFinite(saved.volume)) store.set("volume", Math.sqrt(clamp(saved.volume, 0, 1)));
        if (saved.muted === true) {
          store.set("sound", false);
          store.set("music", false);
        } else if (saved.music === false) store.set("music", false);
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Storage unavailable or corrupt: keep defaults.
    }
    this.soundOn = store.get().sound;
    this.musicOn = store.get().music;
    this.unsubscribe = store.subscribe(() => this.follow());
  }

  /** Whether effects, cues and voices are off (the "Sound" setting). The music is not. */
  get muted(): boolean {
    return !this.soundOn;
  }

  get musicEnabled(): boolean {
    return this.musicOn;
  }

  /** The "Master volume" setting, 0..1. */
  get masterVolume(): number {
    return this.store.get().volume;
  }

  /**
   * Starts the audio as early as the browser allows, before any gesture: the context is made (suspended, unless the
   * browser lets this page play sound on its own), the sounds start loading and decoding, and the track asked for
   * starts buffering. `audible` says whether it can be heard yet; the first gesture (`unlock`) makes it so.
   */
  prime(): void {
    if (this.disposed) return;
    try {
      this.ensureContext();
      if (this.ctx?.state === "suspended") void this.ctx.resume().catch(() => undefined);
      if (this.wantMusic && this.music?.id !== this.wantMusic) this.startMusic(this.wantMusic);
      void this.load([...this.wanted]);
    } catch {
      // No audio on this device: stay silent.
    }
  }

  /** Whether sound reaches the speakers now: the context runs (the browser has let it, on a gesture or on its own). */
  get audible(): boolean {
    return this.ctx?.state === "running";
  }

  /** Resolves once every sound asked for so far has loaded (or failed). */
  settled(): Promise<void> {
    return Promise.all(this.loads.values()).then(() => undefined);
  }

  /**
   * Resolves once the current track is playing with enough buffered to go on (or failed, or there is none). A track
   * the browser has not let play yet counts as ready at once: some browsers (Safari) buffer nothing before it plays,
   * and it streams from the moment it does.
   */
  musicReady(): Promise<void> {
    const el = this.music?.el;
    if (!el || el.paused || el.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        for (const type of ["canplay", "error", "pause"]) el.removeEventListener(type, done);
        resolve();
      };
      for (const type of ["canplay", "error", "pause"]) el.addEventListener(type, done);
    });
  }

  /** Call from a user gesture (click / key press). Safe to call repeatedly. */
  unlock(): void {
    if (this.disposed) return;
    try {
      this.ensureContext();
      if (!this.ctx) return;
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
      if (this.wantMusic && this.music?.id !== this.wantMusic) this.startMusic(this.wantMusic);
      // A track started before the gesture was refused by the browser: it plays now.
      else if (this.music?.el.paused) void this.music.el.play().catch(() => undefined);
      void this.load([...this.wanted]);
    } catch {
      // No audio on this device: stay silent.
    }
  }

  /** Makes the context and its buses once. Without a gesture the browser may keep it suspended. */
  private ensureContext(): void {
    if (this.ctx || this.disposed) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    master.connect(limiter);
    limiter.connect(ctx.destination);
    const sounds = ctx.createGain();
    sounds.connect(master);
    const effects = ctx.createGain();
    const voiceLevel = ctx.createGain();
    const musicLevel = ctx.createGain();
    effects.connect(sounds);
    voiceLevel.connect(sounds);
    musicLevel.connect(master);
    const sfx = ctx.createGain();
    const cue = ctx.createGain();
    const voice = ctx.createGain();
    sfx.connect(effects);
    cue.connect(effects);
    voice.connect(voiceLevel);
    this.buses = { sfx, cue, voice };
    this.levels = { effects, voice: voiceLevel, music: musicLevel };
    this.ctx = ctx;
    this.master = master;
    this.sounds = sounds;
    this.limiter = limiter;
    this.applyMaster();
  }

  /** Adds sounds to the ones that can be played (a champion's voice pack). Their files load when `load` asks for them. */
  register(defs: Readonly<Record<string, SoundDef>>): void {
    for (const [id, def] of Object.entries(defs)) if (!this.defs.has(id)) this.defs.set(id, def);
  }

  /**
   * Fetches and decodes these sounds, each once. Before the context exists (`prime` or the first gesture) there is
   * nothing to decode with: they are remembered and load then. Resolves when the ones that could be started are in (or have failed).
   */
  load(ids: readonly string[]): Promise<void> {
    for (const id of ids) if (this.defs.has(id)) this.wanted.add(id);
    const ctx = this.ctx;
    if (!ctx || this.disposed) return Promise.resolve();
    return Promise.all(
      ids.map((id) => {
        const def = this.defs.get(id);
        if (!def) return undefined;
        let pending = this.loads.get(id);
        if (!pending) {
          pending = this.loadSound(ctx, id, def);
          this.loads.set(id, pending);
        }
        return pending;
      }),
    ).then(() => undefined);
  }

  /** Whether `play` would find this sound's files decoded. */
  isLoaded(id: string): boolean {
    return this.buffers.has(id);
  }

  /** Plays a sound now. Returns a function that fades it out early (for wind-up cues that get cancelled), or null. */
  play(id: string, opts: PlayOptions = {}): (() => void) | null {
    const ctx = this.ctx;
    const buses = this.buses;
    if (!ctx || !buses || !this.soundOn || this.disposed || ctx.state !== "running") return null;
    const def = this.defs.get(id);
    const buffer = this.pickVariant(id);
    if (!def || !buffer) return null;
    if (this.voices >= MAX_VOICES) return null;
    const now = ctx.currentTime * 1000;
    if (def.throttleMs !== undefined) {
      const last = this.lastPlayed.get(id);
      if (last !== undefined && now - last < def.throttleMs) return null;
    }
    this.lastPlayed.set(id, now);
    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const spread = def.variance ?? 0;
      // Presentation-only randomness; the simulation never sees it.
      source.playbackRate.value = clamp((opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * spread), 0.25, 4);
      const gain = ctx.createGain();
      gain.gain.value = clamp(def.volume * (opts.volume ?? 1), 0, 2);
      source.connect(gain);
      let tail: AudioNode = gain;
      if (opts.pan !== undefined && typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.value = clamp(opts.pan, -1, 1);
        gain.connect(panner);
        tail = panner;
      }
      tail.connect(buses[def.bus]);
      if (def.duck !== undefined) {
        const seconds = buffer.duration / source.playbackRate.value;
        this.duck(ctx, buses.sfx, def.duck, seconds);
        if (this.music) this.duckMusic(ctx, this.music.duck, seconds);
      }
      this.voices++;
      source.onended = () => {
        this.voices = Math.max(0, this.voices - 1);
        source.disconnect();
        gain.disconnect();
        if (tail !== gain) tail.disconnect();
        opts.onEnded?.();
      };
      source.start();
      return () => {
        try {
          gain.gain.setTargetAtTime(0, ctx.currentTime, STOP_FADE);
          source.stop(ctx.currentTime + STOP_FADE * 5);
        } catch {
          // Already stopped.
        }
      };
    } catch {
      // Never let audio break the frame.
      return null;
    }
  }

  /** Starts a looping track (or keeps it if it already plays). Before the context exists, it starts with it (`prime`, `unlock`). */
  playMusic(id: string | null, owner: unknown = null): void {
    this.musicOwner = owner;
    this.wantMusic = id && MUSIC[id] ? id : null;
    if (!this.wantMusic) return this.fadeOutMusic();
    if (this.music?.id === this.wantMusic) return;
    if (this.ctx) this.startMusic(this.wantMusic);
  }

  /** Fades the track out and releases it. With `owner`, only if that owner started the current track. */
  stopMusic(owner?: unknown): void {
    if (owner !== undefined && owner !== this.musicOwner) return;
    this.wantMusic = null;
    this.fadeOutMusic();
  }

  private fadeOutMusic(): void {
    const ctx = this.ctx;
    const m = this.music;
    this.music = null;
    if (!ctx || !m) return;
    const now = ctx.currentTime;
    m.fade.gain.cancelScheduledValues(now);
    m.fade.gain.setValueAtTime(m.fade.gain.value, now);
    m.fade.gain.linearRampToValueAtTime(0, now + MUSIC_MIX.fadeOut);
    setTimeout(() => {
      m.el.pause();
      m.el.removeAttribute("src");
      m.fade.disconnect();
    }, MUSIC_MIX.fadeOut * 1000 + 100);
  }

  /** Lowers the music (the pause menu); 1 = full. */
  setMusicDim(level: number): void {
    this.musicDim = clamp(level, 0, 1);
    const ctx = this.ctx;
    if (ctx && this.music) this.music.dim.gain.setTargetAtTime(this.musicDim, ctx.currentTime, 0.15);
  }

  /** Turns the music on or off: the "Music" setting. */
  setMusicEnabled(on: boolean): void {
    this.store.set("music", on);
  }

  /** Sets the "Master volume" setting. */
  setMasterVolume(v: number): void {
    this.store.set("volume", clamp(Number.isFinite(v) ? v : 0, 0, 1));
  }

  /** Turns effects, cues and voices off or on: the "Sound" setting. The music plays on. */
  setMuted(m: boolean): void {
    if (m === !this.soundOn) return;
    this.store.set("sound", !m);
  }

  /** Brings the engine to the store's switches, after a change from anywhere: a button, a key, the settings panel. */
  private follow(): void {
    const { volume, effectsVolume, voiceVolume, musicVolume } = this.store.get();
    const levels = `${volume}:${effectsVolume}:${voiceVolume}:${musicVolume}`;
    // Only when a level moved: another setting (Bloom, the announcer) leaves the gains alone.
    if (levels !== this.lastLevels) {
      this.lastLevels = levels;
      this.applyLevels(true);
    }
    const { sound, music } = this.store.get();
    if (sound !== this.soundOn) {
      this.soundOn = sound;
      this.applyMaster();
      for (const fn of this.muteListeners) fn();
    }
    if (music !== this.musicOn) {
      this.musicOn = music;
      const ctx = this.ctx;
      const m = this.music;
      if (ctx && m) {
        m.fade.gain.cancelScheduledValues(ctx.currentTime);
        m.fade.gain.setTargetAtTime(music ? MUSIC[m.id]!.volume : 0, ctx.currentTime, 0.2);
      }
    }
  }

  /** Calls `fn` whenever the "Sound" setting changes, from a button, the M key or the settings panel; returns the unsubscribe. */
  onMuteChange(fn: () => void): () => void {
    this.muteListeners.add(fn);
    return () => this.muteListeners.delete(fn);
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe();
    this.music?.el.pause();
    this.music = null;
    this.buffers.clear();
    this.loads.clear();
    this.lastPlayed.clear();
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.sounds = null;
    this.limiter = null;
    this.buses = null;
    this.levels = null;
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => undefined);
  }

  /** Picks one of the loaded variants at random, never the same one twice in a row. */
  private pickVariant(id: string): AudioBuffer | undefined {
    const list = this.buffers.get(id);
    if (!list || list.length === 0) return undefined;
    if (list.length === 1) return list[0];
    const last = this.lastVariant.get(id) ?? -1;
    // Presentation-only randomness.
    let i = Math.floor(Math.random() * (list.length - 1));
    if (i >= last) i++;
    this.lastVariant.set(id, i);
    return list[i];
  }

  private startMusic(id: string): void {
    const ctx = this.ctx;
    const master = this.master;
    const def = MUSIC[id];
    if (!ctx || !master || !def || this.disposed) return;
    if (this.music) this.fadeOutMusic();
    try {
      const el = new Audio(def.file);
      el.loop = true;
      el.preload = "auto";
      const src = ctx.createMediaElementSource(el);
      const fade = ctx.createGain();
      const dim = ctx.createGain();
      const duck = ctx.createGain();
      src.connect(fade);
      fade.connect(dim);
      dim.connect(duck);
      duck.connect(this.levels?.music ?? master);
      const now = ctx.currentTime;
      fade.gain.setValueAtTime(0, now);
      if (this.musicOn) fade.gain.linearRampToValueAtTime(def.volume, now + MUSIC_MIX.fadeIn);
      dim.gain.value = this.musicDim;
      this.music = { el, fade, dim, duck, id };
      void el.play().catch(() => undefined);
    } catch {
      // No music on this device.
    }
  }

  /** Music under a cue: drops to the mix's cue level, comes back over the cue's tail. */
  private duckMusic(ctx: AudioContext, duck: GainNode, seconds: number): void {
    const now = ctx.currentTime;
    const g = duck.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(MUSIC_MIX.cueDuck, now, DUCK_ATTACK * 2);
    g.setTargetAtTime(1, Math.max(now + DUCK_ATTACK * 6, now + seconds - DUCK_RELEASE), DUCK_RELEASE * 2);
  }

  /** Lowers the sfx bus to `level` for `seconds`; overlapping ducks keep the deepest level and the latest end. */
  private duck(ctx: AudioContext, bus: GainNode, level: number, seconds: number): void {
    const now = ctx.currentTime;
    const active = now < this.duckUntil;
    this.duckLevel = active ? Math.min(this.duckLevel, level) : level;
    this.duckUntil = Math.max(active ? this.duckUntil : 0, now + seconds);
    const g = bus.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(this.duckLevel, now, DUCK_ATTACK);
    // Recover over the cue's tail rather than after it: start a little before the end.
    g.setTargetAtTime(1, Math.max(now + DUCK_ATTACK * 3, this.duckUntil - DUCK_RELEASE), DUCK_RELEASE);
  }

  private applyMaster(): void {
    if (this.sounds) this.sounds.gain.value = this.soundOn ? 1 : 0;
    this.applyLevels(false);
  }

  /** The settings' levels onto their gains: at once when the context is made, gliding when a slider moves. */
  private applyLevels(glide: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.levels) return;
    const s: Settings = this.store.get();
    const set = (node: GainNode, value: number) => {
      // A level heard as loudness: the slider's middle sounds like half, not like a quarter.
      const gain = value * value;
      if (!glide) node.gain.value = gain;
      else if (Math.abs(node.gain.value - gain) > 1e-4) node.gain.setTargetAtTime(gain, ctx.currentTime, LEVEL_GLIDE);
    };
    set(this.master, s.volume);
    set(this.levels.effects, s.effectsVolume);
    set(this.levels.voice, s.voiceVolume);
    set(this.levels.music, s.musicVolume);
  }

  private async loadSound(ctx: AudioContext, id: string, def: SoundDef): Promise<void> {
    const loaded = await Promise.all(
      def.files.map(async (file) => {
        try {
          const res = await fetch(file);
          if (!res.ok) return null;
          return await ctx.decodeAudioData(await res.arrayBuffer());
        } catch {
          // Missing or undecodable file: this variant stays out.
          return null;
        }
      }),
    );
    const buffers = loaded.filter((b): b is AudioBuffer => b !== null);
    if (!this.disposed && buffers.length > 0) this.buffers.set(id, buffers);
    // Nothing came in (the network dropped): the next `load` of this sound tries again.
    else this.loads.delete(id);
  }
}
