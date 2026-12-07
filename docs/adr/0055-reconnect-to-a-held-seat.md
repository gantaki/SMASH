# ADR 0055: A dropped connection comes back to its seat

- **Status:** accepted
- **Date:** 2026-12-07
- Builds on [ADR 0051](0051-authoritative-server.md), whose "a dropped WebSocket ends the player's part in the match
  (no reconnect yet)" it replaces.

## Context

In an online test a player minimized the game's tab and dropped out of the match, and could not come back: the server
took a closed WebSocket for a player leaving (it left the room at once, the match stopped for both), and nothing on
either side knew how to return. A hidden tab itself was never the problem (the server runs the match, the client keeps
its own beat in a worker); what a hidden tab, a phone, a laptop going to sleep or a Wi-Fi hiccup does is make a
connection drop, and every drop was the end of the match. Nor did the server say why sockets closed, so this one
could not be explained after the fact.

## Decision

1. **A drop holds the seat.** When a player's WebSocket closes while it is in a room, the server keeps its place in
   the room and in the match for `RESUME_GRACE_MS` (30 s, `packages/protocol/src/server.ts`). The match goes on: no
   command comes, so its champion stands still (the input buffer's grace, `remoteInput.ts`); nothing is sent to it
   (`ServerMatch.away`). The room says so (`RoomPlayer.away`, the milliseconds left), and the other player sees a
   banner with the count (`ui/NetBanner.tsx`). No pause: a pause could be pulled at will, and Battlerite does not
   pause either. A match is not started while a player is away. When the wait is over, the seat is given up exactly
   as a player leaving gives it up. Leaving on purpose (`leave`) frees it at once, as before.
2. **A secret token takes it back.** `welcome` carries a token (random bytes, never shown to anyone else; the player id
   is in every room message, so it cannot serve). A new connection sends `resume` with it instead of `hello`, with the
   match its page still has. The server moves the player onto the new socket (closing the old one if it still thinks
   it open: the client often sees a drop before the server does), opens a new WebRTC connection, and sends `resumed`.
   - The same match: its snapshot stream starts over (a full snapshot, none of the events of the gap: they would all
     play at once), and `go` again if the fight is on.
   - No match (a page loaded again): the match's start is sent again; its stream waits until the page has loaded
     (a first snapshot would start its fight under the loading screen); the server counts its commands from 1 again
     (`MatchHost.resetInput`).
   - The match ended while it was away: one full snapshot of how it ended (`ServerMatch.sendFinal`), so the page shows
     the end instead of a fight frozen in the middle.
3. **The client comes back by itself** (`serverLink.ts`, `reconnect.ts`). A lost socket with a seat held opens new ones
   (at once, then backing off to 3 s, each given 5 s) until the seat is back or the server's wait is over; tried at
   once when the tab is shown again or the browser is back online. The `MatchLink` the game holds stays the same
   object, so the game sees only a gap and a full snapshot. A socket that died without closing (no message for 8 s
   of running, shown time: the pings are every 2 s) is closed by the client and taken back the same way. The token
   and the room are kept in the tab's `sessionStorage`, which a reload and a tab the browser discarded keep: a page
   opened on `/r/CODE` with a seat for it tries `resume` first and joins afresh if it is refused. A page unloaded in
   a match closes its socket without leaving, so a reload mid-fight keeps the seat.
4. **Every drop is logged with what is known of why.** The server writes one JSON line per event (`drop`, `resume`,
   `expire`, `leave`, `disconnect`, `resume_failed`): the close code (1006 a network drop, 1001 a page the browser
   closed, 4000 the client's silence watchdog, 4001 a page unloaded mid-match), whether the server's heartbeat gave
   up on it, how long the socket had been silent, which path the match was on, the match and its tick. The client
   adds what it saw, sent with `resume` (`DropReport`): the code it got, whether the tab was hidden and for how long,
   whether the browser went offline, the attempts, a reload. `fly logs` shows them; the metrics count drops, returns
   and seats given up (`smash_player_drops_total`) and players away (`smash_players{path="away"}`).

## Consequences

- A tab minimized on a phone, a network that changes, a laptop lid closed for a moment, a reload mid-fight: the
  player is back within the 30 s and the match is still on. Longer than that is a loss as before.
- A player who closes the tab mid-fight costs the other a 30 s wait (shown as a countdown) before the match ends.
- The away champion stands still and can be killed meanwhile; the match is not paused.
- Events of the gap are not replayed to the returning player: a kill made meanwhile is in the state (the score, the
  dead), not in its sounds and effects.
- The server's restart drops every seat (tokens live in its memory); a resume then fails and a page joins afresh.
- `PROTOCOL_VERSION` is 10: an older page is told to reload.
- The P2P rooms (`?p2p=1`) are unchanged: a dropped peer still ends the match.
