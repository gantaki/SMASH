// Generates the voice lines with ElevenLabs text to speech: the texts of the champions' voice packs
// (apps/client/src/audio/voice/packs/) become assets/voice/<championId>/<event>_<n>.mp3, and the announcer's
// (apps/client/src/audio/voice/announcer.ts) assets/voice/announcer/<voice>/<event>_<n>.mp3, for each of its voices.
//
// Usage: pnpm voice:gen [championId | announcer | announcer/<voice> ...] [--only <event or event_n>,...] [--force] [--takes <n>] [--no-check] [--dry]
//   none named: every pack. A line is generated only if it has no file yet or its text, voice or model changed
//   since (kept in assets/voice/<championId>/lines.json); --force generates again whatever is selected, e.g.
//   `pnpm voice:gen pyra --only kill_2 --force` for another take of one line.
//   Files of lines that are no longer in the pack are deleted.
// Needs ffmpeg, curl and ELEVENLABS_API_KEY in the environment (text to speech; speech to text for the check).
//
// Each take is post-processed like the sound effects (silence trimmed, and the breath the model trails off on; mean
// level about -17 dB with the peak capped at -1 dB, short fades, mono 44.1 kHz MP3; sped up where the pack says so)
// and then held to what can be measured:
//   - it says its words: transcribed back (the model sometimes reads a delivery tag aloud or drops a word); not a
//     wordless line (a grunt: VoiceRule.wordless), whose letters only tell the model how to sound;
//   - it is in the voice's register: median pitch under the pack's `tts.maxPitch` (a shouted take climbs out of it);
//   - it fits its moment: no longer than the event's `maxSeconds`;
//   - it starts at once: no breath or pause before the first word.
// A take that fails is generated again, up to --takes times (5 by default); the best one is kept, and if even that
// one fails the tool says what is wrong with it and exits with an error.
// None of this can hear whether a line is acted well. Listen to every new take.

import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ANNOUNCER_EVENTS, ANNOUNCER_PACKS, ANNOUNCER_RULES, ANNOUNCER_VOICES, announcerFolder, type AnnouncerEvent } from "../../apps/client/src/audio/voice/announcer.ts";
import { VOICE_EVENTS, VOICE_RULES, type VoiceEvent } from "../../apps/client/src/audio/voice/events.ts";
import { VOICE_PACKS, lineKey, lineText, type LinePack } from "../../apps/client/src/audio/voice/packs.ts";

const ROOT = join(import.meta.dirname, "../..");
const OUT = join(ROOT, "assets/voice");
const API = "https://api.elevenlabs.io/v1";
const STT_MODEL = "scribe_v1";
const MEAN_DB = -17;
const PEAK_DB = -1;
/** Quieter than this at the start is silence, as for the sound effects. */
const SILENCE_DB = -42;
/**
 * The end is cut where the take last comes within this many dB of its peak, `TAIL_KEEP` seconds later: the speech
 * model lets a line out on half a second of breath, which sits above any fixed threshold and makes a bark outlast
 * its moment.
 */
const TAIL_DB = 30;
const TAIL_KEEP = 0.06;
/** Sounds a delivery tag may add to a take (a gasp, a laugh): the check does not count them as words. */
const INTERJECTIONS = new Set(["ah", "agh", "argh", "ha", "haha", "heh", "hm", "hmm", "huh", "mm", "oh", "ooh", "ugh", "uh", "um"]);
const FADE_OUT = 0.04;
/** The longest a take may wait before its first loud sound, seconds: a line said late is a line said over the wrong moment. */
const MAX_LEAD = 0.2;
/** "Loud": within this many dB of the take's loudest moment. */
const LEAD_DB = 18;
/** Sample rate the takes are measured at, and the range a voice's pitch is looked for in, Hz. */
const MEASURE_RATE = 16000;
const PITCH_RANGE = { min: 80, max: 500 };

/** What lines.json keeps for each file: what it was generated from, and what came out. */
interface LineRecord {
  text: string;
  voiceId: string;
  model: string;
  /** Speed-up applied after generation (the pack's `tempo` for the event), when there is one. */
  tempo?: number;
  /** What the speech-to-text check heard. */
  heard?: string;
  seconds: number;
  /** Median pitch of the voiced parts, Hz. */
  pitch?: number;
}
interface Sidecar {
  voice: string;
  lines: Record<string, LineRecord>;
}

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(name);
const onlyAt = args.indexOf("--only");
const only = onlyAt >= 0 ? (args[onlyAt + 1] ?? "").split(",").filter(Boolean) : null;
const takesAt = args.indexOf("--takes");
const takes = Math.max(1, Number(takesAt >= 0 ? args[takesAt + 1] : 5) || 1);
const wanted = args.filter((a, i) => !a.startsWith("--") && !(onlyAt >= 0 && i === onlyAt + 1) && !(takesAt >= 0 && i === takesAt + 1));
const force = flag("--force");
const dry = flag("--dry");
const check = !flag("--no-check");
// Behind a proxy that signs the requests itself any value will do.
const key = process.env.ELEVENLABS_API_KEY ?? "";

/** A pack of lines and where they go: a champion's, or the announcer's. */
interface Source {
  /** Folder under assets/voice/. */
  id: string;
  pack: LinePack<string>;
  events: readonly string[];
  maxSeconds: (event: string) => number | undefined;
  /** A sound, not words (VoiceRule.wordless): not held to its letters. */
  wordless: (event: string) => boolean;
}

const SOURCES: Source[] = [
  ...Object.values(VOICE_PACKS).map((pack): Source => ({ id: pack.champion, pack, events: VOICE_EVENTS, maxSeconds: (e) => VOICE_RULES[e as VoiceEvent].maxSeconds, wordless: (e) => VOICE_RULES[e as VoiceEvent].wordless === true })),
  ...ANNOUNCER_VOICES.map((voice): Source => ({ id: announcerFolder(voice), pack: ANNOUNCER_PACKS[voice], events: ANNOUNCER_EVENTS, maxSeconds: (e) => ANNOUNCER_RULES[e as AnnouncerEvent].maxSeconds, wordless: () => false })),
];

/** A source is asked for by its folder, or by the folder above it (`announcer`: every voice of the announcer). */
const asked = (id: string): boolean => wanted.length === 0 || wanted.some((w) => id === w || id.startsWith(`${w}/`));

for (const w of wanted) if (!SOURCES.some((s) => s.id === w || s.id.startsWith(`${w}/`))) throw new Error(`No voice pack for "${w}". Packs: ${SOURCES.map((s) => s.id).join(", ")}`);

function run(cmd: string, argv: string[]): { stdout: string; stderr: string } {
  const r = spawnSync(cmd, argv, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`${cmd}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${cmd} failed (${r.status}): ${r.stderr.slice(-600)}`);
  return { stdout: r.stdout, stderr: r.stderr };
}

/** A curl call that fails on an HTTP error, with the API's own message. */
function api(argv: string[], out: string): void {
  const { stdout } = run("curl", ["-sS", "-o", out, "-w", "%{http_code}", "-H", `xi-api-key: ${key}`, ...argv]);
  if (!stdout.startsWith("2")) throw new Error(`ElevenLabs answered ${stdout}: ${readFileSync(out, "utf8").slice(0, 400)}`);
}

function speak(pack: LinePack<string>, line: string, out: string): void {
  const body = { text: line, model_id: pack.tts.model, ...(pack.tts.settings ? { voice_settings: pack.tts.settings } : {}) };
  api(["-X", "POST", `${API}/text-to-speech/${pack.tts.voiceId}?output_format=mp3_44100_192`, "-H", "Content-Type: application/json", "-d", JSON.stringify(body)], out);
}

function transcribe(file: string, tmp: string): string {
  const out = join(tmp, "heard.json");
  api(["-X", "POST", `${API}/speech-to-text`, "-F", `model_id=${STT_MODEL}`, "-F", "language_code=en", "-F", "tag_audio_events=false", "-F", `file=@${file}`], out);
  return String((JSON.parse(readFileSync(out, "utf8")) as { text?: string }).text ?? "").trim();
}

function levels(file: string, filter: string): { mean: number; max: number } {
  const { stderr } = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", `${filter},volumedetect`, "-f", "null", "-"]);
  const mean = Number(/mean_volume: (-?[\d.]+) dB/.exec(stderr)?.[1]);
  const max = Number(/max_volume: (-?[\d.]+) dB/.exec(stderr)?.[1]);
  if (!Number.isFinite(mean) || !Number.isFinite(max)) throw new Error(`could not measure ${file}`);
  return { mean, max };
}

const seconds = (file: string): number => Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).stdout);

/** Trims, levels and encodes a raw take, `tempo` times faster at the same pitch; returns the length of the result, seconds. */
function master(raw: string, tmp: string, out: string, tempo: number): number {
  const head = `silenceremove=start_periods=1:start_threshold=${SILENCE_DB}dB`;
  const peak = levels(raw, "aformat=channel_layouts=mono").max;
  const tail = `silenceremove=start_periods=1:start_threshold=${(peak - TAIL_DB).toFixed(1)}dB:start_silence=${TAIL_KEEP}`;
  const trim = `aformat=channel_layouts=mono,${head},areverse,${tail},areverse`;
  // Trimmed to a file first: the fade-out needs the trimmed length.
  const trimmed = join(tmp, "trimmed.wav");
  run("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-af", tempo === 1 ? trim : `${trim},atempo=${tempo}`, "-ar", "44100", trimmed]);
  const length = seconds(trimmed);
  const { mean, max } = levels(trimmed, "anull");
  const gain = Math.min(MEAN_DB - mean, PEAK_DB - max);
  const fade = `afade=t=in:d=0.003,afade=t=out:st=${Math.max(0, length - FADE_OUT).toFixed(3)}:d=${FADE_OUT}`;
  run("ffmpeg", ["-y", "-loglevel", "error", "-i", trimmed, "-af", `volume=${gain.toFixed(2)}dB,${fade}`, "-ac", "1", "-ar", "44100", "-b:a", "96k", out]);
  return Number(seconds(out).toFixed(2));
}

/**
 * What can be measured of how a take sounds: the median pitch of its voiced parts (autocorrelation, 40 ms frames),
 * and how long it waits before its first loud sound.
 */
function measure(file: string): { pitch: number; lead: number } {
  const r = spawnSync("ffmpeg", ["-loglevel", "error", "-i", file, "-ac", "1", "-ar", String(MEASURE_RATE), "-f", "f32le", "-"], { maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`could not decode ${file}`);
  const x = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.byteLength / 4));
  const frame = Math.round(0.04 * MEASURE_RATE);
  const hop = Math.round(0.01 * MEASURE_RATE);
  const minLag = Math.floor(MEASURE_RATE / PITCH_RANGE.max);
  const maxLag = Math.ceil(MEASURE_RATE / PITCH_RANGE.min);
  const pitches: number[] = [];
  const levels: number[] = [];
  for (let at = 0; at + frame <= x.length; at += hop) {
    let mean = 0;
    for (let i = 0; i < frame; i++) mean += x[at + i]!;
    mean /= frame;
    let energy = 0;
    for (let i = 0; i < frame; i++) energy += (x[at + i]! - mean) ** 2;
    levels.push(Math.sqrt(energy / frame));
    // Too quiet to have a pitch worth counting.
    if (Math.sqrt(energy / frame) < 0.02) continue;
    let best = 0;
    let bestLag = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i + lag < frame; i++) sum += (x[at + i]! - mean) * (x[at + i + lag]! - mean);
      if (sum > best) {
        best = sum;
        bestLag = lag;
      }
    }
    // Voiced: the frame repeats itself at that lag.
    if (bestLag > 0 && best / energy > 0.45) pitches.push(MEASURE_RATE / bestLag);
  }
  pitches.sort((a, b) => a - b);
  const peak = Math.max(...levels, 1e-9);
  const loud = levels.findIndex((l) => 20 * Math.log10(l / peak + 1e-9) > -LEAD_DB);
  return { pitch: Math.round(pitches[Math.floor(pitches.length / 2)] ?? 0), lead: Math.max(0, loud) * (hop / MEASURE_RATE) };
}

/** Lowercase words only, whatever the punctuation, without the sounds that are not words. */
const words = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !INTERJECTIONS.has(w))
    .join(" ");

let made = 0;
const suspect: string[] = [];

for (const { id, pack, events, maxSeconds: limit, wordless } of SOURCES) {
  if (!asked(id)) continue;
  if (pack.tts.local) {
    console.log(`${id} uses local synthesis. See assets/voice/README.md for the render command.`);
    continue;
  }
  const dir = join(OUT, id);
  const sidecarPath = join(dir, "lines.json");
  const sidecar: Sidecar = existsSync(sidecarPath) ? (JSON.parse(readFileSync(sidecarPath, "utf8")) as Sidecar) : { voice: pack.tts.voice, lines: {} };
  sidecar.voice = pack.tts.voice;
  if (!dry) mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), "smash-voice-"));
  const keep = new Set<string>();

  for (const event of events) {
    (pack.lines[event] ?? []).forEach((line, i) => {
      const name = lineKey(event, i);
      keep.add(name);
      const file = join(dir, `${name}.mp3`);
      const selected = !only || only.includes(event) || only.includes(name);
      const had = sidecar.lines[name];
      const tempo = pack.tempo?.[event] ?? 1;
      const fresh = existsSync(file) && had?.text === line && had.voiceId === pack.tts.voiceId && had.model === pack.tts.model && (had.tempo ?? 1) === tempo;
      if (fresh && had && had.pitch === undefined && !dry) {
        // A recording from before takes were measured.
        had.pitch = measure(file).pitch;
        made++;
      }
      if (!selected || (fresh && !force)) return;
      if (dry) return console.log(`${id}/${name}  would generate: ${line}`);
      const raw = join(tmp, "raw.mp3");
      const take = join(tmp, "take.mp3");
      const kept = join(tmp, "kept.mp3");
      const maxSeconds = limit(event);
      /** `over`: how far past its limits a take is, as shares of them: between takes with as many problems, the lesser one. */
      let best: { record: LineRecord; wrong: string[]; over: number } | null = null;
      let tried = 0;
      while (tried < takes && (!best || best.wrong.length > 0)) {
        tried++;
        speak(pack, line, raw);
        const length = master(raw, tmp, take, tempo);
        const { pitch, lead } = measure(take);
        const record: LineRecord = { text: line, voiceId: pack.tts.voiceId, model: pack.tts.model, ...(tempo !== 1 ? { tempo } : {}), seconds: length, pitch };
        const wrong: string[] = [];
        // A grunt is not held to its letters ("Oof!" only tells the model how to sound).
        const sound = wordless(event);
        if (check && !sound) {
          record.heard = transcribe(take, tmp);
          if (words(record.heard) !== words(lineText(line))) wrong.push(`heard "${record.heard}"`);
        }
        let over = 0;
        // A grunt is not held to the register: breath in it reads as a high pitch, or as none.
        if (pack.tts.maxPitch !== undefined && !sound) {
          // A take with nothing voiced in it (a whisper) cannot be held to the register: not passed unheard.
          if (pitch === 0) wrong.push("no pitch could be measured");
          else if (pitch > pack.tts.maxPitch) {
            wrong.push(`pitch ${pitch} Hz, over ${pack.tts.maxPitch}`);
            over += pitch / pack.tts.maxPitch - 1;
          }
        }
        if (maxSeconds !== undefined && length > maxSeconds) {
          wrong.push(`${length.toFixed(2)} s, over ${maxSeconds}`);
          over += length / maxSeconds - 1;
        }
        if (lead > MAX_LEAD) {
          wrong.push(`starts ${lead.toFixed(2)} s in`);
          over += lead / MAX_LEAD - 1;
        }
        if (!best || wrong.length < best.wrong.length || (wrong.length === best.wrong.length && over < best.over)) {
          best = { record, wrong, over };
          copyFileSync(take, kept);
        }
      }
      if (!best) return;
      copyFileSync(kept, file);
      sidecar.lines[name] = best.record;
      made++;
      if (best.wrong.length > 0) suspect.push(`${id}/${name} (${best.wrong.join("; ")})`);
      const note = `${tried > 1 ? `  take ${tried}` : ""}${best.wrong.length > 0 ? `   !! ${best.wrong.join("; ")}` : ""}`;
      console.log(`${id}/${name}  ${best.record.seconds.toFixed(2)} s  ${best.record.pitch ?? 0} Hz  ${lineText(line)}${note}`);
      // Written after every line: a run that fails halfway keeps what it paid for.
      writeFileSync(sidecarPath, `${JSON.stringify(sidecar, null, 2)}\n`);
    });
  }

  // Lines that left the pack take their files with them.
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) {
      const name = /^(.+)\.mp3$/.exec(f)?.[1];
      if (!name || keep.has(name)) continue;
      console.log(`${id}/${name}  ${dry ? "would remove" : "removed"}: not in the pack any more`);
      if (!dry) rmSync(join(dir, f));
    }
    const stale = Object.keys(sidecar.lines).filter((name) => !keep.has(name));
    for (const name of stale) delete sidecar.lines[name];
    // In the order of the pack, so that a new take of one line changes one entry of the file.
    sidecar.lines = Object.fromEntries([...keep].filter((name) => sidecar.lines[name]).map((name) => [name, sidecar.lines[name]!]));
    if (!dry && (made > 0 || stale.length > 0)) writeFileSync(sidecarPath, `${JSON.stringify(sidecar, null, 2)}\n`);
  }
  rmSync(tmp, { recursive: true, force: true });
}

console.log(dry ? "Dry run: nothing was generated." : `${made} line${made === 1 ? "" : "s"} written.`);
if (suspect.length > 0) {
  console.error(`\nNo take passed for:\n  ${suspect.join("\n  ")}\nListen to them; for more takes: pnpm voice:gen <champion> --only <name> --force (or change the line's text or delivery tag).`);
  process.exit(1);
}
