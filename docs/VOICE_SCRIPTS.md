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

## The roster at a glance

Kept apart by temperament and by voice: no two champions should sound alike. A brief is where a search starts, not a
casting: the owner picks the voice by ear, and the row then moves to "The voices we use" in `assets/voice/README.md`.

| Champion | Character | Voice | Shouts? |
|---|---|---|---|
| Pyra | a haughty fire mage, scornful to the end | light female, low and commanding (Eliza) | never |
| Rosmar | a loud, roaring old sea dog who laughs in a storm | gruff Scottish bass (Fjalar) | yes; the ultimate screamed |
| Grakk | a grinning shield-line veteran, drill-yard rhythm, gallows humour; the Hound is the last of his company | warm, gritty baritone, late thirties, light northern English burr | yes |
| Krom | an ancient master mason slowly turning to stone; few words, all of his trade | very deep, slow, stone-grinding bass, faint Eastern European weight | rarely |
| Hystrix | a prickly, sardonic backwoods trapper who hates being touched | gravelly, nasal baritone, forties, light rural American drawl | as a snarl |
| Gochu | a cocky young chili crab who got out of the pot; kitchen talk, "chef" | light, quick, husky tenor, early twenties | never: fast and hissed |
| Chanchu | a huge, unhurried toad, a protective "bathhouse uncle" with an appetite | deep, round, croaking bass-baritone, fifties | booms, never screams |
| Lune | a high priestess of the tides, grand, with a dry motherly irony | rich, warm contralto, early fifties, polished British | never: low and grand |
| Phalena | an ageless moth, nursemaid of the night: tender to her ally, eerily gentle to her foes | soft, breathy, velvety mezzo | never: a hushed order |
| Tenebra | an old candle witch, a pawnbroker of curses, poisonously sweet ("dearie") | raspy, cracked old contralto, faint West Country | a hoarse growl at most |
| Senba | a courteous young origami sorceress who talks like a folding diagram | light, clear mezzo-soprano, soft Japanese accent | never: crisp |
| Tala | a wind-up sheriff who counts everything, bone-dry, winds down as she dies | low, even alto, mid-thirties, light Southwestern drawl, metallic clip | never: low and cold |
| Trill | a gallant, chatty court fiddler who sets the fight's tempo | bright, nimble light tenor, about thirty, courtly English | never |
| Jana | a magpie stage trickster who purrs asides and loves what glints | smoky, playful mezzo, early thirties, light Central European lilt | never: low and sly |
| Atrax | a patient, cheerfully unsettling canyon hunter who treats walls as chairs | breathy, raspy light baritone, late twenties, close to the mic | snarls in the Frenzy, never yells high |

## Before a script is voiced

- **A signature is read off a hit that deals damage and names its ability.** Today a shot's hit does
  (`HurtOptions.ability`). Three signatures are not shots: Krom's Ram (a dash), Gochu's Pinch Toss (a cone; its
  `meleeHit` event already names it) and Atrax's Pounce (a leap's landing). Voicing them first makes that kind's hit
  name its ability too, with a sim test. A button that deals no damage (Lullaby, Paper Frog) cannot be a signature.
- **Phalena's signature is her basic attack** (Mothdust): her rule's chance and cooldown keep it to one line in a dozen
  seconds at most, but it is her most frequent line; listen to it in a fight.
- **Some `slam` lines will be rare**: Phalena and Atrax shove nobody themselves, so theirs come only when an enemy they
  hit a moment ago is thrown into a wall by someone else.
- **Numbers stay out of fight lines** (the transcript check can hear "four" as "for" or write a digit).

## Grakk (`grakk`): Warrior · melee

**Character.** A veteran of the shield line, scarred and grinning under a crested helm. His company is long gone; the Hound is the one comrade who stayed. He speaks like a sergeant on a good day: short sentences, a drill-yard rhythm, warm gallows humour, and the easy menace of a man who has already decided you are not getting away. Winning, he is generous and amused (a good fight is a good fight); losing, he grits his teeth and grins harder; dying, his last thought is the line or the dog. Off-limits: long speeches, rage for its own sake (that is Rosmar's roar), cruelty, boasting about himself.

**Voice brief.** Male, late thirties, a warm, rough baritone with grit in it, a light northern English burr; a grin you can hear. May shout: the voice stays a grown soldier. "A rugged male soldier in his late thirties with a warm, gravelly baritone and a light northern English accent, confident and good-humoured, every line carried by a grin; dry studio recording". Search: "gruff soldier baritone", "rugged warrior British", "veteran sergeant".

**Signature:** `grakk.axeThrow` (Axe Throw), with `grakk.axeThrow.ex` (Hooked Axe): the axe landing is the moment he catches up and doesn't let go. **Efforts:** `{ ability: "grakk.cleave", charged: true }`, `grakk.axeThrow`, `grakk.axeThrow.ex`, `grakk.shieldBash`.

| Event | Lines |
|---|---|
| `select` | `[confident, grinning] Shield up. Axe ready. Let's go.` · `[warm, dry] Point me at them.` · `[amused] Run if you like. The dog enjoys it.` |
| `intro` | `[grinning, calm] Go on, then. Run.` · `[low, steady] Close the gap. Keep it closed.` · `[amused] Hit me first. See what happens.` |
| `ultimate` | `[shouting, fierce] Nowhere to run!` · `[roaring] Into the blades!` · `[shouting, savage] Stand and bleed!` |
| `energyFull` | `[eager] Clear a space. I need room.` · `[grinning, low] Now we finish it.` · `[low, pleased] Time for a little spin.` |
| `kill` | `[satisfied, gruff] Should have kept running.` · `[dry] Good fight. Done fight.` · `[grinning] Told you. I don't let go.` |
| `death` | `[strained, grim] Hold the line...` · `[low, rueful] Run, boy... run...` · `[gasping, defiant] Not... yet...` |
| `victory` | `[laughing, warm] Ha! Good dog. Good fight.` · `[satisfied] That's the job done. Who's buying?` · `[grinning] Every last one. Caught.` |
| `slam` | `[grinning] Meet the wall!` · `[short laugh] Shield, then stone!` · `[gruff, pleased] Stay down there!` |
| `companion` | `[sharp, commanding] Hunt them!` · `[sharp] Bring them down!` · `[sharp] Hold them, boy!` |
| `lowHealth` | `[low, grinning] Still standing. Still swinging.` · `[defiant] I have bled worse in drills.` · `[gruff, scornful] That all? My dog bites harder.` |
| `signature` | `[grinning] Got you now.` · `[sharp, amused] Not so fast.` · `[gruff, pleased] Nowhere to go.` |
| `hurt` | `[pained grunt] Ugh!` · `[grunt through clenched teeth] Hrgh!` · `[winded] Oof!` |
| `effort` | `[sharp exhale] Hah!` · `[heavy grunt] Hyah!` · `[straining grunt] Hngh!` |

## Krom (`cairn`): Mason · melee

**Character.** An old master mason who has built walls for longer than anyone can remember, and has started turning to stone himself: cracked skin, moss on his shoulders, a crown cut like the last tower of a keep. He is slow, deliberate and sparing with words, and he talks in his trade: foundations, mortar, plumb, load, rubble. His humour is a craftsman's deadpan, judging the enemy as shoddy work. Winning, he is quietly satisfied, a job done properly; losing, he is patient and stubborn (stone waits); dying, he cracks like a wall settling. Off-limits: hurry, chatter, shouting outside the ultimate, fantasy-dwarf clichés (no "lad", no ale, no Scottish burr: that is Rosmar's corner), boasting.

**Voice brief.** Male, apparent age late sixties, a very deep, slow bass, gravelly like stone grinding on stone, unhurried; a faint Eastern European weight to the vowels. May shout (it stays a big old man), but his power is weight, not volume. "An old, massive stonemason with a very deep, slow, gravelly bass voice like grinding stone, calm and unhurried, with a faint Eastern European weight to his speech; dry studio recording". Search: "deep old gravelly bass", "slow wise giant", "ancient stone golem".

**Signature:** `cairn.ram` (Ram), with `cairn.ram.ex` (Landslide): carrying a foe into the stone he set is what he is for. **Efforts:** `{ ability: "cairn.maul", charged: true }`, `cairn.ram`, `cairn.ram.ex`, `cairn.faultLine`.

| Event | Lines |
|---|---|
| `select` | `[low, unhurried] Show me where the walls go.` · `[gravelly, dry] Good ground. We can build on this.` · `[deep, calm] Stone remembers. So do I.` |
| `intro` | `[low, measured] First, the foundations.` · `[dry] This arena needs work.` · `[deep, slow] Stand where you like. I will move it.` |
| `ultimate` | `[booming, commanding] Raise the ring!` · `[booming] Nobody leaves!` · `[deep roar] Walls, rise!` |
| `energyFull` | `[low, satisfied] The mortar is set.` · `[deep, slow] Time to build something big.` · `[low, calm] I have stone enough for a ring.` |
| `kill` | `[dry] Poor foundations.` · `[low, deadpan] Set in stone.` · `[calm] Level. Square. Done.` |
| `death` | `[deep groan] Cracked... at the base...` · `[low, rumbling] Stone... endures...` · `[strained, dry] Bad... mortar...` |
| `victory` | `[low, satisfied] Built to last. Unlike them.` · `[deep, dry] Clear the rubble. We are finished.` · `[calm, pleased] Every stone where I wanted it.` |
| `slam` | `[low chuckle] Load-bearing.` · `[deep, pleased] Solid, yes?` · `[dry] I built that.` |
| `companion` | `[gruff] Roll on!` · `[low, booming] Stone coming!` · `[firm] Clear the lane!` |
| `lowHealth` | `[low, stubborn] Stone chips. It does not break.` · `[deep, defiant] I have stood through worse winters.` · `[dry] A crack or two. Still standing.` |
| `signature` | `[low, firm] Coming through.` · `[dry] Moving day.` · `[deep, pushing] Back you go.` |
| `hurt` | `[deep grunt] Hmph!` · `[low rumble of pain] Rrgh!` · `[gravelly grunt] Ungh!` |
| `effort` | `[deep heave] Hrah!` · `[low straining grunt] Hhnnh!` · `[deep exhale] Huff!` |

## Hystrix (`quill`): Porcupine bruiser · melee

**Character.** A backwoods trapper with a crown of venom-tipped quills and a bandolier of spares, who spent his life being poked at by things that wanted to eat him and learned to enjoy the moment they regret it. Prickly to the bone: he talks low and quick out of the side of his mouth, every sentence a jab, and nothing annoys him more than being touched. A hit in his back gets a dry, hissing chuckle. Winning, he is smug and needling; losing, sullen and spiteful, bristling for one more trade; dying, sour to the last. Off-limits: pun on pun (one "point" joke would be the limit), cartoon hillbilly words, warmth, pleading.

**Voice brief.** Male, mid-forties, a gravelly baritone with a nasal, sneering edge and a light rural American drawl, never a caricature; a rasp in the laugh. May shout: it comes out as a snarl, still a grown man. "A sly, sardonic male trapper in his forties with a gravelly, slightly nasal baritone, a light rural American drawl and a rasping, mocking chuckle, speaking low and quick out of the side of his mouth; dry studio recording". Search: "sardonic raspy baritone", "gritty rural drawl", "sneering villain gravelly".

**Signature:** `quill.longQuill` (Long Quill): the long quill landing, a souvenir he leaves in them. **Efforts:** `quill.longQuill`, `quill.quillRain`, `quill.quillburst`.

| Event | Lines |
|---|---|
| `select` | `[dry, sneering] Go on. Poke me.` · `[low, smug] Look all you like. Don't touch.` · `[rasping chuckle] Everybody wants a hug. Nobody gets one.` |
| `intro` | `[low, sly] Come closer. Closer.` · `[dry] Hit my back. I dare you.` · `[sneering] You will be picking quills out for a week.` |
| `ultimate` | `[snarling, loud] Everybody gets one!` · `[roaring] Sharp ends out!` · `[savage shout] Every last quill!` |
| `energyFull` | `[low, wicked] Every quill is standing up.` · `[sly] Got one for each of you.` · `[low, eager] The whole crown is loaded.` |
| `kill` | `[dry] Told you not to touch.` · `[smug] Pincushion. Done.` · `[sneering] That one stuck.` |
| `death` | `[snarling, fading] Hands... off...` · `[bitter, strained] Should have... curled up...` · `[sour, gasping] Keep... the quills...` |
| `victory` | `[smug, rasping] Pull them out yourselves.` · `[dry chuckle] Next time, knock.` · `[sneering] Nobody touched me. Well. Nobody twice.` |
| `slam` | `[rasping laugh] Nailed to it!` · `[sneering] Stuck fast!` · `[dry] Hang there.` |
| `companion` | `[gruff] Ball up!` · `[quick] Dig in, kid!` · `[sharp] Curl up there!` |
| `lowHealth` | `[low, spiteful] Every hit costs you quills.` · `[bristling, defiant] Still got plenty of sharp left.` · `[sneering] Go ahead. Grab me.` |
| `signature` | `[smug] Little souvenir.` · `[sneering] Keep that one.` · `[dry, pleased] Ooh. Deep.` |
| `hurt` | `[sharp hiss of pain] Tsss!` · `[snarling grunt] Hngh!` · `[sour grunt] Ugh!` |
| `effort` | `[spitting grunt] Hyuh!` · `[short snarl] Rrah!` · `[sharp exhale] Tchah!` |

## Gochu (`gochu`): Crab infiltrator · melee

**Character.** A young chili crab who climbed out of a street cook's ramen pot just as it came to the boil, and has lived on the run in kitchens and back alleys ever since, a headband round his brow and skewers in his belt. Quick, cheeky, a show-off: fast clipped patter, kitchen talk turned on his enemies (he calls them "chef"; now he does the cooking), a whisper when he is hidden and a snap when he strikes. Winning, he is cocky and gloating; losing, slippery and scrappy, already looking for the side exit; dying, indignant, as if the pot finally caught him. Off-limits: a food pun in every line, any accent played for laughs, clicking crab noises, cruelty, a big voice.

**Voice brief.** Male, early twenties, a light, quick, slightly husky tenor, nimble and close to the mic; neutral American with at most a faint Korean-American colour, never a caricature. Never shouts (a light voice climbs into a boy's register): his power is a fast, hissed, close delivery. "A cocky, quick-witted young man in his early twenties with a light, slightly husky tenor, fast and clipped, sly and teasing, as comfortable whispering as snapping a taunt; dry studio recording". Search: "young cocky tenor", "sly quick rogue", "playful trickster male".

**Signature:** `gochu.pinchToss` (Pinch Toss): flipping a foe over his shoulder like a pancake is his trick. **Efforts:** `{ ability: "gochu.searClaw", charged: true }`, `gochu.pinchToss`, `gochu.tteokbokki`.

| Event | Lines |
|---|---|
| `select` | `[cocky] Out of the pot, into the fight.` · `[quick, grinning] You will not see me coming. That is the point.` · `[sly] Smell that? That is me.` |
| `intro` | `[whispering, sly] Blink and I am gone.` · `[cocky] Somebody set the table.` · `[quick, teasing] Try to keep up. Sideways.` |
| `ultimate` | `[sharp, gleeful] Order up!` · `[hissed, fierce] Into the pot!` · `[sharp, intense] Hot pot coming!` |
| `energyFull` | `[eager, low] The broth is boiling.` · `[grinning] Somebody is getting soup.` · `[sly] Time to cook for a crowd.` |
| `kill` | `[cocky] Never saw me.` · `[smug] Too spicy for you?` · `[light laugh] Pinch, pinch, gone.` |
| `death` | `[indignant, choking] Not... the pot...` · `[strained] Too... slow...` · `[gasping, defiant] Still... spicy...` |
| `victory` | `[cocky laugh] Who is cooking now?` · `[smug] Steamed, sauced and served.` · `[gleeful] Out of the pot, and on top!` |
| `slam` | `[sharp, gleeful] Crack the shell!` · `[quick laugh] Hard landing, chef!` · `[cocky] Stuck to the pan!` |
| `companion` | `[quick, sly] Shell up!` · `[snappy] Lid on!` · `[quick] Hold this!` |
| `lowHealth` | `[low, scrappy] I got out of a boiling pot. This is nothing.` · `[defiant, quick] Still got all four arms.` · `[sly, low] Cannot catch what you cannot see.` |
| `signature` | `[gleeful] Up and over!` · `[snappy] Flipped you!` · `[cocky] Over the top, chef!` |
| `hurt` | `[hissed pain] Tss!` · `[short pained grunt] Ugh!` · `[winded] Hff!` |
| `effort` | `[quick sharp grunt] Hup!` · `[hissed exhale] Hah!` · `[short clipped effort] Hyt!` |

## Chanchu (`gulp`): Toad swallower · support

**Character.** A huge, unhurried toad who once sat on a chain in a rich man's garden pond as a curiosity; he kept the iron collar and left the garden, and a tadpole in a bubble has ridden on his head ever since. Gentle and easy-going, he looks after whoever stands next to him like an old uncle at the bathhouse: slow, warm, a round wet drawl, a lazy chuckle, and a glutton's appreciation of anything that comes his way, shots and enemies included. His jokes are about appetite and the room in his belly. Winning, he is content and sleepy; losing, calm and stubborn ("I have swallowed worse"); dying, softly surprised. Off-limits: burps and gross-out, "ribbit", baby talk, anger, hurry.

**Voice brief.** Male, fifties, a deep, round, soft bass-baritone with a wet croak in its bottom, slow and mellow. May boom (it stays a big man) but never screams; his power is a deep, round boom from the belly. "A huge, gentle, easy-going man in his fifties with a deep, round, mellow bass-baritone that has a slight wet croak in it, speaking slowly and warmly with a lazy chuckle; dry studio recording". Search: "deep warm jolly bass", "lazy croaky old man", "gentle giant voice".

**Signature:** `gulp.tongue` (Tongue): the lash that drags a foe in and feeds him is his own moment. **Efforts:** `gulp.spitOut`, `gulp.tongue`, `gulp.bellyFlop`, `gulp.bellyFlop.ex`.

| Event | Lines |
|---|---|
| `select` | `[warm, lazy chuckle] Stand behind me. There is plenty of me.` · `[slow, content] Hungry? Me too.` · `[deep, warm] Stay close, friend. I have room.` |
| `intro` | `[slow, amused] Throw whatever you like. I am hungry.` · `[deep, unhurried] No need to rush. It all comes to me.` · `[lazy, warm] Shoot at my friend. Go on. Try.` |
| `ultimate` | `[booming, gleeful] Everybody in!` · `[deep, hungry boom] All of you!` · `[booming] Room for everyone!` |
| `energyFull` | `[slow, pleased] I could eat a whole team.` · `[deep, rumbling] My belly is ready.` · `[lazy, content] Ah. Big appetite now.` |
| `kill` | `[content sigh] Mm. Filling.` · `[slow, dry] Chewed up. Spat out.` · `[deep chuckle] Too big a bite for you.` |
| `death` | `[surprised croak] Oh... indigestion...` · `[soft, fading] Full... at last...` · `[slow, sinking] Back... to the pond...` |
| `victory` | `[content, lazy] Now, a long nap in the mud.` · `[warm chuckle] Everyone fed? Good.` · `[deep, satisfied] Nothing gets past this belly.` |
| `slam` | `[deep chuckle] Spat right out!` · `[lazy, amused] The wall caught that.` · `[warm, amused] Ooh, that stuck.` |
| `companion` | `[warm, quick] Hop on!` · `[gentle, firm] Off you swim!` · `[warm] Keep them safe!` |
| `lowHealth` | `[slow, unbothered] I have swallowed worse than you.` · `[deep, stubborn] Big toad. Takes a lot.` · `[calm, low] Still hungry. Still here.` |
| `signature` | `[smacking lips] Mm, come here.` · `[slow, pleased] Got a taste.` · `[deep, amused] Closer, morsel.` |
| `hurt` | `[deep croaking grunt] Hurk!` · `[winded, deep] Oof!` · `[low wet grunt] Gluh!` |
| `effort` | `[deep heave] Hup!` · `[puffed exhale] Bwah!` · `[low grunt] Hngh!` |

## Lune (`lune`): Moon priestess · controller

**Character.** A high priestess of the tides in her fifties, who has spent her life reading the moon's pull on the sea and has come to see people the same way: things that fall wherever she tilts the floor. She speaks like a sermon from the temple steps, slow, rolling and sonorous, in full sentences about tides, weight and falling, and under the grandeur runs a dry, motherly irony, as if the enemy were a novice who has not yet learned which way is down. Winning, she is serene and gently amused, the tide went as she said it would; losing, she is unshaken, certain the tide comes back; dying, she accepts it with a wry, almost courtly grace. Off-limits: Pyra's haughty scorn, a sly purr or flirting (that is Jana), raising her voice, anything rushed or shrill.

**Voice brief.** Female, apparent age early fifties, rich contralto, a light, polished British accent, warm, dark and resonant, with a sonorous, legato roll; never shouts, power from low, grand and commanding (her Collapse is pronounced, heavy and slow, not loud). "A mature high priestess in her fifties with a rich, warm, resonant contralto and a light polished British accent, slow and sonorous like a sermon, with dry, gentle irony under the grandeur; dry studio recording". Search: "rich contralto narrator", "regal mature female", "warm British storyteller".

**Signature:** `lune.ebb` (Ebb), `lune.ebb.ex` (Undertow): the wave that moves a body where she wants it is her whole craft in one hit. **Efforts:** `lune.ebb`, `lune.ebb.ex`, `lune.repulse`

| Event | Lines |
|---|---|
| `select` | `[warm, grand] The moon is rising.` · `[serene, amused] Everything falls. I only choose where.` · `[grand, inviting] Come. Let the tide take you.` |
| `intro` | `[low, serene] Let us see which way you fall.` · `[warm, ironic] Feel that? The floor is tilting.` · `[amused, unhurried] Light on your feet, I hope. You will be.` |
| `ultimate` | `[low, commanding, powerful] Everything falls!` · `[low, grand, powerful] Come to me!` · `[low, fierce, resonant] Fall together!` |
| `energyFull` | `[pleased, low] The moon is full.` · `[serene, ominous] Tonight, everything falls.` · `[amused, unhurried] Feel that pull? That is me.` |
| `kill` | `[serene, satisfied] Out with the tide.` · `[dry, amused] As all things fall.` · `[low, final] Gravity always wins.` |
| `death` | `[soft, wistful, fading] Even the moon... sets...` · `[low, wry, fading] Well. That fell... badly...` · `[breathless, fading] So heavy... suddenly...` |
| `victory` | `[warm, amused] Everything falls eventually. You simply fell first.` · `[serene, satisfied] The tide went my way. It always does.` · `[grand, content] The sea is calm again.` |
| `slam` | `[dry, amused] Down you go.` · `[ironic] Hard landing.` · `[serene] The wall caught you.` |
| `companion` | `[low, commanding] Rise and pull.` · `[low, grand] Draw them in.` · `[commanding] Pull them close.` |
| `lowHealth` | `[low, serene, defiant] The tide always comes back.` · `[low, dry] Waning is not the same as gone.` · `[low, defiant] I have moved heavier things than you.` |
| `signature` | `[low, amused] Tide takes you.` · `[serene] Swept away.` · `[dry] Mind the current.` |
| `hurt` | `[low, pained gasp] Ah!` · `[low, pained hiss] Sss!` · `[low, winded] Hnn!` |
| `effort` | `[low, sharp exhale] Haa!` · `[low, firm push] Hhah!` · `[low, short effort] Hm!` |

## Phalena (`hush`): Moth of the lantern · support

**Character.** Not a woman at all but a great fluffy night moth, old as the dark between street lamps, who keeps a lantern and keeps her friends alive by its light; she is the nursemaid of the night, tender with her ally and eerily gentle with her enemies, whom she means to tuck in for good. She speaks slowly and softly, half in lullaby, with bedtime words turned sly (tucking in, lights out, sweet dreams) and a drowsy, dry humour; she never raises her voice, because she never needs to. Winning, she hushes the arena like a nursery after a party; losing, she is quietly stubborn, a moth that always comes back to the light; dying, she grows sleepy and thinks only of the lantern. Off-limits: shouting, wailing, insect clichés (buzzing, chittering), baby talk, a sweetness with no menace under it.

**Voice brief.** Female, ageless (apparent age forties to fifties), soft mezzo, no marked accent, breathy and velvety with a faint dusty husk, slow; never shouts, power from low, hushed and commanding (her Vigil is a low, hypnotic order, not a whisper the transcript loses: keep full whispers to a few lines). "An ageless woman with a soft, breathy, velvety mezzo, slow and hushed like a lullaby at a bedside, gently sly, with a faint husk like dusty wings; dry studio recording". Search: "soft breathy female", "gentle bedtime storyteller", "hushed narrator".

**Signature:** `hush.mothdust` (Mothdust), `hush.mothdust.ex` (Swarm): her dust is her poke, her heal and her lantern's fuel at once, and her only blow that deals damage (Lullaby deals none, so it raises no hit to voice). **Efforts:** `hush.wingbeat`, `hush.mothdust.ex`

| Event | Lines |
|---|---|
| `select` | `[soft, warm] Hush. I will keep the lantern lit.` · `[hushed, sly] Now, who needs tucking in?` · `[soft, dreamy] Follow the light, little ones.` |
| `intro` | `[soft, sing-song] Hush now. The night is long.` · `[hushed, sly] Stay close to the light, friend.` · `[soft, amused] Quietly, now. Someone is going to sleep.` |
| `ultimate` | `[low, hypnotic, commanding] Sleep. Now.` · `[low, intense, hushed] Hush, everyone.` · `[low, commanding] Close your eyes.` |
| `energyFull` | `[hushed, pleased] It is nearly bedtime.` · `[soft, eager] I can feel the night coming.` · `[whispering, conspiratorial] I have a lullaby ready.` |
| `kill` | `[soft, tender] Sleep forever, then.` · `[hushed] Hush. It is over.` · `[soft, pleased] Lights out.` |
| `death` | `[soft, fading] The light... is going...` · `[drowsy, fading] So... sleepy...` · `[whispering, fading] Keep the lantern... lit...` |
| `victory` | `[soft, satisfied] There. Everyone is quiet now.` · `[warm, hushed] Let them sleep it off. We won.` · `[tender, drowsy] Gather round the lantern, friend. It is warm here.` |
| `slam` | `[hushed, amused] Hard pillow.` · `[soft, wincing] Oh, that woke you.` · `[sly] Rise and shine.` |
| `companion` | `[soft, firm] Go, little light.` · `[hushed, commanding] Shine for us.` · `[gentle, firm] Fly, and glow.` |
| `lowHealth` | `[low, hushed, defiant] My light is not out yet.` · `[low, cold, soft] You will tire before I do.` · `[low, steady] Moths always come back to the light.` |
| `signature` | `[hushed, teasing] Sleepy yet?` · `[soft, pleased] A little dust.` · `[whispering, amused] Breathe deep.` |
| `hurt` | `[low, pained hum] Mmph!` · `[low, ruffled hiss] Hhss!` · `[low, pained breath] Nnh!` |
| `effort` | `[soft, sharp exhale] Hff!` · `[low, breathy push] Hah!` · `[low, fluttering breath] Fwhh!` |

## Tenebra (`wick`): Candle witch · hexer

**Character.** An old candle witch who has burned so many nights at her craft that she has melted into her own candles: a heap of drooping tallow under a crooked oxblood hat, a wax poppet with a pin always at her belt. She is a patient pawnbroker of curses who sells you a clock and waits for you to pay; she speaks slowly, savouring every word with a poisonous sweetness and false endearments ("dearie", "poppet"), and her humour is macabre, petty and very pleased with itself. Winning, she is smug about her patience; losing, she is spiteful and unhurried, reminding you that your candle is still burning; dying, she is indignant at being snuffed and promises to be lit again. Off-limits: the stock witch cackle, shrieking, rhymed spells, hurrying.

**Voice brief.** Female, old (apparent age seventies or more), low contralto, faint rural English (West Country) accent, raspy and cracked with a wet crackle in the throat, unhurried; she may rise to a hoarse, gleeful growl on her ultimate but never shouts high or shrieks. "An old woman with a low, cracked, raspy contralto and a wet crackle in the throat, unhurried and savouring each word with a wicked sweetness, a faint rural English accent; dry studio recording". Search: "old witch raspy", "elderly crone storyteller", "creepy grandmother".

**Signature:** `wick.hexCandle` (Hex Candle), `wick.hexCandle.ex` (Short Wick): lighting her candle on someone is the start of every plan she has. **Efforts:** `wick.hexCandle`, `wick.hexCandle.ex`

| Event | Lines |
|---|---|
| `select` | `[low, rasping, pleased] Who wants a candle?` · `[croaking, sweet] Every wick has its hour.` · `[low, savouring] Patience. And a little wax.` |
| `intro` | `[low, savouring] Go on. Press something.` · `[rasping, sweet] Light a candle for yourselves, dearies.` · `[low, sly] I can wait. Can you?` |
| `ultimate` | `[low, rasping, gleeful] Pins and needles!` · `[low, menacing croak] Hold still, poppet!` · `[hoarse, wicked] Wax for flesh!` |
| `energyFull` | `[low, gleeful] Fetch me the doll.` · `[rasping, delighted] Oh, my pins are hungry.` · `[low, savouring] The poppet is ready for you.` |
| `kill` | `[low, satisfied] Snuffed out.` · `[rasping, pleased] Burnt to the wick.` · `[low, wicked, sweet] Mind the drippings.` |
| `death` | `[hoarse, indignant, fading] Who blew...` · `[low, spiteful, choking] I will... relight...` · `[low, gurgling, fading] Just... wax...` |
| `victory` | `[low, savouring] Every candle burns down. Yours went first.` · `[dry, wheezing chuckle] Sweep up the wax. Mind the pins.` · `[low, pleased croak] Patience. It always pays.` |
| `slam` | `[gleeful croak] Pinned, poppet!` · `[low, amused] Splat. Like tallow.` · `[rasping] Hard landing, dearie.` |
| `companion` | `[low, rasping] Light the circle.` · `[croaking, sly] Draw the ring.` · `[low, commanding] Set them down.` |
| `lowHealth` | `[low, rasping, defiant] Old wax does not melt so easy.` · `[low, menacing] Your candle is still burning.` · `[hoarse, sly] I have been snuffed before. It never takes.` |
| `signature` | `[low, pleased croak] Burn down, dearie.` · `[rasping, gleeful] Lit for you.` · `[low, savouring] Three seconds.` |
| `hurt` | `[low, rasping grunt] Hkk!` · `[croaking, pained hiss] Sss-ah!` · `[old, pained wheeze] Hhngh!` |
| `effort` | `[low, croaking effort] Hah!` · `[rasping exhale] Hhff!` · `[old, wheezy push] Hup!` |

## Senba (`fold`): Origami sorceress · control of space

**Character.** A crane-headed sorceress folded out of a wish: one of a thousand paper cranes, she says, and every fight she wins is another crane toward the thousand. She is young, light and courteous, a gentle teacher of a craft she loves, who talks the way a folding diagram reads, in short clean steps (square, crease, turn over), with a deadpan, understated humour about corners, creases and walls that are closer than they look, and a small bright note of delight when a fold comes out right. Winning, she is tidy and quietly pleased, as if putting a finished sheet away; losing, she is composed, a crease is not a tear; dying, she stays exact even as she tears. Off-limits: shouting, rambling, coldness without courtesy, cuteness, put-on foreign words or broken English.

**Voice brief.** Female, apparent age late twenties, light, clear mezzo-soprano, a soft natural Japanese accent, bright and courteous with crisp, quick diction and a faint smile; never shouts, power from low, crisp and commanding (her Fold Over is a clipped order, not a cry). "A young woman in her late twenties with a light, clear mezzo-soprano and a soft natural Japanese accent, courteous and bright, crisp and quick in her diction, with a faint deadpan smile; dry studio recording". Search: "soft Japanese accent female", "bright courteous young woman", "clear gentle narrator".

**Signature:** `fold.crease` (Crease): the wave that throws a body through her gates or into a wall made close is her moment (Paper Frog deals no damage, so it raises no hit to voice). **Efforts:** `fold.crease`, `fold.pleat.ex`, `fold.foldOver`

| Event | Lines |
|---|---|
| `select` | `[bright, calm] A clean sheet. Let us begin.` · `[dry] Square, crease, fold.` · `[polite, amused] Every wall is closer than it looks.` |
| `intro` | `[crisp, polite] The distance between us is only a suggestion.` · `[calm, precise] First fold. Mind your corners.` · `[dry, polite] Please, keep your shots. I will return them.` |
| `ultimate` | `[low, crisp, commanding] Fold in half!` · `[low, cold, powerful] Turn the page!` · `[low, sharp, commanding] Mountain fold!` |
| `energyFull` | `[bright, pleased] The page is ready to turn.` · `[calm, focused] One clean fold. That is all it takes.` · `[dry] I can feel the crease. It wants to close.` |
| `kill` | `[crisp, satisfied] Folded away.` · `[dry] Crumpled. Discarded.` · `[calm, final] Back in the drawer.` |
| `death` | `[startled, fading] A tear...` · `[quiet, precise, fading] Torn along the...` · `[soft, fading] Only... paper...` |
| `victory` | `[crisp, satisfied] Every crease where it belongs.` · `[dry, pleased] The arena, folded neatly. Next sheet, please.` · `[soft, quietly happy] One more crane for the thousand.` |
| `slam` | `[dry, amused] Sharp corner.` · `[crisp] Flattened neatly.` · `[deadpan] The wall came closer.` |
| `companion` | `[crisp, commanding] Open the way.` · `[sharp] Up, and fold.` · `[crisp] Make a door.` |
| `lowHealth` | `[low, cold, defiant] Paper cuts back.` · `[low, steady] Creased is not torn.` · `[low, precise] I have been folded worse than this.` |
| `signature` | `[crisp, pleased] Off you fold.` · `[dry] Mind the crease.` · `[bright] Valley fold.` |
| `hurt` | `[low, sharp intake] Hk!` · `[low, clipped grunt] Hn!` · `[low, pained breath] Khh!` |
| `effort` | `[low, crisp exhale] Hah!` · `[low, clipped effort] Hm!` · `[low, quick sharp breath] Tsh!` |

## Tala (`tally`): Clockwork sheriff · ranged

**Character.** A wind-up automaton built to keep the peace in a frontier town after its last sheriff was buried, and she has kept it ever since, wound each morning by whoever is still around to turn her key. She counts everything (rounds, steps, seconds, the people still standing) and speaks like a clock ticks: measured, clipped, unhurried, every word placed, a faint drawl worn smooth. Her humour is bone-dry deadpan; she states things, she never jokes about them, and that is the joke. Winning, she files the fight away like paperwork; losing, she is unbothered, because a clock does not panic; dying, she winds down mid-word. Off-limits: cowboy pastiche ("yeehaw", "howdy", "partner", "reckon"), anything shrill or hurried, gloating speeches.

**Voice brief.** Female, apparent mid-thirties, alto, a light American Southwestern drawl, smooth and even with a faint precise, almost metallic clip to the consonants. Never shouts: power from low, cold, deliberate. Voice Design prompt: "A calm, low female alto in her thirties with a light Southwestern drawl, smooth and unhurried, each word placed with mechanical precision, cool and dry like a frontier sheriff who has seen it all; dry studio recording". Search terms: "western female narrator", "smooth southern alto", "calm cowgirl drawl".

**Signature:** `tally.longshot` (Longshot): the rifle shot she sets up with everything else, and the only hit she aims for. **Efforts:** `tally.longshot`, `tally.sixShooter.ex`, `tally.kickback`

| Event | Lines |
|---|---|
| `select` | `[measured, dry] Six rounds. One law.` · `[calm, slight drawl] Wind me up and point me at trouble.` · `[dry] The sheriff is on the clock.` |
| `intro` | `[low, cool] Keep your hands where I can count them.` · `[measured] This town has one rule, and six bullets to keep it.` · `[dry] Nobody leaves until I say so.` |
| `ultimate` | `[low, cold, commanding] Last call.` · `[low, menacing] Settle up.` · `[low, commanding, slow] Hold real still.` |
| `energyFull` | `[low, dry] The rifle is warm and the spring is wound.` · `[cool] Somebody is about to settle their tab.` · `[low, measured] Four slugs, all spoken for.` |
| `kill` | `[dry] Case closed.` · `[flat, cool] Six was plenty.` · `[dry, faint amusement] Should have counted.` |
| `death` | `[winding down, slower and slower] Somebody... wind me...` · `[low, fading] Out of... rounds.` · `[low, strained, slowing] Still... tick...` |
| `victory` | `[calm, satisfied] Quiet again. Just how I like my town.` · `[dry] Case closed. Somebody fetch my key.` · `[dry, faint smile] I counted to six. Nobody got up.` |
| `slam` | `[dry] Wall's deputized.` · `[cool] Back up, friend.` · `[flat] Meet the wall.` |
| `companion` | `[dry, low] Tick, tock.` · `[cool] Go fetch.` · `[crisp] Fuse is lit.` |
| `lowHealth` | `[low, steady] Still ticking.` · `[low, cold] My spring is not run down yet.` · `[low, defiant] I have rounds left.` |
| `signature` | `[dry, satisfied] Clean through.` · `[low, cool] Dead center.` · `[flat] Should have moved.` |
| `hurt` | `[low, clipped grunt] Unh!` · `[low, pained hiss through teeth] Sss!` · `[low, jolted grunt] Hm!` |
| `effort` | `[low, firm exhale] Huh!` · `[low, braced grunt] Hnn!` · `[low, sharp breath out] Pah!` |

## Trill (`trill`): Cricket fiddler · tempo support

**Character.** A court fiddler who played every ballroom worth playing until he found that a fight is only a dance with worse manners, and that he could set its tempo. He is quick, gallant and chatty, a showman who keeps his friends hurried along and treats the enemy as a section that keeps missing its cue; he talks on the beat, in light bouncing phrases, with the polite teasing of a man who is always the best-dressed in the room. Music is his frame of mind, not a pun machine: one turn of phrase in a line, never two. Winning, he takes a bow and gives his friends the applause; losing, he insists the piece is not over; dying, he goes with a wry, breathless half-joke. Off-limits: shouting, chirping noises, a music pun in every line, anything sour or cruel.

**Voice brief.** Male, apparent late twenties to early thirties, light tenor, a neutral English with a light, courtly polish, bright, nimble and smiling, quick on the consonants. Never shouts: a light tenor climbs into a boy's register; power from low, crisp, commanding. Voice Design prompt: "A bright, nimble young male tenor with a light, courtly English polish, quick and playful, charming and theatrical like a gallant ballroom violinist who teases with a smile; dry studio recording". Search terms: "charming young male tenor", "playful british gentleman", "theatrical bard".

**Signature:** `trill.tacet` (Tacet): his heavy rest on the enemy's legs and buttons, the moment he silences someone. **Efforts:** `trill.flutter.ex`, `trill.ritardando`

| Event | Lines |
|---|---|
| `select` | `[bright, gallant] A little music for my friends, and none for the rest.` · `[jaunty] Strings tuned, legs limber. Shall we?` · `[warm, teasing] Do keep up. I only play allegro.` |
| `intro` | `[bright, lively] From the top, and lively!` · `[jaunty] Keep up, friends, this one is quick.` · `[teasing] Do try to stay on the beat.` |
| `ultimate` | `[low, commanding] Grand pause!` · `[low, crisp, menacing] Slow it down!` · `[low, commanding] Everyone, rest!` |
| `energyFull` | `[eager, low] The finale is ready.` · `[delighted] Oh, I saved the best movement for last.` · `[conspiratorial, low] Time to slow the whole room down.` |
| `kill` | `[cheerful, crisp] And... cut.` · `[light, mocking] You missed your entrance.` · `[airy, pleased] Bravo. Not you. Me.` |
| `death` | `[breathless, fading] Out of... time.` · `[soft, surprised] Missed... a beat...` · `[faint, wry] Encore... later...` |
| `victory` | `[delighted] Bravo, bravo! Take a bow, everyone!` · `[warm, laughing] What a performance. Same time tomorrow?` · `[satisfied, airy] And that, friends, is how you keep tempo.` |
| `slam` | `[amused] Percussion section!` · `[crisp, teasing] Off the beat!` · `[light, mocking] Back row, please!` |
| `companion` | `[crisp, low] Keep time!` · `[quick, sharp] Hold the note!` · `[bright, commanding] Ring it out!` |
| `lowHealth` | `[low, defiant] The piece is not over.` · `[low, determined] Still in tune.` · `[low, wry] I have played worse halls than this.` |
| `signature` | `[low, amused] Not your cue.` · `[soft, teasing] Hush, now.` · `[crisp] Sit this out.` |
| `hurt` | `[low, sharp wince] Ah!` · `[low, winded grunt] Oof!` · `[low, startled grunt] Hep!` |
| `effort` | `[quick, sharp exhale] Tsah!` · `[springy grunt] Hyup!` · `[short sharp breath] Hp!` |

## Jana (`feint`): Magpie harlequin · skirmisher

**Character.** A stage harlequin who left the travelling theatre with its mirror, its best cape and most of its silver, and never quite stopped performing; like the magpie she dresses as, she takes whatever glints and loves a trick more than a fight. She speaks in purrs and asides, as if letting the listener in on a secret, often in questions ("which one?"), unhurried, with a small laugh under the words and an occasional "darling". Winning, she takes the bow for both of her; losing, she is still dealing cards, never letting on which one is hurt; dying, she is amused, almost impressed, that someone found the real one. Off-limits: shouting, cackling villainy, bird caws, "ta-da", explaining her own tricks.

**Voice brief.** Female, apparent early thirties, mezzo-soprano to alto, a light Central European lilt, smoky and warm with a playful, close, conspiratorial texture. Never shouts: power from low, sly, menacing. Voice Design prompt: "A smoky, playful female mezzo in her early thirties with a light Central European accent, close and conspiratorial, purring and amused like a stage magician sharing a secret, sly with a soft laugh under the words; dry studio recording". Search terms: "smoky seductive female", "eastern european female accent", "playful villainess".

**Signature:** `feint.lure` (Lure): the glinting feather that walks a victim toward her Double, her trick at its purest. **Efforts:** `feint.pincer`, `feint.lure`

| Event | Lines |
|---|---|
| `select` | `[smoky, amused] Look closely. No, closer. Too late.` · `[sly] Two of me, and neither one is honest.` · `[purring] Something shiny over there? Mine.` |
| `intro` | `[conspiratorial whisper] Keep your eye on the real one.` · `[playful] Shall we play find the lady?` · `[amused] Blink, and you hit the wrong one.` |
| `ultimate` | `[low, sly, commanding] Find me.` · `[low, menacing, amused] Pick one.` · `[low, sly] Which is me?` |
| `energyFull` | `[delighted, low] Oh, the mirrors are ready.` · `[sly] Let us bring out the whole company.` · `[purring] Time for the big trick.` |
| `kill` | `[amused] Wrong guess, darling.` · `[sly] And for my last trick, you vanish.` · `[light laugh] You should have watched the hands.` |
| `death` | `[surprised, soft laugh, fading] Oh... that one was me.` · `[faint, amused] Clever... bird...` · `[breathless] Lucky... guess...` |
| `victory` | `[delighted] Applause, please. We will both take a bow.` · `[sly, satisfied] And not one of you found the real me.` · `[playful] Everything shiny in here is mine now.` |
| `slam` | `[sly] Caught between us.` · `[amused] Flat as a card.` · `[light laugh] Oops. Wall.` |
| `companion` | `[playful] Seeing double?` · `[sly] Two of me.` · `[amused whisper] Guess which.` |
| `lowHealth` | `[low, sly] Is it me? Are you sure?` · `[low, cold, smiling] I still have tricks.` · `[low, teasing] Do not blink now.` |
| `signature` | `[purring] This way, darling.` · `[sly whisper] Follow the shiny.` · `[teasing, low] Closer... closer.` |
| `hurt` | `[low, sharp gasp] Hah!` · `[low, pained hiss] Sss!` · `[low, clipped grunt] Mm!` |
| `effort` | `[sharp flicking exhale] Tss!` · `[low, quick exhale] Hff!` · `[playful exertion] Hep!` |

## Atrax (`latch`): Spider-masked assassin · melee

**Character.** A canyon hunter who learned his trade from the jumping spiders on the rocks above his village: sit high, wait, measure the jump, land once. He is cheerful in an unsettling way, patient and pleased with himself, a grin you can hear; he speaks in short, quiet sentences, close to the ear, with a soft laugh, and thinks of walls as chairs and everyone else as something below him. Winning, he is quietly giddy and polite about it; losing, the grin stays and he talks about the next jump; dying, he laughs as it breaks off. Off-limits: hissing, "web" or spider puns in every line, superhero quips, roaring; he never sounds frightened, only hungry.

**Voice brief.** Male, apparent late twenties, light baritone, no marked accent (a faint rural roughness), breathy and slightly rasping, intimate and close-mic, quick. May snarl and bark short words in the Frenzy, but rarely raises his voice; never a high yell. Voice Design prompt: "A wiry young man with a light, slightly raspy baritone, quiet and breathy, close to the microphone, grinning and patient like a hunter who enjoys the wait, with a soft unsettling laugh; dry studio recording". Search terms: "raspy young male whisper", "creepy playful villain", "gritty male baritone".

**Signature:** `latch.pounce` (Pounce), `latch.pounce.ex` (Wallrunner): the landing on someone is his whole kit's moment. **Efforts:** `{ ability: "latch.fang", charged: true }`, `latch.pounce`, `latch.pounce.ex`, `latch.dragline`

| Event | Lines |
|---|---|
| `select` | `[low, amused] Walls are only places to sit.` · `[grinning] Up high, I see everything. Mostly you.` · `[quiet, eager] Patience. Then one jump.` |
| `intro` | `[whispering, eager] Do not look up.` · `[low, playful] Run. I like it better when you run.` · `[grinning] I will be on the wall. Wave.` |
| `ultimate` | `[low, hungry snarl] I see you.` · `[snarling, savage] Feeding time!` · `[growling, fierce] No more running!` |
| `energyFull` | `[low, hungry] I can smell all of them now.` · `[breathy, eager] The hunger is ready.` · `[low laugh] The hunt ends soon.` |
| `kill` | `[satisfied, low] Wrapped up.` · `[soft laugh] Good jump. Mine, not yours.` · `[contented sigh] Patience pays.` |
| `death` | `[surprised laugh, choking] Ha... missed the...` · `[strained, fading] Should have... stayed up...` · `[low, grin breaking] Good... hunt...` |
| `victory` | `[low, satisfied laugh] All caught. Every one.` · `[grinning] Thank you for the walls.` · `[contented] The web is full. I will eat later.` |
| `slam` | `[amused] Nice wall, yes?` · `[low laugh] Stay a while.` · `[gleeful] Right into my post!` |
| `companion` | `[sharp] Stake down!` · `[quick, low] Here, a wall.` · `[eager] Drive it in!` |
| `lowHealth` | `[low, grinning, strained] Still have one jump left.` · `[low, savage grin] Come closer. I dare you.` · `[low, unbothered] I have been hungrier.` |
| `signature` | `[gleeful snarl] From above!` · `[low, delighted] Caught you.` · `[breathy laugh] Hello there.` |
| `hurt` | `[low pained grunt through teeth] Ghh!` · `[sharp winded grunt] Hk!` · `[low snarl of pain] Rrh!` |
| `effort` | `[sharp snarl] Hyah!` · `[tearing growl] Hrah!` · `[springing grunt] Hup!` |

