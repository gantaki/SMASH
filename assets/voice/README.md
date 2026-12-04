# Voice lines

What the champions say, served at `/voice/<championId>/<event>_<n>.mp3`. The texts are the voice packs
(`apps/client/src/audio/voice/packs/<championId>.ts`), the rules by which a line gets said are in
`apps/client/src/audio/voice/events.ts`, and the decision behind it all is [ADR 0015](../../docs/adr/0015-voice-lines.md).

**Status: a test voiceover.** Only Pyra speaks, in a stock synthetic voice, and the announcer
([ADR 0042](../../docs/adr/0042-announcer.md); `announcer/`, texts and rules in `apps/client/src/audio/voice/announcer.ts`)
calls the match in a voice made with Voice Design. The lines are placeholders for the system to be heard working:
rewrite and regenerate them freely.

## Where they come from

AI-generated with the **ElevenLabs text to speech** API, one generation per line, by `tools/voice/generate.ts`:

| Champion | Voice | Model |
|---|---|---|
| Pyra | Eliza ("Elegant & Lovely", `4qGY1svUBZLI7l8Ei9WW`) | `eleven_v3` |
| Announcer | Arena Announcer (SMASH) (`1jOAswy1sXPzp5aZywdK`), made with Voice Design: "male arena announcer, deep resonant baritone, measured and imposing, like a herald of an ancient colosseum; dry studio recording; never shouts" | `eleven_v3` |

`eleven_v3` takes delivery tags in square brackets (`[low, commanding] Look up!`); the older models read them aloud.
Every take is different: generating a line again gives another reading, not the same file.

**Do not ask this voice to shout.** `[shouting]` sent Eliza from her 180–280 Hz to 430–460 Hz: a child, not a
witch. Power comes from `low`, `commanding`, `menacing`; the same goes for pain and fear, which also climb. The
pack's `tts.maxPitch` (300 Hz for Pyra) makes the tool throw such a take away.

Post-processing (ffmpeg): leading silence trimmed at −42 dB; the end cut 60 ms after the take last comes within
30 dB of its peak (the model lets a line out on up to half a second of breath, which no fixed threshold catches);
sped up by the pack's `tempo` for the event, pitch kept (Pyra: ultimate ×1.15, companion ×1.1); gain set so the mean
level is about −17 dB (peak capped at −1 dB), 3 ms fade-in and 40 ms fade-out, mono 44.1 kHz MP3 at 96 kbps.

## What a take is held to

The tool measures every take and generates it again (up to `--takes`, 5 by default) until one passes:

| Check | Fails when |
|---|---|
| words | the transcript (ElevenLabs speech to text) is not the line's words: a tag read aloud, a word dropped |
| register | median pitch is over the pack's `tts.maxPitch` |
| length | longer than the event's `maxSeconds` (`ultimate` 1.4 s, `companion` 1.2 s) |
| start | more than 0.2 s before the first loud sound |

If no take passes, the best one is kept and the tool exits with an error naming what is wrong with it: change the
line's text or its tag. None of the checks can hear acting; they only keep the measurable failures out.

## Files

- `<championId>/<event>_<n>.mp3`: line `n` (from 1) of the event, in the order the pack lists them.
- `<championId>/lines.json`: what each file was generated from (text, voice, model, tempo), what the check heard,
  how long it is and its median pitch. The tool reads it to skip lines that are up to date; `voice.test.ts` reads it to fail on a stale recording.
  Written by the tool: do not edit it by hand.

## Events

| Event | When | Who says it |
|---|---|---|
| `select` | picked in the champion select | the pick |
| `intro` | the match begins, right after the announcer's first "Fight!" | the player's champion |
| `ultimate` | the ultimate's wind-up starts | anyone |
| `energyFull` | the energy bar filled up | the player's champion |
| `kill` | killed an enemy champion | anyone |
| `death` | killed | anyone |
| `victory` | the match is won | anyone |
| `slam` | threw an enemy champion into a wall | anyone |
| `companion` | sent the companion out (every other time at most) | anyone |
| `lowHealth` | at 20% health or less, not hurt for 3 s, and an enemy champion still has half its health or more | anyone |

Chance, cooldown, delay and priority of each: `VOICE_RULES` in `events.ts`.

The announcer's calls (`ANNOUNCER_RULES` in `announcer.ts`, triggered by `announcerCues.ts`, worded for the
viewer's team): the round over its countdown (`round1`-`round5`, or `matchPoint` / `finalRound` in its place),
`fight`, `suddenDeath`, `orbAlly` / `orbEnemy`, `allyDown` / `enemyDown` / `lastStanding` (a fall that does not end
the round), `draw`, `victory` / `defeat`. A call may be the same words in more than one take. While the announcer
speaks, a champion's line that comes due waits for it.

The announcer's voice is a gravelly bass (70-110 Hz) that the tool's pitch measure cannot read (it reports 350-500 Hz
off the formants), so its pack has no `maxPitch`. Generate it with `pnpm voice:gen announcer --takes 2`: one take of a
call costs about half a credit a character. An event has at least three lines in a
pack; the same one is never said twice in a row.

## Adding or changing lines

```bash
pnpm voice:gen                                  # every line that is new or whose text changed
pnpm voice:gen announcer                        # the announcer's
pnpm voice:gen pyra --only kill_2 --force       # another take of one line
pnpm voice:gen pyra --only death --force        # another take of every death line
pnpm voice:gen --dry                            # what would be generated
```

Needs `ffmpeg`, `curl` and `ELEVENLABS_API_KEY` in the environment.

1. Edit the texts in the pack, in the character its comment describes. Keep a line said in a fight to two or three
   words (the event's `about` in `events.ts` says what it is for) and put the delivery in a tag at its start.
2. Run `pnpm voice:gen`, and **listen to every new take**.
3. `pnpm test`: `voice.test.ts` fails on a line without a recording, a recording made from an older text, or a
   recording whose line is gone.

A new champion's voice: a pack file with its `tts` voice (the voice has to be in the ElevenLabs account's library),
an entry in `VOICE_PACKS` (`packs.ts`), then `pnpm voice:gen <championId>`. A new event: `events.ts` says how.
