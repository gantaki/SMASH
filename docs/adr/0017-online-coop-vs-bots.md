# ADR 0017: Online co-op: both players against two bots

- **Status:** accepted
- **Date:** 2026-11-30

## Context

The P2P prototype (ADR 0003) only played a duel: host on team 0, guest on team 1. 2v2 existed offline only (the player and a bot ally against two bots). Two friends want to play on the same side.

The current packet format and slot acknowledgements are specified in [ADR 0030](0030-match-scoped-player-input.md).

## Decisions

1. **A room has a mode, picked by the host.** `OnlineMode` (`packages/protocol/src/net.ts`) is `"duel"` or `"coop"`. The host sends its mode in `hello` and `state`; a guest adopts the host's and cannot change it (only the host's pick counts, as with the arena). Changing it in a room takes back the host's "ready", so nobody starts a match they did not agree to. `matchStart` carries `mode`, the two bots' champions (`bots`, drawn on the host by `pickCoopBots`, two the players did not pick) and their `difficulty` (the host's menu pick). A guest that gets a co-op start without two valid bots plays a duel.
2. **Players are addressed by slot, not team.** The host is always slot 0. The guest is slot 1 in a duel and slot 2 in co-op (slots alternate teams, `MatchConfig`), so in co-op slots 0 and 2 are team 0 and the bots (1, 3) are team 1. `HostSession`/`GuestSession` build the per-tick input array by slot (`slotInputs`), the guest predicts the host's champion by slot, and the kill cam replay stores one input per slot (two or four, `TickInputs`). On the client the match is watched from a slot (`GameView`, `MatchVoice`, `Game.viewerSlot`): "me" is that slot's champion, allies are its team.
3. **The bots' memory travels in snapshots.** `state.bots` (think timers, strafe, dodge memory) used to be left out of snapshots, which was harmless with no bots online. The guest steps the bots in its own prediction, so it needs their memory to decide as the host does: `bots` is now an ordinary delta field (unchanged in a duel, so never resent there). With it, a guest whose inputs are predicted right predicts the bots exactly (`reconcile.test.ts`).
4. **New P2P app id** (`smash-arena-p2p-v2`): a client from before this change would read a co-op start as a duel and desync, so old and new clients do not meet in a room.

## Consequences

- Two players can team up against two bots at any difficulty over the same `/r/CODE` link, with the kill cam, chat (team chat now reaches the team-mate), rematch and ping as in a duel.
- Bots are simulated on the host and predicted by the guest like everything else; a mispredicted human input still corrects the bots at the next snapshot.
- Snapshots in co-op are a little larger (four small bot records every 50 ms).
- Two humans against each other with bot allies (2v2 PvP) or four humans need more than two peers per room and are not covered.
