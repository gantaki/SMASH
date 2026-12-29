# Sound effects

Short one-shots, served at `/sfx/<id>.mp3`. Mix settings (volume, pitch variance, throttle) are in
`apps/client/src/audio/manifest.ts`; playback is `apps/client/src/audio/AudioEngine.ts`.

## Current recordings

The arena mix uses 440 edited one-shots. Original OpenAI Sound takes of impacts, weapons, air, fire, water, glass, mechanisms, creatures and crowds were cut by hand and layered offline. Edits include variable-speed playback, transient alignment, EQ and peak control. The dry mixes omit the old convolution and diffuse tails. The five button variations and the hero selection use soft filtered textures and a short electronic blip without the mechanical or bass layers. The masters are mono 44.1 kHz PCM. The game ships only the MP3s (libmp3lame, VBR quality 2). No audio from a reference game is included.

- A swing, projectile and contact have separate envelopes. Short wood knocks and bright stone debris leave the low end for confirmed damage. A dash has an air tail. Do not lengthen a cancellable wind-up to match it.
- Efua has dedicated mask sounds for her basic abilities, the EX fear, the spirit and its responses. Her ultimate still uses `masquerade`. The nine signature ultimates, low blow layer, heartbeat and killing blow retain their own recordings from `signature.py`. The wall contact, wall stun and knockout slam are also unchanged.
- The four refusal reasons are mapped in `game/render/denial.ts`. Health, energy and dropped essence have separate cues. The Press has a ratcheting warning and a heavy moving wall, distinct from a rift. Menu navigation, a champion pick and starting a match also sound different.
- A preserves the natural decay of large spells and the timing of sustained gestures. B brings the weight of normal attacks closer to the transient. C shortens rapid bursts such as Tally's revolver, Lune's shards and Quill's fan. Repeated accents keep their timing. The sixth shot retains the latch.
- The effects bus runs 3 dB down with a −3.5 dB high shelf at 3.4 kHz. The short room send is 14 dB lower. Within 12 m a local action and either team's ultimate use the full event level, allies use −2.5 dB and enemies −5 dB. A smooth amplitude fade measured from the viewer's hero reaches silence at 30 m. It also applies to positional voice calls. UI and announcer events have no world position.
- In a saturated mix the priority rules in `AudioEngine.ts` protect the denial and hazard warnings. This does not change the simulation.

The MP3s in this directory are the production assets. The older generators below document the previous recordings. They do not reproduce the edited mix and running them in place can overwrite it.

## Earlier recordings and retained assets

Run `python tools/sfx/hunt.py` for Chanchu, Atrax and Borza. The 48 cues use 54 files, with three takes each for `pond_pop`, `fang_cut` and `hunt_bolt`. Keep the swallow, perch, prey mark and moving bleed tied to confirmed events. The draw ends on release or cancellation, including when a Hound command came between them.

Run `python tools/sfx/reference.py` from the repository root to render the 37 original files for Krom, Pyra, Tala and body impacts. The banks use `tools/sfx/synthesis.py` with the dependencies below. Three takes alternate on Maul and Fire Bolt. The six brass accents are sequential. The last one includes the latch, so only an attempted press during reload plays the separate empty cue.

Run `python tools/sfx/illusions.py` for Rosmar, Senba, Tenebra and Jana. The bank contains 50 cues in 58 files. Gaff, Paper Dart, Drip and Quick Feather each have three takes. Keep the ignition and warning tied to the candle status. A shot hitting scenery must never announce a candle. The shared counter pair stays on Fake Out.

Run `python tools/sfx/needles.py` for Hystrix, Lune, Gochu and Zari. The 50 files include three takes each of `spine_fan`, `claw` and `porcelain`. Moonshard uses three ordered pitches. Light and quill accents use confirmed stack changes. The shared counter sounds stay on Tight Knot.

Run `python tools/sfx/melody.py` for Trill's tune: `trill_tone_1` to `trill_tone_5` (a note that lands), `trill_mute` (one that does not), `aria` (one low voice) and `aria_voice_1` to `aria_voice_3` (one for each tone Aria plays, or each landing of Arpeggio). These are the shipped files as rendered, in A major. No pitch variance and no throttle on the tones: a chord starts them together. `apps/client/src/audio/tune.ts` says which one a hit plays.

Run `python tools/sfx/quartet.py` for the 46 files used by Phalena, Solara, Grakk and Trill. Each primary has three takes. This script owns `trill_note` and its variants (now a dull pluck under the tune). Zari's `pluck` stays in `polish.py`. Keep pitched accents at zero pitch variance, including Trill's ally and enemy endings.

The other short ability cues, including `vigil_pulse` and `thread_snap`, are original procedural drafts. Run `python tools/sfx/polish.py` from the repository root with NumPy, SciPy and ffmpeg (libmp3lame) to render them. They use seeded filtered noise, inharmonic modes and pitch sweeps. Tuning and levels still need listening tests in combat.

Ferro's `ferro_*.mp3` effects are original procedural sounds. Run `python tools/ferro/sound.py sfx` from the repository root to render them. The script uses filtered noise, swept oscillators and damped plate modes. Two seeded variants accompany the original Disc take. Piercing hits use a throttle. The renderer groups lock, collapse and catch by salvo so each fan can sound once per phase across multiple frames.

The first set was AI-generated with the **ElevenLabs sound effects** API (`/v1/sound-generation`), one generation per id. The first set
was prompted as "punchy stylized fantasy arena-brawler SFX, dry, no reverb tail, no music, no voice"; those are
placeholders of usable quality: replace any of them freely.

**Prompting for new sounds**: describe a real object, a real strike and a real room, as a foley recording ("cast iron
frying pan hit hard, long ringing vibration, natural room reverb, realistic close-miked foley recording, natural
acoustic sound, no electronic or synthesized elements"). Words like "stylized", "cartoon", "magical", "shimmering"
push the model toward synthetic-sounding results. Real sources can then be layered (aligned on their peaks) for
weight plus brightness; avoid pitch/vibrato/echo effects in ffmpeg, they sound synthetic too.

The rising resonance of Thunder Court’s answering drum (`drum_charge`) is synthesized with the same script as the musical cues below.

Exception: the musical cues `countdown_tick`, `round_start`, `round_win`, `round_lose`, the knockout `death` and the
full-bar chime `energy_full`, the pickup `shard_take` and the refused press `denied` are synthesized by `tools/sfx/synth.mjs` (stereo, 128 kbps; `node tools/sfx/synth.mjs [id ...]` re-renders them). AI
generators handle tonal stingers poorly; code gives clean, retunable tones with no license question.

From Kenney packs (CC0, kenney.nl), five variants each: `hurt`, `heavy_hit`, `shield_block`, `ui_click`. `tools/sfx/import-kenney.mjs` maps them and applies the same post-processing; the zips go
to `art-source/sfx/kenney/` (git-ignored) and are unzipped to `extracted/` next to them.

Post-processing (ffmpeg): leading/trailing silence trimmed at −42 dB, gain set so the mean level is about −17 dB
(peak capped at −1 dB), 3 ms fade-in and up to 50 ms fade-out, encoded mono 44.1 kHz MP3 at 96 kbps.

### The ultimates' own voices, and the weight under a blow

`python tools/sfx/signature.py` (numpy, scipy, ffmpeg) makes 14 files. Nine are an ultimate's release or landing: an
ElevenLabs take, cut to its first sound, over a low body the script makes, saturated so that a laptop plays it too.
The takes are in `art-source/sfx/signature/` (git-ignored); every prompt ended in "close-miked foley recording, natural
acoustic sound, no music, no voice", prompt influence 0.5:

| Id | Prompt |
|---|---|
| `needlefall` (Zari) | Dozens of long steel needles slam down together into a wooden floor, one heavy crunching metallic impact with deep thud and short ringing steel tail |
| `masquerade` (Efua) | Several carved wooden masks clatter together as one big goat-skin ceremonial drum is struck hard once…; over it, "A string of dry carved wooden masks and cowrie shells rattles and clacks sharply…" (0.6) |
| `drumfire` (Tala) | One heavy large-calibre revolver shot, thick punchy crack with deep body and brass mechanism clank, short tail |
| `second_dawn` (Solara) | Huge bronze temple gong struck hard with a big mallet, instant bright attack, warm deep bloom and a strong gust of hot air bursting outward |
| `frenzy` (Atrax) | Giant spider hiss with fast chitin legs rattling on stone and a low guttural beast growl, aggressive sudden start |
| `effigy` (Tenebra) | Thick hot wax pours and hardens fast around a wooden frame, wet heavy glug, then a creaking wood crack and dull heavy thump as a statue is planted on the ground |
| `quillburst` (Hystrix) | Dozens of dry wooden arrows released at once in every direction, one explosive burst of snapping wood and sharp whooshes |
| `ramen_boil` (Gochu) | Huge iron cauldron of boiling broth slammed down and spilled, heavy metal clang, big splash and violent sizzling steam |
| `wolf_pack` (Borza) | Pack of large hunting dogs charging, aggressive barks and snarls overlapping, heavy paws pounding on dirt |

`blow_low` (three takes) is the thud under every blow of 18 damage and more, louder the more it took; `killing_blow` is
the viewer's own kill; `heartbeat` is the viewer's own heart at a quarter of health. All three are made in code alone.
What is big rings on in one shared reverb (`SoundDef.room`, `roomImpulse` in `AudioEngine.ts`); the files stay dry.

### Layered sounds

`counter_stance` is two ElevenLabs takes laid together, each cut and levelled as above (mono): "Wet finger circling the
rim of a crystal wine glass, steady singing tone, close-miked recording" (1.4 s, prompt influence 0.6) at full level
with everything under 300 Hz cut, and "Low electric hum charging and holding at a steady level, smooth tension, no
clicks, sci-fi game sound" (1.4 s, 0.5) 6 dB under it with everything over 1.8 kHz cut; the mix is levelled to a mean
of about −17 dB. The takes are kept in `art-source/sfx/counter/` (git-ignored).

`counter_break` is made of the same two sounds, so a break is heard as the stance itself giving way: the finished
`counter_stance` cut 0.15 s in and struck (a 1 ms rise, then dying away with a time constant of 0.12 s), and the charge
take from 0.2 s in played as a tape stop (its speed falling from 1 to 0.4 over 0.3 s on a curve of power 1.5, dying away
over 0.12 s, everything under 45 Hz cut) 10 dB under it. The mix gets a 4 dB lift round 2.5 kHz and is soft-clipped
(tanh), then levelled 3 dB louder than the rest, to a mean of about −14 dB (peak −0.5 dB): a break is the event a
player must not miss. 0.5 s, mono, 96 kbps.

## Ids

| Group | Id | Intent |
|---|---|---|
| Pyra | `fire_bolt` | small fire dart launch |
| | `fire_hit` | small fire impact |
| | `fire_charge` | rising charge-up (Fireball cast) |
| | `fireball` | big fireball launch |
| | `fire_explosion` | medium fiery explosion |
| | `blink` | teleport pop |
| | `aoe_mark` | ground marker appears |
| | `nova` | flame shockwave (Flame Shield) |
| | `meteor_fall` | descending whoosh |
| | `meteor_impact` | huge impact |
| | `ult_cast` | ultimate activation swell |
| Grakk | `cleave` | axe swing |
| | `blade_hit` | blade hit |
| | `hook_windup` | chain wind-up |
| | `hook_throw` | harpoon thrown |
| | `hook_hit` | hook latches |
| | `leap` | jump takeoff |
| | `ground_slam` | landing slam |
| | `shield_bash` | shield bash |
| | `heavy_hit` | heavy blunt impact |
| | `counter_stance` | every counter, held while it is up (1.4 s, cut when the stance ends): a singing glass over a low electric drone. Two ElevenLabs takes layered (see below) |
| | `counter_trigger` | every counter answering a blow: parry and riposte |
| | `counter_break` | every counter broken through by a directed shove: the stance's own glass struck and its hum dropping out; layered, louder than the rest |
| | `whirlwind` | spinning blades (about 2 s) |
| Companions | `wisp_shot` | spark shot |
| | `hound_bite` | bite |
| | `companion_command` | command whistle |
| | `companion_death` | companion dissipates |
| Combat | `hurt` | player takes a hit |
| | `death` | champion defeated |
| | `slam` | knocked into a wall |
| | `stun` | stunned (by an ability) |
| | `stun_wall` | stunned by a slam: ringing hit with a tail (~1.3 s), plays with `slam` |
| | `shield_block` | shield absorbs a hit |
| | `wood_hit` | wood wall hit |
| | `wood_break` | wood wall breaks |
| | `crate_bump` | crate slides and bumps |
| Arena | `orb_spawn` | orb appears |
| | `orb_break` | orb broken, reward |
| | `sudden_death` | sudden death starts |
| | `rift_warn` | geyser pressure building |
| | `rift_erupt` | geyser erupts |
| | `stone_hit` | raised wall hit, the orb shoved |
| | `stone_break` | raised wall shatters |
| Flow / UI | `countdown_tick` | countdown tick |
| | `round_start` | fight! |
| | `round_win` | round won |
| | `round_lose` | round lost |
| | `energy_full` | the energy bar is full: a quick level-up chime (an E major arpeggio in bells: 0.2 s up, the top note ringing, 0.8 s in all) |
| | `shard_take` | a shard picked up: two small bells a fifth apart (0.5 s) |
| | `ui_click` | UI click |
| | `denied` | a press refused (cooldown, short bar, stun): a muted "nope", two low notes falling a fourth (0.23 s) |

`stun_wall` is three ElevenLabs foley takes layered: a cast iron frying pan (body), an anvil strike high-passed at
1.5 kHz (brightness), and two stone-wall impacts (thud + crunch). Unlike the rest it keeps its natural reverb tail;
the trailing trim is at −60 dB and it fades out over the last 0.35 s.

## Mix

Champion voice lines are not here: they live in `assets/voice/` and have their own bus, `voice` (`assets/voice/README.md`).

Each id plays on a bus. `cue` (round flow) has no pitch variance and, while it rings, ducks the `sfx` bus to the
id's `duck` gain so the stinger reads over the fight. Volume tiers are documented at the top of the manifest.

Variants: `s(id, volume, variance, throttle, variants)` loads `<id>.mp3`, `<id>_2.mp3`, ... and plays a random one,
never the same twice in a row. Use them for sounds heard many times a round (hits, hurt).

## Adding or replacing a sound

1. Drop `<id>.mp3` here (mono, short, no silence at the start: latency matters more than fidelity).
2. Add or adjust the entry in `apps/client/src/audio/manifest.ts`.
3. Reference the id from ability data (`sfx: { cast, fire, hit }` in `packages/content`) or from the client's event mapping.

## Attack time

A sound must be audible within a few milliseconds of its trigger, or the game feels laggy. Files are cut at their onset (first 4 ms window above ~18–40% of the peak) with a 3 ms fade-in; check a new file's attack before adding it. Wind-up cues (`windup_*`) are capped at ~0.3 s so they end when the wind-up does, and `cast_cancel` plays when a wind-up is aborted with C.
