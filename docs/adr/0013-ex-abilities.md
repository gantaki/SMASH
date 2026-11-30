# ADR 0013: EX abilities

Status: accepted. Builds on [ADR 0012](0012-solid-arena-six-buttons.md) (six buttons).

## Context

ADR 0012 cut the seventh ability slot. In five kits out of six the ability that went was a shove, and for Grakk and Gochu
it was the only one a button gave them. The first bot batch on the new kits (30 November 2026) showed the hole plainly:
0.0–0.2 slams a round in their pairings, where Cairn's mirror has 2.4–2.8. The slam is the game's core mechanic (§2.3), and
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
   what a press would start: the bot, the slam cue and the HUD ask that.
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
  competition is an open question (`GAME_DESIGN.md` §8).
- New optional fields: `OnHit.knockback.toward`, `BlinkAbility.arrival`, `DashAbility.unstoppable`, `VeilAbility.ambush`;
  `BristleAbility.retaliate.fan` became optional. `isUnstoppable` now covers an unstoppable charge from its wind-up on.
- **Shift + right click opens Firefox's context menu.** Firefox shows its menu on a right click with Shift held whatever
  the page does (`contextmenu` is not sent to it), and two of the six EX abilities are on RMB (Felling Axe, Undertow).
  Not solved: it needs another modifier, a rebindable one, or a second key for the same thing (`GAME_DESIGN.md` §8).
  Chromium is unaffected.
- Pyra's Blink got a 0.2 s wind-up in both versions (the owner's call: a beat to aim). It can now be interrupted.
- Events carry the EX ability's own id, so effects, sounds and clips can differ; until they do, an EX uses its base
  ability's (the clip through `exBaseOf`).
- Balance is unverified: no batch and no playtest on the EX abilities yet. A batch is a smoke test only (§8, "How to read
  a bot batch").
