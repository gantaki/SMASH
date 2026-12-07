# ADR 0009: One status system, defined as data

Status: accepted

## Context

Status effects had grown one field at a time on the unit: `stun`, `slow` + `slowAmount` + `slowTotal` + `slowFading`, `root`, `burn` + `burnDps` + `burnTick` + `burnSource`, `shield` + `shieldTime`, `counter` + `counterSlot`, `veil` + `veilSlot`, `hover` + `hoverSlot`, `empowered`. Each had its own stacking rule, its own immunity check and its own countdown, spread over `combat.ts`, `units.ts`, `abilities.ts`, `companions.ts`, the bot and the client. `OnHit` had a field per effect. Adding a status meant touching all of those, and the rules (does unstoppable stop it? does a second one replace the first?) were nowhere written down. New kits will want silence, haste, regen and the like.

## Decisions

1. **A status is a row of data** in `packages/content/src/statuses.ts`: `category` (control, debuff, buff, stance), `stacking` (longest, strongest, replace), what `amount` means, what it `blocks` (move, mobility, abilities, basic, turn), whether it `interrupts` (stops what it blocks that is already under way: a wind-up in a blocked slot, a ground dash, a stoppable channel), whether companions can carry it, an optional `tickInterval` with what the tick does (`periodic`: damage or heal), and how it reads over the health bar (decision 8).
2. **Immunity follows the category, in one place** (`canReceive`): control is ignored by an unstoppable unit (the `unstoppable` status, a brace, an unstoppable channel), debuffs by an invulnerable one (the `invulnerable` status, a brace), buffs and stances always take. A cleanse removes control and debuffs.
3. **One state shape**: `unit.status: Partial<Record<StatusId, StatusState>>`, at most one of each, with `time`, `total`, `amount`, `fading`, `source`, `slot`, `tick`. Plain data, so snapshots, the JSON round trip and rollback are unchanged. The sim walks statuses in the fixed `STATUS_IDS` order, so ticking does not depend on the order they were put on in.
4. **Only `packages/sim/src/status.ts` reads or writes `unit.status`** (the one exception is `offGround` in `state.ts`, which cannot import it). It has `applyStatus` / `removeStatus` / `cleanse` / `setStatus` (raw, for tests and bookkeeping), the countdowns, and the queries everybody else uses: `hasStatus`, `statusTime`, `statusStrength`, `blocked`, `abilityBlocked`, `isUnstoppable`, `isInvulnerable`, `statusSpeedFactor`, `stanceAbility`.
5. **Content lists statuses as specs** (any category but stance: a stance needs its ability's slot, and `applyStatus` refuses one without it): `OnHit.status`, `AbilityCommon.self` (put on the caster when the ability fires, before its behaviour), rift ticks, and a new data-only ability kind `buff` (statuses on the caster and allies within a radius, optional cleanse).
6. **Actions stay actions.** A cast, channel, leap, dash, scurry, brace or held crate is what the champion is *doing*, with a shape and an end of its own (a brace bursts, a leap lands). They are not statuses; where an action implies an immunity (a brace is invulnerable, an unstoppable channel is unstoppable) the query says so. Forced movement (knockback, pull) is a movement, not a status.
7. **Events**: `status` when one goes on (as before), `statusEnd` with a reason (expired, consumed, broken, cleansed) when it comes off, `heal` for regen, `buff` for the new kind.
8. **How a status reads is in its row too** (added November 2026): `label`, `color` and `rank`. The client turns a unit into its tag in one pure function (`apps/client/src/game/render/statusTags.ts`, tested), and `Overlay.ts` only draws it. Before, every status was one line of small text in one colour with no countdown, and read as nothing.
   - **One slot.** While a unit is under a status, the status's tag stands in the place of the unit's name: one word in capitals in the status's own colour, with a bar under it that runs down as the status does. A unit never carries more than one line of text.
   - **Who gets it**: the highest `rank` (4 stun; 3 what changes what the unit can do or what hitting it does; 2 worth knowing otherwise; 1 what lingers; 0 no tag), and among equals the one that ends soonest. A short status cuts in ahead of a long one and gives the slot back. Two statuses of one rank never swap places while both run down, so the slot does not flicker.
   - **A label is one bare word of at most 6 letters** (STUN, MUTE, IMMUNE; 7 only when there is no shorter word), unique, with a colour no other status has. `content.test.ts` enforces it.
   - What does not get the slot is shown by the model only, so a status that another can hide needs a visual on the model.

   Considered and not taken: a headline plus a row of small tags for what lingers (nothing hidden, but two lines of text and a row over the head of every unit), a line with a bar per status (four statuses is a tower), coloured bars without words (the colours have to be learnt first). The owner chose the least noise on the screen over showing everything. An action that gives an immunity is tagged as that immunity (a brace reads IMMUNE), as the queries of decision 6 already say.

## Later

[ADR 0014](0014-status-modifiers-and-hooks.md) (November 2026) adds to this one: a stacking rule for what acts over time (`most`, in place of `replace` for burn and regen), modifiers and hooks as fields of the row, the model's visual as data, and six statuses. `silence` and `revealed`, listed below as unused, are in kits since then.

## Consequences

- The refactor was checked to be behaviour-preserving: a 600-match bot batch (`pnpm sim:batch 40 normal`) gives byte-identical results before and after.
- New statuses ready for kits: `silence`, `disarm`, `revealed`, `haste`, `regen`, `unstoppable`, `invulnerable`. They have tests (`status.test.ts`) but no champion uses them yet, so their balance is untested.
- A unit now loses all its statuses on death (before, only a veil and a float were cleared). Nothing read them on a dead unit.
- Damage taken is still never multiplied (no "vulnerable" / "armour"): "the same hit always takes the same number off" (GAME_DESIGN §5 "Character design guide"). A status that changes that is a design change, not just a row.
- The bot knows root and slow, and uses a `buff` (a cleanse as soon as it is rooted or slowed, otherwise on the way into a fight). It does not yet plan around silence or disarm; a press they block is simply buffered like one during a stun.
