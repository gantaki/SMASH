# ADR 0050: Our own signaling relay, on Fly.io

- **Status:** accepted
- **Date:** 2026-12-06
- Extends [ADR 0003](0003-webrtc-p2p-prototype.md) (the WebRTC rooms); the authoritative server of M2 is still to come.

## Context

Online play is peer to peer (ADR 0003): the host's browser runs the match and the guest's talks to it over WebRTC.
The two find each other through trystero, which announces a room on five public Nostr relays picked from its list.
Those relays are community machines we do not run: some are slow, some rate-limit, some are unreachable from some
countries, and a room only opens once both players happen to share a relay that answers. `apps/server` existed but
held only a lobby the client no longer used, and nothing was hosted.

## Decision

1. **`apps/server` is a signaling relay** at `/nostr`: the part of the Nostr protocol (NIP-01) that trystero speaks,
   for ephemeral events only (`relay.ts`). It stores nothing: an event goes to the subscriptions open when it
   arrives, a subscription is answered with EOSE at once. Signatures are not checked (the WebRTC handshake is what
   the peers trust, and a relay that only forwards has nothing to corrupt). One connection is held to a message size,
   a number of subscriptions and a rate of events. `/health` answers the platform's check (and names the machine);
   any other path is the old lobby, kept for M2.
2. **The client announces on our relay first and four public relays beside it** (`net/signalRelays.ts`): ours makes
   discovery fast and certain, the public ones carry a room while our machine wakes up or if it is down. The
   production build uses `wss://smash-chr4pg.fly.dev/nostr`, the dev build the relay `pnpm dev` runs on port 2567;
   `VITE_SIGNAL_RELAYS` replaces ours (an empty one leaves the public relays alone, as the e2e tests do).
3. **It runs on Fly.io**, app `smash-chr4pg` (`fly.toml`, `Dockerfile`): one `shared-cpu-1x` machine with 256 MB,
   bundled by esbuild into one file (about 300 KB, 50 MB of memory), suspended while nobody is connected and resumed
   by the first connection. It costs well under the $5 a month the plan includes: a machine that ran all month would
   be about $2, and this one sleeps between games; signaling is a few kilobytes a room.
4. **One machine.** Subscriptions live in its memory, so two machines would split the players between them. The
   proxy's soft limit (800 connections) keeps it from waking a second; a deploy that made two is scaled back to one.

## Consequences

- Rooms no longer depend on strangers' machines; the public relays are only a fallback.
- The game traffic itself is still peer to peer: the relay sees each room's handshake, never the match.
- What the relay cannot fix: two players behind strict NATs still need a TURN relay (`VITE_ICE_SERVERS`). That needs
  UDP, and UDP on Fly needs a dedicated IPv4 ($2 a month) and a machine that never sleeps; a hosted TURN service is
  the other way. Left for a decision of its own.
- The client names the Fly app: renaming or recreating it changes `HOSTED_SIGNAL_RELAY`.
