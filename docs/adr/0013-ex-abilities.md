# ADR 0013: EX abilities

Status: accepted. Builds on [ADR 0012](0012-solid-arena-six-buttons.md) (six buttons). Amended in December 2026: an EX may have a timer of its own; a champion may have two, one of them for half the bar (below).

## Context

ADR 0012 cut the seventh ability slot. In five kits out of six the ability that went was a shove, and for Grakk and Gochu
it was the only one a button gave them. The first bot batch on the new kits (30 November 2026) showed the hole plainly:
0.0–0.2 slams a round in their pairings, where Krom's mirror has 2.4–2.8. The slam is the game's core mechanic (§2.3), and
the slam cue never lit up for whoever played those two.

Two ways back were on the table: a free shove on an existing button (a knockback on the Leap's landing), or Battlerite's
EX abilities: a version of an existing button paid for with energy. The owner chose the second, as the place for the cut
shoves *and* for other ideas, with one EX a champion to start with.

## Decision

1. **An EX is a version of a button, not a seventh button.** Shift held with the button plays it. It costs a quarter of the
   energy bar (`rules.energy.exCost`), paid when it fires, and runs on the button's own cooldown. It may enhance the
   ability (more reach, a knockback added) or change it (a pull instead of a push, another answer from a stance); it is not
   always a shove, and it may sit on the basic attack.
2. **In data an EX is a whole `Ability` under its base one** (`AbilityCommon.ex`, built with `withEx(base, changes)`): the
   base with fields laid over it, its own id, name and description. A changed behaviour is an optional field on the
   ability kind, read by that kind's one behaviour; there is no second behaviour table and no "is EX" branch in a kind.
3. **The sim keeps which version a slot is playing** (`ChampionUnit.ex`, set when a cast starts). `abilityOf(u, slot)` returns
   the version in play; everything a started ability goes on to do (its wind-up, its landing, its stance, its answer)
   already asked for its numbers by slot, so it gets the right ones without knowing about EX. `kitAbility(u, slot, ex)` is
   what a press would start: the bot and the interface ask that.
4. **The modifier goes with each press** (`PlayerInput.ex`, `NetInput.ex`: the slots among `press` that were pressed with
   it held), not with the tick: the client reads Shift from the event that makes the press, and online a host that
   merges a backed-up queue of guest inputs keeps each press's own modifier. A press keeps it while it waits in the
   buffer. `PROTOCOL_VERSION` went to 2 with it (the input and the snapshotted state both changed shape).
5. **An EX that cannot be paid for does not start**, and the base version is not played instead. A button without an EX
   ignores the modifier.
6. **Energy a wind-up is about to take is reserved**: a companion command, the one thing that can be used during a wind-up,
   cannot spend it. (Before this an ultimate could be wound up and its energy spent on a command meanwhile.)

## Consequences

- The kit is six buttons and one modifier: seven abilities to learn again, but the seventh is a known button with a
  twist, and it competes for energy with the companion command and the ultimate. Whether the command survives that
  competition is an open question (`OPEN_QUESTIONS.md`).
- New optional fields: `OnHit.knockback.toward`, `BlinkAbility.arrival`, `DashAbility.unstoppable`, `VeilAbility.ambush`;
  `BristleAbility.retaliate.fan` became optional. `isUnstoppable` now covers an unstoppable charge from its wind-up on.
- **Shift + right click opens Firefox's context menu.** Firefox shows its menu on a right click with Shift held whatever
  the page does (`contextmenu` is not sent to it), and two of the six EX abilities are on RMB (Felling Axe, Undertow).
  **Follow-up (combat polish 4B).** F now sends the same slot and EX flag directly. The Shift chord remains available.
  Revisit the shortcut if champions gain more than one EX.
- Pyra's Blink got a 0.2 s wind-up in both versions (the owner's call: a beat to aim). It can now be interrupted.
- Events carry the EX ability's own id, so effects, sounds and clips can differ; until they do, an EX uses its base
  ability's (the clip through `exBaseOf`).
- Balance is unverified: no batch and no playtest on the EX abilities yet. A batch is a smoke test only (§8, "How to read
  a bot batch").

## Amendment (December 2026): an EX timer of its own

Rule 1's "runs on the button's own cooldown" cannot hold back an EX on a basic attack: Tala's Fanfire empties her drum,
the drum is full again 0.8 s later, and the button's 0.1 s cooldown let every reload be another blast. An EX may now
carry `exCooldown` (seconds): played, it puts its button on its cooldown as before **and** starts a timer of its own
(`ChampionUnit.exCooldowns`, beside `cooldowns`; snapshotted with the state, so `PROTOCOL_VERSION` went to 6). The EX
cannot start while that timer runs (`isReady`, `pressDenial` report it as a cooldown); the base version is not held back
by it. Only an EX may carry one, and only where the button's own cooldown is under it (`content.test.ts`). The HUD counts
it down on the slot while Shift is held; the range's "No CD" frees it on every button. Fanfire's is 6 s.

## Amendment (December 2026): two a champion, one of them for 50

One EX a champion was where to start, not a limit (Context). Ferro's second went in as an exception; the owner makes it the
rule: **a champion may have one or two EX, on different buttons, and one of the two may cost 50 energy** instead of 25.
The bar stays in quarters (`rules.energy.max % exCost` is 0), so a 50 is weighed against two commands or half an ultimate.
Everything else above stands: a version of a button, on its cooldown, never on R or the ultimate. F casts one of the two;
the other is on Shift alone (`shiftOnly`). No EX costs 50 yet: what the code needs with the first one is in
`ADDING_CONTENT.md` "New EX ability".
