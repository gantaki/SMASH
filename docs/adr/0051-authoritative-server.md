# ADR 0051: The authoritative game server, on UDP

- **Status:** accepted
- **Date:** 2026-12-06
- Supersedes [ADR 0003](0003-webrtc-p2p-prototype.md) as the default way to play online (the P2P rooms stay, with
  `?p2p=1`); builds on [ADR 0050](0050-signaling-relay-on-fly.md) (the Fly.io app).

## Context

Online play was peer to peer: the host's browser ran the match and the guest's predicted against it. That made the
match only as good as the host's tab: a tab in the background gets throttled, a slow laptop drops ticks for both
players, the host plays at no latency and the guest at the whole round trip, and the host's browser decides every hit
(it could be edited). §5.3 always planned an authoritative server; the netcode (prediction, reconciliation, delta
snapshots, the loading handshake) already treated the host as one.

Transport matters as much as where the match runs. A WebSocket is TCP: one lost packet holds up everything sent after
it (head-of-line blocking), so a 1% loss shows as stalls of a round trip or more. The P2P rooms already sent commands
on an unreliable, unordered WebRTC data channel for this reason.

## Decision

1. **The server runs the match.** `apps/server` keeps the rooms (`room.ts`: two players, picks, ready, mode, the
   host's arena and bots' level, rematch) and one match per room (`match.ts`): the same `@smash/sim` at the fixed 60 Hz
   tick, paced by a real-time clock that catches up a few ticks at most, with the death slow motion pacing the ticks
   as the host's browser did. Every player is a "guest": it predicts its own champion and follows the server's
   snapshots. The loop runs only while a match does, so an idle machine still sleeps.
2. **The netcode is a package**, `packages/netcode` (pure, like `sim`): `MatchHost` (the authoritative side: remote
   input buffers, a tick), `SnapshotStream` (one per receiver: deltas against what it has, a full one on request,
   held back while its link is behind), `GuestSession` (prediction and reconciliation), the death pacing. The browser's
   P2P host (`HostSession`) and the server are both built from it, so they cannot drift apart.
3. **The match goes over UDP.** Each player opens a WebSocket (`/play`) for the room and the match's control (create,
   join, ready, `matchStart`, `loaded`, `go`, `resync`, chat), and the server offers it a WebRTC connection
   (`peer.ts`, node-datachannel) with two negotiated data channels: `inp` (commands, the last four in each packet, and
   pings; unordered, never resent) and `snap` (snapshots; reliable and ordered, since they are deltas, with SCTP's
   retransmit timers cut from seconds to a few hundred milliseconds). All players share **one UDP port** (3478, ICE
   UDP mux), so the firewall opens one port and a NAT needs no STUN: the server announces its public address itself.
4. **The WebSocket is the fallback.** Until the data channels open, or where they never do (a network that blocks UDP,
   a browser without WebRTC, the server without its IPv4), commands and snapshots go over the WebSocket. The match
   never waits for UDP; the HUD shows which path it is on (`UDP`, `TCP`; `P2P` for the old rooms).
5. **Hosting stays one Fly machine** (`shared-cpu-1x`, 256 MB). A duel costs well under a millisecond of CPU a tick.
   UDP on Fly needs a dedicated IPv4 (`fly ips allocate-v4`, $2 a month) and a socket bound to `fly-global-services`;
   the server finds both by itself (`PUBLIC_IP`, `UDP_BIND` override them). With the machine sleeping between games,
   the bill stays inside the plan's $5.
6. **The P2P rooms stay**, behind `?p2p=1` (an invite link from such a room carries it). They need no server beyond the
   signaling relay, and they are what the e2e suite has covered longest.

## Consequences

- A background tab, a slow machine or an edited client no longer changes the match for anyone else: hits are the
  server's. Both players play at their own round trip to Frankfurt; nobody plays at zero.
- Two friends far from Frankfurt and close to each other may have had a lower ping P2P. A second region would need the
  rooms in a shared store or a room code that names its region; not now.
- A dropped WebSocket ended the player's part in the match (no reconnect yet), as a dropped peer did. Replaced by
  [ADR 0055](0055-reconnect-to-a-held-seat.md): the seat is held for 30 s and a token takes it back.
- Messages are JSON on every path; a binary codec (§5.6's "binary codecs in M2") is still open and would cut the
  snapshots' size, not their latency.
- No lag compensation: a shot is decided where the target is on the server. Prediction hides the shooter's own delay.
- The server reports Prometheus metrics on an internal port (`metrics.ts`), which Fly scrapes into the Grafana every
  app gets at no cost; `tools/grafana/smash-server.json` is the dashboard. Late commands and dropped ticks are what
  to look at when players say it lagged.
- The e2e suite runs the server too (`tests/e2e/server.spec.mjs`: a duel over UDP, one over the WebSocket, a wrong
  code); the P2P suite opens its rooms with `?p2p=1`.
