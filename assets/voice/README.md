# Voice lines

What the champions say, served at `/voice/<championId>/<event>_<n>.mp3`. The texts are the voice packs
(`apps/client/src/audio/voice/packs/<championId>.ts`), the rules by which a line gets said are in
`apps/client/src/audio/voice/events.ts`, and the decision behind it all is [ADR 0014](../../docs/adr/0014-voice-lines.md).

**Status: a test voiceover.** Only Pyra speaks, in a stock synthetic voice. The lines are placeholders for the
system to be heard working: rewrite and regenerate them freely.

## Where they come from

AI-generated with the **ElevenLabs text to speech** API, one generation per line, by `tools/voice/generate.ts`:

| Champion | Voice | Model |
|---|---|---|
| Pyra | Eliza ("Elegant & Lovely", `4qGY1svUBZLI7l8Ei9WW`) | `eleven_v3` |

`eleven_v3` takes delivery tags in square brackets (`[shouting] Look up!`); the older models read them aloud.
Every take is different: generating a line again gives another reading, not the same file.

Post-processing (ffmpeg), as for the sound effects: leading and trailing silence trimmed at −42 dB, gain set so the
mean level is about −17 dB (peak capped at −1 dB), 3 ms fade-in and 40 ms fade-out, mono 44.1 kHz MP3 at 96 kbps.

## Files

- `<championId>/<event>_<n>.mp3`: line `n` (from 1) of the event, in the order the pack lists them.
- `<championId>/lines.json`: what each file was generated from (text, voice, model), what the check heard and how long
  it is. The tool reads it to skip lines that are up to date; `voice.test.ts` reads it to fail on a stale recording.
  Written by the tool: do not edit it by hand.

## Events

| Event | When | Who says it |
|---|---|---|
| `select` | picked in the champion select | the pick |
| `intro` | the match begins | the player's champion |
| `ultimate` | the ultimate's wind-up starts | anyone |
| `energyFull` | the energy bar filled up | the player's champion |
| `kill` | killed an enemy champion | anyone |
| `death` | killed | anyone |
| `victory` | the match is won | anyone |
| `slam` | threw an enemy champion into a wall | anyone |
| `companion` | sent the companion out (every other time at most) | anyone |
| `lowHealth` | hurt below 30% health | anyone |

Chance, cooldown, delay and priority of each: `VOICE_RULES` in `events.ts`. An event has at least three lines in a
pack; the same one is never said twice in a row.

## Adding or changing lines

```bash
pnpm voice:gen                                  # every line that is new or whose text changed
pnpm voice:gen pyra --only kill_2 --force       # another take of one line
pnpm voice:gen pyra --only death --force        # another take of every death line
pnpm voice:gen --dry                            # what would be generated
```

Needs `ffmpeg`, `curl` and `ELEVENLABS_API_KEY` in the environment.

1. Edit the texts in the pack. Keep a line short (an ultimate's line must be over before the ultimate lands) and put
   the delivery in a tag at its start.
2. Run `pnpm voice:gen`. Each take is transcribed back (ElevenLabs speech to text) and the tool reports a take that
   does not say its words. That check cannot hear acting: **listen to every new take**.
3. `pnpm test`: `voice.test.ts` fails on a line without a recording, a recording made from an older text, or a
   recording whose line is gone.

A new champion's voice: a pack file with its `tts` voice (the voice has to be in the ElevenLabs account's library),
an entry in `VOICE_PACKS` (`packs.ts`), then `pnpm voice:gen <championId>`. A new event: `events.ts` says how.
