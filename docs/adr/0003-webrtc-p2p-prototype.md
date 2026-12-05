# ADR 0003: WebRTC P2P online 1v1 prototype on static Vercel

- **Status:** accepted · M2 prototype · extended by ADR 0017 (co-op against bots: players addressed by slot, the guest is slot 2 there)
- **Date:** 2026-11-27

The current packet format, input timeout and player-slot acknowledgements are specified in [ADR 0030](0030-match-scoped-player-input.md).

## Context

The client is deployed as a static site on Vercel (`apps/client/dist`), which cannot host long-lived WebSocket game servers. Before investing in hosting and operating a dedicated `apps/server` instance for M2, we want a working online 1v1 prototype that friends can play directly via `/r/CODE` links on Vercel with zero backend setup.

## Decisions

1. **WebRTC DataChannel via `trystero` (public Nostr signaling).**
   - `apps/client/src/net/p2p.ts` joins a room keyed by the 4-character code (`identity: "none"` so separate tabs get distinct peer IDs) and uses public Google/Cloudflare STUN servers (with optional `VITE_ICE_SERVERS` JSON override to inject TURN relays).
   - For guest inputs (`inp`), `p2p.ts` opens a negotiated unreliable/unordered `RTCDataChannel` (`id: 100`, `ordered: false, maxRetransmits: 0`) on the underlying peer connection and bundles the last 4 inputs per packet to absorb packet loss without Head-of-Line blocking, falling back to `trystero`'s reliable channel if unavailable.
   - Snapshots (`snap`) have a negotiated channel of their own too (`id: 101`, reliable and ordered, since they are deltas), so the host can read its `bufferedAmount`. `trystero` queues without limit once its shared channel holds 64 KB, and sends a message over 16 KB as an offer it waits for an answer to (it can then arrive after the next one and be thrown away as stale). While more than 16 KB of snapshots is still buffered, `HostSession.stepTick(input, canSend)` holds the next snapshot and sends one carrying everything since the last that went (changed fields and every event) the first tick the link is clear: a host uplink thinner than the snapshots (about 100 KB/s in a duel) gets a lower snapshot rate, not a delay that grows for the rest of the match. Measured through a TURN relay capped at 60 KB/s: the guest fell 10 s behind the host in a minute before, and stays within 0.3 s with the cap.
   - No backend server is required for signaling or match transport.

2. **Host-authoritative 60 Hz sim + Guest prediction & reconciliation.**
   - Room creator (`wantsHost: true`, with deterministic lexicographical `peerId` tie-break in `resolvePeerRole`) runs `HostSession` (Team 0) at 60 Hz (`TICK_DT`), consumes sanitized `NetInput`s from the Guest, and emits `NetSnapshot`s every 3 ticks (20 Hz) plus on critical phase/round/match transitions.
   - Guest (`GuestSession`, Team 1) predicts its own champion locally at 60 Hz (`stepLocal`), applies authoritative `SimEvent`s from snapshots, and reconciles by cloning the snapshot state and replaying unacknowledged inputs (`applySnapshot`).
   - Snapshots are deltas, down to the field of a unit (`net/statePatch.ts`): a node replaces a value (`r`), or patches an object's fields (`o`) or an array's items (`a`) when its keys or length did not change (an object whose keys changed or moved is replaced whole, so the guest's objects keep the host's key order and the re-simulation iterates as the host's does). Unchanged fields (like `obstacles`, `config`) are omitted. A duel's snapshot is about 1.5 KB instead of 5 to 8 KB of whole top-level fields (about 25 KB/s at 20 Hz). Each snapshot names the snapshot it is a patch from (`base`, -1 for a full one); a guest that missed one rejects the deltas after it and asks for a full snapshot (`resync`, again every 250 ms until it comes). Measured through a TURN relay capped at 30 KB/s: whole fields stalled the guest for seconds at a time (up to 13 s behind); patches keep about 17 snapshots a second with the guest in step.
   - The online sim does not run on the animation frames alone (`Game.pump`): a worker's timer beats twice a tick (`game/simTicker.ts`) and runs whatever ticks are due between frames. A hidden tab gets no animation frames and its page timers slow to once a second, but a worker's timer keeps its pace, so a host that switches tabs keeps the match running for the guest; while hidden, the fight's effects and sounds are not started (they would pile up undrawn). Online the clock catches up to half a second at once (`ONLINE_CATCH_UP_TICKS`, 30 ticks, instead of 5 a frame), so slow frames on the host no longer slow the match for both: at 5 FPS it still runs 60 ticks a second.
   - The "Network stats" setting (`?net=1`, `game/NetMeter.ts`) shows in an online fight the ping, snapshots a second and their size, what waits to go and what is held back (host), the guest's input queue and the ticks that found no input (host), the longest wait between snapshots, unconfirmed inputs, missed snapshots and requests for a full one (guest), and the sim's ticks a second with those dropped: enough to tell a thin link, a lossy one and a slow machine apart. It keeps a row a second for the whole match (the last hour of a longer one), and its "Copy log" button copies them, under a summary of the match, to paste into a bug report; it stays over the end screen, so the log can be copied after the match.
   - Each snapshot reports the host's buffered `queueDepth`, and `GuestSession.clockScale` gently adjusts the guest's sim tick rate (±2.5% outside a deadzone around 2 ticks) to prevent queue underruns and trims under jitter and clock drift.
   - The guest predicts the host's champion past the latest snapshot (its last move up to an RTT-adaptive cap `max(4, min(14, pendingInputs + 4))`, then standing still), by the same rule between snapshots and when replaying after one, so the remote champion neither steps back nor stalls between snapshots.
   - When a snapshot corrects the guest's prediction, the client draws units, crates and projectiles gliding to the corrected spot (the error decays with a 0.1 s time constant, `GameView.correct`) instead of jumping; moves over 3 m are shown as teleports.
   - Kill cam works online: `HostSession` records the last 0.6 s of each round (10 Hz keyframes + per-tick inputs via `ReplayRecorder`), sends them on a `kcam` channel when the round is decided and holds the sim until `release()`. The host's client releases it after the kill cam's real-time length (about 6 s); the guest freezes its prediction on the deciding tick until a later snapshot arrives. Each side re-simulates the replay locally, so what it shows is exactly what the host simulated.

3. **Transport-agnostic protocol (`packages/protocol/src/net.ts`).**
   - `NetInput`, `NetSnapshot`, `FloorDelta`, `PeerControlMessage`, `PingPacket`, `sanitizeNetInput`, and `resolvePeerRole` live in `@smash/protocol` with no WebRTC or DOM dependencies.
   - `HostSession` and `GuestSession` (`apps/client/src/net/reconcile.ts`) depend only on `@smash/content`, `@smash/protocol`, and `@smash/sim`.

## Consequences

- Online 1v1 works directly on Vercel static hosting with `/r/CODE` invite links, live ping, and rematch.
- Migrating to the dedicated authoritative server (`apps/server`) later only requires swapping `createP2PRoom` for a WebSocket/WebTransport adapter carrying the same `NetInput` / `NetSnapshot` messages.
- Without a TURN server (`VITE_ICE_SERVERS`), ~10–20% of connections behind strict symmetric NATs or restrictive firewalls may fail to establish a direct P2P path.
- Public Nostr relays are shared community infrastructure; production scaling or matchmaking should move to dedicated signaling or `apps/server`.
