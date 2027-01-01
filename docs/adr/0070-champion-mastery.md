# ADR 0070: Mastery of a champion

Status: accepted (1 January 2027, the owner's call). Builds on [ADR 0068](0068-accounts-and-match-history.md).

## Context

The match history holds what everyone has played. The owner wants something that grows with a champion: twenty levels, and
at the twentieth a title and, later, a frame for the portrait. A rating of players was considered with it and put off.

## Decision

1. **Mastery counts playing, not playing well.** It only grows. A round played online gives 10 experience and a match won 20
   more, half of each against bots; a match one left gives nothing. Damage, kills and the score count for nothing, or
   people would play for them instead of for the match.
2. **Twenty levels**, the first taking 50 and each next 15 more than the last: a won match is the second level, the
   twentieth is about 64 matches against players. The numbers are content (`packages/content/src/mastery.ts`).
3. **Worked out, never stored.** The database gives the sums of what an account played (`champions_played`, for the game
   server alone), the code makes the level of them. A change of the formula counts for every match already played.
4. **The server tells it.** It asks once when it learns whose a player is, adds each match as it ends, and sends the player
   their experience (`mastery`) and everyone in a room and a match the level of each player on their champion
   (`RoomPlayer.level`, `OnlineMatchConfig.levels`). With the database not answering, no level shows.
5. **The title is the champion's epithet** ("The Wildfire" for Pyra): every champion has one, written and translated, and it
   says whose master this is without explaining.
6. **Where it shows**: gold, wherever the player is named and there is time to read it.
   - The menu: the level in a ring beside the epithet; at 20 the ring, the epithet and the champion's name in the roster
     are gold. The ring's tooltip says how far the next level is and what level 20 gives.
   - A room's seat, the match's loading screen (with the players' names, which it did not show before) and the score table.
   - The fight: over the champion's name while a round counts down, and gone when it starts. In the fight a second line
     over every head would be in the way of the health bars.
   - The end screen says what the match gave, until the last level.

## Consequences

- Levels below 20 are seen by their player alone; the server sends them to everyone, so showing them is only drawing.
- The frame for the portrait waits for its drawing. Its places are the seat, the loading screen and the score table.
- No strength comes with a level. Alternative abilities and EX versions as unlocks are an idea of the owner's, not a
  decision (`docs/OPEN_QUESTIONS.md` "Mastery").
