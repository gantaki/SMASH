# ADR 0024: Held to go further: a charge's distance is how long its key is held

Status: accepted and built on 2 December 2026, on the owner's request (Cairn's Ram and Boulder).

## Context

Every distance in a kit came from the cursor: a charge went to the aim point, between its shortest and longest. The
owner asked for Cairn's Ram, and the Boulder's roll, to go as far as Space (and R) is held instead: a decision made
with the hand on the key, readable by the enemy as the path grows, and the cursor free to steer.

The sim only saw key-down edges (`PlayerInput.press`) and one hold, the basic attack's (`holdPrimary`). How long any
other key is held was not input at all, so it could not be simulated, replayed or sent online.

## Decisions

1. **The input carries the keys held.** `PlayerInput.held`: the slots whose key (or mouse button) is down this tick.
   The sim keeps it on the champion (`ChampionUnit.held`, beside its aim) and reads it for nothing but a charge.
   Online it is part of `NetInput` (sanitized to real slots, once each; an older client that sends none holds nothing),
   continuous like the aim: the host repeats the guest's last one when an input is late, the guest predicts the host
   holding what its last snapshot shows it holding. `holdPrimary` stays as it is.
2. **A charge is data**: `ChargeSpec { time }` on a dash (`DashAbility.charge`) and on the `roll` command. From the
   press, `time` seconds of holding take it from `minRange` to `maxRange`; in between, the share held. The wind-up
   (`castTime`, the roll's `windup`) is the shortest it can be and still runs its full length: let go early, the move
   goes once the wind-up is over, shorter; held to the end of `time`, it goes on its own. Let go, the hold is over for
   good: pressing the key again does not make it longer. The aim when it goes gives the direction (the Boulder turns
   to the cursor while it curls up).
3. **The hold is in the sim, not the client**: `CastState.charge` and `CompanionUnit.chargeHold` count the seconds held
   on the fixed tick (`holdCharge` in `state.ts`), so it is deterministic, replayed by the kill cam and predicted
   online like the rest. The share it reached is `ChampionUnit.chargeShare`, read by the ability it fires.
4. **The telegraph shows the charge**: the charge's path and the cast bar grow with the hold (`castProgress`,
   `castChargeShare`); the Boulder's path grows as it curls.
5. **Bots hold a key as a player would**: pressed, then held until the charge is as long as the move they planned (the
   aim's distance for a charge, past the enemy for a boulder; `holdCharges` in `bot.ts`).

## Consequences

- Any dash or roll command can be made a charge with one field; other kinds would need the same few lines where they
  read their distance.
- The range's kit table lists `charge.time` like any other number.
- A tap still has its wind-up: a charge is never instant (the telegraph rule of §2.3 holds).
