// Which tone of Trill's tune a landing plays (docs/champions/trill.md, "The tune"; the files: tools/sfx/melody.py). Pure:
// the sim says how many of his notes landed in a row, or which landing of his Arpeggio it was, and this names the sound.

/** The first notes climb the chord Aria will play: do, mi, sol. */
const CLIMB = [1, 2, 3] as const;
/** Past a full chord the tune goes round over it (do above, la, sol, mi, sol), so no note is ever heard twice running. */
const ROUND = [4, 5, 3, 2, 3] as const;

/** The sound of the `hits`-th note in a row to land. */
export function toneCue(hits: number): string {
  const i = Math.max(1, Math.floor(hits)) - 1;
  return `trill_tone_${i < CLIMB.length ? CLIMB[i] : ROUND[(i - CLIMB.length) % ROUND.length]}`;
}

/** The voices Aria is played with for `tones` held: one more for each, all three the whole chord. */
export const chordCues = (tones: number): string[] => CLIMB.slice(0, Math.max(0, tones)).map((n) => `aria_voice_${n}`);

/** The voice of an Arpeggio's landing number `hit` of `hits`: down the chord as it weakens, home on the last. */
export const arpeggioCue = (hit: number, hits: number): string => `aria_voice_${Math.min(CLIMB.length, Math.max(1, hits - hit + 1))}`;
