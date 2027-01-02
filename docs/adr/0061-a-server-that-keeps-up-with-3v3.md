# ADR 0061: A server that keeps up with a 3v3, and a prediction without the bots' minds

Status: accepted in December 2026. It changes ADR 0051's hosting (point 5) and what a snapshot carries. Since
[ADR 0074](0074-a-bots-walk-made-known-ahead.md) a prediction walks the bots as their plan in the snapshot says.

## Context

Online 1v1 between two friends lagged now and then; a 3v3 with four bots fell to a slideshow, with the ping at
500–1000 ms. Measured on the code (a 3v3 on the stone arena, two players and four hard bots, a minute of play):

- **The server.** A tick of the 3v3 costs about 1 ms of CPU (0.65 ms the sim, more than half of it the bots'
  decisions; 0.4 ms the snapshots), a duel about 0.3 ms. So a 3v3 wants 6–10 % of a core before the WebRTC stack,
  the WebSockets and the garbage collector. The machine was a `shared-cpu-1x`: a shared CPU runs at its baseline,
  5 ms in every 80 (6.25 %), once its burst balance is spent, and a machine resumed from suspend starts with a few
  seconds of it. Past that the process is stopped for the rest of each 80 ms period: the loop freezes, ticks are
  dropped, pongs wait (the ping that climbs), snapshots come in bursts.
- **The players' pages.** Each snapshot rewound the prediction and replayed every command the server had not played
  yet, and the replay ran the bots' minds too (the bots' memory travelled in every snapshot so they decided as on the
  server). At a 100 ms round trip that was 143 ms of CPU a second of match on a fast machine, before drawing. It grows
  with the round trip: the server's freezes raised the round trip, the round trip raised the replays, and a slow
  machine fell behind; snapshots that came in together after a freeze were each replayed in full.
- **The snapshots** were 3.9 KB on average in the 3v3 (700–800 kbit/s a player): the units' fractional numbers
  written with up to seventeen digits, and the bots' memory (a fifth of each). A reliable channel resends a lost
  packet of a snapshot before the ones after it can be read, and a bigger snapshot loses one more often.

Rewriting the server in another language would not help: the sim must be the same code on the server and in every
player's prediction, and on a core of its own the 3v3 costs a few percent of it.

## Decision

1. **The server runs on four shared vCPUs**: `shared-cpu-4x` with 1 GB (`fly.toml`). The baseline quota is counted a
   vCPU, so the machine has 25 % of a core where it had 6.25 %, and four times the burst balance. It is billed by the
   second while it runs and still sleeps between games. A dedicated core (`performance-1x`, 2 GB, the most a machine
   can have and still be suspended) was the first choice; Fly refused it: the organization is restricted from
   performance machines until its billing team lifts that.
2. **A prediction never runs a bot's mind.** The guest carries every champion but its own on with the command it last
   played, the bots as the other players (`GuestSession`), through `step(state, inputs, { botsPlayInputs: true })`: a
   bot given an input plays it. The bots' memory (`bots`) is no longer sent. Bots are drawn as the other players are:
   the server's position carried on for a round trip, corrected by the next snapshot.
3. **The snapshots that came in together are taken in together**: the client queues them and takes them in on its next
   pump (`Game.takeSnapshots`), and `GuestSession` rebuilds its prediction when the state is next read, once, however
   many were applied.
4. **A snapshot's fractional numbers are written to four places** (`snapshotJson`, `packages/netcode/src/wire.ts`): a
   tenth of a millimetre, a hundred-and-sixtieth of a tick. The stream still diffs the server's own state, so a value
   that creeps is sent when it changes; nothing the prediction decides tells the difference, and the next snapshot
   puts back what changed.

## Consequences

- The 3v3 replay costs 41 ms a second of match where it cost 143 (the same measure), and a snapshot is 2.3 KB where it
  was 3.9 KB. The server's tick costs the same, but now well inside its quota.
- A bot in a prediction no longer turns or casts ahead of the snapshots; it can no longer be predicted exactly when
  the players' inputs are, either (the test that held that is replaced by one that holds the bots to their last
  command).
- The P2P host sends plain JSON still; only the server rounds.
- What to look at in Fly's Grafana when it lags: in the machine's own dashboard, the CPU's throttling and its quota
  balance; in `tools/grafana/smash-server.json`, `smash_dropped_ticks_total`, `smash_loop_seconds` and the event loop's
  delay.
- A binary codec is still open.

## Addendum: the same sim, cheaper

A tick was then cut by half without changing a single decision: the status queries walk only the statuses that have
the property asked (`status.ts`, in the same order, so every product is the same to the last bit); a bot asks what it
sees once a unit while it decides (`botInput`) and leads its target without copying the whole unit; a wall's sides are
worked out once a shape (`floor.ts`); a box obstacle is tested against the circle round it before the exact test
(`geometry.ts`, held to the exact test by `geometryBroad.test.ts`). Fifteen all-bot matches on every arena, a minute
each, give the same state and events to the hash before and after, in 53 % less time; on the server a 3v3 with four
bots went from 0.50 to about 0.25 ms a tick, a duel from 0.05 to 0.03.
