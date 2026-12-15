# SMASH combat polish

Baseline [04168c34](https://github.com/gantaki/SMASH/commit/04168c34). Work in four passes. Reuse the existing
training range, dummy, kit picker, tuning controls and replayable input scenarios. Keep tutorials, challenges,
a separate character editor and another arena out of scope. Keep gameplay numbers stable while changing presentation.
A checked item has an implementation and a verification result. The roster table tracks the subsequent art passes.

## 1. Repair the shared systems

- [x] Support both spine hierarchies. On Solara at 6.6 m/s the measured foot slip was 9.65 m/s sideways
  and 13.70 backwards. Repeat the five directions with the shipped GLBs and check that aim stays fixed.
- [x] Separate wind-up speed from recovery. The old clamp brought contact forward by 178 ms on Fireball,
  115 on Long Quill, 102 on Crease, 100 on Second Dawn, 99 on Moonpollen, 94 on Lasso, 74 on Ebb,
  65 on Harpoon and 54 on Ritardando. Target at most two ticks at 60 Hz between authored strike and release.
  Check a short cast, charge, slide, EX, interruption and repeated action too.
- [x] End the current cast pose on cancellation without cutting a successful follow-through or a replacement.
  At baseline 70 of 78 cancelled casts still played 250 ms later.
- [x] Keep Whirlwind spinning. Give Vigil its own held pose and pulse audio. Suppress zero-damage knocks on wood.
  Test actual channel counts, healing and damage before making a balance decision.
- [x] Resolve impacts for piercing shots and Zari's travelling needles, seam and pattern. Include EX.
- [x] Scope sound throttles to the emitter. Group a fan or volley from the same emitter. Prioritize cues,
  local actions, control and nearby threats ahead of debris under the 24-source limit. Verify stereo separation,
  releasing a stopped voice, and six simultaneous shots. Keep hidden actions private.
- [x] Verify at normal speed and frame by frame in the browser. Run typecheck, tests and build.
- [ ] Review levels on headphones and speakers in 1v1 and 3v3 separately from automated checks.

### First pass results

| Check | Result | Limit |
| --- | --- | --- |
| Foot slip | At 6.6 m/s Solara now measures 0.60, 0.67, 0.69, 0.53 and 0.60 m/s from forward to backward in 45° steps. Both chest orientations have regression tests. | Walking at 2.2 m/s measured 0.76–1.00 m/s before the stride changes in §3. |
| Strike timing | In 74 base casts with a sampled strike marker, 14 reached it on release and 60 one tick before it. All nine original outliers are in the browser test. | A marker measures clip time. Check hand and prop placement by eye when refining each hero. |
| Cancellation | Cancel at tick 5, then sample 15 ticks later. 0 of 78 still held an attack. Shield Bash interrupted Fireball on tick 15. The shot was gone by tick 16 and never fired. Also verified a completed Fireball and three consecutive Tala shots. Exercised Ram, Kickback and EX Axe Throw. | Check remote interruptions under latency. |
| Channels | Vigil raises the lantern on each half-second beat. Six ticks, 30 HP restored in the range scenario and no crate sounds. Whirlwind still turns, nine ticks, 63 damage against Krom. | The source GLB lacks wing joints. The client now adds them at load time (§3). |
| Event routing | All 133 base and 19 EX actions fired and emitted at least one sound request with a target. On alternate aim, 151 fired and one required a target (Tenebra's Effigy). All fired actions had a request. Confirmed Tala and Trill piercing hits, Zari's base and EX needle hits, seam and embroidery. | Some areas and returning projectiles can still hit with alternate aim. Review pure misses individually. A request is not a listening test. |
| Mixing | Six different champions fired the same sample on tick 25. All six played. A duplicate within one fan was suppressed. Death, ultimate and slam were admitted at 24 voices. The opponent received no switch cue. | 23 new procedural drafts, 122,942 bytes compressed, about 1.58 MiB at 48 kHz mono float. Compare with music and voices before finalizing. |

**Verification.** Typecheck, 2,772 tests in 128 files, the production build and all seven gameplay browser tests passed. The client build still warns about its large main bundle.

**Repeatable checks.** Run `pnpm check` and `pnpm exec playwright test gameplay.spec.mjs` with the project's
browser test prerequisites. The movement and audio unit tests cover the clock, held gestures, alternate rigs,
channel counts, file references, stereo and stopped voices. The browser tests load the models for the nine
timing cases and check an opposing viewer. Roster-wide measurements above are separate, one-off browser probes.

**Listening pass.** Use the existing range with the same kit, distance, camera and master level for both takes.
First isolate Vigil next to a crate, then listen for thread hits with a target and empty space. Fire Tala's full
drum twice and check Trill's pitch against the music. In 3v3, call out the side of a shot and the start of a
dangerous cast without looking at the HUD. Record missed signals, false positives and fatigue for each device.
Adjust mix levels before commissioning replacements. Render sources are in [polish.py](../tools/sfx/polish.py).

## 2. Establish three reference kits

| Kit | Motion and impact | Sound and test |
| --- | --- | --- |
| Krom | Keep the heavy two-handed Maul. Lift the wall, drive the fault forward, raise the ring with both arms. Keep the plant on the move. | Rock fracture, stone weight and a distinct charged hit. Compare a 16-damage Maul with the 20-damage one. |
| Pyra | Match the palm to Fireball, sweep Firewall sideways, vanish into flame on Blink and signal Wisp. | Fire intake, pressure and release. Make a split through Wisp recognizable without looking at the HUD. |
| Tala | Hold aim between shots, layer recoil, make the last round distinct. Give Lasso a throwing gesture and Longshot a clear transition. | Six brass accents, empty and reload, winding and a wire snap. Check a full drum, Q at different counts and Kickback. |

### Second pass results

The shipped skeletons supply the poses. [actionClips.ts](../apps/client/src/game/render/actionClips.ts) builds eight
additional clips once per loaded GLB. They reuse original takes, including the prop animation, with new timing,
upper and lower body combinations and a model-space arc for Krom's free arm. The original GLBs remain intact.

- [x] **Krom.** Raise Wall scoops up with the palm. Fault Line drives the maul forward with a planted step.
  Colosseum brings it overhead. The two existing Maul takes still deal 16 and 20 in the range test.
  Each has one ground cue, including a miss or a strike on multiple targets. A charged strike uses its own sound.
- [x] **Pyra.** Fireball releases near full reach at 49% of the take. Firewall uses the lateral sweep when the
  hand crosses the aim line at 60%. Blink compresses then rises. Wisp gets a short hand cue when the arm is free.
  In a clear lane the Wisp call played at tick 0, Fireball released at 99, the split chimed at 102 and a shard
  hit at 110 for 12. A wall before the Wisp prevented the split.
- [x] **Tala.** Short and final shots start aimed. The first five settle back onto the sight line. The sixth
  lowers the arm. On repeated input 11 ticks apart the hand jumped 0.53 m in a single frame in the initial
  prototype. Reusing the active pose brought the jump down to 0.09 m. Lasso is an overhead throw with tension
  on the line and a snap only on a real break. Longshot keeps the separate aim and recoil clips.
- [x] **Drum.** The six accents are ordered by the count before release, including multiple events in one snapshot.
  The full drum delivered 3, 4, 5, 6, 7 and 8. Pressing on empty produced one dry cue and the latch sounded
  72 ticks after round six. Checked Fanfire and Overwind with 1, 3 and 6 rounds, Kickback on partial and full
  drums, and the local-only top-up. A real Lasso into Kickback produced throw, catch and snap at ticks 15, 18 and 63.
- [x] **Impacts.** Shield, light, heavy, interruption, knockback, stun, bump and slam have separate torso responses.
  The reaction is weaker over attacks and disabled with reduced motion. The feet retain their animation tracks.
  A simultaneous fan or blast chooses one camera direction per batch. Shield absorption counts at 35% for
  camera motion. Burns cannot kick the camera. Blocking or piercing an obstacle never plays a body confirmation.
- [x] **Slam comparison.** Against the same Pyra idle pose, the 0.22 rad response vanished quickly at combat
  scale. The 0.56 rad version swung the staff across too much of the silhouette. Selected 0.37 rad with a
  50 ms hold on the torso. The simulation, camera clock and input continue. Wood gets a short bump, stone
  and raised walls a solid contact, spikes and the anchor a metallic tail.
- [x] **Sound sources.** [reference.py](../tools/sfx/reference.py) renders 37 procedural drafts (224,488 bytes,
  16.23 s in total). Each includes an immediate attack. Measured the loudest 5 ms RMS window after decoding.
  Fireball moved from 195 to 15 ms, Longshot from 125 to 5 ms and stone slam from 155 to 25 ms.
  The old fire and swing wind-ups measured −27.2 and −17.4 dBFS RMS. The new bolt draw and Maul lift
  both measure −19.2 dBFS before mixing. These figures describe the files, not perceived loudness.
- [x] **30 fps browser check.** With a 60 Hz simulation, Krom kept locomotion on the legs throughout moving
  Raise Wall, Fault Line and Colosseum casts. The three strikes, Fireball and Firewall were within one rendered
  frame of release. Longshot transitioned from aim to kick on tick 54 after release on tick 53.
- [ ] **Human review.** Compare the three kits with voice and music on, at matched perceived volume.
  Check the six accents at maximum cadence, EX, Wisp split, guarded hits and the anchor in 3v3.
  Review the wall accent alongside the camera at different zoom levels. Keep or replace individual takes
  after listening.

**Verification.** `pnpm check` passed (typecheck, 2,783 tests in 130 files, client build). All nine tests
in `gameplay.spec.mjs` passed in Chromium using the local Vite fixture. The material test sends contact
events directly to the renderer. Full online combat and listening tests remain open. Vite still reports its
main bundle size warning.

## 3. Complete the roster

### 3A. Phalena, Solara, Grakk and Trill

- [x] **Phalena.** Attach two independent wing joints and a lantern pivot to the existing mesh at load time.
  Vertex positions in the bind pose changed by less than 0.000001 m on each axis. Wingbeat follows the active
  gust, Vigil follows the channel clock and the lantern trails the hand. Reduced motion skips these secondary
  movements. Moonpollen sweeps across the aim with a short trail. Lullaby keeps the straight thrust.
  A full Vigil played six ticks and one sleep cadence. Cancel at tick 33 gave two ticks and no cadence.
  If the mesh topology changes, recheck the three islands in `mothRig.ts`. The original skin is the fallback.
- [x] **Solara.** Fit the walk and run separately. Raise both hands above the head before Second Dawn
  spreads. Solar Bloom now reaches the full gather pose over 0.8 s. The previous pose was full in 0.4 s.
  A tap heals without a cost cue. A full Bloom plays the low double beat at the caster or the metallic tick
  at the disc, then the heal cue on actual healing. Keep separate shield, disc landing and return sounds.
- [x] **Grakk.** Cut the original shield take before its overhead follow-through. Shield Bash used to play
  Cleave. Shield Wall is fully raised at tick 6, holds through the block and releases on cancel.
  A stopped shot gives a short recoil. A punished melee blow rings higher. Split the Standard's planting
  gesture and fabric sound from the impact at its actual destination.
- [x] **Trill.** Give Tacet a stopped palm and Ritardando a held upbeat. Three plucked attacks share one
  tuning. A rising interval signals a friend, a falling one signals an enemy. Aria can do both on the same
  cast. Use actual champion damage for enemy accents so a shot stopped by Shield Wall has no false ending.
  The Fork resonates on landing and on a real pulse. Sforzando accents takeoff.
- [ ] Review at match scale with two of each champion, especially the wing span over danger circles, the
  legibility of the shield at oblique angles, split payment when the disc runs low and simultaneous Aria
  notes. Listen with music and voice enabled on headphones and speakers in 1v1 and 3v3. Check low-end load time.

**Foot slip.** Mean across five headings at 45° intervals, measured on the shipped GLBs.
The stride values tune the playback rate only. Smaller slide speeds are better.

| Rig and test speed | Mean before (m/s) | Mean after (m/s) | New range (m/s) |
| --- | ---: | ---: | ---: |
| Solara walking at 2.2 m/s | 0.875 | 0.647 | 0.590–0.704 |
| Solara running at 6.6 m/s | 0.617 | 0.270 | 0.210–0.328 |
| Grakk running at 6.6 m/s | 0.439 | 0.384 | 0.382–0.385 |

**Sound bank.** `tools/sfx/quartet.py` renders 38 cues in 46 mono files including a replacement for the
first Note draft. All decoded in Chromium. The bank is 261,561 bytes compressed and 3.41 MiB of float PCM
at 48 kHz. Maximum absolute sample amplitude was 0.66. This checks decoding and individual peaks only.

**Verification.** Compared event type, ability ID and tick for the first 170 ticks of 152 base and EX
scenarios with a target. The traces matched the pre-3A runs. The probe uses the actual simulation and
`GameView.handle` with a sound recorder and stub effects. Browser tests exercise the shipped rigs,
interruptions, tap and held casts, payment source, ally and enemy hits and blocked shots.
The game rules, range and kit controls are unchanged. `pnpm check` passed with 2,784 tests in 130 files.
All 11 gameplay tests passed in Chromium. The build still warns about the 3.10 MB minified entry chunk.

### 3B. Hystrix, Lune, Gochu and Zari

- [x] **Hystrix.** The original toe touched the floor while still swinging forward. A speed sweep alone
  gave no improvement. Sample the run at 60 intervals, roll the foot up early and align the thigh
  through contact. Keep the original bone lengths and knee bend. A new arm gesture sends the Hoglet.
  Mark confirmed fan contacts by salvo. At 4 m five contacts gave one impact, at 6.9 m three gave a
  softer impact, on a clear line with a stationary target. Group for up to two ticks, then skip later
  hits of that fan. Use five rising quill cues, plus a separate sound when a wall or crate drives them in.
  Fix the EN and RU tooltips. A fan adds one quill per target even if all five projectiles land.
- [x] **Lune.** Keep the casting arm extended. Later shards reuse only the flick and play the second
  and third pitches on real releases. Cancel after the first and the others stay silent. Give Flight
  its own bent knee and pointed feet under the attacking upper body. Separate Moonring, the Moon
  command and Repulse. Mark light at one, three and five stacks. Three marks a full volley
  and adds 1.5 m to Ebb. A refresh at five gives no sixth chime. Repulse warns on release and sounds again at
  the actual burst, including an empty circle.
- [x] **Gochu.** Give Pinch Toss its own catch and lift using the unused heavy take. Add a quick
  sideways step during Scuttle, a short throwing gesture for the jar and a shell click for the claw.
  Steam plays once at departure. Jar sounds come from its position on landing, toss and entry.
  A broken jar splashes and Crab Ramen boils on impact. Keep the aim and collision rules intact.
- [x] **Zari.** Give Cross Stitch a second arm pull. The hand glow and four cloth contacts follow the
  points of Embroidery. The simulation reports each point, outward and return launches, the second
  confirmed hit, manual or automatic seam closure and the final pull. No delayed audio timers.
  With the first press at tick zero, points arrived on ticks 23, 47, 71 and 96, the pull on 125.
  Cancel on 52 left only the first two. Two real pins with the Shuttle yielded two outbound and two
  returning sounds. Retain the shared counter signal for Tight Knot.
- [ ] Listen in a real 3v3, especially overlapping glass cues and the difference between fan strength
  and stack count. Check the side step against short walls, a hidden jar exit, airborne attacks at
  low frame rates and thread returns through fog and under latency.

**Ground contact.** Mean of the five heading measurements from `tools/characters/foot_slip.cjs`.
A measurement is the median horizontal speed of the lower point on each planted foot, averaged
over the feet. It measures the joints, so the contact of the visible mesh still needs visual review.

| Test | Before (m/s) | After (m/s) |
| --- | ---: | ---: |
| Hystrix run at 6.6 m/s | 1.055 | 0.056 |
| Gochu walk at 2.2 m/s | 0.322 | 0.288 |
| Gochu run at 6.6 m/s | 0.451 | 0.416 |

**Sound bank and checks.** `tools/sfx/needles.py` renders 44 cues in 50 files, 231,950 compressed bytes.
Chromium decoded all files at 48 kHz, 2.91 MiB mono float in total and maximum absolute sample 0.662
or lower. Decoding does not establish perceived quality or headroom in the full mix. The 152 base
and EX scenarios with a target matched the prior event types, ticks and ability IDs over 452 ticks,
excluding the new presentation events. The probe records sound requests with stubbed effects.
No damage, cooldown, targeting or movement rules changed. `pnpm check` passed with 2,785 tests in
130 files and the production build. Chromium passed all 12 gameplay tests. Vite still warns about
the size of the main bundle (3.11 MB minified).

### 3C. Rosmar, Senba, Tenebra and Jana

- [x] **Rosmar.** The Gaff hand was still extending at contact. Advance the reach, slow the
  recovery and hold tension briefly on Harpoon. Give Belly Slide a quicker entry and push up
  from the ground on an early stop. Remove the shaft from the catch silhouette while both
  hands are busy. Play a sweep on every attempt, a grip on a confirmed catch, a throw on release.
  At four metres the grab landed at tick 24 and the throw at 78. A miss produced only the sweep
  after the ultimate wind-up. The Anchor now clangs on a direct hit or a body slammed into it.
- [x] **Senba.** Gather the hands before Crease and pause at the narrowest point of Slip.
  Separate the paper intake from a mouth swallowing a projectile. Track the actual exit vector
  through Crane and emit scraps along it. Play one separate return cue for an EX batch.
- [x] **Tenebra.** Reach the clasp during the 0.1 s cast. Previously the lift began after the
  block became active. Relax the clasp over the last 0.25 s. Give a stopped hit, feeding, ignition,
  cooling and the candle's endings their own cues. A cleanse or surviving the blast gives a hiss.
  Snuffing the candle early still deals damage, so it has a short impact. Warn once with 0.6 s
  left. At 60 Hz the base warning and burst were on ticks 189 and 225, the EX on 98 and 134.
- [x] **Jana.** Hide the cast bar, gesture, fade and cancellation feedback of Switch and Fake Out
  from the opposing team, including EX. Position a repeated feather volley between visible shooters,
  excluding still images. Give a hit and a fading double separate sounds. Restart the trail at a
  discontinuity. Use distance travelled on screen to avoid shedding a backlog of feathers at first sight.

**Ground contact.** Five headings on the shipped models, measured as in 3B. Senba at 2.2 m/s
went from 0.362 to 0.291 m/s of slip, and at 6.6 m/s from 0.465 to 0.439. Jana at 2.2 m/s
went from 0.317 to 0.270. Keep her run speed setting as the alternative reduced slip by under
0.002 m/s. Exclude the flippers and wax lobes from the planted-foot metric.

**Checks.** Reviewed poses on the shipped rigs and decoded all 50 cues in the 58 files from
`tools/sfx/illusions.py`. The bank occupies 311,289 compressed bytes, 3.99 MiB mono float at
48 kHz. Maximum absolute sample 0.650 or lower. Compared 152 runs of 452 ticks to the prior
version. Event names, ability IDs and ticks match apart from the presentation warning. Repeated
with aim turned toward the side of the range. All 304 runs fired and requested audio. Side aim
can hit a crate or an area target. The probe records requests with effects stubbed out.
`pnpm check` passed with 2,787 tests in 130 files and the production build. The minified entry
chunk still triggers the Vite size warning at 3.11 MB. All 14 Chromium gameplay tests passed.

**Human review.** Listen for the warning over a simultaneous feed, shield and voice line. Test
intake and exit from both camera sides and a full Hall in a crowded fight. Check whether the
last part of Rosmar's lift reads as weight at normal speed. Jana's movement, health numbers and
collisions can still distinguish her from a copy. The presentation changes do not hide network state.

### 3D. Chanchu, Atrax, Borza and Ferro

- [x] **Chanchu.** Inflate the throat on intake, track the stored shots, open the jaw on release
  and compress the body on landing. Recover over 0.24 s and skip the squash with reduced motion.
  Sound the actual swallow once. A shot, a captured champion, a carried ally and a crate have distinct
  cues. Separate the spray, ejection, drop and cough. A passenger leaving voluntarily stays quiet.
- [x] **Atrax.** Bring the guard up in 0.10 s, hold until the counter and fit the vault to 0.50 s.
  Alternate the first two claws starting on the right, give the heavy strike its own accent and crouch
  at rest during Frenzy. Separate line tension, perch and touchdown. Keep the common counter cues.
  Changing the run cycle reference from 7.78 to 7.313 m/s reduced mean slip across five directions
  from 0.857 to 0.629 m/s. Travel speed is unchanged.
- [x] **Borza.** Spread the draw across 1.20 s. Commands during the draw preserve the pose and the
  audio stop callback. Cancel stops tension without a shot. Separate tap, full draw, EX, summon,
  redirect, pounce and bite. Confirm a third hit including a bite, moving bleed damage and a sprung
  trap from simulation events. A full draw flag and a bleed event carry presentation data only.
- [x] **Ferro.** Preserve the recall gesture even when the Core returns during deployment. Add two
  Disc takes. Track lock, collapse and catch per salvo across frames. Two simultaneous fans produced
  five lock events each and one sound request per phase per owner. Clear this history when the discs
  disappear or the arena resets. Power down the Core glow and filings on death so they no longer
  hang in midair as the body falls. Restore them on respawn.

**Checks.** The 56 new MP3s occupy 297,308 bytes. The 48 new cues plus the complete three-take
Disc set decoded to 3.83 MiB mono at 48 kHz, with a maximum absolute sample below 0.640.
The browser tests cover a command during draw, cancellation, guard timing, throat inflation,
landing recovery, a quick recall, two simultaneous fans and the routing of mouth and web cues.

### 3E. Roster verification and human review

- [x] Render all 19 shipped models from the gameplay angle at rest, in a run, in a heavy flinch and
  at primary release. All had finite transforms. Sample walk and run in five directions and interpret
  foot slip only for grounded characters with planted feet.
- [x] **Round end.** Check win, loss and draw from both sides. The draw used to trigger a defeat
  sting alongside the draw announcement. Keep only the message and the existing announcer cue.
  Simulate 2 s of falling on flat ground and 0.5 s of recovery on all 19 rigs. All transforms
  remained finite and all rings returned. Check Ferro's field before, during and after the fall.
- [x] Exercise all 152 base and EX routes for 452 ticks each, aiming at a target and then to the side.
  All 304 runs fired and requested sound without handler errors. Targeted event types, ticks, ability
  IDs and phases matched the pre-3D traces. A side shot can still hit scenery or an area target.
  These probes substitute effect handlers and record sound requests.
- [x] Replace the shared primary release banks. Load all 310 effect IDs (360 files) through the
  Chromium audio engine. Local decode took 692 ms and 27.15 MiB at 44.1 kHz, excluding music
  and voices. Seven voice packs remain available.
- [x] **Busy mix.** At 24 simultaneous ordinary attacks the mixer previously dropped all five probes
  (disc lock, candle warning, prey mark, landing and swallow). Give these cues priority over ordinary
  fire. All five got channels at loads of 2, 6 and 24 with master at 70% and 100%. In a seeded
  offline stereo render the first half-second peaked at 0.662 with zero clipped samples.
  This test covers channel allocation and output level. Masking still needs a listening test.
- [x] **Regression suite.** `pnpm check` passed with 2,790 tests in 130 files and the production
  build. The minified entry still triggers Vite's size warning at 3.12 MB. All 19 Chromium gameplay
  tests passed. The reconnect fixture now implements the camera hooks and fails on page exceptions.
- [ ] Review secondary motion, victory and defeat in motion, with bloom on and off. Check Chanchu's
  sideways shuffle and Trill's backward run at combat scale. Inspect the small holes near Chanchu's
  thumb up close before deciding whether the mesh needs repair.
- [ ] Listen blind in duels and 3v3 with music and voices, on speakers and headphones. Identify the
  action and owner, flag repeated takes and check warnings under simultaneous high-priority events.
  Use the three reference kits from phase 2 and the following sixteen checks.

| Champion | Review focus | What players should recognize |
| --- | --- | --- |
| Phalena | Independent wing pulses, lantern follow-through, pollen trail, sleep finale, separate Moonpollen and Lullaby, airy Flit | Healing versus sleep, including an interrupted Vigil |
| Solara | Fit the walk, readable overhead silhouette, solar disc, separate heal, guard, health cost and return tones | Who pays for Solar Bloom |
| Grakk | Retime bash, shield stance and block recoil, plant the standard, iron and leather | Cleave versus Shield Bash before contact |
| Trill | String note, chord, rising Flutter, Allegro, muted Tacet, resonant Fork and slowing Ritardando | Ally and enemy endings, cooldown change |
| Hystrix | Run fit, dry quills, progressive barbs, one fan impact scaled by hits | One versus five stacks and a wall pin |
| Lune | One gesture with three releases, hover pose, glass resonance, separate Repulse warning and burst | Light stacks and shove distance |
| Gochu | Sideways gait, shell, steam at departure, claw throw and boiling jar | Where the throw will land without leaking stealth |
| Zari | Porcelain, silk tension, four stitches at 0.4 s, travelling needles, closing pull | Recall direction, second hit and final snap |
| Rosmar | Body inertia, slide, rope tension, anchor, catch, carry and throw | A catch versus a miss and an anchor slam |
| Senba | Folds and tears, Pleat intake and Crane exit with direction | Absorbed versus redirected shot |
| Tenebra | Wick, feeds, warning, extinguish, burst and cooling seal | Which timer to answer first |
| Jana | Acrobatic transitions, feather trails, private swap feedback and double pop | Owner feedback without exposing the original |
| Chanchu | Inflate throat, squash on landing, inhale and release by contents | Shot versus champion swallowed |
| Atrax | Line tension, perch landing, backflip and Frenzy stance, chitin | Perch versus pull and the start of Frenzy |
| Borza | Draw tension, wood and leather, command whistle, redirect, prey and bleed | Third hit, moving bleed and hound response |
| Ferro | Keep distinct return, catch and lock. Check layered discs and Core states | One accent per phase with two Ferros present |

## 4. Interface, statistics and playtests

### 4A. Champion selection

- [x] Keep the existing animated demo fight, portrait, role and ability row. Show one to three
  difficulty diamonds for all 19 playable champions. This editorial rating estimates how demanding
  the kit is to aim, time and coordinate. Revisit it with playtesters.
- [x] Add a switch between Skills and Combos. Each champion has a weakness and two situational
  plays in English and Russian. The second always pairs R with a move linked to it in the content.
  Check all 19 pairs against `worksWith` and open the real ability description from either icon.
  Keep focus on the chosen skill for keyboard users. Random hides both views and the rating.
- [x] **Text fit.** With the fallback font at 1366×768 the Russian blurbs for Pyra, Trill and
  Solara lost the final line. On narrow screens some skill descriptions also lost lines. Edit the
  three blurbs, shorten Senba's role and let extra lines expand the panel. In Chromium, inspect
  all 19 kits with and without Shift, plus both views, in English and Russian at 1280×720,
  1366×768, 1920×1080 and 390×844. No clipped text in this sweep. Both views share one height
  on desktop. Narrow menus can scroll vertically. Test the full menu with keyboard selection,
  switching to Ferro and choosing Random. The offline sweep used fallback fonts.
- [ ] Compare each portrait with the model in motion. Repeat the text check with the hosted
  fonts. In human sessions check whether both players can anticipate the R interaction.

### 4B. Combat interface and statistics

- [x] Repeat hard control and remaining time on the local portrait. Stripe recoverable health in the HUD
  and show current HP / heal cap on Tab. Limit the cancel hint to longer wind-ups and charges.
- [x] Signal EX and R at the first 25 usable energy. Account for control, cooldowns, companion respawn
  and energy reserved for a cast. Drop the cost plate on a free redirect. Cover these transitions in Playwright.
- [x] Add F alongside Shift + the marked button. Keep the existing input packet, including holds for charges.
  In headless Firefox ESR 153.8.0, keyboard input through the game bindings and simulation fired the expected
  EX for all 19 champions without a context menu. This checked input and events only, outside the WebGL scene.
- [x] Remove the obsolete 1–6 range message. Check all six existing panel tabs at 1366×768 in Russian.
  Let multiline camera labels size their rows and keep the full controls list visible at 1280×720 and above.
- [x] Keep Tab descriptions clear of the score columns and the training panel. In Chromium with fallback fonts
  and again with local Rubik and Russo One from Fontsource, measured all 19 kits in EN and RU, base and Shift,
  with six frames at 800×600, 1024×768, 1280×720, 1366×768 and 1920×1080. No overflow or score overlap. Shorter windows can scroll.
- [x] Outline overhead names and put a small ivory pointer under the local bar in team fights. Keep it
  above other bars when they overlap. Check staged 3v3 views on Classic, Forge, Frost, Quay, Press and
  Thunder with the local champion stunned. Alternate sides. Verify that only one bar carries the pointer,
  no enemy bar has energy and the tag stays visible. Check fog and hidden casts separately in Playwright.
- [ ] Repeat in a live 3v3 with overlapping effects. Watch for other bars obscuring each other during dives.
  Consider slow motion, frame stepping, event timing,
  directional movement, audio isolation or an opponent view only if testing needs them in the existing range.
- [x] Correct Grakk radii and Lune cast plus delay in English and Russian. Update the roster and voice counts.
- [x] Reconcile the shard tip, rule text and pickup number. A green shard needs space for the full heal.
  A gold shard can top up 99 to 100, now with a +1 popup. Pickup conditions and amounts are unchanged.
- [x] Compare numbers in all 153 EN/RU ability descriptions across 19 kits, including EX and Spit Out.
  Add checks against the exact wind-up and direct hit fields. The second wind-ups on Maul and Fang match
  the empowered variants. The base cards with positive top-level hit damage all name that damage.
- [x] Audit cast timing, standard projectile travel, empowered attacks and area previews across the roster (§4E).
- [x] Add Combat and Resources views to the match and individual round tables. Count slams, enemy
  interruptions, counters, companion kills, center time, shards and energy spent on R, EX and X.
  Keep scoring and MVP unchanged. Check round totals against the match, a reconnected guest against
  server totals, and the six-player layout in both languages at the five sizes above.
- [x] Define heavy accuracy and saves before exposing them (§4F). Count a fan or piercing cast once if it hits
  at least one enemy champion. Verify cast attribution across delayed impacts and multiple targets first.
  For saves distinguish prevented lethal damage from overheal, self-protection and assistance.
- [ ] Compare 0, 12.5 and 25 starting energy in human sessions. Record first R, EX versus R spend, first X,
  orb contests, comeback rate from 0–2 and time to first match. Baseline stationary primary-only test at 2 m
  against Krom outside center gave 1.88–3.83 s to 25, median 2.77 s. Hystrix dealt 120 in 5 s at 2 m and 72 at 6 m.
- [ ] Separate duel and team results. Check Grakk control chains, Hystrix wall burst, Jana double pressure,
  Gochu approaches, Tenebra into dives, Trill readability, Solara health trade, Rosmar access, Zari setup
  payoff and Phalena healing. The older pre-RMB bot results cannot establish current PvP balance.

### 4C. Cast priority and the next action

- [x] Replace unlimited waiting during a wind-up and the 0.1 s cooldown grace with a 0.25 s window
  for both. Carry an eligible press through normal recovery. Pressing C clears it. Show the next key
  in blue in the local HUD. Check both sides of the boundary at 60 Hz.
- [x] Give new presses priority in this order, lowest first, LMB → RMB → E or X → Q or Space.
  Lock the first 0.25 s of X. Keep held LMB, repeats and queued presses from stealing a cast.
  Preserve the regular release costs, restrictions, EX and companion rules. See
  [ADR 0066](adr/0066-cast-priority-and-input-queue.md) for the full matrix and timing.
- [x] Stop the previous pose and wind-up audio without the manual cancel cue or enemy interrupt effect.
  Check the two attack buttons against Q and Space on each of the 19 playable champions in Chromium
  (76 transitions). Zari needs a planted pin to begin a base RMB.
- [x] Check the new snapshot deadline and cancellation reason through the host and guest sessions.
  A later snapshot must preserve the deadline and each start must arrive once. Ship protocol 15 on both ends.
- [x] Continue the travel time audit with Zari's Unravel. The first launch is 0.55 s from input.
  Both languages now distinguish its 0.3 s cast, 0.25 s delay, 0.1 s stagger and 0.2 s flight.
- [ ] Playtest with humans on the existing range and in a duel. Check whether accidental Q presses
  cut off too many paid ultimates. Try a deliberately late counter against a heavy, a short tap before
  release and a held attack across a dodge. Compare 0.20, 0.25 and 0.30 s only if follow-ups feel lost
  or stale. Record whether the problem was a new press, a buffered tap, a held key or a cooldown.

Verification for 4C. Type checks and production build passed, with the existing entry chunk warning
at 3.15 MB. All 2,823 tests in 131 files passed. All 24 Chromium gameplay scenarios passed across runs.
Use a fresh Vite server for the model fixtures to avoid a second character cache after hot reload.
The selection scenario timed out under concurrent load and passed in 1.1 minutes on its own.

### 4D. Human checks of cast priority

- [ ] Try the 4C sequence in duels and team matches with latency. Record press, release, cancellation
  and the next ability for disputed exchanges. Leave the 250 ms buffer and current priorities in place
  until the results justify a change.

### 4E. Ability descriptions and areas

- [x] Correct 18 pairs of English and Russian cards. Separate casting and delay, including Moonpollen
  (0.45 + 0.2 s), Lullaby (0.25 + 0.8 s) and Sealed Lips (0.2 s to set up, up to 1.5 s until it triggers).
  Give exact distances and radii, including Fireball's 13 m and Crab Ramen's 3.4 m radius.
  Keep combat values unchanged. Check damage, reach, circle radii and delayed timings against content.
- [x] Run 153 release cases with real inputs on the existing test ground. Cover 133 base actions, 19 EX
  and loaded Spit Out. Check single release, timing within a tick and delayed ground blasts within two.
  For 33 straight projectile variants check first contact against a stationary target at 6 m. For Maul,
  Sear Claw and Fang check empowered damage, timing and control. Also verify Longshot damage across two
  enemies (28 then 21). See releaseAudit.test.ts and stats.test.ts.
- [x] Draw Gochu's splash at maximum reach and both ends of Phalena's blink. Include takeoff and trap
  areas, Ferro's blast, and the wider charged or empowered circles on Solara and Krom. Stop presenting
  Zari's line widths as target circles. Hover previews show possible coverage, not a collision prediction.
- [ ] On the existing range check returning discs, redirected shots, linked companions and moving targets
  against the visible effects. The stationary checks do not cover every interaction or terrain layout.

### 4F. Individual match and round details

- [x] Open details with a row click or the champion button and close with Escape, outside click or ×.
  Keep the three compact tables. Show LMB and RMB hit rates, counter and block success, voluntary
  cancels, cast switches, enemy interrupts, ally saves and ultimate results. Keep MVP weights unchanged.
  See GAME_DESIGN.md, Match score, for counting rules.
- [x] Attribute volleys, fans and overlapping shots by release. Keep outstanding releases in snapshots
  and clear them between rounds. Verify round differences, a restored snapshot, delayed hits, repeated
  blocks, direct healing and prevented lethal damage. A separate stationary sweep found that Borza’s
  hounds credited targets but lost the damage of every bite. Count the bites and test them against HP lost.
  Deploy client and server together on protocol 16.
- [x] Check six rows and the details dialog at 800×600, 1024×768, 1280×720, 1366×768 and 1920×1080
  in both languages. Add a browser test for keyboard entry, match and round percentages, unused buttons
  and closing the dialog.
- [ ] Review 3v3 results with players. Track any contested save where several defenses overlapped.
  This version credits at most one protector per hit and makes no inference from earlier heals.

Verification for 4E and 4F. Type checks, 3,034 tests in 132 files and the production build passed.
The main bundle still triggers the existing size warning at 3.15 MB. All 25 Chromium gameplay scenarios
passed. After the Borza fix, reran the full unit suite, build and the two browser scenarios for player
details and cast switches.

## 5. In-fight presentation and wall impacts

- [x] Remove the permanent key legend from the online and local dock. Keep network latency and
  contextual cancellation help. Reserve the row height so the slot under the pointer never moves.
  The second-press timer on R follows its circular outline. Verify with Ferro's free redirect in Chromium.
- [x] The right upper arm in Borza's retargeted run rolled 129.9° between adjacent keys. At model
  load, resample the keyed idle grip in stride time for the upper arm, forearm and hand. Keep gait,
  clavicle motion, draw, aim, recoil and command animation. Sampling the crossbow in world space
  120 times per stride reduced its largest step from 15.16° to 1.96° running, and from 2.06° to 0.99°
  walking. A browser regression checks forward and backward motion and the stride seam at 60 Hz.
- [x] Raise base hard impact stun from 0.6 to 0.7 s and the custom Long Quill pin from 0.8 to 0.9 s.
  A 12-tick window on the target blocks repeat slams for 0.2 s. Include the Press, Fold Over and
  impacts against allied or enemy cover. Reject duplicate damage, stun, quill spending and events.
  Bumps, bounces and direct attack damage still work. Deploy both ends with protocol 17.
- [ ] **Animation and sound review.** Compare interrupted poses and transitions at normal speed.
  Check enemy warnings under music and overlapping attacks in human 1v1 and 3v3 sessions.

## 6. Duel balance

- [x] Check 19 kits at 2, 4, 6, 8 and 10 m against a stationary Krom. Compare 171 non-mirror
  pairings before and after on two arenas with reversed sides. Keep arena splits, rounds, wins and
  opponent coverage in [Duel results](DUEL_RESULTS.md). No bot decisions or score weights changed.
- [x] **Hystrix.** A full spray dealt 20 and Bristle could answer with the same spray repeatedly.
  Each quill now deals 3 instead of 4. A close spray hits for 15, a three-quill hit for 9.
  Five seconds of LMB at 2 m went from 120 to 90 damage. Driving five stacks adds 10 instead of 15.
  A fully stacked pin on a plain wall now deals 40 and stuns for 1.2 s. Check spikes and EX in teams.
- [x] **Phalena.** Mothdust and Swarm deal 9 instead of 8, or 20 total against a champion still
  asleep from her own Lullaby or Vigil. A fan can only hit that champion once. Keep heal amount and
  shot cadence. Five seconds of LMB at 2 m went from 56 to 63. Average round time fell from 68.2
  to 64.2 seconds. Her inability to end fights before sudden death remains an open question.
- [x] **Borza.** Bolt dealt 14 before her third-hit mark. Reduce that to 12. Keep her planted
  wind-up, Hound, mark and charged attack. Recheck kiting in the open and approaches around cover.
- [x] **Gochu and Atrax.** At first, adding reach and lowering the approach cooldown took Gochu
  from 7 to 11 wins and Atrax from 4 to 5 in 72 duels each. In the last run Gochu had 195 HP,
  an 11-damage claw at 3 m and a 6 s Side Scuttle. Atrax had 200 HP, an 8-damage Fang at 2.9 m
  and a 12-damage Dragline every 5 s. Each beat six distinct opponents, up from two.
- [x] Extend Phalena versus Hystrix to 20 matches per difficulty per version. Phalena went from
  0/20 to 1/20 on normal and 0/20 to 2/20 on hard. Both settings still strongly favor Hystrix.
  Check the matchup with humans before increasing the healer’s output again.
- [ ] Play Pyra and Borza against Atrax, Zari, Grakk, Gochu and Solara. Swap sides and players.
  Separate losses to missed attacks from failed approaches and unsafe recoveries. Check Phalena
  against Hystrix on both open floor and near cover. Repeat team checks before raising healing,
  mobility or area damage. Four matches per pairing cannot establish a human win rate.

Verification for this pass. Type checks, 3,043 tests in 132 files and the production build passed.
The existing main bundle warning remains at 3.15 MB. All 25 Chromium gameplay scenarios passed
across runs, including the last five checks of selection, casts, player controls and HUD.
The duel experiment used 1,784 matches including intermediate passes and the focused series.
The roster comparison itself uses 684 matched games per version.

### Duel follow-up — Pyra and Borza

- [x] Replay the 72 Pyra fixtures from the [roster comparison](DUEL_RESULTS.md) at `e75e7cd9`.
  Fire Bolt accounted for 46.94% of damage to champions, Fireball impacts including shards for
  20.07% and all burns together for 17.65%. Bolts extend burns, so keep the two numbers separate.
- [x] Cut Fire Bolt from 11 to 10 and Fireball impact from 20 to 18. Keep Firewall, burn duration,
  the Wisp split and Meteor. Against a stationary target, five seconds of bolts went from 66 to 60
  at 2, 4, 6, 8 and 10 m. One Fireball with all six burn ticks went from 32 to 30, or 38 to 36
  through Firewall. With sparks disabled and Grakk 2–3 m behind the Wisp, three shards dealt
  42 including burn, or 44 through Firewall. At 4–5 m only one landed for 18 or 20. Keep this reward
  for close placement. These are scripted comparisons, independent of which skills a bot chooses.
- [x] Reduce the R hound's pounce from 6–16 to 4–14 and ordinary bites from 5 to 4.
  Command speed drops from 11 to 10 m/s and pursuit from 7.15 to 6.15 m/s. Using a separate
  melee chase speed keeps the reduction at exactly 1 m/s even with the previous 1.1 multiplier removed.
- [x] Replace Run to Ground's attached damage with a three-second chase per enemy. Keep the initial
  fear and mark. A bite deals 4 before the mark, every half second in reach. On an open straight
  lane, Pyra took 27 if she stopped after fear, 13.8 if she kept running. A short blink bought
  time before the hound caught up. A concrete wall prevented both movement and bites across it.
  Protocol 18 carries each pursuer's position and landed bites. Two simultaneous hunts stayed
  identical tick by tick after restoring the match from a JSON snapshot.
- [ ] Test whether players can read the pursuit and choose between fleeing and returning fire.
  Swap sides on open ground and near cover. Watch whether the initial fear does too much of the
  escape for the defender. Check whether an R redirect still rewards predicting a turn.
- [ ] Hold Atrax and Grakk at their current stats. Test Atrax with a fast approach, one or two
  strikes and a retreat. Record safe exits and damage taken on the way out. A bot staying in melee
  to trade basics is a poor proxy for this pattern. Revisit Zari after the kit is settled.

Verification. Type checks, all 3,049 tests in 132 files, the production build and all 26 Chromium
gameplay scenarios passed. The new browser check compares the drawn hound position with the
simulated position throughout an escape. The existing main bundle size warning remains.

### Integration review with Efua

- [x] Add the twentieth selection card in both languages. Verify that its companion tip refers to
  Cowrie extending the time the Spirit sits on an enemy.
- [x] Preserve Efua's original opening throw under the revised alternating animation order. Both
  throws release on frame seven. Keep the same wind-up timing for the other six buttons and EX.
- [x] Credit Masquerade's hostile area to its cast. Two debuffs on one enemy count as one target,
  with zero damage. Check that Spirit weakens Fire Bolt using the loaded projectile damage.
- [x] Keep Efua's rules for the origin of fear alongside Run to Ground's pursuit. The two design
  decisions now have separate references, ADR 0065 for Spirit and ADR 0066 for input priority.
- [x] Decode all 269 changed MP3 files. None were silent or unreadable.
