// Small Web Audio sample player. Presentation only: the game loop calls play() and never waits on it.
// Routing: source → per-play gain (→ optional stereo panner) → bus gain ("sfx", "cue" or "voice") → level gain
// (the shared room return joins the effects level and its high shelf, before the master)
// ("sfx" and "cue" the "Effects volume", "voice" the "Voice volume") → master gain (the "Master volume", and silent
// while the "Sound" setting is off) → compressor (gentle limiter) → destination. A cue with `duck` lowers the "sfx" bus while it rings.
// The sounds of manifest.ts load as soon as the context exists (`prime` on the loading screen, or the first gesture);
// a set registered later (a champion's voice pack) loads when asked for.
// Music streams from an <audio> element: element → fade gain (a track's own fade in and out) → dim gain (pause) → duck
// gain → music level (the "Music volume") → master, so the "Sound" switch silences the music too. The switch and the
// levels are settings (settings/settings.ts, ADR 0026): the engine follows the store, and the M key (the sound), the N
// key (the music's volume to nothing and back), the speaker buttons and the settings panel all set it.

import { DEFAULT_SETTINGS, settings as globalSettings, type Settings, type SettingsStore } from "../settings/settings.ts";
import { EFFECTS_MIX, sourceGain, type SoundFocus } from "./mix.ts";
import { MUSIC, MUSIC_MIX, SOUNDS, SOUND_IDS, type SoundBus, type SoundDef } from "./manifest.ts";

export interface PlayOptions {
  /** Stable unit id. A fan shares a throttle, two champions do not. */
  emitter?: number;
  /** A local action or an ultimate may displace a quieter world sound. */
  focus?: SoundFocus;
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

interface ActiveVoice {
  rank: number;
  stop: () => void;
}

const CONTROL = new Set(["denied", "energy_short", "blocked", "drum_empty", "press_warn", "rift_warn",
  "wall_contact", "iron_contact", "drum_ready", "cable_snap", "slam", "stun_wall", "stun", "counter_trigger", "counter_break", "hurt", "shield_block", "energy_full", "heartbeat",
  "hex_warn", "ferro_lock", "ferro_collapse", "hunt_mark", "hunt_snap", "pleat_out", "pleat_return"]);
// Confirmed changes of state beat ordinary releases when every source is occupied.
const STATE_CUES = new Set(["mask_pull", "mask_swap", "mask_resonate", "web_hang", "web_land", "gulp_chomp", "gulp_shot", "gulp_eject", "heave_grip", "anchor_clang", "seal_stop"]);
const AMBIENT = new Set(["stone_hit", "wood_hit", "wood_break", "stone_break", "crate_bump"]);

function voiceRank(id: string, def: SoundDef, opts: PlayOptions): number {
  if (def.bus === "cue" || id === "ult_cast" || opts.focus === "ultimate") return 5;
  if (opts.focus === "local" || CONTROL.has(id)) return 4;
  if (def.bus === "voice" || STATE_CUES.has(id)) return 3;
  if (AMBIENT.has(id)) return 0;
  return (opts.volume ?? 1) < 0.55 ? 1 : 2;
}

/** The arena's reverb: an open stone court, short and dark, so that it gives size without washing over the next blow. */
const ROOM = { seconds: 0.38, decay: 0.078, predelay: 0.018, dark: 0.24 } as const;

/** The reverb's impulse: noise that dies away and loses its highs on the way, another in each ear. */
export function roomImpulse(ctx: Pick<BaseAudioContext, "createBuffer" | "sampleRate">): AudioBuffer {
  const n = Math.round(ROOM.seconds * ctx.sampleRate);
  const wait = Math.round(ROOM.predelay * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let low = 0;
    for (let i = wait; i < n; i++) {
      const t = (i - wait) / ctx.sampleRate;
      // The tail darkens: the filter closes as it dies. (Presentation only, never the sim's randomness.)
      low += (Math.random() * 2 - 1 - low) * (ROOM.dark / (1 + t * 3));
      data[i] = low * Math.exp(-t / ROOM.decay);
    }
  }
  return buffer;
}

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
  private limiter: DynamicsCompressorNode | null = null;
  private buses: Record<SoundBus, GainNode> | null = null;
  /** The arena's reverb (SoundDef.room): one for every sound, null where the browser has none. */
  private room: ConvolverNode | null = null;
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
  private readonly active = new Set<ActiveVoice>();
  /** The "Sound" switch as last applied, to tell whether a change of the store was it. */
  private soundOn: boolean;
  /** The music's volume before N took it to nothing: what N brings back. */
  private musicBefore: number | null = null;
  /** The levels as last applied, to tell whether a change of the store moved one. */
  private lastLevels = "";
  private readonly muteListeners = new Set<() => void>();
  private readonly unsubscribe: () => void;
  private disposed = false;

  constructor(private readonly store: SettingsStore = globalSettings) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        // Kept here before the switches and the master volume were settings: carried over once, then forgotten.
        const saved = JSON.parse(raw) as { volume?: unknown; muted?: unknown; music?: unknown };
        // It was the master gain itself; the setting is heard squared (applyLevels): the same loudness is its root.
        if (typeof saved.volume === "number" && Number.isFinite(saved.volume)) store.set("volume", Math.sqrt(clamp(saved.volume, 0, 1)));
        if (saved.muted === true) store.set("sound", false);
        if (saved.music === false) store.set("musicVolume", 0);
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Storage unavailable or corrupt: keep defaults.
    }
    this.soundOn = store.get().sound;
    this.unsubscribe = store.subscribe(() => this.follow());
  }

  /** Whether everything is silent, the music too (the "Sound" setting off). The levels are left as they were. */
  get muted(): boolean {
    return !this.soundOn;
  }

  /** Whether the music is meant to be heard: the sound on and the music's volume above nothing. */
  get musicAudible(): boolean {
    return this.soundOn && this.store.get().musicVolume > 0;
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
    const effects = ctx.createGain();
    const voiceLevel = ctx.createGain();
    const musicLevel = ctx.createGain();
    // Soften the upper edge of all one-shots, including the return. Music and dialogue stay uncoloured.
    const shelf = ctx.createBiquadFilter();
    shelf.type = "highshelf";
    shelf.frequency.value = EFFECTS_MIX.shelfHz;
    shelf.gain.value = EFFECTS_MIX.shelfDb;
    effects.connect(shelf);
    shelf.connect(master);
    voiceLevel.connect(master);
    musicLevel.connect(master);
    const sfx = ctx.createGain();
    const cue = ctx.createGain();
    const voice = ctx.createGain();
    sfx.connect(effects);
    cue.connect(effects);
    voice.connect(voiceLevel);
    if (typeof ctx.createConvolver === "function") {
      const room = ctx.createConvolver();
      room.buffer = roomImpulse(ctx);
      room.connect(effects);
      this.room = room;
    }
    this.buses = { sfx, cue, voice };
    this.levels = { effects, voice: voiceLevel, music: musicLevel };
    this.ctx = ctx;
    this.master = master;
    this.limiter = limiter;
    this.applyLevels(false);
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
    // Inaudible events must not steal a voice, spend a throttle or duck the music.
    if ((opts.volume ?? 1) <= 0) return null;
    const def = this.defs.get(id);
    if (!def || !this.buffers.has(id)) return null;
    const now = ctx.currentTime * 1000;
    const key = opts.emitter === undefined ? id : `${id}:${opts.emitter}`;
    if (def.throttleMs !== undefined) {
      const last = this.lastPlayed.get(key);
      if (last !== undefined && now - last < def.throttleMs) return null;
    }
    const rank = voiceRank(id, def, opts);
    let victim: ActiveVoice | undefined;
    if (this.active.size >= MAX_VOICES) {
      for (const v of this.active) {
        if (v.rank < (victim?.rank ?? rank)) victim = v;
      }
      if (!victim) return null;
    }
    const buffer = this.pickVariant(id);
    if (!buffer) return null;
    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const spread = def.variance ?? 0;
      // Presentation-only randomness; the simulation never sees it.
      source.playbackRate.value = clamp((opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * spread), 0.25, 4);
      const gain = ctx.createGain();
      const trim = def.bus === "voice" ? 1 : EFFECTS_MIX.gain * sourceGain(opts.focus) * (AMBIENT.has(id) ? EFFECTS_MIX.debris : 1);
      gain.gain.value = clamp(def.volume * (opts.volume ?? 1) * trim, 0, 2);
      source.connect(gain);
      let tail: AudioNode = gain;
      if (opts.pan !== undefined && typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.value = clamp(opts.pan, -1, 1);
        gain.connect(panner);
        tail = panner;
      }
      tail.connect(buses[def.bus]);
      let send: GainNode | null = null;
      if (def.room && this.room) {
        send = ctx.createGain();
        send.gain.value = def.room * EFFECTS_MIX.room;
        tail.connect(send);
        send.connect(this.room);
      }
      if (def.duck !== undefined) {
        const seconds = buffer.duration / source.playbackRate.value;
        // A knockout almost out of earshot should barely move the rest of the mix.
        const depth = Math.min(1, opts.volume ?? 1);
        this.duck(ctx, buses.sfx, 1 - depth * (1 - def.duck), seconds);
        if (this.music) this.duckMusic(ctx, this.music.duck, seconds, depth);
      }
      // Free the slot immediately, including on a manual cancel. The short release tail
      // still owns its nodes until onended. It must never free a replacement's slot.
      const voice: ActiveVoice = {
        rank,
        stop: () => {
          if (!this.active.delete(voice)) return;
          try {
            gain.gain.setTargetAtTime(0, ctx.currentTime, STOP_FADE);
            source.stop(ctx.currentTime + STOP_FADE * 5);
          } catch {
            // Already stopped.
          }
        },
      };
      source.onended = () => {
        this.active.delete(voice);
        source.disconnect();
        gain.disconnect();
        if (tail !== gain) tail.disconnect();
        send?.disconnect();
        opts.onEnded?.();
      };
      source.start();
      victim?.stop();
      this.active.add(voice);
      if (def.throttleMs !== undefined) this.lastPlayed.set(key, now);
      return voice.stop;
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

  /** The N key: the music's volume to nothing, or back to what it was before (the default, if it was never set). */
  toggleMusic(): void {
    const level = this.store.get().musicVolume;
    if (level > 0) {
      this.musicBefore = level;
      this.store.set("musicVolume", 0);
    } else this.store.set("musicVolume", this.musicBefore ?? DEFAULT_SETTINGS.musicVolume);
  }

  /** Sets the "Master volume" setting. */
  setMasterVolume(v: number): void {
    this.store.set("volume", clamp(Number.isFinite(v) ? v : 0, 0, 1));
  }

  /** Silences everything, the music too, or lets it be heard again: the "Sound" setting. The levels stay as they are. */
  setMuted(m: boolean): void {
    if (m === !this.soundOn) return;
    this.store.set("sound", !m);
  }

  /** Brings the engine to the store's switches, after a change from anywhere: a button, a key, the settings panel. */
  private follow(): void {
    const { sound, volume, effectsVolume, voiceVolume, musicVolume } = this.store.get();
    const levels = `${sound}:${volume}:${effectsVolume}:${voiceVolume}:${musicVolume}`;
    const soundChanged = sound !== this.soundOn;
    this.soundOn = sound;
    // Only when a level moved or the sound was switched: another setting (Bloom, the announcer) leaves the gains alone.
    if (levels !== this.lastLevels) {
      this.lastLevels = levels;
      this.applyLevels(true);
    }
    if (soundChanged) for (const fn of this.muteListeners) fn();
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
    this.active.clear();
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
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
      fade.gain.linearRampToValueAtTime(def.volume, now + MUSIC_MIX.fadeIn);
      dim.gain.value = this.musicDim;
      this.music = { el, fade, dim, duck, id };
      void el.play().catch(() => undefined);
    } catch {
      // No music on this device.
    }
  }

  /** Music under a cue: drops to the mix's cue level, comes back over the cue's tail. */
  private duckMusic(ctx: AudioContext, duck: GainNode, seconds: number, depth: number): void {
    const now = ctx.currentTime;
    const g = duck.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(1 - depth * (1 - MUSIC_MIX.cueDuck), now, DUCK_ATTACK * 2);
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
    // The "Sound" switch off is the master at nothing: the music with everything else, without a click.
    set(this.master, this.soundOn ? s.volume : 0);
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
