// Voice events: the moments a champion can have a line for, and the rules by which a line gets said.
// An event is only a name and its rule here. What triggers it is in matchCues.ts (in a fight) or at the call site
// (the menu's `select`); what is said is in the champion's pack (packs/<championId>.ts).
//
// Adding an event: add its id and rule here, emit it (matchCues.ts for anything that happens in a fight), write its
// lines in the packs and generate them (`pnpm voice:gen`). A pack without lines for an event stays silent on it.

export const VOICE_EVENTS = ["select", "intro", "ultimate", "energyFull", "kill", "death", "victory", "slam", "companion", "lowHealth", "signature", "hurt", "effort", "primary", "secondary", "mobility", "mobilityEx", "guard", "control"] as const;

export type VoiceEvent = (typeof VOICE_EVENTS)[number];

export interface VoiceRule {
  /** When it is said, for whoever writes the lines. */
  about: string;
  /**
   * A champion says one line at a time. A new line cuts the one being said only if its priority is higher;
   * otherwise it is dropped.
   */
  priority: number;
  /** Chance that the event is voiced at all, 0..1: a frequent event must not get a line every time. */
  chance: number;
  /** Seconds before the same champion voices this event again. */
  cooldown: number;
  /** Real seconds between the event and the line. */
  delay: number;
  /** "viewer": only the player's own champion says it. "anyone": every champion in the fight does. */
  who: "viewer" | "anyone";
  /**
   * Heard from a champion the viewer cannot see (fog of war, a veil). Only for what the game announces anyway: a
   * line that tells of a hidden enemy's health or where it stands gives away what the fog hides.
   */
  unseen?: boolean;
  /**
   * The longest a recording of this event may be, seconds: a bark in the middle of a fight has to be over while its
   * moment still is. The generator takes it again until it fits; voice.test.ts holds the recordings to it.
   */
  maxSeconds?: number;
  /**
   * Heard by everyone on the arena as loud as the player's own lines, wherever the speaker stands and the camera
   * looks (only the side it comes from is kept): a warning every player must hear, not a remark from across the arena.
   */
  arena?: boolean;
  /**
   * A sound, not words (a grunt, a gasp): the generator does not hold the take to the line's letters, which only tell
   * the speech model how to sound, nor to the pack's `maxPitch` (breath reads as a high pitch to its measure).
   */
  wordless?: boolean;
}

const bark = (about: string, cooldown: number, chance = 1): VoiceRule => ({
  about, priority: 1, chance, cooldown, delay: 0, who: "anyone", maxSeconds: 1.2,
});

export const VOICE_RULES: Record<VoiceEvent, VoiceRule> = {
  primary: bark("Basic attack.", 16, 0.15),
  secondary: bark("Secondary release.", 10),
  mobility: bark("Movement ability.", 12),
  mobilityEx: bark("EX movement ability.", 12),
  guard: bark("Defensive ability.", 12),
  control: bark("Control ability.", 12),
  select: { about: "Picked in the champion select.", priority: 5, chance: 1, cooldown: 0, delay: 0, who: "viewer" },
  // After the announcer's first "Fight!" (a line that comes due while the announcer speaks waits for it anyway).
  intro: { about: "The match begins: right after the first round's \"Fight!\".", priority: 2, chance: 1, cooldown: 0, delay: 0.8, who: "viewer" },
  // The quickest ultimate lands 1.5 s after its wind-up starts.
  ultimate: { about: "Starts the ultimate. Two or three words, the loudest line of the fight, shouted or screamed: over before the ultimate lands.", priority: 4, chance: 1, cooldown: 5, delay: 0, who: "anyone", unseen: true, maxSeconds: 1.4, arena: true },
  // After the chime of the full bar (`energy_full`), not over it.
  energyFull: { about: "The energy bar filled up: the ultimate is ready.", priority: 2, chance: 1, cooldown: 20, delay: 0.45, who: "viewer" },
  // After the knockout cue and the victim's own last words.
  kill: { about: "Killed an enemy champion (a round won).", priority: 3, chance: 1, cooldown: 0, delay: 0.9, who: "anyone", unseen: true },
  death: { about: "Killed. Last words: short, cut off.", priority: 6, chance: 1, cooldown: 0, delay: 0, who: "anyone", unseen: true },
  victory: { about: "The match is won.", priority: 5, chance: 1, cooldown: 0, delay: 0.6, who: "anyone", unseen: true },
  slam: { about: "Threw an enemy champion into a wall.", priority: 2, chance: 0.75, cooldown: 8, delay: 0.25, who: "anyone" },
  companion: { about: "Sends the companion out. An order snapped mid-fight: two or three words, no names.", priority: 1, chance: 0.5, cooldown: 12, delay: 0, who: "anyone", maxSeconds: 1.2 },
  lowHealth: { about: "Nearly dead and well behind, in a lull of the fight (VOICE_MIX.lowHealth). Defiance, not fear.", priority: 3, chance: 1, cooldown: 30, delay: 0, who: "anyone" },
  // Every few hits at most: the moment that is the champion's own, not a running commentary.
  signature: { about: "Its signature ability (the pack's `signature`) hit an enemy champion. Two or three words.", priority: 2, chance: 0.4, cooldown: 12, delay: 0.15, who: "anyone", maxSeconds: 2 },
  // Wordless: grunts under the fight, lower than any line; a pain grunt cuts an effort.
  hurt: { about: "Took a heavy blow (VOICE_MIX.hurt) or was thrown into a wall. A grunt of pain, no words.", priority: 1, chance: 0.8, cooldown: 4, delay: 0, who: "anyone", maxSeconds: 1, wordless: true },
  effort: { about: "Released a heavy blow (the pack's `efforts`). A grunt of effort, no words.", priority: 0, chance: 0.5, cooldown: 3, delay: 0, who: "anyone", maxSeconds: 1, wordless: true },
};

/** Mix and thresholds of the voice system (presentation: none of it reaches the simulation). */
export const VOICE_MIX = {
  /** Manifest volume of a line; the files sit at the same loudness as the sound effects. */
  volume: 0.95,
  /** A champion that is not the player's own speaks this much quieter (and from where it stands). */
  others: 0.8,
  /** Fewest lines an event may have in a pack: with fewer, a line said twice in a row is the rule, not the exception. */
  minLines: 3,
  /**
   * `lowHealth` is said by a champion at or under `self` of its max health that has not been hurt for `quiet`
   * seconds, while an enemy champion still has `enemy` of its own or more: losing, and with a breath to say so.
   */
  lowHealth: { self: 0.2, quiet: 3, enemy: 0.5 },
  /** `hurt` is grunted on one hit of at least `minDamage` that is not damage over time, and on a slam. */
  hurt: { minDamage: 18 },
  /** Seconds a hit keeps the credit for a kill, and for a slam. */
  killCredit: 4,
  slamCredit: 1.5,
  /** A line whose file was still loading when it was asked for is said late, but no later than this, seconds. */
  late: 2.5,
} as const;
