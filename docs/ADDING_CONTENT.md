# Adding content

Most content is data in `packages/content`; the sim, the bots, the HUD and the menu pick it up from there. What a
kit should contain: [`GAME_DESIGN.md`](GAME_DESIGN.md) "Character design guide"; the mechanics:
[`MECHANICS.md`](MECHANICS.md). Every gameplay change comes with a sim test (CLAUDE.md rule 5).

### New champion

From existing mechanics:

1. Add `packages/content/src/champions/<id>.ts`: stats, the seven slots (`primary`, `secondary`, `mobility`, `q`,
   `e`, `companion`, `ultimate`), a companion and a bot profile (`bot`).
2. Register it in `packages/content/src/index.ts`.
3. Give it an emblem and line icons in `apps/client/src/ui/icons.ts`, and a placeholder model in
   `apps/client/src/game/render/Units.ts`.
4. Its Russian ([Translation](#translation)).
5. Run its buttons through `node tools/perf/cast_programs.cjs <Name>`, and a whole fight with it through
   `node tools/perf/fight_check.cjs http://localhost:5173/ classic:<id>,pyra` ([`PERFORMANCE.md`](PERFORMANCE.md) §1).
6. Settle how it dodges ([`GAME_DESIGN.md`](GAME_DESIGN.md) "How a kit dodges"; [New way out](#new-way-out)): a jump is
   out of reach by itself, a teleport or a dash needs its `immaterial`, and the description says which.
7. If one of its actions can be interrupted by another kit (a field on `ChampionUnit`), end it in `endMovement` and
   `takeIn`, and add the meeting to `packages/sim/src/crossKit.test.ts` (CLAUDE.md, "Where kits meet").

`content.test.ts` checks the kit is complete and dodgeable. The bot decides per ability kind, so it needs no new code.

Later, and optional: drawn art (palette first, [`ART_STYLE.md`](ART_STYLE.md), then `assets/art/README.md`;
registered in `ui/art.ts`, with the line icons as fallback), a 3D model ([`MODELS.md`](MODELS.md)), effects
([`VFX_GUIDE.md`](VFX_GUIDE.md)), sounds and voice lines (below).

### New mechanic

A new ability kind:

1. Add a `kind` to the `Ability` union in `packages/content/src/types.ts`.
2. Add one function to `behaviors` in `packages/sim/src/abilities.ts`. TypeScript refuses to compile until every
   kind has one.
3. Add a scenario test.
4. Add a bot rule in `packages/sim/src/bot.ts` if bots should use it.
5. Add a telegraph in `apps/client/src/game/render/Fx.ts` if it has a wind-up shape of its own.

If it hits an area, it calls `damageStructuresInArea` (or `damageObstacle`) for the crates and raised walls in it.
If it moves a body, it goes through `knock` (`combat.ts`), where a shove learns whether it is strong; it never checks
for a wall itself ([New shove](#new-shove)). See also [New way out](#new-way-out) and
[New second press](#new-second-press).

**The orb is an enemy to it.** The orb belongs to no side and is everyone's enemy (`ARENAS.md`): whatever the new
mechanic does to an enemy, or does once it has struck one, it does to the orb, unless it picks a champion by itself or
only answers a blow. Choose what to strike from `hittables` (`combat.ts`: enemy units and the orb) and keep the orb in
it; do not narrow it to `kind === "champion"` without a reason written beside it. A target goes by its id, the orb by
-1 (`targetKey` in `projectiles.ts`, and in events). A follow-up off a hit (a jump on to the other side, a burst where it
landed, a cloud that gives to whoever comes in) is a row of `FOLLOW_UPS` in `packages/sim/src/orbAsEnemy.test.ts`, which
plays it off the orb for every button that has it; what a hit does to the orb itself is held by `shoveRule.test.ts`.

### New second press

A button pressed again within a window after its first press: a leap's second leap, a recast that ends an action
sooner, a second stage of a shot.

1. Keep the window where the kind keeps its state (`ChampionUnit.recast` for a leap, `ChampionUnit.melt` for a smoke).
2. Add **one reading of it to `secondPressOf`** (`packages/sim/src/secondPress.ts`): the slot, the seconds left, the
   whole window, and whether a press is taken now. That is all the interface needs: the marker over the head and the
   ring on the button follow ([`GAME_DESIGN.md`](GAME_DESIGN.md) "Readability rules").
3. What the second press gives is data on the kind (`LeapAbility.recast.landed`; nothing by default: a way out does
   not arm the next strike).
4. Add a case for the reading to the kit's test.

### New way out

A leap, a blink, a dash that gets away ([`MECHANICS.md`](MECHANICS.md) "Out of reach"):

**A jump** needs no data to be out of reach:

1. Fly it as `u.leap`, or add it to `isJumping` (`packages/sim/src/state.ts`): nothing reaches it from the take-off to
   the landing. Never write a check for it beside a hit: `hittables` and `hurt` follow by themselves.
2. A new kind that jumps is a line of `flightTime` (`packages/content/src/immaterial.ts`), and its description says
   `*Airborne*` (Russian `*в воздухе*`); `content.test.ts` holds the two together.
3. Add a case to "in the air" in `immaterial.test.ts`.

**A teleport or a dash** has frames as data:

1. Give it its immaterial frames (`immaterial: { phase, skipStart, skipEnd, after? }`; a teleport: 0.2 to 0.3 s in all) and
   say `*Immaterial*` in its description, or leave both out and say why in a comment.
2. A new kind that moves a champion and can have them gets its phase in `IMMATERIAL_PHASES`
   (`packages/content/src/immaterial.ts`) and its reading in `immaterialPhase` (`packages/sim/src/immaterial.ts`).
3. Add a case to `immaterial.test.ts`.

### New EX ability

See [`GAME_DESIGN.md`](GAME_DESIGN.md) "EX abilities" and [ADR 0013](adr/0013-ex-abilities.md).

1. Wrap the button's ability in `withEx(base, { id: "<base id>.ex", name, description, ...changes })`
   (`packages/content/src/champions/ex.ts`).
2. Changed numbers are data. A changed behaviour is an optional field on the kind (`BlinkAbility.arrival`,
   `DashAbility.unstoppable`, `VeilAbility.ambush`, `knockback.toward`), read by that kind's one behaviour.
3. Add a case to `ex.test.ts` and a bot rule in the "EX versions" block of `bot.ts`.

A champion may have two, on different buttons, and one of the two may cost 50 instead of 25. The second is marked
`shiftOnly`, so F keeps the first, and its champion is let through in `content.test.ts` (which expects one, and two for
Ferro). The first EX for 50 has code to change with it: `withEx` and `content.test.ts` give every EX
`rules.energy.exCost`, and the hints in `ui/Controls.tsx` and `ui/loading.ts` name that one price; put the 50 beside it in
`rules.energy`. The sim, the bots, the HUD and the ability cards read the price off the ability itself.

`content.test.ts` holds it to the rule (how many a champion has, the price, the button's cooldown). Its clip, icon,
effects and sounds are the base ability's unless it names its own.

### New status

Putting an existing status on a hit, a zone or the caster is data: `status: [{ id: "slow", duration: 1.2, amount:
0.35 }]` on an `OnHit`, `self: [...]` on any ability, or a `buff` ability; `content.test.ts` checks each spec.


A row in `STATUSES` (`packages/content/src/statuses.ts`; [ADR 0009](adr/0009-status-system.md),
[ADR 0014](adr/0014-status-modifiers-and-hooks.md), [`MECHANICS.md`](MECHANICS.md) "Status effects"):

0. Is it a status at all? A protection that lasts while the champion does something in particular (is in the air, is
   gone in a blink) is read off that action, not put on as a status ([New way out](#new-way-out)). `invulnerable` is for
   a champion that stands there and takes nothing, `unstoppable` for one that is hurt but not held.
1. Category, stacking, what it blocks.
2. How it reads: its `label` (one bare word of at most 6 letters), a `color` no other status has, its `rank` (which
   status gets the one slot over the health bar), and its `description`: what it does in a line, without numbers (the
   ability gives them), shown in the menu's popup over the status in a description. Its Russian line goes in
   `apps/client/src/i18n/ru/statuses.ts` ([Translation](#translation)).
3. What its strength changes (`modifies`), what ends it early (`breaksOnDamage`), what its end does (`onExpire`),
   where it walks its champion (`walks`), where the model shows it (`mote`: feet, body or head).
   Then its look there, a row of `LOOKS` in `apps/client/src/game/render/statusLooks.ts` (a mark on the floor, embers
   off the body, or a shell for a protection; [ADR 0057](adr/0057-status-marks-round-the-model.md)), or a place in
   `TAG_ONLY` when the tag alone says it (every status at the head but a stun and a sleep); `statusLooks.test.ts`
   names a status in none.
4. Damage or healing over time is a row too (`tickInterval` + `periodic: "damage" | "heal"`, like burn and regen): a
   poison needs no sim code.
5. Add a test in `status.test.ts`.

Everything else follows from the row. Only a status that does something the flags cannot say needs code, in one
place: a speed effect in `statusSpeedFactor` (`status.ts`), a sight rule in `vision.ts`.

### New on-hit effect

One that is not a status (a new kind of displacement): add a field to `OnHit` and handle it in `applyOnHit`
(`combat.ts`), and say there what it does to the orb (its `target === "orb"` branch: it takes damage, burns and shoves,
and nothing else). One that follows the hit (something more happens because it landed) is a row of `FOLLOW_UPS` in
`orbAsEnemy.test.ts` ([New mechanic](#new-mechanic)).

### New shove

A knockback on an ability, an EX version, a companion's blow or an arena rule is `knockback: { distance, duration }`
on an `OnHit`. Its **distance decides what it is** ([ADR 0041](adr/0041-solid-bodies-and-strong-shoves.md),
[`MECHANICS.md`](MECHANICS.md) "Knockback and the slam"):

- Under `rules.impact.minShove` (2.25 m) it is weak: only stopped by what it runs into. Its description says a
  `{weak}` *Knockback*. Lune's light on the target adds its meters (0.5 m a stack) and can make it strong.
- From there up it slams and bumps. The description gives its metres (`*Knockback* {3 m}`).

`content.test.ts` holds the metres and the word to the distance, so the number, the description and the Russian line
change together. Nothing else is needed: `knock` marks a weak shove, `moveForced` asks `contactAt` and hands a strong
one to `shoveImpact`, and `shoveOutcome` forecasts the same for bots.

An ability changes the slam only where a stronger one is its own mechanic (`slamStun`, `slamDamage` on the knockback;
`content.test.ts` lists who may). Add a case to `impact.test.ts` when the shove sits near the line or has a `falloff`.

### New way of moving a body

Not a knockback: a new carry, a throw, a drag that should slam. It still ends in the same place:

1. If it can be said as a shove, move the body with `knock(..., carried)`. What carries or throws passes `carried`,
   so it is always strong.
2. If it has to be its own `Forced` kind, its step in `moveForced` asks `contactAt` (or `coverContact` for one unit)
   and calls `shoveImpact` with the contact.
3. A body *put* somewhere, with no path (Fold Over), calls `setDownImpact`.
4. Give the action its line in `shoveOutcome` (`preview.ts`) if bots should foresee it. A bot that asks `wallBehind`
   about a carry or a throw passes `carried`, or it takes a short one for a weak shove.
5. Add a scenario in `impact.test.ts` or `crossKit.test.ts`.

Never write a slam by hand (a `stun` plus a `hurt` next to a wall check).

### New obstacle kind

A bench, a hay bale, an iron gate:

1. Its def in the `ObstacleDef` union (`types.ts`): a box says `halfWidth`, `halfDepth`, `rotDeg`; a round one
   `radius`; one that breaks its `hp`.
2. **Its row in `OBSTACLES`** (`packages/content/src/arena.ts`), the whole of what it is to the fight: `body` (`hard`:
   a slam; `soft`: a bump; `springy`: a bounce), `breaks`, `tall` (blocks sight and what flies), `movable` (a body
   thrown into it sends it off), `spiked` (a slam into it adds `rules.spikes.slamDamage`, or its own `spikeDamage`; hard only), `groundOnly`
   (shots and sight pass over it). TypeScript refuses to compile until the row exists.
3. Place it in a layout (`arenas.ts`).
4. Draw it in `apps/client/src/game/render/World.ts`, and its break or bump in `GameView.ts` if it has a look of its own.

**No sim code**: slams, bumps, sight, shots, breaking and the bots' forecast all read the row, and `content.test.ts`
holds the rows to each other. No rule of the fight may name the kind to ask what it is (`o.kind === "bench"` in
`combat.ts` is the bug this table prevents); only the crate's own physics (sliding, the fuse) names a kind.

### New body

A fifth answer to "what happens when a body is thrown into me", beside hard, soft and springy (something that
swallows the body, or lets it through). It is a decision about the rules: write it in
[`MECHANICS.md`](MECHANICS.md) "Knockback and the slam" and in an ADR first. Then:

1. A value of `Body`, its outcome in `Impact` and `BODY_IMPACT`, its numbers in `rules`.
2. Its branch in `shoveImpact` and `setDownImpact` (`impact.ts`).
3. Its hardness in `solids.ts` (which of two things touched at once wins).
4. What `shoveOutcome` says of it.

### New companion

1. A `CompanionDef` in `packages/content/src/companions.ts`: its attack (none, ranged, melee) and its command (a kind
   of `CompanionCommand` in `types.ts`).
2. A model for its id in `CompanionView` (`apps/client/src/game/render/Units.ts`).
3. **One that lies on the field as something solid** (a `roll` or a `post` command) declares what it is to a body
   thrown into it: `cover: { body: "hard" }`, `{ body: "soft" }`, or `{ body: "hard", spiked: true }` (with `spikeDamage` for spikes of its own strength, the Hoglet's 10).
   `content.test.ts` fails on one that lies without it and on a `cover` on one that never lies. Slams into it, the
   bots' forecast and the damage it takes (20 from a body an enemy throws into it, nothing from its own side's throw, `rules.impact.structureDamage`) follow.
4. A rolling companion its owner should be able to knock on while it lies: `companionPush` (metres) on the owner's
   ground smash or charge.

A thing an ability raises that is a unit and should be solid (an effigy) says the same on its ability
(`EffigyAbility.cover`); a new kind of such a unit gets its line in `coverTraits` (`solids.ts`). A unit is solid only
through `liesAsCover`: do not read `mode === "cover"` in the sim.

### New sound

1. Drop `assets/sfx/<id>.mp3` (variants as `<id>_2.mp3`, …).
2. Add it to `apps/client/src/audio/manifest.ts`.
3. Reference the id from the ability's `sfx`.

Sources and post-processing: `assets/sfx/README.md`.

### New voice line

A line, a voiced event or a champion's voice ([ADR 0015](adr/0015-voice-lines.md)):

- The texts are in `apps/client/src/audio/voice/packs/<championId>.ts`; `pnpm voice:gen` generates the recordings
  into `assets/voice/` (`assets/voice/README.md`).
- A new champion's voice: its character, voice brief and lines are drafted in [`VOICE_SCRIPTS.md`](VOICE_SCRIPTS.md);
  the pack names its `signature` (abilities whose hit is its own moment) and its `efforts` (heavy blows it grunts at),
  and its voice is a row of "The voices we use" in `assets/voice/README.md`.
- A new event: its id and rule in `audio/voice/events.ts`, its trigger in `audio/voice/matchCues.ts` (with a case in
  `matchCues.test.ts`), its lines in the packs. A sound and not words (a grunt) is `wordless`: the generator then
  holds it to its length only.

### Translation

[ADR 0037](adr/0037-interface-languages.md); how to write it: [`WRITING.md`](WRITING.md).

- A new champion gets `apps/client/src/i18n/ru/champions/<id>.ts` (its role, blurb and every description, EX and
  mouth included, by ability id) and a line in that folder's `index.ts`.
- A new interface text goes through `t()`, with its line in `i18n/ru/ui.ts`.
- A new status gets its line in `i18n/ru/statuses.ts` (what it does; its tag stays the English word).
- `i18n.test.ts` holds a Russian description to the English one's numbers, distance bands, statuses and terms, and
  every translated text to the English it was made from (`i18n/ru/translated-from.json`). A new or reworded English
  text fails it until the Russian is redone and `pnpm i18n:sync` records the new English.

### New music track

1. Put the download in `art-source/sfx/music/` (git-ignored).
2. Add it to `tools/sfx/import-music.mjs` and run it.
3. List the id in `MUSIC` in `apps/client/src/audio/manifest.ts` and the source in `assets/music/README.md` (CC0 or
   equivalent only).
