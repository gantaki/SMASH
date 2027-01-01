# ADR 0071: Everyone's mastery

Status: accepted (1 January 2027, the owner's call). Builds on [ADR 0070](0070-champion-mastery.md).

## Context

Mastery was seen by its player alone, and by others only as a level in a shared room. The owner wants a button in the main
menu that shows the mastery of all players.

## Decision

1. **A board in the menu**, behind a cup in the corner: the players by experience, of all champions together or of one
   picked there, with the level of each champion, the title at level 20 where one champion is shown, and the place of
   whoever looks.
2. **It orders by experience**, not by the sum of levels: early levels are cheap, and a sum would put a match on every
   champion over sixty on one.
3. **The game server makes it.** The level's formula is in the code and the tables are closed to players, so the client
   asks the server (`masters`), the server asks the database for everyone's sums (`everyone_played`, for the game server
   alone) at most once a minute, whoever looks. A match just played can be a minute late on it.
4. **A name and the experience go out, never the account's id.** The name is the one of the account's last match; two
   players may have the same. Guests are on it like those who signed in.
5. **500 players at most** are sent.

## Consequences

- What one has played is seen by everyone. Nobody is asked, and there is no way to be left out of it yet.
- It is a measure of time played, not of skill. A rating is still put off (`docs/OPEN_QUESTIONS.md` "Mastery").
- The sums are made over all matches ever kept, once a minute while somebody looks. With a large history they will have to
  be kept in a table.
- A server whose database has no `everyone_played` yet answers that it does not know: the migration goes first.
