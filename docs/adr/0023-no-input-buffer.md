# ADR 0023: No input buffer; a refused press is shown

Status: accepted and built on 1 December 2026. Replaces the 0.25 s input buffer (`rules.inputBuffer`, `Tuning.inputBuffer`).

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
   seconds left (rounded up, never 0) or the word. From the live fight only, not the kill cam; an online guest shows the
   refusals of its own prediction at once and ignores the host's later report.

## Consequences

- A press made a frame before a cooldown ends is lost and must be made again; the icon and its time say when. If this
  proves too harsh in play, a buffer of a few ticks (not 0.25 s) is the lever, with the refusal shown only when it
  runs out.
- Tests that pressed a button before it was ready now wait for it.
