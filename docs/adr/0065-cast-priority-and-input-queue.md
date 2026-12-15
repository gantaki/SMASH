# ADR 0065. Cast priority and a bounded input queue

Accepted. Amends the waiting rules in [ADR 0023](0023-no-input-buffer.md) and
[ADR 0038](0038-battlerite-cast-rhythm.md). The existing recovery times still apply.

## Problem

A ready dodge pressed just after a long shot started used to wait through the entire shot and recovery.
A tap made at the wrong time could also fire much later. The old 0.1 s limit covered cooldowns alone.
A player needs both an immediate way out and a predictable way to chain actions.

## Decision

Use slot tiers so the same muscle memory works across kits. The queue timing draws on the
[reference data](../BATTLERITE_FEEL.md#3-wind-ups-by-button). Priority and the ultimate lock are SMASH design choices.

| Current wind-up | Fresh presses that can take over |
| --- | --- |
| LMB | RMB, E, X, Q, Space |
| RMB | E, X, Q, Space |
| E | Q, Space |
| X | Q, Space after 0.25 s |
| Q or Space | None |

- Only a new down edge may replace an action. EX follows its slot. Held LMB repeats when free.
  With simultaneous presses the highest available tier wins and ties follow input order. Only one
  ordinary cast can start or stay queued. R can run alongside it if its cost fits after the reservation.
  Jana's split moves her too and waits for her to be free.
- Validate payment, cooldown, status, target, ammunition and special rules before dropping a cast.
  A switch emits a quiet `castCancel` with reason `replaced`. It stops the previous sound and pose.
  Manual C keeps its own cooldown and clears the queue. Enemy interrupts retain their own effects and credit.
- A wind-up has paid nothing. An active channel or volley has already paid. These can end early without
  refund or a finale, after normal recovery and, on X, 0.25 s from the start of the active phase.
  Released shots keep flying. Movement, forced displacement and recovery keep their existing restrictions.
- A later tap replaces the pending cast. An independent R keeps it intact. The queue accepts presses up to
  0.25 s early, including the boundary, both before release and before a button comes off cooldown.
  A pending press cannot preempt a cast when a lock expires. It starts only when free. An early tap never
  waits through an entire long wind-up. Repeating the running slot does not request a second copy.
- A qualified press at release may wait through the mandatory recovery. Otherwise the usual 0.2 s recovery
  would leave just 0.05 s to queue before release. No such extension applies across a leap, channel or volley.
  Costs, restrictions and the ability on the button are checked again. Queued keys light up in the local HUD.
- The deadline uses an inclusive simulation tick in the snapshot. A timer with only a floating point
  remainder at that tick may clear on its usual next update. The existing attack and movement timers are unchanged.
  Protocol 15 carries the new deadline and cancellation reason. Deploy matching client and server builds.

## Verification

The deterministic scenarios cover priority, simultaneous edges, cooldown and wind-up boundaries,
a counter, held charge, EX, unavailable targets, Jinx, a paid channel and a volley. The online test sends
a replacement and a queued press through host and guest snapshots. The browser test drives MatchInput
and checks the key highlight and a single follow-up. Human playtests should check whether Q and Space
feel too forgiving after X and whether players want to finish more volleys.
