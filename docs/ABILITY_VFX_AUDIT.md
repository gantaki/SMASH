# Ability effects across the playable roster

The roster has 20 playable champions, seven slots each and 21 EX variants. Check all three stages of
a projectile separately. A custom wind-up or a hit on the target can coexist with a default core in flight.
An ability with empty metadata can also be completely drawn in code.

The relevant files live under `apps/client/src/game/render/`. `GameView.handle` receives the sim events,
`Fx` attaches a view to each shot, and `vfx/champions.ts` registers the champion effects. A claimed event
suppresses the generic particles and geometry. Audio, hit reactions, Spine and the common gameplay warnings
have separate paths. Check [the effect guide](VFX_GUIDE.md) and [performance rules](PERFORMANCE.md) when
adding another variant.

## What changed

A companion order spends energy. Using that fact alone to identify an ultimate played a large disc, expanding
wave and 50 particles on top of many companion orders. The wide release now checks the actual ultimate slot
and respects kit ownership. EX releases use the existing compact combat cue.

`Flourish.ts` draws a single surface per unclaimed summon, order or recall. The hero supplies the silhouette,
number of elements, speed and palette. Team accents remain on orders. A command contracts on its destination,
a summon opens at the companion, and a recall contracts at its last visible point. Native effects and hidden
doubles keep their own rules. `Charms.ts` gives Jinx and Dragline their own heads, using the same
geometry in hand and in flight. Both shaders are warmed before combat.

| Champion | Render ID | Findings and treatment |
| --- | --- | --- |
| Tenebra | wick | Jinx carries the green eye through wind-up, flight and impact. Wax Seal uses the current block angle and produces wax at contact. Drip, Hex Candle and its EX retain their wax simulation. |
| Efua | efua | The mask renderer owns Cowrie, Spirit Rush and their impacts. Suppress duplicate flashes on the Spirit and Mask Circle. |
| Atrax | latch | Dragline gets a barbed hook on the existing line. Backflip pulls a web inward. Stake drive uses silk and a low ground impact. |
| Trill | trill | Aria gets a chord in hand and in flight, two satellite notes and a short stave on a real jump. Its two ends must be visible. |
| Ferro | ferro | Disc launches and contacts use magnetic plates. The field pulse uses the actual radius. Disassembly moves twelve shards in one instanced mesh. Swallowed discs skip impact. |
| Zari | nagi | Needlework, cover, Silk Mantle and Slip Stitch own their flashes. Sealed Lips spreads outward and Needlefall closes on its pins. Unravel requires pins, Cross Stitch creates its own. |
| Rosmar | haul | The existing harpoon, cable and bola launch through spray. A hook or contact splashes down in foam. |
| Borza | borza | Give Chase and Bound use a short fan of fangs. The crossbow, traps, caltrops, pack and Hound keep their existing movement. |
| Grakk | grakk | Shield Wall answers a projectile locally. Melee retaliation remains directional. Whirlwind keeps its native spinning effect. |
| Senba | fold | Pleat and its EX open with paper facets and a radius cue. Passage lights the matching hoops. Returned shots use a single dart. |
| Chanchu | gulp | Tadpole gets a small curled summon. Shots spat back have one jelly body, including shots that originally had another effect module. |
| Lune | lune | Moonring draws inward and opens into the pool without a generic blast or scorch. Repulse has its own silver lead-in. |
| Solara | solara | Flare already marks the ground. Removed the extra wave. Sun Disc keeps its impact on recall. |
| Gochu | gochu | The jar clacks when it settles. Its pot, spills, steam, toss and ramen retain their native effects. |
| Pyra | pyra | The Wisp has a compact muzzle flame. A spark that lands before its first frame can still play the bolt hit. Meteor retains its range warning. |
| Krom | cairn | Boulder contact throws chips using its existing impact art. Colosseum raises its own rim. |
| Tala | tally | Ticker uses a compact mechanical cue. The arming radius stays team-coloured. Tracers, casings, wire, muzzle and blast effects remain. |
| Hystrix | quill | Hoglet orders use a radial quill fan. Bristle, spines, volleys and their EX hooks retain their own animation and hit information. |
| Phalena | hush | The lantern keeps its own summon and dust. The order has a short curled accent at the destination. |
| Jana | feint | Only her side sees the destination of a double. No extra summon cue identifies the copy. The existing deception effects remain private. |

## Checks and intentional shared effects

In a scripted game view trace, 14 of 20 companion commands reached the generic energy disc before
the change. The same trace after the pass reached it zero times. All 161 skill configurations fired.
That count refers to releases, not every interaction a release can cause.

The remaining direct generic calls in that trace are the Meteor warning, the Heave-Ho reach cone,
Ticker acquisition, expiry and obstacle sparks, and the dummy's own attack against a defensive stance.
Hex Candle's warning also uses the particle emitter with its flame and wax palette. The melee and dash
fallbacks now use the attacker's combat profile. Boulder contact uses a stone impact cue.

- In a duel with human inputs and a stationary target, run each slot and each EX. Give Zari a pin before
  casting Unravel. For a jump of Aria, put a wounded ally or the caster within six metres of the first hit.
  Use a second input for incoming projectiles against blocks. Distinguish the attacker's own shot from the
  defender's response in an event trace.
- `vfx/championLayers.test.ts` covers projectile alignment, held layers, fog, the rotating seal, the Aria
  connection, every release profile and cleanup. `vfx/Transitions.test.ts` checks returned-shot ownership.
- Shared team indicators, wind-up warnings, hit confirmation, status cues, obstacle responses, weapon sparks
  and expiry dust remain. A projectile that expires, hits cover or is swallowed must not confirm a champion hit.
  The generic core still covers unhandled content and a missing prop during loading.
- The checks cover the standard scenarios. Mirrors, fog changes, deflections, every possible chain and
  frame pacing on a physical mobile device require separate playtesting.
