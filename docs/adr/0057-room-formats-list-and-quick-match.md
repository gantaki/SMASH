# ADR 0057: Room formats, the room list and the quick match

- **Status:** accepted (the server and the protocol; the menu that uses them follows)
- **Date:** 2026-12-08
- Builds on [ADR 0051](0051-authoritative-server.md) (the server's rooms) and [ADR 0017](0017-online-coop-vs-bots.md)
  (co-op against bots), whose two room modes it replaces on the server.

## Context

The online menu could only create a room and share its code: two players, a duel or the two of them against two bots.
The owner wants to pick a game the way a player expects to: a quick match that finds opponents, a list of the rooms
people made, and the same formats against players and against bots: 1v1, 2v2 and 3v3. The sim already plays two,
four or six champions (`createMatch`), and the server's match already runs any number of seats; what was missing was
a room that seats more than two, knows its teams, and can be found.

## Decision

1. **A room has a format, not a mode**: `RoomFormat { size: 1 | 2 | 3, vs: "players" | "bots" }`
   (`packages/protocol/src/lobby.ts`). Against players it seats both teams (`2 × size`); against bots one team
   (`size`), every player on team 0. A player has a `team`, and a team's seats are its players in the room's order;
   seat *i* of team *t* plays slot `2i + t` (`slotOfSeat`), as the sim alternates teams by slot.
2. **Bots are named by slot.** A match's config lists the slots bots play (`OnlineMatchConfig.bots`); bots fill every
   slot no player sits in, with champions none of the players picked (`pickBots`). The P2P rooms keep their two modes
   (`mode`, co-op's odd slots are bots); `isBotSlot` reads either.
3. **When a match starts.** Against players: every seat taken and everyone ready. Against bots: whoever is in, all
   ready; an empty seat on their team is a bot ally. A player moves to the other team while it has a free seat
   (`team`). The host changes the room with `settings` (format, arena, bots, name, listed or private); a change of
   format, arena or bots takes back everyone's ready, and a new format seats everyone again (all on team 0 against
   bots; against players they stay if the teams fit, else alternate). A format the players would not fit is refused.
4. **The list.** Public rooms are listed, private ones only joined by code. A player who opens the list (`browse`)
   is sent the rooms (`rooms`, newest first, at most 100) and the numbers (`lobby`: players online, searching by team
   size, rooms) and gets them again whenever they change, at most every `LIST_PUSH_MS` (500 ms), and only while
   somebody looks. A room's name is optional: an empty one is shown as its host's room, in the viewer's language.
5. **The quick match** is against players only (the owner: bots are Practice). One queue per team size, first come
   first matched, no rating yet. When a queue holds `2 × size` players they get a room of their own: never listed,
   closed to codes, teams drawn at random, the arena drawn from those every player's pool accepts (any of their pools
   when none is shared, `pickMatchArena`). They are told (`matchFound`), and the match starts `MATCH_FOUND_MS` (3 s)
   later. Somebody leaving or dropping during that splash calls the match off: the others go back to the front of
   the queue, where they were. Once it has started, the room is a room like any other: rematch, chat, a held seat.
6. Protocol version 12.

## Consequences

- The menu can offer every format against players and against bots online, and 3v3 offline with the same sim.
- With few players, three queues split them three ways; the menu shows how many search each size so a player can
  pick the busy one. Matching rules (rating, region, parties) are not decided.
- Seats are by team, not by a chosen place in it; the host cannot yet move other players or shuffle the teams.
