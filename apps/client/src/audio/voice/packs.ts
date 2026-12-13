// Voice packs: what each champion says, by event. One file per champion in packs/, listed here.
// The recorded lines are assets/voice/<championId>/<event>_<n>.mp3 (n from 1, in the order written), generated from
// these texts by tools/voice/generate.ts; voice.test.ts holds the files on disk to the texts here.

import type { ChampionId } from "@smash/content";
import type { SoundDef } from "../manifest.ts";
import { VOICE_EVENTS, VOICE_MIX, type VoiceEvent } from "./events.ts";
import { cairnVoice } from "./packs/cairn.ts";
import { ferroVoice } from "./packs/ferro.ts";
import { grakkVoice } from "./packs/grakk.ts";
import { haulVoice } from "./packs/haul.ts";
import { luneVoice } from "./packs/lune.ts";
import { quillVoice } from "./packs/quill.ts";
import { pyraVoice } from "./packs/pyra.ts";
import { asset } from "../../asset.ts";

/** The synthetic voice a pack's lines are generated with (ElevenLabs text to speech). */
export interface VoiceTts {
  /** The voice's name in the voice library, for people. */
  voice: string;
  voiceId: string;
  /** Locally rendered packs must never be sent to the cloud TTS service. */
  local?: boolean;
  model: string;
  /** The model's voice settings (stability and the like), when its defaults do not fit. */
  settings?: Readonly<Record<string, number | boolean>>;
  /**
   * Median pitch, Hz, above which a take is not this character any more and is generated again: a voice asked to
   * shout climbs out of its register (a grown woman at twice her pitch sounds like a child).
   */
  maxPitch?: number;
}

/** Lines by event, in one voice: a champion's pack, or the announcer's (announcer.ts). */
export interface LinePack<E extends string> {
  tts: VoiceTts;
  /** Events whose recordings are sped up by this factor after generation (pitch kept): barks said faster than the voice speaks. */
  tempo?: Partial<Record<E, number>>;
  /** Manifest volume of these lines, when the common one does not fit the voice. */
  volume?: number;
  /**
   * The lines, as given to the speech model: the words, with delivery tags in square brackets where the model takes
   * them (`lineText` leaves only the words). Changing a text makes its file stale: generate it again.
   */
  lines: Partial<Record<E, readonly string[]>>;
  /**
   * Events said as one cry: their lines may be the same words, takes of another delivery (Rosmar's "HEAVE-HO!").
   * Elsewhere an event's lines are different words, so that no line is heard twice in a row.
   */
  cries?: readonly E[];
}

/** What makes a champion grunt (`effort`): the release of an ability, by its id (an EX by its own), or only its charged blow as it lands. */
export type EffortTrigger = string | { ability: string; charged: true };

export interface VoicePack extends LinePack<VoiceEvent> {
  champion: ChampionId;
  /** Optional release barks indexed by ability id, including distinct EX versions. */
  calls?: Readonly<Record<string, VoiceEvent>>;
  /** Abilities whose hit on an enemy champion is the champion's own moment (`signature`), by id (an EX by its own). */
  signature?: readonly string[];
  /**
   * Heavy blows that get a grunt of effort (`effort`): the release of an ability (its `abilityFire`, and a carry's
   * throw), or with `charged`, only its charged blow as it lands (an empowered strike, a chain's finisher).
   */
  efforts?: readonly EffortTrigger[];
}

export const VOICE_PACKS: Partial<Record<ChampionId, VoicePack>> = {
  ferro: ferroVoice,
  pyra: pyraVoice,
  haul: haulVoice,
  grakk: grakkVoice,
  cairn: cairnVoice,
  quill: quillVoice,
  lune: luneVoice,
};

export const voicePack = (champion: string): VoicePack | undefined => (VOICE_PACKS as Record<string, VoicePack | undefined>)[champion];

/** The words of a line, without the delivery tags. */
export const lineText = (line: string): string => line.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();

/** File name of a line, without the folder and the extension: `kill_2`. */
export const lineKey = (event: string, index: number): string => `${event}_${index + 1}`;

/**
 * Sound id of everything a speaker has to say on an event; its lines are the sound's variants. `speaker` is the folder
 * of its recordings: a champion's id, or `announcer`.
 */
export const voiceSoundId = (speaker: string, event: string): string => `voice/${speaker}/${event}`;

/** A pack as sounds for the audio engine: one per event, a variant per line, from `assets/voice/<folder>/`. */
export function packSounds<E extends string>(folder: string, pack: LinePack<E>, events: readonly E[]): Record<string, SoundDef> {
  const out: Record<string, SoundDef> = {};
  for (const event of events) {
    const lines = pack.lines[event];
    if (!lines?.length) continue;
    out[voiceSoundId(folder, event)] = {
      files: lines.map((_, i) => asset(`/voice/${folder}/${lineKey(event, i)}.mp3`)),
      volume: pack.volume ?? VOICE_MIX.volume,
      bus: "voice",
    };
  }
  return out;
}

/** A champion's pack as sounds for the audio engine. */
export const voiceSounds = (pack: VoicePack, events: readonly VoiceEvent[] = VOICE_EVENTS): Record<string, SoundDef> => packSounds(pack.champion, pack, events);
