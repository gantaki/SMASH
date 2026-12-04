// The announcer (ADR 0042): one voice over the whole match (the player picks which, or none) that says how it stands (the round, the fight, a death,
// the orb, the end), in the same words for everyone on a team. Its moments and their rules are here, with its lines;
// what triggers them is announcerCues.ts. It is a speaker of the VoiceDirector like a champion, one that holds the
// floor: a champion's line that comes due while it speaks waits for it.
//
// Adding a moment: add its id and rule here, emit it in announcerCues.ts, write its lines and generate them for every
// voice (`pnpm voice:gen announcer`).

import { packSounds, type LinePack } from "./packs.ts";

export const ANNOUNCER_EVENTS = [
  "round1",
  "round2",
  "round3",
  "round4",
  "round5",
  "matchPoint",
  "finalRound",
  "fight",
  "suddenDeath",
  "orbAlly",
  "orbEnemy",
  "allyDown",
  "enemyDown",
  "lastStanding",
  "draw",
  "victory",
  "defeat",
] as const;

export type AnnouncerEvent = (typeof ANNOUNCER_EVENTS)[number];

/** The rounds that have a call of their own; a later one (only after draws) is not called by number. */
export const ROUND_CALLS: readonly AnnouncerEvent[] = ["round1", "round2", "round3", "round4", "round5"];

export interface AnnouncerRule {
  /** When it is said, for whoever writes the lines. */
  about: string;
  /** The announcer says one line at a time: a new line cuts the one being said only if its priority is higher. */
  priority: number;
  /** Real seconds between the moment and the line. */
  delay: number;
  /** The longest a recording may be, seconds (as VoiceRule.maxSeconds). */
  maxSeconds?: number;
}

export const ANNOUNCER_RULES: Record<AnnouncerEvent, AnnouncerRule> = {
  // Over the countdown (3 s): done well before "Fight!".
  round1: { about: "The countdown of the first round.", priority: 4, delay: 0.3, maxSeconds: 2 },
  round2: { about: "The countdown of the second round.", priority: 4, delay: 0.3, maxSeconds: 2 },
  round3: { about: "The countdown of the third round.", priority: 4, delay: 0.3, maxSeconds: 2 },
  round4: { about: "The countdown of the fourth round (after a draw).", priority: 4, delay: 0.3, maxSeconds: 2 },
  round5: { about: "The countdown of the fifth round (after a draw).", priority: 4, delay: 0.3, maxSeconds: 2 },
  matchPoint: { about: "The countdown of a round that can end the match for one side; said in place of its number.", priority: 4, delay: 0.3, maxSeconds: 2 },
  finalRound: { about: "The countdown of a round that ends the match whoever wins it; said in place of its number.", priority: 4, delay: 0.3, maxSeconds: 2 },
  fight: { about: "The countdown is over. One word, a blow.", priority: 5, delay: 0, maxSeconds: 1.2 },
  suddenDeath: { about: "Sudden death: the zone starts closing in.", priority: 3, delay: 0 },
  orbAlly: { about: "The viewer or a team-mate broke the orb.", priority: 2, delay: 0.3 },
  orbEnemy: { about: "An enemy broke the orb.", priority: 2, delay: 0.3 },
  // Over the victim's last words; the killer's line waits for it.
  allyDown: { about: "A team-mate of the viewer fell, and the round goes on.", priority: 3, delay: 0.15 },
  enemyDown: { about: "An enemy fell, and the round goes on.", priority: 3, delay: 0.15 },
  lastStanding: { about: "A team-mate fell and the viewer is the last of the team standing; said in place of allyDown.", priority: 4, delay: 0.15 },
  draw: { about: "The round ended with nobody standing on either side: it is replayed.", priority: 5, delay: 1 },
  victory: { about: "The viewer's team won the match.", priority: 6, delay: 0.3 },
  defeat: { about: "The viewer's team lost the match.", priority: 6, delay: 0.3 },
};

/** The speaker's name in the VoiceDirector (whichever voice speaks), and the folder its recordings are under. */
export const ANNOUNCER = "announcer";

/** The announcer's voices: the player picks one in the settings ("Announcer"), or none. */
export const ANNOUNCER_VOICES = ["male", "female"] as const;
export type AnnouncerVoice = (typeof ANNOUNCER_VOICES)[number];

/** Folder of a voice's recordings under assets/voice/: `announcer/male`. */
export const announcerFolder = (voice: AnnouncerVoice): string => `${ANNOUNCER}/${voice}`;

// A herald of an old arena that reports and never cheers. Every call is short and final, in the same words every time
// (the variants are other readings of the same call, as in the genre, where a call is known by its first syllable); no
// names, no jokes. Both voices say the same lines, so a call means the same whichever is picked. No delivery tags:
// each voice's own manner is the one it was designed with.
export const ANNOUNCER_LINES: Record<AnnouncerEvent, readonly string[]> = {
  round1: ["Round one."],
  round2: ["Round two."],
  round3: ["Round three."],
  round4: ["Round four."],
  round5: ["Round five."],
  matchPoint: ["Match point.", "Match point."],
  finalRound: ["Final round.", "Final round."],
  fight: ["Fight!", "Fight!", "Fight!"],
  suddenDeath: ["Sudden death.", "Sudden death!", "The void closes in."],
  orbAlly: ["Orb secured.", "The orb is yours."],
  orbEnemy: ["The enemy took the orb.", "Orb lost."],
  allyDown: ["Ally down.", "Ally down.", "An ally has fallen."],
  enemyDown: ["Enemy down.", "Enemy down.", "An enemy has fallen."],
  lastStanding: ["You stand alone.", "Last one standing."],
  draw: ["Draw.", "Double knockout."],
  victory: ["Victory!", "Victory.", "The match is yours."],
  defeat: ["Defeat.", "Defeat.", "The match is lost."],
};

/** Each voice: the same lines, made with ElevenLabs Voice Design from the description in assets/voice/README.md. */
export const ANNOUNCER_PACKS: Record<AnnouncerVoice, LinePack<AnnouncerEvent>> = {
  // A deep, measured herald (Voice Design take B_1). No `maxPitch`: the voice is a gravelly bass (70-110 Hz) with too
  // little that repeats for the generator's pitch measure, which reads its formants as 350-500 Hz and would reject
  // every take.
  male: { tts: { voice: "Arena Announcer (SMASH)", voiceId: "1jOAswy1sXPzp5aZywdK", model: "eleven_v3" }, lines: ANNOUNCER_LINES },
  // A cold, unhurried woman, low-medium (Voice Design take A_1; about 190 Hz). `maxPitch` keeps a call that climbs
  // into a shout out.
  female: { tts: { voice: "Arena Announcer F (SMASH)", voiceId: "2hJNEHLKNbQo9WlYXcdO", model: "eleven_v3", maxPitch: 330 }, lines: ANNOUNCER_LINES },
};

/** A voice's lines as sounds for the audio engine. */
export const announcerSounds = (voice: AnnouncerVoice, events: readonly AnnouncerEvent[] = ANNOUNCER_EVENTS) => packSounds(announcerFolder(voice), ANNOUNCER_PACKS[voice], events);
