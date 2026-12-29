import { expect, it } from "vitest";
import { getChampion } from "@smash/content";
import { SOUNDS } from "./manifest.ts";
import { arpeggioCue, chordCues, toneCue } from "./tune.ts";

const { primary, secondary } = getChampion("trill").abilities;
const melody = primary?.kind === "projectile" ? primary.melody! : undefined!;
const chain = secondary?.ex?.kind === "projectile" ? secondary.ex.jump!.chain! : undefined!;

it("the notes that count climb the chord, and the tune never plays one tone twice running", () => {
  const tune = Array.from({ length: 24 }, (_, i) => toneCue(i + 1));
  expect(tune.slice(0, 3)).toEqual(["trill_tone_1", "trill_tone_2", "trill_tone_3"]);
  for (let i = 1; i < tune.length; i++) expect(tune[i], `note ${i + 1}`).not.toBe(tune[i - 1]);
});

it("Aria has a voice for every tone held, and an Arpeggio comes down them to the first", () => {
  expect(chordCues(0)).toEqual([]);
  expect(chordCues(melody.tones)).toHaveLength(melody.tones);
  const run = Array.from({ length: chain.hits }, (_, i) => arpeggioCue(i + 1, chain.hits));
  expect(run).toEqual(["aria_voice_3", "aria_voice_2", "aria_voice_1"]);
});

it("every one of them ships, at its written pitch: no variance, and no throttle that would swallow a chord", () => {
  const ids = [...Array.from({ length: 24 }, (_, i) => toneCue(i + 1)), ...chordCues(3), "trill_mute"];
  for (const id of new Set(ids)) {
    expect(SOUNDS[id], id).toBeDefined();
    expect(SOUNDS[id]!.variance ?? 0, id).toBe(0);
  }
});
