# Voice scripts

What every champion says, written before it has a voice: its character as its lines carry it, a brief for finding or
designing its voice, and its lines by event. The system, the events and their rules: [ADR 0015](adr/0015-voice-lines.md),
`apps/client/src/audio/voice/events.ts`, [`assets/voice/README.md`](../assets/voice/README.md). A champion that has a
voice keeps its lines in its pack (`apps/client/src/audio/voice/packs/<championId>.ts`), which wins over this page:
Pyra and Rosmar are there.

How a script is written (the same rules as the packs):

- Lines are English, the delivery in a tag at the start (`[low, commanding]`), for `eleven_v3`. Three lines an event,
  different words (a pack's `cries` excepted: one battle cry in three takes).
- Fight lines (`ultimate`, `companion`, `slam`, `signature`) are two or three words; `ultimate` is over in 1.4 s,
  `companion` in 1.2 s, `signature` in 2 s. `select`, `intro`, `victory` may be a sentence.
- `hurt` and `effort` are wordless: the letters ("Oof!", "Hngh!") only tell the model how to sound.
- No contractions the transcript spells another way ('em, ye), no names in an order to the companion, no cartoon words
  ("arr"). A champion never pleads: nearly dead it is defiant, dying it is whatever its character is at the end.
- Whether a voice may shout depends on the voice: a high or light one climbs into a child's register (Pyra), a bass
  stays a big man (Rosmar).
- `signature` names the ability whose hit is the champion's own moment, `efforts` the heavy blows it grunts at.
