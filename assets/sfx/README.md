# Sound effects

The client plays 337 registered effects in 391 MP3 files from this directory. Each of the 20
champions has a distinct sound. The shared sounds cover combat, arena events, round cues and UI.
The voice and music libraries are separate.

## Recordings

OpenAI Sound generated 39 original recordings for this pass. The edit uses only those recordings
for 334 cues in 388 files, including alternate takes and the six reserved cues. The editor isolated
individual gestures, cut and reversed sections, varied playback speeds, layered attacks and releases,
removed rumble, applied fades and checked levels again after decoding. New files are 44.1 kHz
mono MP3 at 112 kbps. Every new clip reaches 14% of its decoded peak within 10 ms.

The three Wall Slam files retain the approved pre-redesign mix byte for byte. A regular wall collision plays
`wall_contact`. A stun in that batch plays `stun_wall` in place of `stun`. A knocked-out body's
collision plays `slam`. These three clips retain their earlier sources, which include the legacy
procedural and ElevenLabs effects and the previous Sound edit. Wood, metal and anchor contacts
have separate new audio.

The six reserved effects are `aoe_mark`, `cleave`, `ferro_echo`, `fire_bolt`, `fireball` and
`windup_fire`. They have files but no current playback references.

## What to listen for

- Efua draws air through a mask. Chanchu stores air in bubbles. Rosmar releases water under pressure.
- Krom cracks the ground. Pyra throws arcs of plasma. Tala vents six chambers with a latch after the last.
- Atrax chatters, Borza's hound growls, Grakk's blade roars and Hystrix rattles hollow spines.
- Senba cuts a deck of cards. Tenebra draws fire inward. Jana's bird calls splinter in mirrors.
- Lune shifts gravity, Phalena sheds powder, Gochu spits hot oil and Zari pulls thread through a seam.
- Solara focuses bright flares. Trill bends a spring. Ferro spins a magnetic rotor.
- A muted double pulse warns of low health. Heavy hits add a low thud. A sharp accent confirms a personal kill.
- The stands call the start, swell on a win and recede on a loss.

## Editing and playback

Use the masters or shipped assets for future edits. The scripts in `tools/sfx/` and
`tools/ferro/sound.py` produce legacy drafts and can overwrite this bank.

1. Put a short mono file here. Variants use the base name, then `_2`, `_3`, etc.
2. Set the variant count, level, pitch spread and throttle in `apps/client/src/audio/manifest.ts`.
3. Wire the cue to an ability in `packages/content` or a client event in `GameView.ts`.
4. Verify playback in `AudioEngine.ts` and check the decoded files for latency and clipping.

The engine rotates variants without immediate repeats. Preserve the rising pitch of the six
brass shots and the fixed pitches of Moonshard, moonlight, barb stacks and Trill’s responses.
Cut the counter and the bow draw when their states end. Keep Mask Circle at 650 ms and the pull
at 500 ms. The Spirit stays silent when idle. Mark, feeding and bonus sounds require confirmation.
Round cues and knockouts play on the cue bus and duck combat sounds.
