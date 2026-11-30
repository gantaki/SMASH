// Generates the champions' voice lines with ElevenLabs text to speech: the texts of the voice packs
// (apps/client/src/audio/voice/packs/) become assets/voice/<championId>/<event>_<n>.mp3.
//
// Usage: pnpm voice:gen [championId ...] [--only <event or event_n>,...] [--force] [--no-check] [--dry]
//   no champion: every pack. A line is generated only if it has no file yet or its text, voice or model changed
//   since (kept in assets/voice/<championId>/lines.json); --force generates again whatever is selected, e.g.
//   `pnpm voice:gen pyra --only kill_2 --force` for another take of one line.
//   Files of lines that are no longer in the pack are deleted.
// Needs ffmpeg, curl and ELEVENLABS_API_KEY in the environment (text to speech; speech to text for the check).
//
// Each take is post-processed like the sound effects (silence trimmed, mean level about -17 dB with the peak capped
// at -1 dB, short fades, mono 44.1 kHz MP3) and then transcribed back: a take that does not say its words is
// reported (the model sometimes reads a delivery tag aloud or drops a word), and the tool exits with an error.
// The transcript is a check, not a verdict: it cannot hear whether the line is acted well. Listen to every new take.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VOICE_EVENTS, type VoiceEvent } from "../../apps/client/src/audio/voice/events.ts";
import { VOICE_PACKS, lineKey, lineText, type VoicePack } from "../../apps/client/src/audio/voice/packs.ts";

const ROOT = join(import.meta.dirname, "../..");
const OUT = join(ROOT, "assets/voice");
const API = "https://api.elevenlabs.io/v1";
const STT_MODEL = "scribe_v1";
const MEAN_DB = -17;
const PEAK_DB = -1;
/** Quieter than this at either end is silence, as for the sound effects. */
const SILENCE_DB = -42;
/** Sounds a delivery tag may add to a take (a gasp, a laugh): the check does not count them as words. */
const INTERJECTIONS = new Set(["ah", "agh", "argh", "ha", "haha", "heh", "hm", "hmm", "huh", "mm", "oh", "ooh", "ugh", "uh", "um"]);
const FADE_OUT = 0.04;

/** What lines.json keeps for each file: what it was generated from, and what came out. */
interface LineRecord {
  text: string;
  voiceId: string;
  model: string;
  /** What the speech-to-text check heard. */
  heard?: string;
  seconds: number;
}
interface Sidecar {
  voice: string;
  lines: Record<string, LineRecord>;
}

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(name);
const onlyAt = args.indexOf("--only");
const only = onlyAt >= 0 ? (args[onlyAt + 1] ?? "").split(",").filter(Boolean) : null;
const wanted = args.filter((a, i) => !a.startsWith("--") && i !== onlyAt + 1);
const force = flag("--force");
const dry = flag("--dry");
const check = !flag("--no-check");
// Behind a proxy that signs the requests itself any value will do.
const key = process.env.ELEVENLABS_API_KEY ?? "";

for (const id of wanted) if (!(id in VOICE_PACKS)) throw new Error(`No voice pack for "${id}". Packs: ${Object.keys(VOICE_PACKS).join(", ")}`);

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

function speak(pack: VoicePack, line: string, out: string): void {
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

/** Trims, levels and encodes a raw take; returns the length of the result, seconds. */
function master(raw: string, tmp: string, out: string): number {
  const cut = `silenceremove=start_periods=1:start_threshold=${SILENCE_DB}dB`;
  const trim = `aformat=channel_layouts=mono,${cut},areverse,${cut},areverse`;
  // Trimmed to a file first: the fade-out needs the trimmed length.
  const trimmed = join(tmp, "trimmed.wav");
  run("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-af", trim, "-ar", "44100", trimmed]);
  const length = seconds(trimmed);
  const { mean, max } = levels(trimmed, "anull");
  const gain = Math.min(MEAN_DB - mean, PEAK_DB - max);
  const fade = `afade=t=in:d=0.003,afade=t=out:st=${Math.max(0, length - FADE_OUT).toFixed(3)}:d=${FADE_OUT}`;
  run("ffmpeg", ["-y", "-loglevel", "error", "-i", trimmed, "-af", `volume=${gain.toFixed(2)}dB,${fade}`, "-ac", "1", "-ar", "44100", "-b:a", "96k", out]);
  return Number(seconds(out).toFixed(2));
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

for (const pack of Object.values(VOICE_PACKS)) {
  if (wanted.length > 0 && !wanted.includes(pack.champion)) continue;
  const dir = join(OUT, pack.champion);
  const sidecarPath = join(dir, "lines.json");
  const sidecar: Sidecar = existsSync(sidecarPath) ? (JSON.parse(readFileSync(sidecarPath, "utf8")) as Sidecar) : { voice: pack.tts.voice, lines: {} };
  sidecar.voice = pack.tts.voice;
  if (!dry) mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), "smash-voice-"));
  const keep = new Set<string>();

  for (const event of VOICE_EVENTS as readonly VoiceEvent[]) {
    (pack.lines[event] ?? []).forEach((line, i) => {
      const name = lineKey(event, i);
      keep.add(name);
      const file = join(dir, `${name}.mp3`);
      const selected = !only || only.includes(event) || only.includes(name);
      const had = sidecar.lines[name];
      const fresh = existsSync(file) && had?.text === line && had.voiceId === pack.tts.voiceId && had.model === pack.tts.model;
      if (!selected || (fresh && !force)) return;
      if (dry) return console.log(`${pack.champion}/${name}  would generate: ${line}`);
      const raw = join(tmp, "raw.mp3");
      speak(pack, line, raw);
      const length = master(raw, tmp, file);
      const record: LineRecord = { text: line, voiceId: pack.tts.voiceId, model: pack.tts.model, seconds: length };
      let note = "";
      if (check) {
        record.heard = transcribe(file, tmp);
        if (words(record.heard) !== words(lineText(line))) {
          suspect.push(`${pack.champion}/${name}`);
          note = `   !! heard: "${record.heard}"`;
        }
      }
      sidecar.lines[name] = record;
      made++;
      console.log(`${pack.champion}/${name}  ${length.toFixed(2)} s  ${lineText(line)}${note}`);
      // Written after every line: a run that fails halfway keeps what it paid for.
      writeFileSync(sidecarPath, `${JSON.stringify(sidecar, null, 2)}\n`);
    });
  }

  // Lines that left the pack take their files with them.
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) {
      const name = /^(.+)\.mp3$/.exec(f)?.[1];
      if (!name || keep.has(name)) continue;
      console.log(`${pack.champion}/${name}  ${dry ? "would remove" : "removed"}: not in the pack any more`);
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

console.log(dry ? "Dry run: nothing was generated." : `${made} line${made === 1 ? "" : "s"} generated.`);
if (suspect.length > 0) {
  console.error(`\nThe check heard something else in: ${suspect.join(", ")}.\nListen to them; for another take: pnpm voice:gen <champion> --only <name> --force`);
  process.exit(1);
}
