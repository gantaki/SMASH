# ADR 0063: Compact commands, and snapshots that are never resent

Status: accepted in December 2026. It changes ADR 0051's transport (point 3): the `snap` channel, and what a command
packet holds. Point 2 is amended by [ADR 0064](0064-snapshots-that-never-wait-in-sctp.md): snapshots live 150 ms, and a
backed-up link gets fewer.

## Context

Players lost their champion for a moment now and then, even at a low ping. The server's metrics on Fly showed it:
ticks played without the player's command (`smash_input_starved_ticks_total`) reached about 460 a minute in a match,
on a machine at 3 % CPU. A rig that runs the server's real match and WebRTC stack against a player's prediction,
through a UDP proxy that adds a 120 ms round trip, 10 ms of jitter and loss (`apps/server/bench/lossbench.ts`), showed
two causes.

- **Command packets were big.** Each UDP packet repeats the last four commands, and a command was JSON with every
  field named and the aim written with up to seventeen digits: about 800 bytes a packet, 870 on the wire, 400 kbit/s
  up. Redundancy only helps while a packet fits in one datagram; at this size it barely did. At 2 % loss the server
  played about 300–800 ticks a minute on a held command.
- **Snapshots were reliable and ordered.** They were deltas against the last one sent, so each needed every one
  before it, and SCTP held up the snapshots after a lost packet until it was resent: a round trip and a
  retransmission timer. At 2 % loss that was about 15–30 stalls over 200 ms a minute, and the prediction was pulled
  back by up to 2 m when the held-up snapshots came in at once.

## Decision

1. **A command packet is a compact array** (`InputPacket`, `packages/protocol/src/inputPacket.ts`):
   `{ t: "in", m: matchId, s: lastSeq, c: [...], a: ack }`. Each command is `[moveX, moveZ, aimX, aimZ, flags, press,
   ex, held]` with trailing zeros dropped: numbers to three places (a millimetre of aim on a 1 m vector), `flags`
   holding the primary and the cancel, `press` the pressed buttons in order as base-8 digits of their slot, `ex` and
   `held` bit masks over the slots. The commands carry consecutive sequence numbers, so only the last is written.
   About 150 bytes for four commands. The player predicts with the command exactly as the server will read it
   (`canonicalInput`), so the rounding is never a difference to correct. The same packet goes over the WebSocket
   (one command) and is what the P2P rooms' commands are rounded to.
2. **Snapshots go on an unordered channel that never resends** (`snap`: `ordered: false, maxRetransmits: 0`, on both
   ends). A lost snapshot is passed over, a late one older than the last taken in too.
3. **Each delta builds on the newest snapshot the player confirmed.** Every command packet carries `a`, the tick of
   the last snapshot its player took in (`GuestSession.ackTick`). The server's `SnapshotStream` for that player
   (`"acked"` baseline) keeps the states it sent (32 of them, 1.6 s) and builds each delta on the confirmed one; a
   player that confirmed none it still keeps gets a full snapshot. The player keeps the states it took in (40) and
   applies a delta on its base. A lost snapshot costs nothing more: the next one builds on a state the player has,
   with no `resync` round trip. A delta on a base the player no longer keeps (it confirmed it, then took in forty
   more before the server heard) is passed over and a full one asked for, as before.
4. **Events are sent until confirmed.** A snapshot carries every event since the confirmed tick, with their ticks
   (`eventTicks`); the player plays only those after the last snapshot it took in. A hit, a death or a round's end is
   never lost with the snapshot that carried it, and never played twice.
5. **The match's last snapshot** still goes on the WebSocket, reliably, and confirms itself: nothing is sent after it.
6. **The P2P rooms are unchanged** apart from the rounded commands: the browser's host keeps the reliable, ordered
   `snap` channel and deltas on the last snapshot sent (`"sent"` baseline).
7. `PROTOCOL_VERSION` is 14: a client and a server of different versions refuse each other, so both are deployed
   together.

## Consequences

Measured with the rig (60 s each, 120 ms round trip, 10 ms jitter, one player walking and casting; loss on both
ways):

| loss             | starved ticks/min | stalls > 200 ms/min | correction p99  | snapshot lateness p99 |
| ---------------- | ----------------- | ------------------- | --------------- | --------------------- |
| 0 %              | 0 → 0             | 0 → 0               | 0.18 → 0.17 m   | 12 → 12 ms            |
| 1 %              | 281 → 0           | 6 → 0               | 0.54 → 0.14 m   | 196 → 128 ms          |
| 2 %              | 500 → 0           | 21 → 1              | 0.78 → 0.34 m   | 287 → 176 ms          |
| 3 %              | 545 → 0           | 30 → 4              | 0.81 → 0.23 m   | 362 → 360 ms          |
| 2 %, in bursts   | 258 → 28          | 17 → 1              | 0.45 → 0.29 m   | 423 → 454 ms          |
| (a second run)   | 190 → 29          | 11 → 3              | 0.43 → 0.32 m   | 400 → 370 ms          |

Before is `main`, after this change, run one after the other on the same machine. "In bursts" means runs of
lost packets three long on average. Lateness is how long after the server sent it a snapshot was taken in, less half
the round trip. Runs differ: the same condition run twice moved the "before" figures by up to half.

- The commands no longer go missing: the server plays a held command only through a burst longer than the four
  commands a packet repeats.
- The stalls and the pull-backs mostly go: a lost snapshot no longer holds up the ones after it.
- The slowest snapshots are no faster at 3 % loss or in bursts: now and then a few in a row come in 0.4–0.5 s late,
  though nothing is resent and the rig's proxy never reorders. The likely cause, not confirmed, is the server's SCTP:
  it waits out its retransmission timer before it gives up on a lost packet, and its congestion window holds the
  snapshots queued behind it. The player's champion is then corrected smoothly (the correction column) rather than
  pulled back. Tuning the server's SCTP is left for later.
- Up: about 110 kbit/s a player instead of 400.
- Down: deltas on the confirmed snapshot are bigger than deltas on the last one sent (they span the round trip and
  repeat the unconfirmed events): about 1 KB on average in a duel instead of 0.75 KB, 180–200 kbit/s instead of
  145, and a third of them over one datagram (1.1 KB). SCTP splits those in two, and losing either half loses the
  snapshot; the next one makes up for it. A binary codec ([ADR 0061](0061-a-server-that-keeps-up-with-3v3.md)) would
  shrink both.
- A player that loses snapshots for longer than the server keeps its states (1.6 s) gets a full one, about 12 KB in
  a duel and 21 KB in a 3v3.
- The WebSocket fallback loses nothing, so it confirms every snapshot a round trip later: the same bigger deltas, no
  other change.
- The rig cannot run a browser's own WebRTC (Chrome's SCTP), and the e2e suite (two browsers, over UDP and over the
  WebSocket) is still the check for that.
