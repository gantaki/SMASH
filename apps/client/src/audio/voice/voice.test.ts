import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isChampionId } from "@smash/content";
import { ANNOUNCER_EVENTS, ANNOUNCER_PACKS, ANNOUNCER_RULES, ANNOUNCER_VOICES, announcerFolder, announcerSounds } from "./announcer.ts";
import { VOICE_EVENTS, VOICE_MIX, VOICE_RULES, type VoiceEvent } from "./events.ts";
import { VOICE_PACKS, lineKey, lineText, voiceSoundId, voiceSounds } from "./packs.ts";

const ASSETS = join(import.meta.dirname, "../../../../../assets/voice");
const packs = Object.entries(VOICE_PACKS);

describe("voice rules", () => {
  it("every event has a sane rule", () => {
    for (const event of VOICE_EVENTS) {
      const r = VOICE_RULES[event];
      expect(r.chance, event).toBeGreaterThan(0);
      expect(r.chance, event).toBeLessThanOrEqual(1);
      expect(r.cooldown, event).toBeGreaterThanOrEqual(0);
      expect(r.delay, event).toBeGreaterThanOrEqual(0);
    }
  });

  it("nothing outranks a champion's last words", () => {
    for (const event of VOICE_EVENTS) if (event !== "death") expect(VOICE_RULES[event].priority, event).toBeLessThan(VOICE_RULES.death.priority);
  });
});

describe("voice packs", () => {
  it("there is a pack to test", () => expect(packs.length).toBeGreaterThan(0));

  for (const [id, pack] of packs) {
    describe(id, () => {
      it("belongs to a champion and names its voice", () => {
        expect(pack.champion).toBe(id);
        expect(isChampionId(id)).toBe(true);
        expect(pack.tts.voiceId).not.toBe("");
        expect(pack.tts.model).not.toBe("");
      });

      it(`has at least ${VOICE_MIX.minLines} different lines for every event it voices`, () => {
        for (const [event, lines] of Object.entries(pack.lines)) {
          expect(VOICE_EVENTS, event).toContain(event);
          expect(lines.length, event).toBeGreaterThanOrEqual(VOICE_MIX.minLines);
          const said = lines.map(lineText);
          for (const text of said) expect(text, event).not.toBe("");
          // A cry is the same words in every take; anything else is different words.
          if (!pack.cries?.includes(event as VoiceEvent)) expect(new Set(said).size, event).toBe(said.length);
        }
      });

      it("every line has its recording, made from the text as it is now", () => {
        const dir = join(ASSETS, id);
        const sidecar = JSON.parse(readFileSync(join(dir, "lines.json"), "utf8")) as { lines: Record<string, { text: string; voiceId: string; model: string; seconds: number }> };
        const expected = new Set<string>();
        for (const event of VOICE_EVENTS) {
          (pack.lines[event] ?? []).forEach((line, i) => {
            const name = lineKey(event, i);
            expected.add(`${name}.mp3`);
            expect(existsSync(join(dir, `${name}.mp3`)), `${name}.mp3 is missing: run pnpm voice:gen ${id}`).toBe(true);
            // A text edited after its recording was made: the recording says the old words.
            expect(sidecar.lines[name], `${name} is stale: run pnpm voice:gen ${id}`).toMatchObject({ text: line, voiceId: pack.tts.voiceId, model: pack.tts.model });
            // A bark that outlasts its moment: take it again (pnpm voice:gen ... --force) or shorten the line.
            const max = VOICE_RULES[event].maxSeconds;
            if (max !== undefined) expect(sidecar.lines[name]!.seconds, `${name} is longer than ${event} allows`).toBeLessThanOrEqual(max);
          });
        }
        const onDisk = readdirSync(dir).filter((f) => f.endsWith(".mp3"));
        expect(onDisk.filter((f) => !expected.has(f)), "recordings of lines that are not in the pack").toEqual([]);
      });

      it("is one sound per event for the audio engine, a variant per line", () => {
        const sounds = voiceSounds(pack);
        for (const event of VOICE_EVENTS) {
          const lines = pack.lines[event];
          const def = sounds[voiceSoundId(id, event)];
          if (!lines) {
            expect(def, event).toBeUndefined();
            continue;
          }
          expect(def?.bus, event).toBe("voice");
          expect(def?.files, event).toEqual(lines.map((_, i) => `/voice/${id}/${event}_${i + 1}.mp3`));
        }
        expect(Object.keys(voiceSounds(pack, ["select"]))).toEqual(pack.lines.select ? [voiceSoundId(id, "select")] : []);
      });
    });
  }

  it("the words of a line are its text without the delivery tags", () => {
    expect(lineText("[shouting] Look up!")).toBe("Look up!");
    expect(lineText("No... [gasps] not like this!")).toBe("No... not like this!");
  });
});

for (const voice of ANNOUNCER_VOICES) {
  describe(`the announcer's recordings: ${voice}`, () => {
    const folder = announcerFolder(voice);
    const dir = join(ASSETS, folder);
    const pack = ANNOUNCER_PACKS[voice];

    it("every line has its recording, made from the text as it is now, and short enough for its moment", () => {
      const sidecar = JSON.parse(readFileSync(join(dir, "lines.json"), "utf8")) as { lines: Record<string, { text: string; voiceId: string; model: string; seconds: number }> };
      const expected = new Set<string>();
      for (const event of ANNOUNCER_EVENTS) {
        // The same call may be read more than once (another take of the same words): only the words have to be there.
        (pack.lines[event] ?? []).forEach((line, i) => {
          const name = lineKey(event, i);
          expected.add(`${name}.mp3`);
          expect(lineText(line), name).not.toBe("");
          expect(existsSync(join(dir, `${name}.mp3`)), `${folder}/${name}.mp3 is missing: run pnpm voice:gen ${folder}`).toBe(true);
          expect(sidecar.lines[name], `${folder}/${name} is stale: run pnpm voice:gen ${folder}`).toMatchObject({ text: line, voiceId: pack.tts.voiceId, model: pack.tts.model });
          const max = ANNOUNCER_RULES[event].maxSeconds;
          if (max !== undefined) expect(sidecar.lines[name]!.seconds, `${folder}/${name} is longer than ${event} allows`).toBeLessThanOrEqual(max);
        });
      }
      const onDisk = readdirSync(dir).filter((f) => f.endsWith(".mp3"));
      expect(onDisk.filter((f) => !expected.has(f)), "recordings of lines that are not in the pack").toEqual([]);
    });

    it("is one sound per moment on the voice bus", () => {
      const sounds = announcerSounds(voice);
      for (const event of ANNOUNCER_EVENTS) {
        const def = sounds[voiceSoundId(folder, event)];
        expect(def?.bus, event).toBe("voice");
        expect(def?.files, event).toEqual((pack.lines[event] ?? []).map((_, i) => `/voice/${folder}/${event}_${i + 1}.mp3`));
      }
    });
  });
}

it("every voice of the announcer says the same calls", () => {
  for (const voice of ANNOUNCER_VOICES) expect(ANNOUNCER_PACKS[voice].lines, voice).toEqual(ANNOUNCER_PACKS.male.lines);
});
