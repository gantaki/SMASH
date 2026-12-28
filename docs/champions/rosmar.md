# Rosmar — Walrus harpooner, melee

> id `haul` · data [`packages/content/src/champions/haul.ts`](../../packages/content/src/champions/haul.ts)
> · tests `packages/sim/src/haul.test.ts` · status: first draft: no playtest and no bot batch yet, HP 220

**Lands the harpoon and you are his; misses, and he is a fat man with a gaff.**

The simplest kit in the roster on purpose: three rules, almost all from kinds that already existed.

1. **The Harpoon drags the enemy to him.**
2. **The Harpoon into his own Anchor hooks it, and he swings it round him to the cursor.**
3. **An enemy dragged into his Anchor is slammed into it.**

## Kit

| Slot | Ability | What it does | Key numbers |
|---|---|---|---|
| LMB | Gaff | Melee thrust (`cone`), a chain. Every 4th thrust in a row hooks (`combo`): 16 dmg + fading slow 50% over 1 s + a pull to 1.5 m in front of him (0.2 s). Misses count; 2.5 s without a thrust started starts the chain over | Wind-up 0.35 s (move ×0.7), 4 m, ±22°, 13 dmg, cd 0.4 s |
| RMB | Harpoon | Projectile, hook: 16 dmg + fading slow 60% over 1.3 s + pull to 1.5 m in front of him (0.3 s). Yanks a crate to his feet and pulls the orb. Into his Anchor lying as cover: the swing (rule 2, below). A catch dragged into the Anchor is slammed into it (rule 3, `pull.slamsIntoCompanion`) | Wind-up 0.65 s (move ×0.3), 30 m/s, 12 m, r 0.45 m, cd 7 s |
| Shift+RMB | Keelhaul (EX) | The same harpoon, but the catch is thrown over him to land 4 m behind him (`knockback.over`, 0.4 s); what is on the way ends it as any shove. A crate or the orb is swung past his side to rest as far behind him. Into his Anchor: the full circle | 25 energy |
| Space | Belly Slide | Scurry, held (`held`): he slides the way the cursor gave at the press for as long as Space is held. Shoves aside what is on its way (`shoves`): an enemy 2 m off its line with no damage (a light shove: it slams nobody), the orb the same, a crate sent sideways. Anything else solid stops him. Aimed at his Anchor lying as cover (the cursor within 2 m of it, the Anchor within 12 m: `toCompanion`), he slides all the way to it, held or not, and ends against it | 3–8 m at 13.3 m/s (to the Anchor up to 12 m), recovery 0.3 s, cd 7 s |
| Q | Blubber | Instant, on himself: `guard` 50% for 2 s and `regen` 4/s for 3 s. Stops no shove, no pull and no control | cd 10 s |
| E | Tangle | Projectile: 10 dmg + `ground` 2.5 s + fading slow 70% over 1.5 s | Wind-up 0.35 s (move ×0.2), 28 m/s, 9 m, r 0.35 m, cd 9 s |
| R | Anchor | Companion, HP 60. Spun overhead 0.3 s, then thrown along the ground (`roll`, `stopsOnHit`, no bounce). The first enemy it hits: 14 dmg, `stun` 0.8 s, knockback 3 m, and it stops there. A crate or a barrel on its way is flung off its line to its own side at 9 m/s (`cratesAside`) and does not stop it. Where it stops it lies 6 s as solid cover (`cover: hard`): it blocks movement and enemy shots, and a body thrown into it is slammed | 3–9 m at 20 m/s, 6 s, cd 12 s, 25 energy |
| X | Heave-Ho | Grabs the nearest movable enemy champion in a cone, spins it overhead 0.9 s (he is `unstoppable`, walks at ×0.4), then throws it 8 m along his aim at the release (0.35 s): 24 dmg, and what it hits ends the throw as any shove. A miss costs the energy | 100 energy, wind-up 0.4 s (move ×0), 3.5 m, ±40° |

The Harpoon and Keelhaul are below the shot-speed floor of
[`BATTLERITE_FEEL.md`](../BATTLERITE_FEEL.md) §4 on purpose (the owner's pick), and so is Tangle. The Harpoon is a pull on
the RMB budget ([ADR 0062](../adr/0062-rmb-is-the-heavy-hit.md)) at 16 damage, under two Gaff thrusts (26): a melee
kit's pull is paid in what follows it, the catch slowed at his feet in the Gaff's reach.

## The swing (rule 2)

The Harpoon into his own Anchor lying as cover (`throughCompanion: fling`):

- **The latch.** The line holds the Anchor for 0.3 s. He can start nothing else and walks at ×0.4.
- **The swing.** Then he swings it round himself toward the cursor's direction at that moment, the shorter way, half
  a circle at most (Keelhaul: the full circle, the cursor's side choosing the way), at 30 m/s. He stays busy (×0.4), it
  goes round him where he walks, and he turns with it.
- **The radius.** The circle starts where the Anchor lay (brought within 1.3–9 m if it lay outside), bent toward the
  cursor's distance by the end, up to 2.5 m in and 0.6 m out: a correction of the aim.
- **The blow.** Every enemy on the arc takes 24 dmg and a 4 m knockback along the arc (a slam or a bump by what it is
  driven into), once each, and the swing goes on. The orb takes the same blow; a crate is sent on (34 m/s) and takes
  the damage; neither stops it. Anything else solid ends it.
- **After.** Where the swing ends, the Anchor lies as cover again for what its 6 s have left. They run on while it is
  held and swung but cannot end it before the swing does. Nothing hurts it on the line, so a stray shot does not cut a
  swing short.
- **Letting go.** A stun, anything that blocks his abilities, a shove, a drag, a swallow or a portal that takes him
  through lets go: held, the Anchor stays where it lay; swung, it lies where the swing broke off.
- **Telegraph.** While the line holds, the arc is drawn on the floor.

Standing at the Anchor already (within 1.55 m of its middle), the harpoon flies on over it. So it does over an Anchor
not lying as cover (still in R's wind-up or rolling).

## How it plays

**Rules 2 and 3 together.** A harpoon flies along the line the catch would be dragged back on, so an Anchor lying on
that line catches the harpoon first (rule 2) and nobody is dragged through it. Rule 3 has three ways in:

- **Anchor at his feet, harpoon over it:** he has nowhere to be dragged, so the harpoon flies on over the Anchor, and
  what it catches beyond is dragged into the Anchor in front of him. This is the plain set-up.
- **R late in the Harpoon's wind-up:** the command does not wait for his action, so the Anchor comes down behind the
  harpoon, on the line. Pressed in the first half of the wind-up it lies too soon (the harpoon hooks it, rule 2); pressed
  once the harpoon is out it is mostly too late to stop the catch.
- **A step aside** in the half second of flight: the catch is dragged to where he stands when it is hit.

The slam into the Anchor is the default slam (0.7 s stun, 10 dmg; [MECHANICS.md "Knockback and the
slam"](../MECHANICS.md#knockback-and-the-slam)); it is the one pull in the game that slams. The other reliable slam is
the EX: Anchor behind him, Keelhaul. Heave-Ho throws into the Anchor as into any wall.

**Keeping a foe in reach.** The Harpoon's slow outlasts its 0.3 s drag by about a second, so the catch is still in the
Gaff's reach when it lands. The Gaff's fourth thrust is his only other pull, earned by staying in reach for three
thrusts; one started inside the 2.5 s window hooks.

**Tangle before the Harpoon:** `ground` takes the blink or the leap off the table.

**Belly Slide** is held, and at about twice his run, so that letting go is a choice and not a twitch. It clears his
path; it is not a blow. Aimed at his Anchor it hauls him home along the floor, as a walrus slides back to its ice: he
ends against it, which is the plain set-up for rule 3 (the next Harpoon flies on over the Anchor, and its catch is
dragged into it). So the Anchor thrown far is a place to come back to, not only a wall to slam into.

**Blubber** is a guard and a heal off his fat, as Battlerite's Rook eats. It stops no shove and no control, so the
answer to it is to move him (`content.test.ts` allows a Q that only guards for this reason).

**Heave-Ho.** The catch is carried, not stunned (a forced movement, so a cleanse does not free it and no tag stands
over it). A parry held through the whole spin turns the throw's blow. Damage still reaches the catch overhead, and him:
he is unstoppable, not invulnerable. An unstoppable, floating or leaping enemy is not caught. The throw's path is drawn
on the ground while he holds it.

**How he is beaten:** stay out of the Harpoon's line (cover, a sidestep in its 0.65 s of wind-up) and keep him at
range for its seven seconds of cooldown: his slide only nudges and his guard stops no shove. Kill the Anchor (60 HP)
and he has no swing and no slam to drag into.

## Open

- Is 0.9 s of carrying at ×0.4 (about 2.4 m) enough to reach a wall, with an 8 m throw on top?
- Is the harpoon passing an Anchor he stands at the right way to make rule 3 playable, or should rule 2 give way
  differently (the harpoon only stops at the Anchor when it is aimed at it)?
- Should Keelhaul's swing of a crate past him hit an enemy behind him? It does, as any flying crate.
- Is a 50% guard on a 220 HP body too much?
- The slide to the Anchor is a 12 m way in on a 7 s cooldown, toward where he threw it: too long a reach for a
  tank who already has a pull? The bots do not use it yet.

## Look

The model is `assets/characters/haul.glb` (pipeline: [`MODELS.md`](../MODELS.md)): legless, sitting up on his blubber
with side and rear flippers, a hat, an open vest and the harpoon in his right fist. The Harpoon and Keelhaul are
telegraphed by the wind-up (he rears back, the harpoon swelling in his fist); the harpoon cut from his model
(`assets/characters/haul_harpoon.glb`) flies point first on a chain of dark-iron links (`vfx/haul/HarpoonChain.ts`).
Every Gaff thrust is a soft straight smear along the blow, no cone on the floor, and where it lands a small pale
blink with a fan of short streaks off the body; when the next thrust hooks, the slot
and the harpoon in his fist glow, and the hook bursts a jet of seawater off the point, lands bright and drags the body
over a wet streak (`vfx/haul/Gaff.ts`). Belly Slide leaves a wet streak that dries into puddles and Blubber shakes water
off him (`vfx/haul/BellySlide.ts`, `vfx/haul/Blubber.ts`; water is drawn as a liquid, never as dust). Tangle is a bola:
two iron weights whirling on a hemp line that coil round the legs and lie either side of the body while it is grounded
(`vfx/haul/Bola.ts`). The Anchor is whirled on the harpoon's chain, then scores a groove behind it with sparks, clangs
on whom it strikes (a little water off them) and dents the floor where it lies; the groove goes from its start to its
end in a second (`vfx/haul/AnchorThrow.ts`). Heave-Ho opens a slowly turning whirlpool under him while he spins the
catch, collapses it into a ring of foam when he throws, and the catch bursts water where it slams
(`vfx/haul/Whirlpool.ts`). The Anchor has forged arms, a wrapped shank, a wooden stock and six loose links.
Its brass eye stays on the line attachment in `anchorLay.ts` and the loose links hide when it tips over. He has a portrait, a tile and painted ability icons, and a test voiceover (a loud,
roaring old sea dog, in the voice Fjalar: `audio/voice/packs/haul.ts`). His own effects include three Gaff sweeps, a line under load,
a coil, the chain and an anchor clang. The two-handed lift stows the harpoon. Only a confirmed catch
plays the grip, and only the throw plays the release. Palette: [`ART_STYLE.md` §3](../ART_STYLE.md).
