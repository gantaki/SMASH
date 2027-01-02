# ADR 0074: A bot's walk made known ahead

Status: accepted (2 January 2027). Changes what [ADR 0061](0061-a-server-that-keeps-up-with-3v3.md) (point 2) does with the bots in a
prediction.

## Context

In a room against bots the bots moved in jerks, and the player's own champion did not; in Practice nothing did. A
prediction carries every other champion on with the move it last made, about 0.15 s past the snapshot at a 60 ms ping.
A bot turns two or three times a second, and each turn is drawn late: it runs on, then is pulled back. Two minutes of
a 3v3 with five bots at 60 ms: 1957 corrections over 0.15 m, 1248 of them turns, 430 the start of a cast; a bot's drawn
velocity changed from frame to frame twice as much as in Practice.

## Decision

1. **Online a bot walks where it decided to 0.2 s ago** (`botWalkLead` in `packages/content/src/bots.ts`), and its moves
   decided and not yet made are in the state (`MatchState.botWalks`), so they ride in the snapshots and the players'
   predictions turn with the bot. `packages/sim/src/botWalk.ts`.
2. **Only the walk waits.** What a bot presses and where it aims go at once: held back too, its parries would be late, and
   its presses would be made on a state that has passed.
3. 0.2 s covers the prediction up to a ping of about 120 ms. At a higher one a turn is late by the rest.
4. **Offline nothing changes**: Practice, the demo and the batches make no plan (`MatchConfig.botsWalkAhead`).

## Consequences

The same measure after: turns correct nothing at 60, 90 and 120 ms; 447 corrections are left, nearly all the start of a
cast, which still comes as news. Frame to frame a bot's drawn velocity changes by 0.78 m/s on average where it was 1.40
(Practice: 0.50), and it is drawn within 0.14 m of its predicted place nine frames in ten, where it was 0.47 m. A snapshot
grows by 4 %.

- Online a bot answers with its feet 0.2 s later than in Practice: a little easier to hit, a little later out of a danger.
  Not measured in matches: a batch plays offline.
- An older page ignores the plan and carries the bots on as before, so the protocol's version stays.
- Other players are still carried on with their last move: nobody knows where they will turn.

## Rejected

- **A softer glide to the corrected place** (a critically damped one in `GameView.correct`): as smooth, but the bot is then
  drawn up to 0.9 m from where it is hit.
- **Drawing the others in the past**, between two snapshots: smooth whatever they do, but a shot aimed at what is drawn
  would miss.
