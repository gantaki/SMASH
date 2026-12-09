# ADR 0015: Champion voice lines

Status: accepted (the system); the recordings are a test voiceover for one champion. Extended by
[ADR 0042](0042-announcer.md): the announcer, a speaker that holds the floor, and the intro after the first "Fight!".

## Context

The champions were silent: a fight had sound effects, cues and music, and nothing that said who these people are. The
owner asked for a test voiceover for Pyra (ElevenLabs, the voice "Eliza") on a handful of moments (picked in the menu,
death, kill, ultimate, full energy), at least three lines for each, and for the plumbing to be built so that more
moments and more champions are data, not code.

Voice lines differ from sound effects in three ways that the existing `sfx` ids on abilities do not cover: a line
belongs to a champion and a moment, not to an ability; two lines of one champion must not overlap, so something has to
choose between them; and a line that is said every time its moment comes round is unbearable by the third round.

## Decision

1. **Three kinds of data, three places.** *Events* (`audio/voice/events.ts`): the list of moments and one rule each
   (priority, chance, cooldown, delay, who says it). *Packs* (`audio/voice/packs/<championId>.ts`): a champion's lines
   by event, and the synthetic voice they are generated with. *Recordings* (`assets/voice/<championId>/`): one file a
   line. All of it is in the client: nothing about voices reaches `packages/sim` or `packages/content`.
2. **What happened and what is said are separate steps.** `MatchCues` (pure, tested like the simulation) reads the
   simulation's events and state and reports cues: this champion has reason to say that. `VoiceDirector` applies the
   event's rule and decides whether a line is said. Neither knows the other's business: a new trigger touches
   `matchCues.ts` only, a new rule field `VoiceDirector.ts` only.
3. **A champion says one line at a time.** A line of higher priority cuts the one being said; anything else is
   dropped, not queued (a queued bark arrives after its moment). A cooldown runs from a line that was actually said.
   Death outranks everything and silences whatever that champion still had waiting.
4. **A line is a sound.** The audio engine got a registry (`register`, `load`) and a `voice` bus; a pack becomes one
   sound per event with a variant per line, so the engine's own "never the same variant twice in a row" picks the
   line. Voice sounds are not in `manifest.ts`: a pack registers its own and its files load when a champion is picked
   or enters a match, not all at start.
5. **The player's champion is heard in the middle at full volume; the others quieter, from where they stand.** An
   ultimate's cry is the exception (`VoiceRule.arena`): a warning, heard at full volume by everyone on the arena,
   only its side kept.
   Lines keep their pitch in the kill cam's slow motion (the sound effects are pitched down there).
   A champion the viewer cannot see (fog of war, a veil) says only what the game announces anyway (its ultimate, a
   kill, its death, a win; `VoiceRule.unseen`): a line about its health or its companion would give away what the fog
   hides. What the kill cam replays is not said a second time.
6. **Recordings are generated, and the repository can tell when they are stale.** `pnpm voice:gen`
   (`tools/voice/generate.ts`) turns the texts into files with ElevenLabs text to speech, post-processes them like the
   sound effects and holds each take to what can be measured: its words (transcribed back), its register (median
   pitch under the pack's ceiling: a synthetic voice asked to shout doubles its pitch and stops being the character),
   its length (an event's `maxSeconds`) and its start. A take that fails is generated again. `lines.json` next to the
   files records the text each was made from; `voice.test.ts` fails when a line has no recording, the recording says
   an older text, or it is longer than its event allows.
7. **A pack may leave an event out** (that champion is silent on it), but an event it voices has at least three lines,
   in different words, unless the pack names the event a cry (`cries`): one battle cry in three takes of another
   delivery (Rosmar's ultimate).

## Consequences

- A new champion's voice is one pack file and one command. A new moment is an id, a rule, a trigger and its lines.
- Files are named by position (`kill_2`): removing a line from the middle of a list makes the tool generate the ones
  after it again. Accepted for texts that read as plain arrays; if hand-picked takes become precious, lines get ids.
- The test voiceover is synthetic, and the generator's checks only keep measurable failures out. Whether a line is
  acted well, and whether Eliza is Pyra's voice at all, is the owner's call after hearing it in a fight.
- Not built yet: subtitles (`lineText` gives a line's words without its tags), lines addressed to a particular enemy
  champion.

## Later additions

- **The signature and the grunts.** `signature`: the hit of a champion's own ability on an enemy champion, named by
  its pack (`VoicePack.signature`), read off the damage event's `abilityId` (a shot's hit reports its ability:
  `HurtOptions.ability`, presentation only, determinism untouched). `hurt` and `effort` are wordless
  (`VoiceRule.wordless`): a grunt at one heavy hit or a slam, and at a heavy blow let go (`VoicePack.efforts`). The
  generator holds a wordless take to its length and start only.
- **A cry and the arena.** A pack may name an event a cry (`cries`: one battle cry in several takes). An ultimate's cry
  is heard by the whole arena at full volume (`VoiceRule.arena`).
