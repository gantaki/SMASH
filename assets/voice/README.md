# Voice lines

What the champions say, served at `/voice/<championId>/<event>_<n>.mp3`, and what the announcer calls, at
`/voice/announcer/<voice>/<event>_<n>.mp3`. The texts are the voice packs
(`apps/client/src/audio/voice/packs/<championId>.ts`), the rules by which a line gets said are in
`apps/client/src/audio/voice/events.ts`, and the decision behind it all is [ADR 0015](../../docs/adr/0015-voice-lines.md).

**Status: a test voiceover.** Pyra and Rosmar speak, each in a stock voice from the library, and the announcer
([ADR 0042](../../docs/adr/0042-announcer.md); `announcer/`, texts and rules in `apps/client/src/audio/voice/announcer.ts`)
calls the match in one of two voices made with Voice Design (male or female, the player's pick in the settings). The lines are placeholders for the system to be heard working:
rewrite and regenerate them freely.

## The voices we use

Every voice in the game, and where to find it again. A voice is used by its id: a shared library voice works in text
to speech without being added to the account (`My Voices`), so the id here is the only record of it. A library voice
can be taken down by its author: if one stops answering, its id and description below are what to look for.
Open one in the library at `https://elevenlabs.io/app/voice-library?voiceId=<id>`.

| Who | Folder | Voice (library name) | Voice id | Where from | Model and settings | Character asked of it |
|---|---|---|---|---|---|---|
| Pyra | `pyra/` | Eliza, "Elegant & Lovely" | `4qGY1svUBZLI7l8Ei9WW` | shared library | `eleven_v3`, defaults; `maxPitch` 300 Hz | haughty fire mage, low and commanding; shouts only her ultimate |
| Rosmar | `haul/` | Fjalar, "Gruff Scottish Dwarf Warrior" | `TLS15X9bCEDl1vGoUK57` | shared library (author's text: "a gruff, booming Scottish dwarf… deep, gravelly and broad Scots"); not in `My Voices` | `eleven_v3`, `stability: 0` ("Creative"); no `maxPitch` | loud, roaring old sea dog; the ultimate screamed |
| Grakk | `grakk/` | George, "War-torn Seargant" (sic) | `GLSWsaquVBsIPLPPRi2s` | shared library (author's text: "War-torn. Tough. Commanding. A boots-on-the-ground voice with the edge of a sergeant"), middle-aged American; not in `My Voices` | `eleven_v3`, `stability: 0` ("Creative"); no `maxPitch` | grinning shield-line sergeant, loud and alive; the ultimate screamed |
| Krom | `cairn/` | Mossbeard, "The God of the Wild" | `bFrjFL4nlpeYNwNRhXxq` | shared library (author's text: "Gnarly voice of an ancient creature. Creaking subharmonics. Bark-textured bass"), old, Scottish; not in `My Voices` | `eleven_v3`, `stability: 0` ("Creative"); no `maxPitch` | slow, unhurried old mason, drawn out with pauses; shouts only on the ultimate |
| Hystrix | `quill/` | Dracon, "Feral, Demonic & Dangerous" | `A921zklid24OpyVy1Elb` | shared library (author's text: "Villain voice - feral and threatening with a fierce, predatory edge. Gravelly, Deep, Sardonic"), middle-aged British; not in `My Voices` | `eleven_v3`, `stability: 0` ("Creative"); no `maxPitch` | cunning, silky villain; the ultimate screamed |
| Lune | `lune/` | Elariel X, "Epic Queen Ethereal" | `ksryVoNAGZT8GxWCTiVm` | shared library (author's text: "An ethereal, powerful voice that embodies epic feminine authority. Ideal for queens, warrioresses, high priestesses"), middle-aged British; not in `My Voices` | `eleven_v3`, `stability: 0` ("Creative"); no `maxPitch` (she stays at 130–220 Hz even crying out) | sonorous tide priestess, slow and grand with a dry irony; cries out only her ultimate |
| Announcer, male | `announcer/male/` | Arena Announcer (SMASH) | `1jOAswy1sXPzp5aZywdK` | made with Voice Design, in `My Voices`: "male arena announcer, deep resonant baritone, measured and imposing, like a herald of an ancient colosseum; dry studio recording; never shouts" | `eleven_v3`; no `maxPitch` | herald, reports and never cheers |
| Announcer, female | `announcer/female/` | Arena Announcer F (SMASH) | `2hJNEHLKNbQo9WlYXcdO` | made with Voice Design, in `My Voices`: "female arena announcer, around forty, low-medium pitch; calm, cold authority, deliberate, every word clean and clipped; dry studio recording, neutral American accent; never shouts" | `eleven_v3`; `maxPitch` 330 Hz | the same, cold and clipped |

Ferro uses a local voice. FFmpeg's Flite filter renders CMU's US English `rms` voice. Rubber Band shifts its register and two frequency-shifted copies of the vowel band give it a metallic beat. Render all 39 lines and their metadata with `python tools/ferro/sound.py voice`. The ElevenLabs generator skips this pack, including with `--force`.

The pack (`tts` in `packs/<championId>.ts`, `ANNOUNCER_PACKS` in `announcer.ts`) is what the tool actually uses; this
table is kept with it: a new or changed voice is written here in the same commit.

Candidates heard and not taken (December 2026). For Rosmar: Matthew Schmitz "Old Pirate Captain"
(`4Vl3K2x290GidNvuaLm7`), Viking Bjorn (`ljo9gAlSqKOvF6D8sOsX`), Captain Blackbeard (`6VgigPFWF0sNZy1BthVg`), Tom
"Pirate Character" (`U4Y0Z2HmYcQYMkJB8hrg`), Gregory Grumble (`8TMmdpPgqHKvDOGYP2lN`).
For Grakk: John North "Northern Englishman" (`7rQX8r6PVq3gfJ8rZzyE`), Gideon "Rugged, Gravelly & Northern"
(`q1h5HGdnfVxp4TXTJRNN`), Kaelen "Amateur Warrior" (`10NkTYmU7tSz3Kkl3Lex`). For Krom: Elderbark "Rooted and Deep"
(`2HmIg4yvRgcH2ZDgiwGz`), Gravel Midnight "Deep Grit Character Voice" (`M5E055lOUxMi0kJpGyE9`), David Zhelezny "Deep
and Engaging" (`Ga0Zjw9ZBbevb3wIda0V`). For Hystrix: Bubba Marshal "Southern and Raspy" (`YEkUdc7PezGaXaRslSHB`),
Rusty Wade "Cowboy / Prospector" (`B5nXKjaYRMU7hmcu1Fhk`), Mountain Man (old American, warm and weary).
For Lune: Cate "Resonant, Deep and Elegant" (`J64VNrjLE6uKFBKlxfSJ`), Mariana "Intimacy with Authority"
(`OB0Jj6v9DGLLgz8dD57i`), Morgaine "Deep, Dark & Dramatic Female" (`BMLpHVZqLTDQfQalqMJJ`). For Gochu, none taken yet:
Oira "Unique anime character" (`Mw7z4OZeUftXQhplQJxC`), Cyrien "The Charming Rogue" (`AFkIMdmeB0MMrr1tgGds`), Valf
"Goblin, Raspy, Fantasy Monster" (`zauh4pbY6h1ZRErsRiAJ`), Kai "Energetic Anime Hero" (`S0ypc51SmsvcKXTWvjqJ`). For
Chanchu, none taken yet: Edgar "Gentle Cartoon Character" (`t2zWZYsCOBrT1IoVhmQP`), Nicholas "Jolly Christmas
Character" (`gsyjHDIEpn9vn4nglhM6`), Laz (`V9nqzC5CH3k65H4HrO1D`), Gregory Grumble (above).

## How they are generated

AI-generated with the **ElevenLabs text to speech** API, one generation per line, by `tools/voice/generate.ts`.
`eleven_v3` takes delivery tags in square brackets (`[low, commanding] Look up!`); the older models read them aloud.
Every take is different: generating a line again gives another reading, not the same file. At the default stability
(0.5) `eleven_v3` reads the tags with restraint; `stability: 0` ("Creative") follows them furthest, which a loud
character needs (Rosmar read flat at the default).

**Whether a voice may shout depends on the voice.** `[shouting]` sent Eliza from her 180–280 Hz to 430–460 Hz: a
child, not a witch. For her, power comes from `low`, `commanding`, `menacing`; the same goes for pain and fear, which
also climb. The pack's `tts.maxPitch` (300 Hz for Pyra) makes the tool throw such a take away. A bass (Fjalar) stays a
big man when it shouts: Rosmar's lines are shouted and roared.

**The ultimate is the loudest line of every champion** (the owner's rule): the strongest moment of the fight,
heard by the whole arena, so it is shouted or screamed (`[screaming battle cry] NOWHERE TO RUN!!!`), capitals and
all, even by a champion who never raises their voice otherwise (Krom). A light voice gets the most intense delivery
it can keep under its `maxPitch`.

Post-processing (ffmpeg): leading silence trimmed at −42 dB; the end cut 60 ms after the take last comes within
30 dB of its peak (the model lets a line out on up to half a second of breath, which no fixed threshold catches);
sped up by the pack's `tempo` for the event, pitch kept (Pyra: ultimate ×1.15, companion ×1.1; Krom: ultimate ×1.3, companion ×1.25; Lune: ultimate ×1.15, companion ×1.2; Rosmar: both ×1.1; Grakk: ultimate ×1.2, companion ×1.1; Hystrix: ultimate ×1.25, companion ×1.1); gain set so the mean
level is about −17 dB (peak capped at −1 dB), 3 ms fade-in and 40 ms fade-out, mono 44.1 kHz MP3 at 96 kbps.

## What a take is held to

The tool measures every take and generates it again (up to `--takes`, 5 by default) until one passes:

| Check | Fails when |
|---|---|
| words | the transcript (ElevenLabs speech to text) is not the line's words: a tag read aloud, a word dropped |
| register | median pitch is over the pack's `tts.maxPitch` |
| length | longer than the event's `maxSeconds` (`ultimate` 1.4 s, `companion` 1.2 s, `signature` 2 s, `hurt` and `effort` 1 s) |
| start | more than 0.2 s before the first loud sound |

A wordless line (`hurt`, `effort`: `VoiceRule.wordless`) is a grunt: its letters ("Oof!", "Hngh!") only tell the model
how to sound, so it is not held to its words, nor to `maxPitch` (breath reads as a high pitch, or as none). Only its
length and its start are checked: listen to it.

If no take passes, the best one is kept and the tool exits with an error naming what is wrong with it: change the
line's text or its tag. None of the checks can hear acting; they only keep the measurable failures out.

## Files

- `<championId>/<event>_<n>.mp3`: line `n` (from 1) of the event, in the order the pack lists them.
- `announcer/<voice>/<event>_<n>.mp3`: the same for each voice of the announcer (`male`, `female`); both say the
  same lines (`ANNOUNCER_LINES`).
- `<championId>/lines.json`: what each file was generated from (text, voice, model, tempo), what the check heard,
  how long it is and its median pitch. The tool reads it to skip lines that are up to date; `voice.test.ts` reads it to fail on a stale recording.
  Written by the tool: do not edit it by hand.

## Events

| Event | When | Who says it |
|---|---|---|
| `select` | picked in the champion select | the pick |
| `intro` | the match begins, right after the announcer's first "Fight!" | the player's champion |
| `ultimate` | the ultimate's wind-up starts | anyone, heard by the whole arena as loud as the player's own lines (`arena`) |
| `energyFull` | the energy bar filled up | the player's champion |
| `kill` | killed an enemy champion | anyone |
| `death` | killed | anyone |
| `victory` | the match is won | anyone |
| `slam` | threw an enemy champion into a wall | anyone |
| `companion` | sent the companion out (every other time at most) | anyone |
| `lowHealth` | at 20% health or less, not hurt for 3 s, and an enemy champion still has half its health or more | anyone |
| `signature` | its signature ability hit an enemy champion (the pack's `signature`: Rosmar's Harpoon and Keelhaul, Pyra's Fireball); 40%, once in 12 s at most | anyone |
| `hurt` | wordless: took one hit of 18 damage or more (not damage over time), or was thrown into a wall | anyone |
| `effort` | wordless: let a heavy blow go (the pack's `efforts`: an ability's release, a carry's throw, or a charged blow as it lands); half the time, once in 3 s at most | anyone |

Chance, cooldown, delay and priority of each: `VOICE_RULES` in `events.ts`.

The announcer's calls (`ANNOUNCER_RULES` in `announcer.ts`, triggered by `announcerCues.ts`, worded for the
viewer's team): the round over its countdown (`round1`-`round5`, or `matchPoint` / `finalRound` in its place),
`fight`, `suddenDeath`, `orbAlly` / `orbEnemy`, `allyDown` / `enemyDown` / `lastStanding` (a fall that does not end
the round), `draw`, `victory` / `defeat`. A call may be the same words in more than one take. While the announcer
speaks, a champion's line that comes due waits for it.

Rosmar's Fjalar is the same case (the tool reads 95-470 Hz off a bass voice), so his pack has no `maxPitch` either; his
accent can blur a word for the check ("hull" was heard as "hole"): change the word rather than take it again.

The male announcer is a gravelly bass (70-110 Hz) that the tool's pitch measure cannot read (it reports 350-500 Hz
off the formants), so its pack has no `maxPitch`; the female one (about 190 Hz) is held to 330 Hz. Generate them with
`pnpm voice:gen announcer --takes 2` (both voices) or `pnpm voice:gen announcer/female --takes 2` (one): one take of a
call costs about half a credit a character, for each voice.

A new announcer voice: design it (Voice Design: describe the voice, have it read a few calls, save the take you
want to the voice library), add it to `ANNOUNCER_VOICES` and `ANNOUNCER_PACKS` in `announcer.ts` and as an option of
the "Announcer" setting (`settings/settings.ts`, with its Russian label), then `pnpm voice:gen announcer/<voice>`. An event has at least three lines in a
pack; the same one is never said twice in a row. A cry (a pack's `cries`: Rosmar's ultimate, always "HEAVE-HO!") is the same words in
every line, takes of another delivery.

## Adding or changing lines

```bash
pnpm voice:gen                                  # every line that is new or whose text changed
pnpm voice:gen announcer                        # the announcer's, every voice
pnpm voice:gen announcer/female --only fight_3 --force   # another take of one call in one voice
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

A new champion's voice: a pack file with its `tts` voice (a voice of the account's `My Voices`, or of the shared
library by its id), a row of "The voices we use" above, an entry in `VOICE_PACKS` (`packs.ts`), then
`pnpm voice:gen <championId>`. Its pack also names its `signature` (the abilities whose hit is its own moment, by id,
an EX by its own) and its `efforts` (the heavy blows it grunts at: an ability's id for its release and a carry's
throw, `{ ability, charged: true }` for a charged blow as it lands). Written texts for the champions that have no
voice yet: [`docs/VOICE_SCRIPTS.md`](../../docs/VOICE_SCRIPTS.md). A new event: `events.ts` says how.
