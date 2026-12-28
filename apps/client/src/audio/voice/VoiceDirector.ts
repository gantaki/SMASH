// Decides which voice lines are actually said. Callers report every moment a champion has a line for (`say`); the
// director applies the event's rule (events.ts): who may say it, its chance, its cooldown, its delay, and that a
// champion says one line at a time. The announcer (`announce`, announcer.ts) is a speaker too, one that holds the
// floor: a champion's line that comes due while it speaks waits for it to finish (ADR 0042).
// Presentation only: it reads nothing from and writes nothing to the simulation.

import type { PlayOptions } from "../AudioEngine.ts";
import type { SoundDef } from "../manifest.ts";
import { settings } from "../../settings/settings.ts";
import { ANNOUNCER, ANNOUNCER_PACKS, ANNOUNCER_RULES, announcerFolder, announcerSounds, type AnnouncerEvent, type AnnouncerVoice } from "./announcer.ts";
import { VOICE_MIX, VOICE_RULES, type VoiceEvent } from "./events.ts";
import { voicePack, voiceSoundId, voiceSounds } from "./packs.ts";

/** What the director needs of the audio engine (AudioEngine is one). */
export interface VoiceOutput {
  register(defs: Readonly<Record<string, SoundDef>>): void;
  load(ids: readonly string[]): Promise<void>;
  isLoaded(id: string): boolean;
  play(id: string, opts?: PlayOptions): (() => void) | null;
}

/** Whoever is talking: a unit id in a fight, a name outside one (the menu). */
export type Speaker = number | string;

export interface SayOptions {
  /** The player's own champion (the default). Another champion's line is quieter, and "viewer" events are not said. */
  own?: boolean;
  /** Where the line comes from, asked when it starts (a delayed line starts where the champion is by then). */
  place?: () => Pick<PlayOptions, "volume" | "pan">;
  /** Asked when the line starts: false drops it (the speaker went out of the viewer's sight while it waited). */
  still?: () => boolean;
}

interface Request {
  speaker: Speaker;
  /** `speaker:event`: what the cooldown is kept by. */
  key: string;
  cooldown: number;
  id: string;
  priority: number;
  /** When the line is due, seconds. */
  at: number;
  opts: SayOptions;
  /** The announcer's: it does not wait for the floor, it holds it. */
  floor: boolean;
  /** Uses the local voice level before distance attenuation (`VoiceRule.arena`). */
  arena: boolean;
}

interface Spoken {
  priority: number;
  stop: () => void;
  floor: boolean;
}

/** What a line needs of its moment's rule. */
interface LineRule {
  priority: number;
  delay: number;
  cooldown: number;
  arena?: boolean;
}

export class VoiceDirector {
  /** Lines waiting for their delay, or for their file. */
  private pending: Request[] = [];
  private readonly speaking = new Map<Speaker, Spoken>();
  /** When a speaker may voice an event again, by `speaker:event`: set when a line of it starts. */
  private readonly readyAt = new Map<string, number>();
  private readonly audio: VoiceOutput;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly announcerVoice: () => AnnouncerVoice | null;

  /**
   * `random`, `now` (seconds) and `announcerVoice` (the voice that calls the match, or none: the "Announcer" setting)
   * can be replaced in tests.
   */
  constructor(
    audio: VoiceOutput,
    random: () => number = Math.random,
    now: () => number = () => performance.now() / 1000,
    announcerVoice: () => AnnouncerVoice | null = () => {
      const voice = settings.get().announcer;
      return voice === "off" ? null : voice;
    },
  ) {
    this.audio = audio;
    this.random = random;
    this.now = now;
    this.announcerVoice = announcerVoice;
  }

  /** Gets these champions' lines ready (all of them, or only those of `events`). Safe to call again. */
  preload(champions: readonly string[], events?: readonly VoiceEvent[]): void {
    for (const champion of champions) {
      const pack = voicePack(champion);
      if (!pack) continue;
      const sounds = voiceSounds(pack, events);
      this.audio.register(sounds);
      void this.audio.load(Object.keys(sounds));
    }
  }

  /** Gets the lines of the announcer's voice in force ready (none when it is off). Safe to call again. */
  preloadAnnouncer(): void {
    const voice = this.announcerVoice();
    if (!voice) return;
    const sounds = announcerSounds(voice);
    this.audio.register(sounds);
    void this.audio.load(Object.keys(sounds));
  }

  /**
   * A champion has reason to say something. Returns whether a line was accepted: it may still lose to a line of
   * higher priority by the time it is due.
   */
  say(speaker: Speaker, champion: string, event: VoiceEvent, opts: SayOptions = {}): boolean {
    const rule = VOICE_RULES[event];
    const pack = voicePack(champion);
    if (!pack?.lines[event]?.length) return false;
    if (rule.who === "viewer" && opts.own === false) return false;
    if (this.busy(`${speaker}:${event}`)) return false;
    // Presentation-only randomness.
    if (rule.chance < 1 && this.random() >= rule.chance) return false;
    return this.request(speaker, event, voiceSoundId(champion, event), rule, () => voiceSounds(pack, [event]), opts, false);
  }

  /** The announcer calls a moment of the match: heard in the middle, at full volume, holding the floor. */
  announce(event: AnnouncerEvent): boolean {
    // The voice is asked for each call: one switched in the settings mid-match speaks from the next call (its file
    // loads then, as a line not loaded yet does).
    const voice = this.announcerVoice();
    if (!voice || !ANNOUNCER_PACKS[voice].lines[event]?.length) return false;
    const rule = { ...ANNOUNCER_RULES[event], cooldown: 0 };
    return this.request(ANNOUNCER, event, voiceSoundId(announcerFolder(voice), event), rule, () => announcerSounds(voice, [event]), {}, true);
  }

  /** Said a moment ago, or about to be. */
  private busy(key: string): boolean {
    return this.now() < (this.readyAt.get(key) ?? 0) || this.pending.some((r) => r.key === key);
  }

  private request(speaker: Speaker, event: string, id: string, rule: LineRule, sounds: () => Record<string, SoundDef>, opts: SayOptions, floor: boolean): boolean {
    const key = `${speaker}:${event}`;
    if (this.busy(key)) return false;
    const now = this.now();
    const request: Request = { speaker, key, cooldown: rule.cooldown, id, priority: rule.priority, at: now + rule.delay, opts, floor, arena: rule.arena === true };
    if (!this.audio.isLoaded(id)) {
      // Its file is not in yet (the first click in the menu): the line waits for it, where nothing calls `update`.
      this.audio.register(sounds());
      void this.audio.load([id]).then(() => this.update());
      this.pending.push(request);
    } else if (rule.delay > 0 || this.waits(request)) this.pending.push(request);
    else this.start(request);
    return true;
  }

  /** A champion's line waits while the announcer speaks. */
  private waits(r: Request): boolean {
    if (r.floor) return false;
    for (const s of this.speaking.values()) if (s.floor) return true;
    return false;
  }

  /** Call every frame: starts the lines whose delay is over. */
  update(): void {
    if (this.pending.length === 0) return;
    const now = this.now();
    const waiting: Request[] = [];
    for (const r of this.pending) {
      if (now < r.at) waiting.push(r);
      // Its moment has passed (a slow download, a tab left in the background): better silence than a stale line.
      else if (now >= r.at + VOICE_MIX.late) continue;
      // Its file is still on the way, or the announcer has the floor: said late rather than not at all.
      else if (!this.audio.isLoaded(r.id) || this.waits(r)) waiting.push(r);
      else this.start(r);
    }
    this.pending = waiting;
  }

  /** The speaker falls silent: the line being said is cut, the ones waiting are dropped. */
  hush(speaker: Speaker): void {
    this.pending = this.pending.filter((r) => r.speaker !== speaker);
    this.speaking.get(speaker)?.stop();
    this.speaking.delete(speaker);
  }

  /** Everyone falls silent and every cooldown is forgotten (a new match, back to the menu). */
  clear(): void {
    this.pending = [];
    for (const s of this.speaking.values()) s.stop();
    this.speaking.clear();
    this.readyAt.clear();
  }

  private start(r: Request): void {
    const current = this.speaking.get(r.speaker);
    if (current && r.priority <= current.priority) return;
    if (r.opts.still && !r.opts.still()) return;
    const place = r.opts.place?.() ?? {};
    // Ultimate calls bypass the other-speaker trim, but still follow their source in the arena.
    const volume = (place.volume ?? 1) * (!r.arena && r.opts.own === false ? VOICE_MIX.others : 1);
    if (volume <= 0) return;
    const spoken: Spoken = { priority: r.priority, stop: () => undefined, floor: r.floor };
    const stop = this.audio.play(r.id, {
      volume,
      ...(place.pan !== undefined ? { pan: place.pan } : {}),
      onEnded: () => {
        if (this.speaking.get(r.speaker) === spoken) this.speaking.delete(r.speaker);
      },
    });
    // Muted, or no audio on this device.
    if (!stop) return;
    current?.stop();
    spoken.stop = stop;
    this.speaking.set(r.speaker, spoken);
    // The cooldown runs from the line that was said: one that lost to another line has not used its turn.
    this.readyAt.set(r.key, this.now() + r.cooldown);
  }
}
