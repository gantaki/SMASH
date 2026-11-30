// Voice packs: what each champion says, by event. One file per champion in packs/, listed here.
// The recorded lines are assets/voice/<championId>/<event>_<n>.mp3 (n from 1, in the order written), generated from
// these texts by tools/voice/generate.ts; voice.test.ts holds the files on disk to the texts here.

import type { ChampionId } from "@smash/content";
import type { SoundDef } from "../manifest.ts";
import { VOICE_EVENTS, VOICE_MIX, type VoiceEvent } from "./events.ts";
import { pyraVoice } from "./packs/pyra.ts";

export interface VoicePack {
  champion: ChampionId;
  /** The synthetic voice the lines are generated with (ElevenLabs text to speech). */
  tts: {
    /** The voice's name in the voice library, for people. */
    voice: string;
    voiceId: string;
    model: string;
    /** The model's voice settings (stability and the like), when its defaults do not fit. */
    settings?: Readonly<Record<string, number | boolean>>;
    /**
     * Median pitch, Hz, above which a take is not this character any more and is generated again: a voice asked to
     * shout climbs out of its register (a grown woman at twice her pitch sounds like a child).
     */
    maxPitch?: number;
  };
  /** Events whose recordings are sped up by this factor after generation (pitch kept): barks said faster than the voice speaks. */
  tempo?: Partial<Record<VoiceEvent, number>>;
  /** Manifest volume of this champion's lines, when the common one does not fit the voice. */
  volume?: number;
  /**
   * The lines, as given to the speech model: the words, with delivery tags in square brackets where the model takes
   * them (`lineText` leaves only the words). Changing a text makes its file stale: generate it again.
   */
  lines: Partial<Record<VoiceEvent, readonly string[]>>;
}

export const VOICE_PACKS: Partial<Record<ChampionId, VoicePack>> = {
  pyra: pyraVoice,
};

export const voicePack = (champion: string): VoicePack | undefined => (VOICE_PACKS as Record<string, VoicePack | undefined>)[champion];

/** The words of a line, without the delivery tags. */
export const lineText = (line: string): string => line.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();

/** File name of a line, without the folder and the extension: `kill_2`. */
export const lineKey = (event: VoiceEvent, index: number): string => `${event}_${index + 1}`;

/** Sound id of everything a champion has to say on an event; its lines are the sound's variants. */
export const voiceSoundId = (champion: string, event: VoiceEvent): string => `voice/${champion}/${event}`;

/** The pack as sounds for the audio engine: one per event, a variant per line. */
export function voiceSounds(pack: VoicePack, events: readonly VoiceEvent[] = VOICE_EVENTS): Record<string, SoundDef> {
  const out: Record<string, SoundDef> = {};
  for (const event of events) {
    const lines = pack.lines[event];
    if (!lines?.length) continue;
    out[voiceSoundId(pack.champion, event)] = {
      files: lines.map((_, i) => `/voice/${pack.champion}/${lineKey(event, i)}.mp3`),
      volume: pack.volume ?? VOICE_MIX.volume,
      bus: "voice",
    };
  }
  return out;
}
