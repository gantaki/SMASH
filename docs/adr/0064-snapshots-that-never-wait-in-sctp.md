# ADR 0064: Snapshots that never wait in SCTP's queue

Status: accepted in December 2026. It amends [ADR 0063](0063-compact-commands-and-snapshots-that-are-never-resent.md)
(point 2, the `snap` channel's options) and adds a rule to the server's `SnapshotStream`.

## Context

After ADR 0063 the server's snapshots were never resent, yet on the loss rig (`apps/server/bench/lossbench.ts`, 120 ms
round trip) at 3 % loss and in bursts some still reached the player 0.4–0.5 s late, a few in a row. The rig's proxy
adds a steady delay and never reorders, and an unordered message is handed over the moment it is whole, so a
snapshot late by more than the jitter waited on the server. Recording when each snapshot went to the data channel and
when it came in showed where:

- **SCTP's own queue.** After a loss SCTP shrinks its congestion window (to one packet after a retransmission timeout)
  and keeps what the match goes on sending in its send buffer. libdatachannel hands each message straight to it, so
  the channel's `bufferedAmount` stayed at 0 throughout and the server's backlog check (`canSendSnap`, 16 KB) never
  held a snapshot back. With `maxRetransmits: 0` nothing gave up on a queued snapshot: it went out when the window
  reopened, however old.
- **A loop that feeds itself.** A late snapshot is confirmed late, so the next deltas span more ticks and grow; bigger
  snapshots need more of a shrunk window and wait longer. On the rig the queue settled at 0.5–1 s for seconds at a
  time at 3 % loss. At a 250 ms round trip and 2 % loss it never came back: the confirmed snapshot fell out of the
  server's 32 kept states, every snapshot after that was full (11 KB on average), and the player's snapshots came in
  up to 29 s late. Long bursts (2 %, runs of five) did the same once in four runs (12 s).

The congestion control itself cannot be turned off from node-datachannel, and the player's end (Chrome's SCTP) is
not ours. Both fixes are on the server.

## Decision

1. **A snapshot lives 150 ms** (`SNAP_LIFETIME_MS` in `peer.ts`): the `snap` channel is unordered with
   `maxPacketLifeTime: 150` instead of `maxRetransmits: 0`. PR-SCTP's timed reliability is the sender's own rule: a
   snapshot still queued 150 ms after the match handed it over is dropped unsent, and by then a newer one is on its
   way. It is counted from the hand-over, so it does not depend on the player's round trip: one already on the wire
   is never called back. The player's end of the negotiated channel keeps its options (`serverLink.ts`); the command
   channel is unchanged.
2. **A backed-up link gets five snapshots a second** (`SnapshotStream.backedUp`, `"acked"` streams only). The stream
   learns how long confirmations take on its link: the quickest of the last 200 (ten seconds of snapshots), in
   milliseconds from a snapshot to its confirmation. It measures on the clock, not in ticks, because a paused fight or
   a death's slow motion stops or slows the ticks while the network goes on: a lag counted in ticks would read too
   short there and throttle a healthy link afterwards. When the oldest snapshot not yet confirmed has waited longer than
   that and `ACK_SLACK_MS` more (150 ms), snapshots are queuing somewhere on the way, and the stream sends one
   every `BACKED_UP_EVERY_TICKS` (12 ticks) until the confirmations catch up. A lost snapshot never trips it: the next
   one's confirmation stands for both. It keeps sending some, because one may be all that gets through and its
   confirmation is what ends the wait. Held snapshots are held as a busy link's are (`snapshotOwed`): the next one
   sent carries every event since the confirmed one, so nothing is lost. The P2P host's reliable stream is unchanged.
3. **The server counts it**: `smash_snapshot_paced_ticks_total`, the ticks a snapshot due was held back for a
   backed-up link, beside `smash_input_starved_ticks_total`.

## Consequences

Measured with the rig, 60 s each, run one after the other on the same machine, `main` before and this change after
(120 ms round trip and 10 ms jitter unless said; loss on both ways; "late" is how long after the server sent it a
snapshot came in, less half the round trip):

| loss                     | late > 200 ms/min | late > 400 ms/min | lateness p99   | correction p99 | snapshot, mean |
| ------------------------ | ----------------- | ----------------- | -------------- | -------------- | -------------- |
| 0 %                      | 0 → 0             | 0 → 0             | 12 → 12 ms     | 0.16 → 0.16 m  | 982 → 982 B    |
| 1 %                      | 6 → 0             | 0 → 0             | 179 → 50 ms    | 0.39 → 0.19 m  | 1013 → 989 B   |
| 2 %                      | 19 → 0            | 0 → 0             | 234 → 100 ms   | 0.19 → 0.21 m  | 1021 → 1006 B  |
| 3 %                      | 5 → 4             | 0 → 0             | 187 → 143 ms   | 0.18 → 0.19 m  | 1016 → 1003 B  |
| 2 %, in bursts of 3      | 19 → 0            | 0 → 0             | 231 → 27 ms    | 0.18 → 0.21 m  | 1032 → 965 B   |
| 2 %, in bursts of 5      | 108 → 4           | 59 → 2            | 732 → 16 ms    | 0.43 → 0.25 m  | 1119 → 989 B   |
| 2 %, 250 ms round trip   | 158 → 21          | 116 → 0           | 29.4 s → 247 ms| 4.6 → 0.43 m   | 11.3 → 1.2 KB  |

Runs differ a lot, the slow ones most. Over every run made while looking into this, at 3 % loss `main` had 5–151
snapshots a minute more than 200 ms late (six runs) and this change 0–4 (three runs); in bursts of five, `main` 41–202
(three runs, one of them the 12 s spiral) and this change 0–13 (seven runs). The lifetime alone took 3 % to 0 but
left 0–23 a minute in bursts of five; the pacing alone left 5–25; together they hold.

- What is left comes after the link goes dark: a burst of fifteen lost packets (a quarter of a second) or the player's
  side losing its packets for as long, which stops the confirmations SCTP needs. SCTP then waits out its
  retransmission timer, doubled each time, before it sends anything, and the first snapshots after it come in 0.3–0.7
  s late. A lower ceiling on that timer (`maxRetransmitTimeout` 400 ms instead of 1000) took the worst of five runs in
  bursts of five from 1.4 s to 0.57 s, but every player with a round trip near 400 ms would then time out for nothing
  and shrink its window at every loss; it is not done.
- At a 250 ms round trip and 2 % loss the link is backed up now and then (120–210 held ticks a minute): 21–33
  snapshots a minute more than 200 ms late and 8–12 stalls over 200 ms over four runs, none past half a second,
  against a match that could not be played before. An earlier draft that counted the confirmations' lag in ticks held
  back far more there (1300 ticks a minute) for about the same lateness; a pause or a death's slow motion also made it
  throttle a healthy link afterwards, hence the clock.
- No change without loss; down traffic slightly lower under loss (fewer big deltas).
- Commands lost in a burst longer than the four a packet repeats still starve the server's tick
  (`serverInputStarvedPerMin`, 20–100 a minute in bursts): the loss itself, unchanged here.
- `bufferedAmount` on the server's UDP path still reads 0 whatever SCTP holds; the backlog check stays for a
  connection whose SCTP buffer fills, but the confirmations are what tell the server its player's link is backed up.
- The rig runs libdatachannel at both ends. The sender's congestion control is the server's in production too
  (Chrome only receives the snapshots and acknowledges them), but Chrome's SCTP acknowledges on its own schedule
  (up to 200 ms delayed), which the rig does not reproduce.
