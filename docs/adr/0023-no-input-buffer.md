# ADR 0023: No input buffer; a refused press is shown

Status: accepted and built on 1 December 2026; decision 5 added on 2 December 2026. Decision 5's grace raised to 0.1 s and decision 6 added in December 2026 ([ADR 0038](0038-battlerite-cast-rhythm.md)). Replaces the 0.25 s input buffer (`rules.inputBuffer`, `Tuning.inputBuffer`).

[ADR 0065](0065-cast-priority-and-input-queue.md) updates the input queue and cast priority.

## Context

A press was kept for 0.25 s when its button could not start: on cooldown, under a stun, short of energy. It fired as
soon as it could, which forgave a press made a little early but hid the reason a press did nothing: a button mashed on
cooldown either fired late, at a moment the player had not chosen, or silently did nothing. Battlerite, the reference,
answers a refused press at once: a sound, and the button's icon over the champion with the time left on it.

## Decisions

1. **No timed buffer.** A press that meets a cooldown, a short bar, a status that forbids its button or an empty drum is
   dropped in the tick it arrives. `rules.inputBuffer` and `Tuning.inputBuffer` (and the range's slider) are gone.
2. **The champion's own action is still waited out.** A press during its wind-up, volley, recovery, channel, dash or
   leap, or while a shove carries it, is tried when that action ends, once; refused then, it is dropped. It is part of
   the action, not a buffer: without it a second button pressed during a long wind-up would vanish with no reason the
   player could see. (`ChampionUnit.buffer` keeps these presses; it no longer has a time.)
3. **The sim reports a refusal**: `pressDenied { unit, slot, ex, reason, time }`, reason `cooldown` (or a companion
   recovering), `energy`, `blocked` or `reload`, `time` the seconds left where there are any (`pressDenial` in
   `abilities.ts`). Bots read nothing from it.
4. **The client shows the viewer's own**: the `denied` sound and the button's icon beside the health bar with the
   seconds left (rounded up, never 0) or the word. From the live fight only; an online guest shows the
   refusals of its own prediction at once and ignores the host's later report.

5. **A grace of a few ticks on a cooldown** (`rules.pressGrace`, 0.07 s). A press that meets a cooldown with no more
   than that left is kept and fires the moment the button is ready, with nothing shown. Without it, an online guest's
   prediction and the host, a few ticks apart (the host's queue of the guest's inputs runs dry or is trimmed), decided
   a press made right as a cooldown ended differently: the guest was told "no" and the host cast it, or the guest's
   predicted wind-up vanished. More cooldown than the grace left: refused at once, as decision 1 says. Other refusals
   (a short bar, a stun, an empty drum) have no grace.

   Since [ADR 0038](0038-battlerite-cast-rhythm.md): 0.1 s, Battlerite's `QueueMinCooldown`.

6. **A press is for the ability its button had when it was made** (ADR 0038). A press kept during the champion's own
   action is dropped if, by the time it can fire, the button plays something else (a full mouth's Spit Out in place of
   the basic attack).

## Consequences

- A press made more than 0.1 s before a cooldown ends is lost and must be made again; the icon and its time say when.
- Tests that pressed a button before it was ready now wait for it.
