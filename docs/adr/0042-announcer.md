# ADR 0042: The announcer

Status: accepted (the system and a first set of calls). The voices are a test: two of nine Voice Design takes, a male
and a female one, both voiced, with a setting to pick between them (or none) until the owner keeps one.

## Context

ADR 0015 gave the champions voices. What a match is doing (a round starting, the fight, a team-mate falling off the
screen, sudden death, the end) had only text and stingers. Battlerite, the main reference, has an announcer for all of
it; its English bank (Announcer01, read in December 2026) showed what it covers and how: a flat, impersonal report in
one or two words ("Round three.", "Fight.", "Ally slain.", "Enemy team claimed the orb.", "Death vortex incoming."),
worded for the listener's team ("Your team", "Enemy team") and, for spectators, by team colour; variety comes from
other readings of the same words, not other words.

The game is going to 3v3 online. Two things follow, decided with the owner: everyone on a team hears the same calls
from the same moments, and the announcer cannot simply be one more champion voice talking over the others.

## Decision

1. **The announcer is a speaker of the VoiceDirector, with its own pack, moments and cues.** Its lines are
   `announcer.ts` (moments, rules, texts, and a `LinePack` like a champion's for each voice), its triggers
   `announcerCues.ts` (pure, tested like `matchCues.ts`), its recordings `assets/voice/announcer/<voice>/`, generated
   by the same `pnpm voice:gen` (`pnpm voice:gen announcer`, or `announcer/female` for one voice). A champion's pack
   and the announcer's share the `LinePack` shape; only a champion's is tied to a `ChampionId`.
2. **Its calls come from the simulation's events and state alone, worded for the viewer's team.** Nothing depends on
   the camera, the fog or chance, so two players of one team hear the same calls; the other team hears the same
   moments in its own words. The calls tell only what the HUD already shows (deaths are on the frames, the orb is
   announced on screen), so they give nothing away through the fog.
3. **It holds the floor.** While it speaks, a champion's line that comes due waits for it (and is dropped if that
   takes longer than `VOICE_MIX.late`, as a line whose file was late); the announcer itself waits for nobody. Its
   lines are heard in the middle at full volume. It says one line at a time, by priority, like a champion.
4. **The champions' intro moves after the first "Fight!".** The countdown belongs to the announcer (the round's call,
   then "Fight!"); an intro said over it would collide with both.
5. **The calls of the first set**: the round's number over its countdown (one to five), or what is at stake in its
   place ("Match point.", "Final round."); "Fight!"; sudden death; the orb, by whose side broke it; a fall that does
   not end the round (enemy down, ally down, or "you stand alone" when the viewer is the last of the team); a draw;
   victory or defeat. A fall that ends the round, a won or lost round, and the viewer's own death are left to the
   champions' lines, the stingers and the HUD: there is no room for a third voice in the four seconds after a kill.
   Nothing is called on the training range.
6. **The player picks the voice, or none.** The voices say the same lines (a call means the same in either); the
   "Announcer" setting (Male, Female, Off; ADR 0026, a choice row) says which speaks. The director asks for it at each
   call, so a switch in the middle of a match speaks from the next call. The speaker is one (`announcer`) whichever
   voice it is: one line at a time still holds.
7. **A call may be read more than once.** A champion's lines must differ (ADR 0015); the announcer's are the same
   words in other takes, the genre's way, so a call is known by its first syllable.

## Consequences

- A new call is an id and a rule in `announcer.ts`, a case in `announcerCues.ts`, a text and `pnpm voice:gen announcer`.
- The male voice (ElevenLabs Voice Design, "Arena Announcer (SMASH)") is a gravelly bass whose pitch the generator
  cannot measure (it reads its formants as 350-500 Hz), so its pack has no `maxPitch`: its takes are held to their
  words and length only. The female one ("Arena Announcer F (SMASH)", about 190 Hz) is held to 330 Hz, which keeps a
  call that climbs into a shout out.
- A second voice doubles the cost of a call (about half a credit a character for each voice). Once the owner has
  chosen, the other voice's pack, folder and setting option go.
- Not built: calls in Russian (the lines are English, like names and terms), a spectator's colour-worded set, arena
  introductions, disconnects, first blood and multi-kills, voiced pings. Champion lines that were already being said
  when the announcer starts are not ducked under it. (The voices have a volume of their own, beside the master, the
  effects and the music: ADR 0026.)
